import {airportIds,dateAt} from './public/planner.mjs'
import {read,parseDeals,convert} from './web-fares.mjs'

const cities={ICN:'seoul',GMP:'seoul',PUS:'busan',CJU:'jeju',NRT:'tokyo',HND:'tokyo',KIX:'osaka',FUK:'fukuoka',CTS:'sapporo',OKA:'okinawa',NGO:'nagoya',HIJ:'hiroshima',KOJ:'kagoshima',KMJ:'kumamoto'}
const valid=n=>Number.isSafeInteger(n)&&n>0
const active=(code,date)=>!code.startsWith('OZ')||date<'2026-12-17'

export function koreanDeals(html){
 const raw=html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1]
 if(!raw)return []
 const rows=[]
 JSON.parse(raw,(_,v)=>{
  if(v?.journeyType==='ROUND_TRIP'&&v.airline?.iataCode==='KE'&&v.priceSpecification?.currencyCode==='KRW'&&valid(v.priceSpecification.totalPrice)&&v.outboundFlight?.fareClass==='ECONOMY'&&!v.isPastDay){
   rows.push({source:'대한항공',from:v.outboundFlight.departureAirportIataCode,to:v.outboundFlight.arrivalAirportIataCode,start:v.departureDate,end:v.returnDate,price:v.priceSpecification.totalPrice})
  }
  return v
 })
 return rows
}

export function tripDeals(html){
 const text=html.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ')
 const rows=[]
 for(const [,raw] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)){
  let graph
  try{graph=JSON.parse(raw)['@graph']}catch{continue}
  if(!Array.isArray(graph))continue
  const flights=graph.filter(f=>f['@type']==='Flight'&&f.isNonstop)
  for(const f of flights){
   const o=f.offers
   if(!f['@id']?.includes('#rt-out-')||o?.priceCurrency!=='KRW'||!valid(o.price)||!o.url?.startsWith('https://kr.trip.com/flights/'))continue
   const q=new URL(o.url).searchParams
   const start=q.get('ddate'),end=q.get('rdate'),from=q.get('dairportcode'),to=q.get('aairportcode')
   if(![start,end].every(d=>/^\d{4}-\d\d-\d\d$/.test(d)))continue
   const back=flights.find(b=>b['@id']?.includes('#rt-in-')&&b.offers?.url===o.url)
   if(!back||!active(f.flightNumber,start)||!active(back.flightNumber,end))continue
   function segment(leg,a,b,date){
    if(!leg.departureAirport?.['@id']?.endsWith('/'+a)||!leg.arrivalAirport?.['@id']?.endsWith('/'+b))return
    const label=Number(date.slice(5,7))+'월 '+Number(date.slice(8))+'일'
    const matches=[...text.matchAll(/\b([A-Z]{3}) (\d\d:\d\d) (\d+)시간(?: (\d+)분)? 직항 ([A-Z]{3}) (\d\d:\d\d) [^|]{1,70}\| (\d+월 \d+일)\([^)]*\) \| ([^|]{1,70}?) 요금 상세 정보/g)]
    const found=matches.filter(m=>m[1]===a&&m[5]===b&&m[7]===label&&m[8]===leg.provider?.name)
    const times=new Set(found.map(m=>m[2]+' → '+m[6]+' · '+m[3]+'시간'+(m[4]?' '+m[4]+'분':'')))
    return times.size===1?[...times][0]:''
   }
   const out=segment(f,from,to,start),inbound=segment(back,to,from,end)
   if(out===undefined||inbound===undefined)continue
   rows.push({source:'트립닷컴',from,to,start,end,price:o.price,out,inbound,codes:[f.flightNumber,back.flightNumber]})
  }
 }
 return rows
}

export async function publicDeals(from,to,dates,duration,refresh=false){
 const origins=airportIds(from).split(','),destinations=airportIds(to).split(',')
 const pages=new Map()
 for(const a of origins)for(const b of destinations){
  if(!['ICN','GMP','PUS','CJU','TAE','CJJ','MWX','YNY'].includes(a)||!['HND','NRT','KIX','UKB','FUK','CTS','OKA','NGO','HIJ','KOJ','KMJ','TAK','MYJ','NGS','OIT','KMQ','FSZ','YGJ','OKJ','SDJ','AOJ','AXT','KIJ','HKD','HSG','UBJ','KMI'].includes(b))continue
  pages.set('https://kr.trip.com/flights/airport-'+a.toLowerCase()+'-'+b.toLowerCase()+'/',tripDeals)
  const months=[...new Set(dates.map(d=>Number(d.slice(5,7))))]
  if(months.length<=2&&['ICN-NRT','GMP-HND','ICN-KIX','ICN-FUK','PUS-KIX','PUS-NRT'].includes(a+'-'+b)){
   for(const month of months)pages.set('https://deals.airhint.com/cheapest-deals/return/'+a+'/'+b+'/'+month,async html=>{
    const fares=parseDeals(html,a,b,'return').filter(f=>dates.includes(f.start)&&f.end===dateAt(f.start,duration-1))
    return Promise.all(fares.map(async f=>({source:'AirHint',from:a,to:b,start:f.start,end:f.end,price:Math.round(await convert(f))})))
   })
  }
  if(cities[a]&&cities[b])pages.set('https://www.koreanair.com/flights/en/flights-from-'+cities[a]+'-to-'+cities[b],koreanDeals)
 }
 const deals=new Map()
 const results=await Promise.allSettled([...pages].map(async([url,parse])=>{
  for(const row of await parse(await read(url,refresh))){
   if(!origins.includes(row.from)||!destinations.includes(row.to)||!dates.includes(row.start)||row.end!==dateAt(row.start,duration-1))continue
   const key=[row.source,row.start,row.from,row.to,row.codes].join('/')
   if(!deals.has(key)||row.price<deals.get(key).price)deals.set(key,{...row,url})
  }
 }))
 return {deals:[...deals.values()].sort((a,b)=>a.price-b.price),failed:results.filter(x=>x.status==='rejected').length}
}
