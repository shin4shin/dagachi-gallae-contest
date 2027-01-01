export const fixedCountry='JP'
export function catalog(rows){
 const items=new Map()
 for(const row of rows){
  const {name,city,cat,rank}=row
  if(!items.has(name))items.set(name,{name,city,tags:{},rows:[]})
  const p=items.get(name)
  p.rows.push(row)
  if(rank)p.tags[cat]=Math.min(p.tags[cat]||Infinity,rank)
  if(name.endsWith('시장'))p.tags['시장']=p.tags[cat]
 }
 return [...items.values()]
}
export function candidates(places,city,tag){
 return places.filter(p=>p.city===city&&p.tags[tag]).sort((a,b)=>a.tags[tag]-b.tags[tag])
}
export const dateAt=(d,i)=>new Date(Date.parse(d)+i*86400000).toISOString().slice(0,10)
export const periods=m=>[{start:m.start,end:m.end},...(m.extraRanges||[])]
export const flexible=m=>!m.start&&!m.end&&!m.extraRanges?.length
export const available=(m,d)=>flexible(m)||periods(m).some(r=>r.start&&d>=r.start&&d<=r.end)
function possibleDays(members){
 const dates=new Set()
 for(const m of members)for(const {start,end} of periods(m)){
  const n=(Date.parse(end)-Date.parse(start))/86400000
  for(let i=0;i<=n;i++)dates.add(dateAt(start,i))
 }
 return [...dates].sort()
}
export const commonDays=members=>possibleDays(sharedRanges(members))
export function sharedRanges(members){
 let shared=[]
 for(const [i,m] of members.filter(m=>!flexible(m)).entries()){
  const ranges=[]
  for(const r of periods(m).filter(r=>r.start&&r.end).sort((a,b)=>a.start.localeCompare(b.start))){
   const last=ranges.at(-1)
   if(last&&Date.parse(r.start)-Date.parse(last.end)<=86400000){
    if(r.end>last.end)last.end=r.end
   }else ranges.push({...r})
  }
  if(!i)shared=ranges
  else shared=shared.flatMap(a=>ranges.filter(b=>a.start<=b.end&&b.start<=a.end).map(b=>({
   start:a.start>b.start?a.start:b.start,end:a.end<b.end?a.end:b.end
  })))
  if(!shared.length)break
 }
 return shared
}
const lengthOf=r=>1+(Date.parse(r.end)-Date.parse(r.start))/86400000
export const maxDuration=members=>sharedRanges(members).reduce((n,r)=>Math.max(n,lengthOf(r)),0)
export function bestWindow(members,duration){
 if(!Number.isSafeInteger(duration)||duration<1)return null
 let best=null
 for(const range of sharedRanges(members)){
  if(lengthOf(range)<duration)continue
  const wishes=members.map(m=>m.day).filter(d=>d>=range.start&&d<=range.end).sort()
  const starts=new Set([range.start,...wishes.map(d=>dateAt(d,1-duration)).filter(d=>d>=range.start)])
  for(const start of starts){
   const end=dateAt(start,duration-1)
   const count=wishes.filter(d=>d>=start&&d<=end).length
   if(!best||count>best.count)best={start,end,count}
  }
 }
 return best
}
export const fit=(m,p)=>p&&(m.tag?p.tags[m.tag]:p.name===m.place)
export function fulfilled(m,plan,places){
 return plan.some(d=>available(m,d.date)&&d.stops.some(n=>fit(m,places.find(p=>p.name===n))))
}
export function schedule(members,places,old=[]){
 if(!members.length)return []
 const days=structuredClone(old)
 const find=n=>places.find(p=>p.name===n)
 const count=d=>members.filter(m=>available(m,d)).length
 const dates=possibleDays(members)
 if(![...dates].some(d=>count(d)===members.length))return []
 const order=[...dates].sort((a,b)=>count(b)-count(a)||a.localeCompare(b))
 const add=(date,p)=>{
  let d=days.find(t=>t.date===date)
  if(!d){d={date,stops:[]};days.push(d)}
  d.stops.push(p.name)
 }
 const fits=(date,p)=>{
  const stops=days.find(d=>d.date===date)?.stops||[]
  return !stops.length||(stops.length<3&&p.name!=='USJ'&&!stops.includes('USJ')&&!stops.includes(p.name)&&find(stops[0])?.city===p.city)
 }
 const wishes=members.flatMap(m=>[m,...(m.extras||[]).map(w=>({...w,extraRanges:m.extraRanges,start:m.start,end:m.end,tag:'',day:''}))])
 for(const m of wishes.sort((a,b)=>Number(!!a.tag)-Number(!!b.tag))){
  if(fulfilled(m,days,places))continue
  const preferred=find(m.place)
  if(!preferred)continue
  const options=order.filter(d=>available(m,d))
  if(options.includes(m.day)&&(!old.length||!m.tag))options.unshift(m.day)
  for(const date of options){
   const day=days.find(d=>d.date===date)
   const city=find(day?.stops[0])?.city||preferred.city
   const pool=m.tag?[preferred,...candidates(places.filter(p=>!p.archived),city,m.tag)]:[preferred]
   const p=pool.find(p=>fits(date,p)&&fit(m,p))
   if(p){add(date,p);break}
  }
 }
 if(!old.length){
  for(const date of order){
   if(count(date)!==members.length||days.some(d=>d.date===date))continue
   const city=find(days.at(-1)?.stops[0])?.city||'오사카'
   const p=candidates(places.filter(p=>!p.archived),city,'관광명소').find(p=>!days.some(d=>d.stops.includes(p.name)))
   if(p)add(date,p)
  }
 }
 return days.sort((a,b)=>a.date.localeCompare(b.date))
}
export function sample(places){
 const members=[['민지','구로몬시장','시장',0],['준','USJ','',1],['소라','청수사','',2]].map(([name,place,tag,i])=>({name,place,tag,start:'2027-02-07',end:'2027-02-09',day:dateAt('2027-02-07',i)}))
 return {country:'JP',cities:['오사카','교토'],title:'우리의 간사이 여행',members,plan:schedule(members,places),demo:true}
}

