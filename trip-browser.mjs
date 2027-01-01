import {airportIds} from './public/planner.mjs'
import {chromium} from 'playwright'

let busy=false
export async function openTripBrowser(trip){
 if(busy)return {message:'이미 트립닷컴 검색을 진행하고 있어요.'}
 busy=true
 let page
 try{
  const browser=await chromium.launch({channel:'chrome',headless:false})
  page=await browser.newPage({locale:'ko-KR',viewport:{width:1360,height:820}})
  page.setDefaultTimeout(9000)
  await searchTrip(page,trip)
  return {message:'트립닷컴 검색 결과를 Chrome에서 열었어요.'}
 }catch{
  return {message:page&&!page.isClosed()?'자동 입력이 중단됐어요. 열린 Chrome에서 검색 조건이나 인증 요청을 확인하세요.':'Chrome 창을 열 수 없거나 검색 도중 창이 닫혔어요.'}
 }finally{busy=false}
}

async function searchTrip(p,{from,to,start,end,adults}){
 const field=id=>p.locator('[data-testid="'+id+'"]:visible').first()
 const city={SEL:'서울',TYO:'도쿄',OSA:'오사카',SPK:'삿포로'}
 await p.goto('https://kr.trip.com/flights/',{waitUntil:'domcontentloaded',timeout:20000})
 await field('search_city_from0').waitFor()
 await field('flightType_RT').click()
 async function airport(key,code){
  const input=field('search_city_'+key+'0')
  await input.fill(code)
  const pattern=city[code]?new RegExp('^'+city[code]+'\\s*·\\s*모든 공항'):new RegExp('^'+code+'\\b')
  const option=field('search_result_box').locator('[role=button]').filter({hasText:pattern}).first()
  await option.click()
  await p.waitForTimeout(350)
 }
 await airport('from',from)
 await airport('to',to)
 async function date(value,key){
  const [year,month,day]=value.split('-').map(Number)
  const label=year+'년 '+month+'월 '+day+'일'
  const cell=p.locator('[role=checkbox][aria-label^="'+label+'"]:visible').first()
  if(!await p.locator('.c-calendar-icon-next-mon:visible').count())await field('search_date_'+key+'0').click()
  const next=p.getByRole('button',{name:'다음 달로 이동'}).first()
  await p.locator('.tipWrapper[role=checkbox]:visible').first().waitFor()
  for(let i=0;i<12&&!await cell.isVisible();i++){
   if(await next.getAttribute('aria-disabled')==='true')break
   await next.click()
   await p.waitForTimeout(260)
  }
  await cell.click()
 }
 await date(start,'depart')
 await date(end,'return')
 await field('passengers_total_num').click()
 for(let n=1;n<adults;n++)await field('AdultCount_plus').click()
 await field('passengers_total_num').click()
 for(const [key,code] of [['from',from],['to',to]]){
  const label=await field('search_city_'+key+'0').evaluate(x=>x.parentElement.innerText)
  if(city[code]?!(label.includes(city[code])&&label.includes('모든 공항')):!label.includes('('+code+')'))throw Error('airport')
 }
 for(const [key,value] of [['depart',start],['return',end]]){
  const [,month,day]=value.split('-').map(Number)
  const shown=await field('search_date_'+key+'0').inputValue()
  if(!shown.startsWith(month+'월 '+day+'일'))throw Error('date')
 }
 if(!(await field('passengers_total_num').innerText()).includes('성인 '+adults+'명'))throw Error('adults')
 await field('search_btn').click()
 await p.waitForURL(url=>url.hostname==='kr.trip.com'&&/showfare|tickets-/i.test(url.pathname),{timeout:18000,waitUntil:'domcontentloaded'})
 await p.getByText(/1\.\s*.+가는편/).first().waitFor({timeout:16000})
}

