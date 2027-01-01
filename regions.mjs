import {existsSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
if(existsSync('.env'))process.loadEnvFile('.env')
const db=new DatabaseSync('regions.sqlite')
db.exec('CREATE TABLE IF NOT EXISTS cache(key TEXT PRIMARY KEY,time INTEGER,value TEXT)')
db.exec("UPDATE OR IGNORE cache SET key='v2:'||replace(key,'&format=json','') WHERE key LIKE 'regions?%&format=json'")
const pending=new Map()
let next=0,blocked=0,interval=6100
async function query(url,convert,scored=false,prefix=''){
 const path=url.startsWith('regions?')?'v2:'+url:prefix+url
 const old=db.prepare('SELECT * FROM cache WHERE key=?').get(path)
 if(old&&Date.now()-old.time<86400000&&(!scored||old.value.includes('"trials"')))return JSON.parse(old.value)
 if(pending.has(path))return pending.get(path)
 const task=(async()=>{
  try{
   const key=process.env.GENRANK_API_KEY
   if(!key||blocked>Date.now())throw Error('unavailable')
   const delay=Math.max(0,next-Date.now())
   next=Date.now()+delay+interval
   await new Promise(r=>setTimeout(r,delay))
   if(blocked>Date.now())throw Error('quota')
   const res=await fetch('https://www.genrank.com/api/v2/'+url,{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(12000)})
   const limit=Number(res.headers.get('x-ratelimit-limit'))
   if(limit>0){interval=Math.ceil(60000/limit)+120;next=Math.max(next,Date.now()+interval)}
   if(res.status===429)blocked=Date.now()+60000
   if(!res.ok)throw Error(String(res.status))
   const value=convert(await res.json())
   db.prepare('INSERT OR REPLACE INTO cache VALUES(?,?,?)').run(path,Date.now(),JSON.stringify(value))
   return value
  }catch(e){
   if(old)return JSON.parse(old.value)
   throw e
  }
 })()
 pending.set(path,task)
 try{return await task}finally{pending.delete(path)}
}
const categories={'places-golf-courses':'골프장','places-campsites':'캠핑장','places-dining-korean':'한식','places-dining-japanese':'일식','places-dining-western':'양식','places-dining-chinese':'중식','places-study-cafes':'스터디카페','places-workspaces':'공유 오피스','places-dining':'음식점','places-cafes':'카페','places-accommodations':'숙소','places-bathhouses':'온천·목욕'}
const language=c=>({JP:'ja',KR:'ko',US:'en',CA:'en'})[c]
export async function regions(country){
 const lang=language(country)
 if(!lang)return []
 const all=await query('regions?language='+lang,a=>a.regions.map(r=>({
  slug:r.slug,name:(r.slug==='us-ny-new-york'?'뉴욕':r.name_ko).replace(/(특별시|광역시|특별자치시)$/,''),aliases:[r.name_en,r.name_ja,...(r.aliases||[])].filter(Boolean),
  parent:r.parent_id,id:r.id,keys:r.leaves.filter(l=>l.published&&l.key.startsWith('places-')).map(l=>l.key)
 })))
 return all.filter(r=>lang!=='en'||r.slug.startsWith(country.toLowerCase()+'-'))
}
export async function attractionsFor(rows){
 const results=[]
 for(const lang of new Set(rows.map(r=>r.lang||'ja'))){
  const selected=rows.filter(r=>(r.lang||'ja')===lang)
  const missing=new Set(selected.map(r=>r.id))
  for(let offset=0;missing.size;offset+=100){
   const page=await query('categories/places-travel-attractions/rankings?language='+lang+'&limit=100&offset='+offset,
    a=>({total:a.total,week:a.week_start,ranks:a.rankings.map(x=>[x.id,x.rank])}))
   for(const [id,rank] of page.ranks){
    if(missing.delete(id))results.push({...selected.find(x=>x.id===id),rank,week:page.week})
   }
   if(offset+100>=page.total)break
  }
 }
 return results
}
export function areasFor(all,city){
 const root=all.find(x=>x.name===city)
 if(!root)return []
 const list=[root],ids=new Set([root.id])
 for(const item of list)for(const child of all){
  if(child.parent===item.id&&!ids.has(child.id)){ids.add(child.id);list.push(child)}
 }
 return list.filter(x=>x.keys.length)
}
const jobs=new Map()
export const catName=k=>categories[k]||k.slice(7)
export function scoreEntities(result){
 const stats=new Map()
 for(const cell of result.cells_4w?.cells||[]){
  const x=stats.get(cell.entity_id)||{trials:0,mentions:0,positions:0,ranked:0}
  x.trials+=cell.trials
  x.mentions+=cell.mentions
  if(cell.mean_rank!=null){
   x.positions+=cell.mean_rank*cell.mentions
   x.ranked+=cell.mentions
  }
  stats.set(cell.entity_id,x)
 }
 return result.entities.map(({id,name})=>({id,name,...stats.get(id)}))
}
export async function placeScores(country,city,cat,index){
 const areas=areasFor(await regions(country),city).filter(a=>a.keys.some(k=>catName(k)===cat))
 const area=areas[index]
 if(!area)return {total:areas.length,items:[]}
 const data=await fetchArea(language(country),area,true)
 const items=data[area.keys.find(k=>catName(k)===cat)]||[]
 return {total:areas.length,items:items.filter(r=>r.trials)}
}
async function fetchArea(lang,area,scored=false){
 const suffix='?language='+lang+'&region_id='+encodeURIComponent(area.slug)
 const keys=area.keys
 const slugs=keys.map(k=>k+'--'+area.slug)
 const rows=await query('questions/results'+suffix+'&slugs='+slugs.join(','),body=>{
  if(!Array.isArray(body.results))throw Error('invalid results')
  const found={}
  for(const result of body.results){
   if(result.question.region_id!==area.id)continue
   const key=keys[slugs.indexOf(result.question.slug)]
   if(key)found[key]=scoreEntities(result).map(e=>({...e,week:result.week_start,area:area.name,cat:catName(key)}))
  }
  return found
 },scored)
 const output={...rows}
 for(const k of keys.filter(k=>!output[k])){
  const ids=await query('categories/'+k+'/questions'+suffix+'&limit=100',r=>r.questions.filter(q=>q.region_id===area.id&&q.status==='active').map(q=>q.slug))
  if(!ids.length)continue
  output[k]=[]
  for(const slug of ids){
   const items=await query('questions/'+encodeURIComponent(slug)+'/results'+suffix,a=>{
    if(a.meta.region_id!==area.id)throw Error('region')
    return scoreEntities(a).map(e=>({...e,week:a.week_start,area:area.name,cat:catName(k)}))
   },scored)
   output[k].push(...items)
  }
 }
 return output
}
export function mergeRows(map,rows){
 for(const row of rows){
  const normalized=row.name.normalize('NFKC').toLowerCase().replace(/\s+/g,'')
  if(!normalized)continue
  const prev=map.get(normalized)
  if(!prev)map.set(normalized,{...row,areas:[row.area],types:[row.cat]})
  else{
   if(!prev.areas.includes(row.area))prev.areas.push(row.area)
   if(!prev.types.includes(row.cat))prev.types.push(row.cat)
  }
 }
}
export async function collect(country,city){
 const list=areasFor(await regions(country),city)
 if(!list.length)return {done:0,total:0,failed:0,items:[],running:false}
 const key=country+':'+city
 let job=jobs.get(key)
 if(!job||(!job.running&&Date.now()-job.time>(job.failed?120000:86400000))){
  job={time:Date.now(),running:true,done:0,total:list.reduce((n,x)=>n+x.keys.length,0),failed:0,items:[]}
  jobs.set(key,job)
  const map=new Map()
  async function run(){
   for(const area of list){
    try{
     const data=await fetchArea(language(country),area)
     mergeRows(map,Object.values(data).flat())
     job.items=[...map.values()]
     job.done+=Object.keys(data).length
     job.failed+=area.keys.length-Object.keys(data).length
    }catch{job.failed+=area.keys.length}
   }
   job.running=false
   job.time=Date.now()
  }
  run()
 }
 return job
}
export async function hotelRanks(country){
 const lang=language(country)
 if(!lang)return []
 const rows=[]
 for(let offset=0;;offset+=100){
  const page=await query('categories/places-accommodations/rankings?language='+lang+'&limit=100&offset='+offset,d=>({total:d.total,items:d.rankings.map(({name,rank})=>({name,rank}))}))
  rows.push(...page.items)
  if(!page.items.length||rows.length>=page.total)return rows
 }
}

export async function recommendedHotels(country,city){
 const lang=language(country),key='places-accommodations'
 const all=await regions(country)
 const root=all.find(a=>a.name===city||a.aliases.includes(city))
 if(!root)return {items:[],areas:[]}
 const list=areasFor(all,root.name).filter(a=>a.keys.includes(key))
 const areas=[],items=new Map()
 for(const area of list){
  const suffix='?language='+lang+'&region_id='+encodeURIComponent(area.slug)
  const url='questions/'+key+'--'+area.slug+'/results'+suffix
  const cached=db.prepare('SELECT value FROM cache WHERE key=?').get('questions/results'+suffix+'&slugs='+area.keys.map(k=>k+'--'+area.slug).join(','))
  let rows=cached&&JSON.parse(cached.value)[key]
  if(area===root||!areas.length){
   rows=await query(url,a=>{
    if(a.meta.region_id!==area.id)throw Error('region')
    return a.entities.map(e=>({id:e.id,name:e.name,area:area.name,cat:'숙소',week:a.week_start}))
   }).catch(()=>rows)
  }
  if(!rows?.length)continue
  areas.push({name:area.name,label:area.aliases[1]||area.name,count:rows.length})
  mergeRows(items,rows)
 }
 return {items:[...items.values()],areas,city:root.aliases[1]||root.name}
}

export async function regionalStops(country,city,dining=false){
 const lang=language(country)
 const all=await regions(country)
 const root=all.find(a=>a.name===city||a.aliases.includes(city))
 if(!root)return []
 const places=[]
 for(const area of areasFor(all,root.name)){
  const suffix='?language='+lang+'&region_id='+encodeURIComponent(area.slug)
  const cached=db.prepare('SELECT value FROM cache WHERE key=?').get('questions/results'+suffix+'&slugs='+area.keys.map(k=>k+'--'+area.slug).join(','))
  const rows=cached?JSON.parse(cached.value):(area===root||dining&&dining.some(n=>n.includes(area.name)))?await fetchArea(lang,area).catch(()=>({})):{}
  for(const k of ['places-travel-attractions','places-dining','places-cafes','places-bathhouses']){
   for(const r of rows[k]||[])places.push({...r,city,...(dining?{aliases:area.aliases}:{}),name:city+' › '+r.name,jp:r.name})
  }
 }
 return places
}

export function nationalPage(key,offset){
 return query('categories/'+key+'/rankings?language=ja&limit=100&offset='+offset,
  page=>({week:page.week_start,total:page.total,items:page.rankings.map(({id,name,rank})=>({id,name,rank}))}),false,'national:')
}
