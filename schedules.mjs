import {readFileSync,statSync,mkdirSync,writeFileSync} from 'node:fs'
import {departures,dateAt} from './public/planner.mjs'

const zones=JSON.parse(readFileSync(new URL('./airport-zones.json',import.meta.url)))
export function localDeparture(airport,now=new Date()){
 const timeZone=zones[airport]
 if(!timeZone)return null
 const parts=new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now)
 const {year,month,day,hour,minute}=Object.fromEntries(parts.map(p=>[p.type,p.value]))
 return {date:year+'-'+month+'-'+day,minutes:Number(hour)*60+Number(minute)}
}
const cache=new Map()
const week=['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
function operates(pattern,date){
 const day=new Date(date).getUTCDay()
 return pattern==='Daily'||pattern.split(',').some(part=>{
  const [a,b=a]=part.split('-').map(k=>week.indexOf(k))
  return a>=0&&b>=0&&(a<=b?day>=a&&day<=b:day>=a||day<=b)
 })
}
const mins=t=>Number(t.split(':')[0])*60+Number(t.split(':')[1])
export function parseTimetable(html,from,to,date){
 const result=new Map()
 for(const row of html.split('</tr>')){
  if(!row.includes('/airport/'+from+'"')||!row.includes('/airport/'+to+'"')||/Cargo|Freighter|Codeshare|[+]\s*1|next day/i.test(row))continue
  const text=row.replace(/<[^>]*>/g,' ').replace(/&nbsp;|\s+/g,' ').trim()
  const flight=text.match(/([A-Za-z,-]+)\s+(\d\d?:\d\d)\s+.*?\(([A-Z]{3})\).*?(\d\d?:\d\d)\s+.*?\(([A-Z]{3})\).*?\b([A-Z0-9]{2})\s+(\d+)\s+Non-stop.*?\s(\d{1,2}:\d\d)\b/)
  if(!flight)continue
  const [,pattern,dep,a,arr,b,carrier,num,length]=flight
  if(a!==from||b!==to||carrier==='OZ'&&date>='2026-12-17'||!operates(pattern,date))continue
  const first=text.match(/Effective (?:from )?(\d{4}-\d\d-\d\d)/)?.[1]
  const last=text.match(/(?:through|Valid until) (\d{4}-\d\d-\d\d)/)?.[1]
  if(first&&date<first||last&&date>last||/only|except/i.test(text))continue
  const code=carrier+num
  const leave=mins(dep),land=mins(arr),minutes=mins(length)
  if(land<=leave||/\(\+|\(\-/.test(text))continue
  result.set(code,{code,leave,land,minutes})
 }
 return [...result.values()]
}
async function timetable(path,refresh){
 const saved=cache.get(path)
 if(!refresh&&saved&&saved.until>Date.now())return saved.task
 const file='.flight-cache/'+path+'.html'
 let prior=''
 try{
  const age=Date.now()-statSync(file).mtimeMs
  if(age<7*86400000)prior=readFileSync(file,'utf8')
  if(!refresh&&age<6*3600000&&prior)return prior
 }catch{}
 const task=fetch('https://info.flightmapper.net/route/'+path,{signal:AbortSignal.timeout(6500)}).then(async res=>{
  if(!res.ok)throw Error('timetable')
  const t=await res.text()
  const table=t.split('class="flightlist"')[1]?.split('</table>')[0]||''
  if(!table.includes('Non-stop'))throw Error('empty')
  try{
   mkdirSync('.flight-cache',{recursive:true})
   writeFileSync(file,table)
  }catch{}
  return table
 }).catch(()=>{cache.delete(path);return refresh?'':prior})
 if(cache.size>=80)cache.delete(cache.keys().next().value)
 cache.set(path,{task,until:Date.now()+6*3600000})
 return task
}
export async function schedules(room,from,to,refresh=false){
 if(![from,to].every(v=>/^[A-Z]{3}$/.test(v))||from===to)return {}
 const dates=departures(room.members,room.duration)
 async function direction(a,b,back){
  const key=a+'_'+b
  const paths=['YY_'+key]
  if(['ICN','GMP','PUS','CJU'].some(c=>a===c||b===c))paths.push('Jin_Air_LJ_'+key)
  const tables=await Promise.all(paths.map(p=>timetable(p,refresh)))
  const local=localDeparture(a)
  return dates.map(d=>{
   const date=back?dateAt(d,room.duration-1):d
   const options=new Map()
   for(const t of tables)for(const f of parseTimetable(t,a,b,date))if(!options.has(f.code))options.set(f.code,f)
   const flights=[...options.values()].filter(f=>!local||date>local.date||date===local.date&&f.leave>local.minutes).sort((x,y)=>back?y.leave-x.leave:x.land-y.land)
   return {flights,passed:options.size>0&&!flights.length}
  })
 }
 const [out,bound]=await Promise.all([direction(from,to,false),direction(to,from,true)])
 return Object.fromEntries(dates.map((d,i)=>[d,[out[i].flights,bound[i].flights,[out[i].passed,bound[i].passed]]]))
}