export function planningMembers({members,tripStart,duration}){
 if(!tripStart||!duration)return members
 const end=dateAt(tripStart,duration-1)
 return members.map(m=>({...m,start:tripStart,end,extraRanges:[]}))
}
export function departures(members,duration){
 if(!duration)return []
 return sharedRanges(members).flatMap(r=>Array.from({length:Math.max(0,lengthOf(r)-duration+1)},(_,i)=>dateAt(r.start,i)))
}
function visitOrder(stops,day,info,legs){
 const {date,begin,finish}=day
 let time=begin,minutes=0,meters=0,missing=0
 const result=[]
 for(const item of stops){
  const meta=info.get(item.name)
  const last=result.at(-1)
  const leg=last&&legs.get(JSON.stringify([last.name,item.name]))
  if(last&&!leg)missing++
  minutes+=leg?.minutes||0
  meters+=leg?.meters||0
  time+=leg?.minutes||0
  const stay=item.stay
  const hours=date?(meta?.byDate?.[date]??meta?.hours?.[new Date(date).getUTCDay()]):null
  const slot=hours?.find(([a,b])=>Math.max(time,a)+stay<=b)
  if(hours&&!slot)return null
  time=Math.max(time,slot?.[0]||0)
  if(time+stay>finish)return null
  result.push({...item,meta,leg,slot,arrival:time,stay})
  time+=stay
 }
 return {stops:result,meters,missing,cost:missing*10000+minutes+meters/1000+(time-begin)/60}
}
function shortenRoute(days,info,legs){
 if(!legs.size)return
 const active=days.filter(d=>d.stops.length&&!d.stops.some(p=>p.name==='USJ'))
 function improve(a,b){
  const stops=b?[...a.stops,...b.stops]:a.stops
  const n=stops.length
  if(n<2)return false
  const fixed=new Map()
  for(const d of b?[a,b]:[a])for(const p of d.stops)if(p.preferred.includes(d.date))fixed.set(p.name,d)
  let missing=a.missing+(b?.missing||0),meters=a.meters+(b?.meters||0),choice
  function evaluate(){
   const min=b?Math.max(1,n-3):n,max=b?Math.min(3,n-1):n
   for(let k=min;k<=max;k++){
    if(stops.some((p,i)=>fixed.has(p.name)&&fixed.get(p.name)!==(i<k?a:b)))continue
    const first=visitOrder(stops.slice(0,k),a,info,legs)
    if(!first)continue
    const second=b&&visitOrder(stops.slice(k),b,info,legs)
    if(b&&!second)continue
    const gaps=first.missing+(second?.missing||0)
    const distance=first.meters+(second?.meters||0)
    if(gaps>missing||gaps===missing&&distance>=meters)continue
    missing=gaps
    meters=distance
    choice={first,second}
   }
  }
  function permute(i){
   if(i===n)return evaluate()
   for(let j=i;j<n;j++){
    ;[stops[i],stops[j]]=[stops[j],stops[i]]
    permute(i+1)
    ;[stops[i],stops[j]]=[stops[j],stops[i]]
   }
  }
  permute(0)
  if(!choice)return false
  Object.assign(a,choice.first)
  if(b)Object.assign(b,choice.second)
  return true
 }
 for(const day of active)improve(day)
 let changed
 do{
  changed=false
  for(let i=0;i<active.length;i++)for(let j=i+1;j<active.length;j++){
   if(active[i].city===active[j].city&&improve(active[i],active[j]))changed=true
  }
 }while(changed)
}
export function tripRoute(members,duration,places,factors={},prices={},chosen,flights={},stays={},limits=null){
 const possible=departures(members,duration)
 const undated=duration&&members.length&&members.every(flexible)
 const starts=undated?[null]:possible.includes(chosen)?[chosen]:possible
 if(!starts.length)return null
 const info=new Map((factors.points||[]).map(p=>[p.name,p]))
 const legs=new Map((factors.legs||[]).map(l=>[JSON.stringify([l.from,l.to]),l]))
 const picks=new Map()
 for(const m of members){
  ;[m,...(m.extras||[])].forEach((w,index)=>{
   if(!w.place)return
   if(!picks.has(w.place))picks.set(w.place,{name:w.place,owners:[],index,preferred:[]})
   const pick=picks.get(w.place)
   pick.index=Math.min(pick.index,index)
   pick.owners.push(m.name)
   if(w.day)pick.preferred.push(w.day)
  })
 }
 const ordered=[...picks.values()].sort((a,b)=>b.owners.length-a.owners.length||a.index-b.index)
 let best=null
 for(const start of starts){
  const [out,back]=start&&flights[start]||[]
  const days=Array.from({length:duration},(_,i)=>({
   date:start?dateAt(start,i):null,stops:[],cost:0,
   begin:i===0?Math.max(540,limits?.begin??(out?out.land+120:540)):540,
   finish:i===duration-1?(limits?.finish??(back?back.leave-210:1440)):1440
  }))
  if(duration===1&&(limits||out&&back)&&days[0].begin>=days[0].finish)continue
  const omitted=[]
  for(const pick of ordered){
   const place=places.find(p=>p.name===pick.name)
   if(!place||place.archived){omitted.push({...pick,reason:'선택한 도시 밖'});continue}
   pick.city=place.city
   pick.category=place.category||place.rows?.[0]?.cat||'장소'
   pick.stay=Object.hasOwn(stays,pick.name)?stays[pick.name]:pick.name==='USJ'?480:/카페/.test(pick.category)?45:/음식점|식당|쇼핑/.test(pick.category)?60:90
   let choice=null
   for(const day of days){
    if(day.stops.length&&(day.city!==pick.city||day.stops.length>=3||pick.name==='USJ'||day.stops[0].name==='USJ'))continue
    for(let i=day.stops.length;i>=0;i--){
     const stops=[...day.stops]
     stops.splice(i,0,pick)
     const visit=visitOrder(stops,day,info,legs)
     if(!visit)continue
     const cost=visit.cost-day.cost+(day.stops.length?0:45)-(pick.preferred.includes(day.date)?20000:0)
     if(!choice||cost<choice.cost)choice={day,visit,cost}
    }
   }
   if(choice)Object.assign(choice.day,choice.visit,{city:pick.city})
   else omitted.push({...pick,reason:'영업시간 또는 남은 일정에 맞지 않아요'})
  }
  const price=start&&prices[start]||null
  const matches=days.reduce((n,d)=>n+d.stops.filter(p=>p.preferred.includes(d.date)).length,0)
  const score=[Number(!out)+Number(!back),omitted.length,price??Infinity,-matches,(out?.minutes||0)+(back?.minutes||0),days.reduce((n,d)=>n+d.cost,0)]
  const diff=best&&score.findIndex((v,i)=>v!==best.score[i])
  if(!best||diff>=0&&score[diff]<best.score[diff])best={start,end:days.at(-1).date,days,omitted,price,score,out,back}
 }
 if(best)shortenRoute(best.days,info,legs)
 return best
}

