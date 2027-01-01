import {dateAt,departures} from './public/planner.mjs'

const cache=new Map()
export function read(url,refresh=false){
 const entry=cache.get(url)
 if(!refresh&&entry&&entry.until>Date.now())return entry.task
 const task=fetch(url,{signal:AbortSignal.timeout(12000),headers:{'User-Agent':'TogetherTrip/1.0'}}).then(r=>{
  if(!r.ok)throw Error('web fare unavailable')
  return r.text()
 }).catch(e=>{cache.delete(url);throw e})
 if(cache.size>=100)cache.delete(cache.keys().next().value)
 cache.set(url,{task,until:Date.now()+15*60*1000})
 return task
}
export function parseDeals(html,from,to,kind){
 const fares=[]
 for(const [row] of html.matchAll(/<tr\b[^>]*data-sort-price=[\s\S]*?<\/tr>/gi)){
  const match=row.match(/book\.airhint\.com\/book\/[^/]+\/([A-Z]{3})\/([A-Z]{3})\/(\d{4}-\d\d-\d\d)(?:\/(\d{4}-\d\d-\d\d))?\/([A-Z]{3})\?price=([\d.]+)/)
  if(!match)continue
  const [,a,b,start,end,currency,amount]=match
  if(a!==from||b!==to||!row.includes('data-date="'+start+'"')||!row.includes('data-trip="'+kind+'"')||!!end!==(kind==='return'))continue
  if(Number(amount)>0&&Number(amount)===Number(row.match(/data-sort-price="([\d.]+)"/)?.[1]))fares.push({start,end,currency,amount:Number(amount)})
 }
 return fares
}
async function list(kind,a,b,d,refresh){
 const month=Number(d.slice(5,7))
 const html=await read('https://deals.airhint.com/cheapest-deals/'+kind+'/'+a+'/'+b+'/'+month,refresh)
 return parseDeals(html,a,b,kind)
}
export async function convert(fare){
 if(fare.currency==='KRW')return fare.amount
 const fx=JSON.parse(await read('https://api.frankfurter.dev/v1/latest?base='+fare.currency+'&symbols=KRW'))
 if(fx.base!==fare.currency||!(fx.rates?.KRW>0))throw Error('exchange')
 return fare.amount*fx.rates.KRW
}
export async function webPrices(room,from,to,start,refresh=false){
 if(!/^[A-Z]{3}$/.test(from)||!/^[A-Z]{3}$/.test(to)||from===to||!room.duration)return {prices:{}}
 const dates=departures(room.members,room.duration)
 if(!dates.includes(start))return {prices:{}}
 const group=dates.filter(d=>d.slice(0,7)===start.slice(0,7)&&d>=start)
 const prices={},sources={},partial={}
 let failed=false
 const safe=async promise=>promise.catch(()=>{failed=true;return []})
 const round=await safe(list('return',from,to,start,refresh))
 const outbound=room.duration>1?await safe(list('one-way',from,to,start,refresh)):[]
 const returns=new Map()
 for(const d of group){
  const end=dateAt(d,room.duration-1)
  const direct=round.find(f=>f.start===d&&f.end===end)
  const first=outbound.find(f=>f.start===d)
  try{
   if(direct){
    prices[d]=Math.round(await convert(direct))
    sources[d]='round'
   }else if(room.duration>1){
    const month=end.slice(0,7)
    if(!returns.has(month))returns.set(month,await safe(list('one-way',to,from,end,refresh)))
    const back=returns.get(month).find(f=>f.start===end)
    if(!first||!back){
     if(first||back)partial[d]={leg:first?'out':'back',price:Math.round(await convert(first||back))}
     continue
    }
    prices[d]=Math.round(await convert(first)+await convert(back))
    sources[d]='pair'
   }
  }catch{failed=true}
 }
 return {prices,sources,partial,failed}
}