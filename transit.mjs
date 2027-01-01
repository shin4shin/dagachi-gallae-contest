import {transitCost} from './public/planner.mjs'
const cache=new Map()
function minute(value){
 const m=/^(오전|오후) (\d{1,2}):(\d{2})$/.exec(value)
 return m?(Number(m[2])%12+(m[1]==='오후'?12:0))*60+Number(m[3]):null
}
export function direction(rows,at,dated){
 const options=[]
 for(const r of rows){
  if(!(r.duration>0)||!r.trips?.length)continue
  const first=minute(r.start_time)
  const timed=dated&&first!==null&&first>=at&&first-at<=60
  const wait=timed?first-at:0
  const steps=r.trips.map(t=>{
   const walk=t.travel_mode==='Walking'
   return {walk,title:walk?'도보':t.title||'대중교통',minutes:Math.ceil(t.duration/60)||0,from:t.start_stop?.name,to:t.end_stop?.name}
  })
  const rides=steps.filter(s=>!s.walk).length
  options.push({timed,wait,steps,minutes:Math.ceil(r.duration/60)+wait,meters:r.distance,transfers:Math.max(0,rides-1),yen:r.currency==='JPY'?r.cost:rides?null:0})
 }
 return options.sort((a,b)=>Number(b.timed)-Number(a.timed)||transitCost(a)-transitCost(b)||a.transfers-b.transfers)[0]||null
}
export async function transit(a,b,date,at){
 if(!a||!b||!process.env.SERPAPI_KEY)return null
 const key=JSON.stringify([a,b,date,at])
 for(const [k,v] of cache)if(v.until<Date.now())cache.delete(k)
 if(cache.has(key))return cache.get(key).value
 async function request(){
  const q=new URLSearchParams({engine:'google_maps_directions',start_coords:a.slice().reverse().join(','),end_coords:b.slice().reverse().join(','),travel_mode:'3',hl:'ko',gl:'jp',api_key:process.env.SERPAPI_KEY})
  if(date)q.set('time','depart_at:'+(Date.parse(date+'T00:00:00+09:00')/1000+at*60))
  const r=await fetch('https://serpapi.com/search.json?'+q,{signal:AbortSignal.timeout(15000)})
  if(!r.ok)return null
  const d=await r.json()
  return direction(d.directions||[],at,!!date)
 }
 const value=request().catch(()=>null)
 cache.set(key,{value,until:Date.now()+1800000})
 const result=await value
 if(!result)cache.delete(key)
 return result
}