export const transitCost=({minutes,transfers=0})=>minutes+5*transfers

function orders(stops){
 if(stops.length<2)return [stops]
 return stops.flatMap((stop,i)=>orders(stops.filter((_,j)=>j!==i)).map(rest=>[stop,...rest]))
}

export async function applyTransit(route,hotel,lookup,only,meals,stays={}){
 const cache=new Map()
 for(const day of route.days){
  if(only&&!only.has(day))continue
  const original=day.stops
  if(!original.length)continue
  const base=hotel?.point&&hotel.city===day.city?hotel:null
  const start=day===route.days[0]&&route.out?null:base
  const end=day===route.days.at(-1)&&route.back?null:base
  function path(a,b,time){
   if(!a||!b)return null
   const key=JSON.stringify([a,b,day.date,time])
   if(!cache.has(key))cache.set(key,lookup(a,b,day.date,time))
   return cache.get(key)
  }
  async function evaluate(order){
   let last=start,time=day.begin,minutes=0,transfers=0,missing=0,waiting=0,home=null
   const stops=[]
   function include(leg){
    if(!leg){missing++;return}
    minutes+=leg.minutes
    transfers+=leg.transfers||0
   }
   for(const stop of order){
    const point=stop.meta?.point
    const leg=await path(last?.point,point,time)
    const assumed=!!(last&&!leg&&(stop.recommended||last.meal))
    const arrival=Math.max(stop.window?.[0]||0,time+(leg?.minutes??(assumed?30:0)))
    const hours=day.date?(stop.meta?.byDate?.[day.date]??stop.meta?.hours?.[new Date(day.date).getUTCDay()]):null
    const slot=hours?.find(([a,b])=>Math.max(arrival,a)+stop.stay<=b)
    const begin=Math.max(arrival,slot?.[0]||0)
    if(hours&&!slot||begin+stop.stay>day.finish||stop.window&&begin>stop.window[1])continue
    if(last)include(leg)
    waiting+=begin-arrival
    stops.push({...stop,arrival:begin,slot,leg,assumed,origin:last,depart:time})
    last={name:stop.name,point,meal:stop.meal}
    time=begin+stop.stay
   }
   if(stops.length&&end){
    home={origin:last,depart:time,leg:await path(last.point,end.point,time)}
    include(home.leg)
   }
   return {stops,home,minutes,transfers,missing,waiting}
  }
  if(meals){
   const used=new Set([...route.days.flatMap(d=>d.stops),...route.omitted].map(p=>p.name))
   for(const [meal,from,to] of [['점심',690,810],['저녁',1050,1170]]){
    if(day.begin>to||day.finish<from+1||day.stops.some(p=>/음식점|식당|일식|한식|양식|중식/.test(p.category)&&p.arrival<=to&&p.arrival+p.stay>from))continue
    const options=[]
    for(let i=0;i<=day.stops.length;i++){
     const prev=day.stops[i-1],next=day.stops[i]
     const at=Math.max(from,prev?prev.arrival+prev.stay:day.begin)
     if(at>to||next&&next.arrival+next.stay<=from)continue
     for(const p of meals){
      if(used.has(p.name)||p.city!==day.city)continue
      const a=p.meta?.point
      const distances=[prev?.meal?day.stops[i-2]:prev,next].filter(Boolean).map(stop=>{
       const b=stop.meta?.point
       if(a&&b)return Math.hypot((a[0]-b[0])*111*Math.cos(b[1]*Math.PI/180),(a[1]-b[1])*111)
       if(p.near?.includes(stop.name.split(' › ').at(-1)))return 2
       if(!a&&b&&day.stops.some(q=>{
        const xy=q.meta?.point
        return xy&&p.near?.includes(q.name.split(' › ').at(-1))&&Math.hypot((xy[0]-b[0])*111*Math.cos(b[1]*Math.PI/180),(xy[1]-b[1])*111)<=2
       }))return 2
       return Infinity
      })
      const distance=Math.min(...distances)
      if(distance>2)continue
      options.push({i,p,score:Math.abs(at-from-30)+distance*15+(next?15:0)})
     }
    }
    for(const {i,p} of options.sort((a,b)=>a.score-b.score)){
     const order=day.stops.slice()
     order.splice(i,0,{name:p.name,city:p.city,category:meal+' · '+p.area+' 음식점'+(p.meta?.point?'':' · 동네 기준'),meal,window:[from,to],meta:p.meta,stay:stays[p.name]??60,recommended:true,owners:[]})
     const trial=await evaluate(order)
     if(trial.stops.length!==order.length)continue
     Object.assign(day,trial)
     used.add(p.name)
     break
    }
   }
   continue
  }
  const candidates=await Promise.all(orders(original).map(evaluate))
  const score=x=>transitCost(x)+x.waiting
  const best=candidates.sort((a,b)=>b.stops.length-a.stops.length||a.missing-b.missing||score(a)-score(b)||a.transfers-b.transfers)[0]
  Object.assign(day,best,{transit:true})
  for(const stop of original)if(!stop.recommended&&!day.stops.some(s=>s.name===stop.name)){
   route.omitted.push({...stop,reason:'이동 후 영업시간 또는 남은 시간 부족'})
  }
 }
}

