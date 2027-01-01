import {koreanNames} from './korean.mjs'
import {recommendedHotels,hotelRanks} from './regions.mjs'

const aliases={
 '東横イン':['토요코인','도요코인','toyokoinn'],'ドーミーイン':['도미인','도미 인','dormyinn'],'スーパーホテル':['슈퍼호텔','superhotel'],'アパホテル':['아파호텔','apahotel'],'ルートイン':['루트인','routeinn'],'コンフォートホテル':['컴포트호텔','comfort hotel'],'三井ガーデンホテルズ':['미쓰이가든호텔','미츠이가든호텔','mitsui garden hotel','三井ガーデンホテル'],'ダイワロイネットホテルズ':['다이와로이넷호텔','daiwa roynet','ダイワロイネットホテル'],'リッチモンドホテルズ':['리치몬드호텔','richmondhotel','リッチモンドホテル'],'ヒルトン':['힐튼','hilton'],'マリオット':['메리어트','marriott'],'フォーシーズンズ':['포시즌스','fourseasons'],'帝国ホテル':['제국호텔','임페리얼호텔도쿄'],'ホテルウィングインターナショナル':['호텔윙인터내셔널']
}
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
function rankFor(name,ranks){
 const key=norm(name)
 const exact=ranks.find(r=>norm(r.name)===key)
 if(exact)return {rank:exact.rank,brand:false}
 const chain=ranks.find(r=>[...(aliases[r.name]||[]),r.name].some(n=>(n!==r.name||norm(n).length>=4)&&key.startsWith(norm(n))))
 return chain?{rank:chain.rank,brand:true}:{}
}

const cache=new Map()
export async function hotels(country,city,start,end,adults,hotelId){
 const key=JSON.stringify([country,city,start,end,adults,hotelId||''])
 for(const [k,v] of cache)if(v.until<Date.now())cache.delete(k)
 if(cache.has(key))return cache.get(key).data
 if(hotelId){
  const overview=cache.get(JSON.stringify([country,city,start,end,adults,'']))
  const item=overview&&(await overview.data).items.find(h=>h.genrankId===hotelId)
  if(item)return {items:[item],candidates:1}
 }
 const data=search(country,city,start,end,adults,hotelId).catch(e=>{cache.delete(key);throw e})
 cache.set(key,{until:Date.now()+900000,data})
 return data
}

export function matchHotel(candidates,card,city){
 const match=candidates.get(norm(card.name))
 if(!match||!card.address.includes(city)||!card.point)return null
 return match
}

async function search(country,city,start,end,adults,hotelId){
 const rec=await recommendedHotels(country,city)
 if(!rec.items.length)return {items:[],candidates:0}
 const requested=hotelId?rec.items.filter(h=>h.id===hotelId):rec.items
 if(!requested.length)throw Error('Unknown GenRank hotel')
 const candidates=new Map(requested.map(h=>[norm(h.name),h]))
 const areas=rec.areas.filter(a=>a.label!==rec.city).sort((a,b)=>b.count-a.count)
 const top=rec.items.filter(h=>h.area===city&&h.name.length>5).slice(0,3)
 const queries=hotelId?[requested[0].name,areas.find(a=>a.name===requested[0].area)?.label||rec.city]:[...new Set([...top.map(h=>h.name),rec.city,...areas.slice(0,4).map(a=>a.label+', '+rec.city)])]
 const {chromium}=await import('playwright')
 const browser=await chromium.launch({channel:'chrome',headless:false,args:['--start-minimized','--window-position=-32000,-32000']})
 const matches=new Map()
 let completed=0
 try{
  const context=await browser.newContext({locale:'ja-JP',viewport:{width:1360,height:820}})
  const ko=await browser.newContext({locale:'ko-KR',viewport:{width:1360,height:820}})
  async function worker(){
   const localized=await ko.newPage()
   const page=await context.newPage()
   while(queries.length){
    const query=queries.shift()
    const cards=await booking(page,country,query,start,end,adults).catch(()=>null)
    if(!cards)continue
    completed++
    const found=cards.filter(card=>matchHotel(candidates,card,rec.city))
    if(!found.length)continue
    const korean=await booking(localized,country,query,start,end,adults,'ko').catch(()=>[])
    for(const card of found){
     const candidate=matchHotel(candidates,card,rec.city)
     const translated=korean.find(h=>h.link===card.link)
     if(translated){
      card.localized=translated.name
      card.unit=translated.unit
      card.total=translated.total
     }
     const prev=matches.get(candidate.id)
     if(!prev||prev.total>card.total)matches.set(candidate.id,{...card,genrankId:candidate.id,week:candidate.week,area:candidate.area})
    }
   }
  }
  await Promise.all(Array.from({length:Math.min(3,queries.length)},worker))
 }finally{await browser.close()}
 if(!completed)throw Error('Booking.com unavailable')
 const rows=[...matches.values()]
 const [ranks,labels]=await Promise.all([hotelRanks(country).catch(()=>[]),koreanNames(requested.map(h=>h.name)).catch(()=>({}))])
 const items=rows.map(h=>({...h,original:h.name,name:h.localized||labels[h.name]||h.name,...rankFor(h.name,ranks)}))
 const recommendations=hotelId?undefined:requested.map(({id,name,area})=>({id,name,area,ko:labels[name]}))
 return {items,candidates:candidates.size,recommendations}
}