let browser,closing,launching,looking=0
const searches=new Map()
export function tripFare(trip,refresh=false){
 const key=JSON.stringify(trip)
 const entry=searches.get(key)
 if(entry&&(!refresh||entry.pending))return entry.promise
 const job={pending:true}
 job.promise=searchAll(trip).then(result=>{
  job.pending=false
  if(!result.quotes)searches.delete(key)
  else setTimeout(()=>{if(searches.get(key)===job)searches.delete(key)},600000).unref()
  return result
 })
 searches.set(key,job)
 return job.promise
}

async function searchAll(trip){
 looking++
 clearTimeout(closing)
 try{
  if(!browser?.isConnected()){
   launching??=chromium.launch({channel:'chrome',headless:false,args:['--start-minimized','--window-position=-32000,-32000']}).finally(()=>{launching=null})
   browser=await launching
  }
  const results=await Promise.allSettled(sites(trip).map(site=>lookup(site,trip)))
  const all=results.flatMap(r=>r.value||[]).sort((a,b)=>a.price-b.price)
  const quotes=all.filter((q,i)=>all.findIndex(v=>v.source===q.source)===i)
  return quotes.length?{...quotes[0],quotes,all}:{stop:true}
 }catch{
  return {stop:true}
 }finally{
  if(--looking===0)closing=setTimeout(()=>{const idle=browser;browser=null;idle?.close().catch(()=>{})},20000)
 }
}

async function lookup(site,trip){
 const page=await browser.newPage({locale:'ko-KR',viewport:{width:1360,height:820}})
 try{
  const session=await page.context().newCDPSession(page)
  const {windowId,bounds}=await session.send('Browser.getWindowForTarget')
  if(bounds.windowState!=='minimized')await session.send('Browser.setWindowBounds',{windowId,bounds:{windowState:'minimized'}})
  page.setDefaultTimeout(9000)
  return await compareSite(page,trip,site)
 }finally{
  await page.close().catch(()=>{})
 }
}

async function readFare(page,start){
 const cards=page.locator('[data-testid^="u-flight-card-"]')
 await cards.first().waitFor({timeout:35000})
 await page.waitForTimeout(1800)
 const results=await cards.evaluateAll((nodes,start)=>nodes.flatMap(card=>{
  const stamp=card.querySelector('[data-testid^="flight-time-"]')?.dataset.testid
  const priceText=card.querySelector('[data-testid="u_price_info"]')?.innerText||''
  const price=Number(priceText.match(/([\d,]+)\s*원/)?.[1]?.replaceAll(',',''))
  if(!stamp?.startsWith('flight-time-'+start+' ')||!price||!card.innerText.includes('왕복'))return []
  const time=stamp.split(' ')[1].slice(0,5)
  return /^\d\d:\d\d$/.test(time)?[{price,time}]:[]
 }),start)
 return results
}

function google({from,to,start,end,adults}){
 const field=(n,a)=>[n,a.length,...a]
 const location=c=>[8,1,...field(18,Buffer.from(c))]
 const leg=(a,b,d)=>field(26,[...field(18,Buffer.from(d)),...field(106,location(a)),...field(114,location(b))])
 const data=[8,28,16,2,...leg(from,to,start),...leg(to,from,end),...Array(adults).fill([64,1]).flat(),72,1,112,1,152,1,1]
 return 'https://www.google.com/travel/flights/search?hl=ko&curr=KRW&tfs='+Buffer.from(data).toString('base64url')
}

function sites(trip){
 const {from,to,start,end,adults}=trip
 const compact=d=>d.replaceAll('-','')
 return [
  ['트립닷컴'],
  ['네이버 항공권','https://flight.naver.com/flights/international/'+from+'-'+to+'-'+compact(start)+'/'+to+'-'+from+'-'+compact(end)+'?adult='+adults+'&fareType=Y','[class*="combination_inner__"]'],
  ['카약','https://www.kayak.co.kr/flights/'+from+'-'+to+'/'+start+'/'+end+'/'+adults+'adults?sort=price_a','.nrc6'],
  ['구글 항공편',google(trip),'li:has-text("왕복")']
 ]
}