export const airportAreas={
 SEL:['서울',{ICN:'인천',GMP:'김포'}],
 TYO:['도쿄',{HND:'하네다',NRT:'나리타'}],
 OSA:['오사카',{KIX:'간사이',ITM:'이타미',UKB:'고베'}],
 SPK:['삿포로',{CTS:'신치토세',OKD:'오카다마'}]
}
export const airportIds=code=>airportAreas[code]?Object.keys(airportAreas[code][1]).join(','):code

export function inFlightBand(minutes,range){
 if(!range)return true
 const [lo,hi]=range.split(',').map(Number)
 return minutes>=lo*60&&minutes<(hi+1)*60
}

export const flightToday=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10)
export function flightMembers(room){
 if(room.tripStart||!room.duration||!room.members.every(flexible))return planningMembers(room)
 const today=flightToday()
 return room.members.map(m=>({...m,start:dateAt(today,1),end:dateAt(today,29+room.duration)}))
}

export function graphDates(members,month,duration){
 const first=month+'-01',today=flightToday()
 const ranges=sharedRanges(members),free=members.every(flexible)
 const dates=[]
 for(let i=0;i<31;i++){
  const d=dateAt(first,i)
  if(!d.startsWith(month)||d<today)continue
  if(free||ranges.some(r=>r.start<=d&&dateAt(d,duration-1)<=r.end))dates.push(d)
 }
 return dates
}

