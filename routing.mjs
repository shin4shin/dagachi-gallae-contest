import {locate,enrich} from './osm.mjs'
import {regions} from './regions.mjs'
import {commonDays} from './public/planner.mjs'

const tokyo={
 '아키하바라':{point:[139.7731,35.6984],reference:'아키하바라역 기준'},
 '포켓몬센터 시부야':{point:[139.69877,35.66195],reference:'시부야 PARCO',hours:Array.from({length:7},()=>[[600,1260]]),source:'https://shop.pokemon.co.jp/ja/shop/pokemoncenter-shibuya/'}
}
const airport=/^[A-Z]{3}$/
export function validFlight(f,duration){
 if(f?.flights&&!Object.values(f.flights).every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(p=>p===null||typeof p.code==='string'&&/^[A-Z0-9]{2}\d{1,5}$/.test(p.code)&&[p.leave,p.land,p.minutes].every(n=>Number.isInteger(n)&&n>=0&&n<1440)&&p.leave<p.land&&p.minutes>0)))return false
 if(f?.times&&!Object.values(f.times).every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(n=>n===null||Number.isSafeInteger(n)&&n>0)))return false
 return f&&airport.test(f.from)&&airport.test(f.to)&&f.from!==f.to&&f.duration===duration&&f.prices&&Object.entries(f.prices).every(([d,v])=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isSafeInteger(v)&&v>0)
}
async function json(url,options={}){
 const response=await fetch(url,{...options,signal:AbortSignal.timeout(10000)})
 if(!response.ok)throw Error('provider')
 return response.json()
}
export function weekly(periods){
 if(!periods)return null
 const week=Array.from({length:7},()=>[])
 for(const {open,close} of periods){
  if(!close)return week.map(()=>[[0,1440]])
  const a=open.day*1440+open.hour*60+open.minute
  let b=close.day*1440+close.hour*60+close.minute
  if(b<=a)b+=10080
  for(let j=open.day;j*1440<b;j++)week[j%7].push([Math.max(0,a-j*1440),Math.min(1440,b-j*1440)])
 }
 return week.map(day=>day.sort((a,b)=>a[0]-b[0]))
}
async function lookup(country,city,name){
 const raw=name.split(' › ').at(-1)
 const known=country==='JP'&&city==='도쿄'&&Object.hasOwn(tokyo,raw)?tokyo[raw]:null
 if(known||!process.env.GOOGLE_MAPS_API_KEY)return known
 const data=await json('https://places.googleapis.com/v1/places:searchText',{
  method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':process.env.GOOGLE_MAPS_API_KEY,'X-Goog-FieldMask':'places.displayName,places.location,places.regularOpeningHours,places.googleMapsUri,places.businessStatus,places.addressComponents'},
  body:JSON.stringify({textQuery:city+' '+raw,regionCode:country,languageCode:'ko',maxResultCount:1})
 })
 const p=data.places?.[0]
 if(!p?.location||!p.addressComponents?.some(a=>a.types.includes('country')&&a.shortText===country))return null
 return {point:[p.location.longitude,p.location.latitude],reference:p.displayName.text,google:true,source:p.googleMapsUri,hours:p.businessStatus?.startsWith('CLOSED')?weekly([]):weekly(p.regularOpeningHours?.periods)}
}
export async function routing(room,catalog=[]){
 const picks=new Map()
 for(const m of room.members)for(const w of [m,...m.extras||[]])if(w.place)picks.set(w.place,w.city||catalog.find(p=>p.name===w.place)?.city||w.place.split(' › ')[0])
 const entries=[...picks]
 const info=[]
 const aliases=entries.some(([n,c])=>!tokyo[n]||c!=='도쿄')?await regions(room.country).catch(()=>[]):[]
 async function resolve(name,city){
  const known=await lookup(room.country,city,name).catch(()=>null)
  if(known)return known
  const names=aliases.find(r=>r.name===city)?.aliases||[]
  const area=room.country==='JP'?names.find(n=>/[一-龯ァ-ヶ]/.test(n))||({'도쿄':'東京','오사카':'大阪','교토':'京都'})[city]||names[0]:room.country==='KR'?city:names[0]
  const original=catalog.find(p=>p.city===city&&p.name===name&&(p.country||'JP')===room.country)?.jp||name.split(' › ').at(-1)
  return locate(room.country,area||city,original)
 }
 for(let i=0;i<entries.length;i+=5){
  info.push(...await Promise.all(entries.slice(i,i+5).map(([name,city])=>resolve(name,city).catch(()=>null))))
 }
 const points=info.flatMap((p,i)=>p?[{...p,name:entries[i][0]}]:[])
 await enrich(points,room.country,commonDays(room.members))
 const legs=[]
 if(points.length>=2&&points.length<=100){
  try{
   const coords=points.map(p=>p.point.join(',')).join(';')
   const data=await json('https://router.project-osrm.org/table/v1/driving/'+coords+'?annotations=distance,duration',{headers:{'User-Agent':'TogetherTrip/1.0'}})
   points.forEach((p,i)=>points.forEach((q,j)=>{
    const meters=data.distances[i][j],seconds=data.durations[i][j]
    if(i!==j&&Number.isFinite(meters)&&Number.isFinite(seconds))legs.push({from:p.name,to:q.name,meters,minutes:Math.ceil(seconds/60)})
   }))
  }catch{}
 }
 return {points,legs}
}