async function booking(page,country,query,start,end,adults,lang='ja'){
 const params=new URLSearchParams({ss:query,lang,checkin:start,checkout:end,group_adults:adults,no_rooms:1,group_children:0,selected_currency:'KRW'})
 await page.goto('https://www.booking.com/searchresults.'+lang+'.html?'+params,{waitUntil:'domcontentloaded',timeout:22000})
 const cards=page.locator('[data-testid="property-card"]')
 await cards.first().waitFor({timeout:12000})
 await page.waitForFunction(()=>Array.from(document.scripts).some(el=>el.type==='application/json'&&el.textContent.includes('"latitude":')&&el.textContent.includes('"pageName":')),null,{timeout:6500,polling:250})
 const nights=(Date.parse(end)-Date.parse(start))/86400000
 return cards.evaluateAll(bookingCards,{country:country.toLowerCase(),nights,adults,start,end})
}

export function bookingCards(cards,{country,nights,adults,start,end}){
  const points=new Map()
  function visit(obj){
   if(!obj||typeof obj!=='object')return
   const loc=obj.location
   if(obj.pageName&&loc?.countryCode===country&&Number.isFinite(loc.longitude)&&Number.isFinite(loc.latitude))points.set(obj.pageName,[loc.longitude,loc.latitude])
   for(const v of Object.values(obj))visit(v)
  }
  for(const el of document.querySelectorAll('script[type="application/json"]')){
   if(!el.textContent.includes('latitude'))continue
   try{visit(JSON.parse(el.textContent))}catch{}
  }
  return cards.flatMap(card=>{
   const node=k=>card.querySelector('[data-testid="'+k+'"]')
   const text=k=>node(k)?.innerText.trim()||''
   const href=node('title-link')?.href
   if(!href)return []
   const url=new URL(href)
   if(url.origin!=='https://www.booking.com'||!url.pathname.startsWith('/hotel/'+country+'/')||url.searchParams.get('checkin')!==start||url.searchParams.get('checkout')!==end)return []
   const count=text('price-for-x-nights').replace(/\s/g,'')
   if(count!=='大人'+adults+'名、'+nights+'泊'&&count!==nights+'박,성인'+adults+'명')return []
   const amount=text('price-and-discounted-price').match(/^(?:KRW|₩)\s*([\d,]+)$/)
   const total=Number(amount?.[1].replaceAll(',',''))
   const name=text('title'),address=text('address-link')
   const unit=text('recommended-units').split('\n').filter(t=>t&&!t.includes('グループにおすすめ')&&!t.includes('그룹에 추천')).join(' · ')
   if(!name||!unit||!Number.isSafeInteger(total)||total<=0)return []
   const point=points.get(url.pathname.split('/').pop().split('.')[0])
   const link=new URL(url.origin+url.pathname.replace('.ja.html','.ko.html'))
   link.search=new URLSearchParams({checkin:start,checkout:end,group_adults:adults,group_children:0,no_rooms:1,selected_currency:'KRW'})
   return [{name,total,point,unit,address,link:link.href,source:'Booking.com'}]
  })
}