function parseCard(source,text,{adults,from,to}){
 const origin=airportIds(from).split(','),destination=airportIds(to).split(',')
 let time,amount,back,segment
 if(source==='구글 항공편'){
  const clock=text.match(/(오전|오후)\s*(\d{1,2}):(\d\d)/)
  const route=text.match(/([A-Z]{3})\s*–\s*([A-Z]{3})/)
  if(!clock||!route||!origin.includes(route[1])||!destination.includes(route[2]))return
  time=String(Number(clock[2])%12+(clock[1]==='오후'?12:0)).padStart(2,'0')+':'+clock[3]
  amount=text.match(/₩([\d,]+)\s*왕복/)?.[1]
 }else if(source==='카약'){
  const legs=[...text.matchAll(/(\d\d:\d\d)\s*–\s*\d\d:\d\d(?:\s*\+\d)?\s*([A-Z]{3})/g)]
  if(legs.length!==2||!origin.includes(legs[0][2])||!destination.includes(legs[1][2]))return
  time=legs[0][1]
  back=legs[1][1]
  const hops=[...text.matchAll(/(\d\d:\d\d)\s*–\s*(\d\d:\d\d)\s*([A-Z]{3})[^\n]*\n-\n([A-Z]{3})/g)]
  if(hops.length===2&&destination.includes(hops[0][4])&&origin.includes(hops[1][4]))segment={depart:hops[0][3],arrive:hops[0][4],landing:hops[0][2],returnFrom:hops[1][3],returnTo:hops[1][4],returnLanding:hops[1][2]}
  amount=text.match(adults===1?/^([\d,]+)원\s*$/m:/([\d,]+)원\s*\/1인당/)?.[1]
 }else{
  const legs=[...text.matchAll(/(\d\d:\d\d)\s*([A-Z]{3})/g)]
  if(legs.length!==4||!origin.includes(legs[0][2])||!destination.includes(legs[1][2]))return
  time=legs[0][1]
  back=legs[2][1]
  if(!text.includes('+1')&&destination.includes(legs[2][2])&&origin.includes(legs[3][2]))segment={depart:legs[0][2],arrive:legs[1][2],landing:legs[1][1],returnFrom:legs[2][2],returnTo:legs[3][2],returnLanding:legs[3][1]}
  amount=text.match(/성인\/모든 결제수단\s*왕복\s*([\d,]+)\s*원/)?.[1]
 }
 const price=Math.round(Number(amount?.replaceAll(',',''))/(source==='구글 항공편'?adults:1))
 if(price>0)return {price,time,back,...segment}
}

async function compareSite(page,trip,[source,url,selector]){
 if(!url){
  await searchTrip(page,trip)
  const result=await readFare(page,trip.start)
  return result.map(r=>({source,...r}))
 }
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:25000})
 const cards=page.locator(selector)
 if(source==='구글 항공편')await page.waitForTimeout(15500)
 else await cards.first().waitFor({state:'attached',timeout:25000})
 await page.waitForTimeout(source==='카약'?12000:3500)
 const body=await page.locator('body').innerText()
 const {start,end,adults}=trip
 const dates=[start,end].map(d=>Number(d.slice(5,7))+'월 '+Number(d.slice(8))+'일')
 if(source==='네이버 항공권'){
  if(!body.includes('성인 '+adults+'명')||![start,end].every(d=>body.includes(d.slice(5).replace('-','.'))))return
 }else if(source==='카약'){
  if(!body.includes('왕복')||!body.includes('\n'+adults+'\n')||!dates.every(d=>body.includes(d+' ')))return
 }else{
  const inputs=await page.locator('input').evaluateAll(nodes=>nodes.map(n=>n.value))
  if(!body.includes('왕복\n'+adults+'\n')||!dates.every(d=>inputs.some(v=>v.startsWith(d))))return
 }
 return (await cards.allInnerTexts()).map(t=>parseCard(source,t,trip)).filter(Boolean).map(r=>({source,...r,url}))
}