export function flightGroups(members,fallback){
 const groups=new Map()
 for(const m of members){
  const from=m.origin||fallback
  if(!groups.has(from))groups.set(from,{from,names:[],adults:0})
  const group=groups.get(from)
  group.names.push(m.name)
  group.adults++
 }
 return [...groups.values()]
}

export function groupChoice(lists,mode='balance'){
 if(!lists.length||lists.some(rows=>!rows.length))return null
 const times=[...new Set(lists.flat().map(r=>r.land))].sort((a,b)=>a-b)
 let best
 for(const low of times){
  const picks=lists.map(()=>null)
  const sorted=lists.flatMap((rows,i)=>rows.filter(r=>r.land>=low).map(r=>({i,r}))).sort((a,b)=>a.r.land-b.r.land)
  for(const {i,r} of sorted){
   if(picks[i]&&picks[i].total<=r.total)continue
   picks[i]=r
   if(picks.includes(null))continue
   const cost=picks.reduce((n,x)=>n+x.total,0)
   const gap=r.land-Math.min(...picks.map(x=>x.land))
   const score=mode==='meet'?gap:mode==='price'?cost:cost+gap*500
   if(!best||score<best.score||score===best.score&&(cost<best.cost||cost===best.cost&&gap<best.gap))best={picks:[...picks],cost,gap,score}
  }
 }
 return best
}

