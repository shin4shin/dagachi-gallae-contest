import OpeningHours from 'opening_hours'
import {dateAt} from './public/planner.mjs'

const cache=new Map()
let queue=Promise.resolve()
const headers={'User-Agent':'TogetherTrip/1.0 (local group travel planner)'}
function cached(key,fn){
 const saved=cache.get(key)
 if(saved&&saved.until>Date.now())return saved.value
 const value=fn().catch(()=>{cache.delete(key);return null})
 if(cache.size>=500)cache.delete(cache.keys().next().value)
 cache.set(key,{value,until:Date.now()+86400000})
 return value
}
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s・()ー.-]/g,'')
export function locate(country,city,original){
 const q=city+' '+original
 return cached(country+':'+q,async()=>{
  const task=queue.then(async()=>{
   const res=await fetch('https://photon.komoot.io/api/?'+new URLSearchParams({q,limit:6,lang:'default'}),{headers,signal:AbortSignal.timeout(6500)})
   if(!res.ok)throw Error('geocoder')
   return (await res.json()).features
  })
  queue=task.catch(()=>{}).then(()=>new Promise(done=>setTimeout(done,1100)))
  const hits=(await task).filter(f=>{
   const p=f.properties
   if(p.countrycode!==country||!p.name||!Number.isSafeInteger(p.osm_id))return false
   const n=norm(p.name),v=norm(original)
   return n===v||v.length>=3&&n.endsWith(v)&&n.length<=v.length+4
  })
  const f=hits.find(x=>norm(x.properties.name)===norm(original))||hits[0]
  if(!f)return null
  const p=f.properties,type=({N:'node',W:'way',R:'relation'})[p.osm_type]
  if(!type)return null
  return {point:f.geometry.coordinates,reference:p.name,source:'https://www.openstreetmap.org/'+type+'/'+p.osm_id,osm:type+'('+p.osm_id+');'}
 })
}
export function dailyHours(rule,country,point,dates){
 const parser=new OpeningHours(rule,{lat:point[1],lon:point[0],address:{country_code:country.toLowerCase()}})
 const result={}
 for(const d of dates){
  const start=new Date(d+'T00:00:00'),end=new Date(dateAt(d,1)+'T00:00:00')
  const slots=parser.getOpenIntervals(start,end)
  if(!slots.some(s=>s[2]))result[d]=slots.map(([a,b])=>[(a-start)/60000,(b-start)/60000])
 }
 return result
}
export async function enrich(points,country,dates){
 const ids=[...new Set(points.filter(p=>p.osm).map(p=>p.osm))].sort().join('')
 if(!ids)return
 const elements=await cached(ids,async()=>{
  const res=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',headers,body:new URLSearchParams({data:'[out:json][timeout:10];('+ids+');out tags;'}),signal:AbortSignal.timeout(12000)})
  if(!res.ok)throw Error('opening hours')
  return (await res.json()).elements
 })
 for(const p of points){
  if(!p.osm)continue
  const rule=elements?.find(e=>e.type+'('+e.id+');'===p.osm)?.tags?.opening_hours
  if(rule)try{p.byDate=dailyHours(rule,country,p.point,dates)}catch{}
 }
}