export function groupWindow(picks){
 return {
  begin:Math.max(...picks.map(p=>p.land+60+(p.inboundMinutes??60))),
  finish:Math.min(...picks.map(p=>p.returnLeave-150-(p.outboundMinutes??60)))
 }
}

export function fillEmptyDays(route,candidates,factors={},stays={},hotel=null){
 const info=new Map((factors.points||[]).map(p=>[p.name,p]))
 const legs=new Map((factors.legs||[]).map(l=>[JSON.stringify([l.from,l.to]),l]))
 const used=new Set([...route.days.flatMap(d=>d.stops),...route.omitted].map(p=>p.name))
 const filled=new Set()
 for(const [index,day] of route.days.entries()){
  if(day.stops.length||day.finish<=day.begin)continue
  const next=route.days.slice(index+1).find(d=>d.stops.length)?.city
  const preferred=day.city||hotel?.city||next||route.days[index-1]?.city
  const pool=candidates.filter(c=>!used.has(c.name)).sort((a,b)=>Number(b.city===preferred)-Number(a.city===preferred))
  const finish=day.finish
  day.finish=Math.min(1200,finish)
  for(let i=0;i<3;i++){
   let choice
   for(const p of pool){
    if(used.has(p.name)||day.stops.length&&day.city!==p.city)continue
    const stay=stays[p.name]??(p.name==='USJ'?480:/카페/.test(p.cat)?45:/음식점/.test(p.cat)?60:90)
    const item={name:p.name,city:p.city,category:p.cat,stay,owners:[],recommended:true,rank:p.rank}
    const visit=visitOrder([...day.stops,item],day,info,legs)
    if(!visit)continue
    const last=visit.stops.at(-1)
    const previous=day.stops.at(-1)
    const a=previous?.meta?.point||hotel?.point,b=last.meta?.point
    const distance=a&&b?Math.hypot(a[0]-b[0],a[1]-b[1]):Infinity
    if(previous&&!last.leg&&distance>0.5&&Number.isFinite(distance))continue
    if(!choice||previous&&distance<choice.distance)choice={visit,p,distance}
    if(!previous)break
   }
   if(!choice)break
   used.add(choice.p.name)
   Object.assign(day,choice.visit,{city:choice.p.city})
   filled.add(day)
   if(choice.p.name==='USJ')break
  }
  if(!day.stops.length)day.finish=finish
 }
 return filled
}
