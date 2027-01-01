import {homePage,guide} from './guide.mjs'
import {publicDeals} from './public-deals.mjs'
import {transit} from './transit.mjs'
import {hotels} from './hotels.mjs'
import {rankedSchedules} from './airlines.mjs'
import {webPrices} from './web-fares.mjs'
import {routing,validFlight} from './routing.mjs'
import {flightGroups,graphDates,flightToday,flightMembers,fixedCountry,departures,maxDuration,flexible,planningMembers,sharedRanges,dateAt} from './public/planner.mjs'
import {koreanNames,translatePublicPlaces,translating} from './korean.mjs'
import {nationalPage,placeScores,regionalStops,regions,collect,catName,attractionsFor} from './regions.mjs'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
const db=new DatabaseSync(process.env.DB_PATH||'rooms.sqlite')
db.exec('CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, version INTEGER, payload TEXT)')
const seed=[...JSON.parse(readFileSync('snapshot.json')),...JSON.parse(readFileSync('national-jp.json'))]
const validDate=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d)
const regionNames=new Intl.DisplayNames(['ko'],{type:'region'})
const codes='AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ')
const countries=Object.fromEntries(codes.map(code=>[code,regionNames.of(code)]).sort((a,b)=>a[1].localeCompare(b[1],'ko')))
const attractions=JSON.parse(readFileSync('attractions.json'))
const validText=(s,length)=>typeof s==='string'&&s.trim()&&s.length<=length
const known=name=>validText(name,180)
function validMember(m){
 const validRange=r=>validDate(r?.start)&&validDate(r.end)&&r.start<=r.end
 const ranges=m.extraRanges??[]
 const dates=Array.isArray(ranges)&&(!m.start&&!m.end&&!ranges.length||validRange(m)&&ranges.every(validRange))
 const extras=m.extras??[]
 return (!m.origin||typeof m.origin==='string'&&/^[A-Z]{3}$/.test(m.origin))&&validText(m.name,15)&&dates&&(known(m.place)||m.place===''&&!extras.length)
  &&Array.isArray(extras)&&extras.every(p=>known(p.place)&&validText(p.city,50)&&validText(p.category,30))
  &&new Set([m.place,...extras.map(p=>p.place)]).size===extras.length+1
  &&(m.day===''||validDate(m.day))&&(m.tag===''||m.tag==='시장'||seed.some(x=>x.cat===m.tag)||attractions.some(x=>x.cat===m.tag))
}
let data=seed
let source='저장한 API 자료'
async function refresh(){
 for(const key of new Set(seed.map(x=>x.key))){
  const ranks=new Map()
  let week
  for(let offset=0;;offset+=100){
   const page=await nationalPage(key,offset)
   if(!page.week||week&&week!==page.week||!page.items.length)throw Error('불완전한 순위 응답')
   week=page.week
   for(const item of page.items)ranks.set(item.id,item)
   if(offset+page.items.length>=page.total)break
  }
  data=data.map(row=>{
   if(row.key!==key||row.week>week)return row
   const match=ranks.get(row.id)
   return {...row,week,rank:match?.rank??null,jp:match?.name||row.jp}
  })
 }
 source='GenRank API · 저장 자료 포함'
}
if(process.env.GENRANK_API_KEY&&process.env.REFRESH_NATIONAL==='1'){
 const update=()=>refresh().catch(()=>console.warn('전국 순위 갱신 중단 · 저장 자료 사용'))
 update()
 setInterval(update,86400000).unref()
}
const files={'/sources.mjs':'text/javascript','/style.css':'text/css','/app.js':'text/javascript','/planner.mjs':'text/javascript','/kansai.svg':'image/svg+xml'}
const airportPoints=JSON.parse(readFileSync('airport-points.json'))
const travelPoints=new Map()
const server=createServer(async(req,res)=>{
 function reply(code,obj,type='application/json'){
  res.writeHead(code,{'content-type':type+'; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'})
  res.end(type==='application/json'?JSON.stringify(obj):obj)
 }
 try{
  const {pathname:path,searchParams:params}=new URL(req.url,'http://localhost')
  if(path==='/'){
   if(params.has('room'))res.setHeader('X-Robots-Tag','noindex, nofollow')
   return reply(200,homePage(params.has('room')),'text/html')
  }
  if(path==='/share.png'){
   const image=readFileSync('public/share.png')
   res.writeHead(200,{'content-type':'image/png'})
   return res.end(image)
  }
  if(path==='/japan'||path.startsWith('/japan/')||path.startsWith('/place/')||path==='/sitemap.xml'){
   const html=guide(path,[...data,...attractions.filter(r=>r.country==='JP')])
   return html?reply(200,html,path==='/sitemap.xml'?'application/xml':'text/html'):reply(404,{})
  }
  if(path==='/robots.txt')return reply(200,'User-agent: *\nAllow: /\n'+(process.env.PUBLIC_ORIGIN?'Sitemap: '+new URL(process.env.PUBLIC_ORIGIN).origin+'/sitemap.xml\n':''),'text/plain')
  if(/^\/(rooms|travel|trip-search)(\/|$)/.test(path)||params.has('room'))res.setHeader('X-Robots-Tag','noindex, nofollow')
  const trip=path.match(/^\/trip-search\/([0-9a-f-]{36})$/)
  if(trip){
   const host=req.headers.host
   if(req.method!=='POST'||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||
    !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return reply(403,{})
   const stored=db.prepare('SELECT payload FROM rooms WHERE id=?').get(trip[1])
   if(!stored)return reply(404,{})
   const room=JSON.parse(stored.payload)
   const from=params.get('from'),to=params.get('to'),start=params.get('start')
   const groups=flightGroups(room.members,room.flight?.fallback||room.flight?.from)
   const adults=groups.find(g=>g.from===from)?.adults||0
   if(params.get('mode')==='graph'){
    const duration=Number(params.get('duration'))
    const starts=[...new Set(params.getAll('start'))]
    if(![from,to].every(c=>/^[A-Z]{3}$/.test(c))||from===to||!adults||adults!==Number(params.get('adults'))||!Number.isInteger(duration)||duration<2||duration>365||!starts.length||starts.length>16||starts.some(d=>!validDate(d)||!graphDates(room.members,d.slice(0,7),duration).includes(d)))return reply(400,{})
    const {tripFare}=await import('./trip-browser.mjs')
    res.writeHead(200,{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'no-store'})
    await Promise.all(starts.map(async start=>{
     const {all,...result}=await tripFare({from,to,start,end:dateAt(start,duration-1),adults},params.get("refresh")==="1")
     if(!res.destroyed)res.write(JSON.stringify({start,result})+'\n')
    }))
    return res.end()
   }
   if(![from,to].every(c=>/^[A-Z]{3}$/.test(c))||from===to||!adults||!validDate(start)||!departures(flightMembers(room),room.duration).includes(start))return reply(400,{})
   if(adults!==Number(params.get('adults'))||room.duration!==Number(params.get('duration')))return reply(200,{message:'인원이나 여행 기간이 변경됐어요. 새로고침 후 다시 검색하세요.'})
   if(params.get('mode')==='saved'){
    const {tripFare}=await import('./trip-browser.mjs')
    const search=d=>tripFare({from,to,start:d,end:dateAt(d,room.duration-1),adults},params.get('refresh')==='1')
    if(params.has('warm')){
     const days=departures(flightMembers(room),room.duration).filter(d=>d>=flightToday())
     async function worker(){
      while(days.length)await search(days.shift())
     }
     for(let i=0;i<Math.max(1,Math.floor(5/groups.length));i++)worker().catch(()=>{})
     return reply(200,{started:true})
    }
    return reply(200,await search(start))
   }
   const {openTripBrowser}=await import('./trip-browser.mjs')
   return reply(200,await openTripBrowser({from,to,start,end:dateAt(start,room.duration-1),adults}))
  }
  if(path==='/place-scores'||path==='/cities'||path==='/regional'||path==='/discover'){
   const country=params.get('country')
   if(!Object.hasOwn(countries,country))return reply(400,{})
   try{
    if(path==='/place-scores')return reply(200,await placeScores(country,params.get('city'),params.get('cat'),Number(params.get('index'))))
    if(params.get('cat')==='관광명소'){
     const rows=[...data,...attractions].filter(r=>(r.country||'JP')===country&&r.city===params.get('city')&&r.cat==='관광명소')
     return reply(200,await attractionsFor(rows))
    }
    if(path==='/cities')return reply(200,(await regions(country)).map(r=>({...r,types:r.keys.map(catName)})))
    const job=await collect(country,params.get('city'))
    const all=path==='/discover'
    const rows=all?job.items:job.items.filter(r=>r.types.includes(params.get('cat')))
    const names=rows.map(r=>r.name)
    if(country==='JP')translatePublicPlaces(names)
    const ko=country==='JP'?await koreanNames(names):{}
    const items=rows.map(r=>({...r,ko:ko[r.name]||r.name,translating:country==='JP'&&translating(r.name)}))
    return reply(200,all?{done:job.done,total:job.total,failed:job.failed,running:job.running,items}:items)
   }catch{return reply(503,{})}
  }
  if(Object.hasOwn(files,path))return reply(200,readFileSync('public'+path),files[path])
  if(path==='/airports.json')return reply(200,JSON.parse(readFileSync('public/airports.json')))
  if(path==='/places')return reply(200,{data,source,countries,attractions})
  const travel=path.match(/^\/travel\/([0-9a-f-]{36})$/)
  if(travel&&req.method==='GET'){
   const row=db.prepare('SELECT payload FROM rooms WHERE id=?').get(travel[1])
   if(!row)return reply(404,{})
   const room=JSON.parse(row.payload)
   const refresh=params.get('refresh')==='1'
   if(params.get('provider')==='public'){
    const dates=departures(flightMembers(room),room.duration)
    const from=params.get('from'),to=params.get('to')
    if(![from,to].every(x=>/^[A-Z]{3}$/.test(x))||!dates.length)return reply(400,{})
    return reply(200,await publicDeals(from,to,dates,room.duration,refresh))
   }
   if(params.get('provider')==='graph'){
    const duration=Number(params.get('duration')),month=params.get('month')
    if(!validDate(month+'-01')||!Number.isInteger(duration)||duration<2||duration>365)return reply(400,{})
    const dates=graphDates(room.members,month,duration)
    if(!dates.length)return reply(200,{prices:{}})
    const from=params.get('from'),to=params.get('to')
    if(![from,to].every(x=>/^[A-Z]{3}$/.test(x))||from===to)return reply(400,{})
    const {deals,failed}=await publicDeals(from,to,dates,duration,refresh)
    const prices={},sources={},departuresByDate={}
    for(const d of deals)if(!prices[d.start]){prices[d.start]=d.price;sources[d.start]=d.source;departuresByDate[d.start]=d.out?.slice(0,5)}
    return reply(200,{prices,sources,departuresByDate,failed})
   }
   room.members=['schedule','web'].includes(params.get('provider'))?flightMembers(room):planningMembers(room)
   const meals=params.get('provider')==='meals'
   if(meals||params.get('provider')==='recommend'){
    const count=Math.min(room.duration||1,Number(params.get('days'))||1)
    const norm=n=>n.split(' › ').at(-1).normalize('NFKC').toLowerCase().replace(/[\s・ー.()-]/g,'')
    const catalog=[...data,...attractions].filter(p=>(p.country||'JP')===room.country&&room.cities.includes(p.city))
    const used=new Set(room.members.flatMap(m=>[m,...m.extras||[]]).filter(w=>w.place).map(w=>norm(w.place)))
    for(const p of catalog)if(used.has(norm(p.name))||used.has(norm(p.jp||p.name))){
     used.add(norm(p.name));used.add(norm(p.jp||p.name))
    }
    const visits=meals?JSON.parse(params.get('visits')||'[]'):[]
    const pools=await Promise.all(room.cities.map(async city=>{
     if(meals){
      const names=visits.filter(v=>v.city===city).map(v=>v.name.split(' › ').at(-1))
      if(!names.length)return []
      const rows=await regionalStops(room.country,city,names).catch(()=>[])
      const areas=new Map()
      const known=new Map(rows.map(q=>[q.jp,q.area]))
      for(const p of rows){
       if(p.cat!=='음식점'||used.has(norm(p.name)))continue
       const near=names.filter(n=>p.area!==city&&[p.area,...p.aliases].some(a=>a.length>=2&&n.includes(a))||p.area!==city&&known.get(n)===p.area)
       if(!near.length)continue
       if(!areas.has(p.area))areas.set(p.area,[])
       const group=areas.get(p.area)
       if(group.length<3)group.push({...p,near})
      }
      const list=[...areas.values()].flat()
      return list.length?list:rows.filter(p=>p.cat==='음식점'&&p.area===city).slice(0,5)
     }
     const ranked=catalog.filter(p=>p.city===city&&p.rank&&p.id&&!['캠핑','숙소'].includes(p.cat))
     const extra=await regionalStops(room.country,city).catch(()=>[])
     return [...ranked.sort((a,b)=>a.rank-b.rank),...extra]
    }))
    const candidates=[]
    const limit=meals?24:Math.min(3*count+2,60)
    while(candidates.length<limit&&pools.some(rows=>rows.length)){
     for(const rows of pools){
      const p=rows.shift()
      if(!p||!p.id||used.has(norm(p.name))||used.has(norm(p.jp||p.name)))continue
      used.add(norm(p.name));used.add(norm(p.jp||p.name))
      candidates.push(p)
      if(candidates.length===limit)break
     }
    }
    if(!candidates.length)return reply(200,{candidates:[]})
    const members=room.members.map((m,i)=>({...m,place:'',extras:i?[]:candidates.map(p=>({place:p.name,city:p.city}))}))
    const result=await routing({...room,members},candidates).catch(()=>({points:[],legs:[]}))
    const points=travelPoints.get(travel[1])||new Map()
    for(const p of result.points)points.set(p.point.join(','),p.point)
    travelPoints.set(travel[1],points)
    const names=await koreanNames(candidates.filter(p=>p.name.includes(' › ')).map(p=>p.name)).catch(()=>({}))
    return reply(200,{candidates,...result,names})
   }
   if(params.get('provider')==='transit'){
    const date=params.get('date'),at=Number(params.get('at'))
    if(room.country!=='JP'||!Number.isInteger(at)||at<0||at>=1440||date&&!validDate(date))return reply(400,{})
    const points=travelPoints.get(travel[1])
    const find=k=>airportPoints[params.get(k)]|| (Array.isArray(room.hotel?.point)&&room.hotel.point.join(',')===params.get(k)?room.hotel.point:points?.get(params.get(k)))
    return reply(200,await transit(find('a'),find('b'),date,at))
   }
   if(params.get('provider')==='schedule')return reply(200,await rankedSchedules(room,params.get('from'),params.get('to'),refresh))
   if(params.has('start')){
    const start=params.get('start')
    if(!validDate(start))return reply(400,{})
    if(params.get('provider')==='hotels'){
     const city=params.get('city')
     if(!room.cities.includes(city)||!room.members.length||!(room.duration>1)||!departures(planningMembers(room),room.duration).includes(start))return reply(400,{})
     try{return reply(200,await hotels(room.country,city,start,dateAt(start,room.duration-1),room.members.length,params.get('hotelId')))}
     catch{return reply(503,{})}
    }
    if(params.get('provider')==='web')return reply(200,await webPrices(room,params.get('from'),params.get('to'),start,refresh))
    return reply(404,{})
   }
   const result=await routing(room,[...data,...attractions])
   if(room.country==='JP'){
    const points=new Map(result.points.map(p=>[p.point.join(','),p.point]))
    if(travelPoints.size>=200)travelPoints.delete(travelPoints.keys().next().value)
    travelPoints.set(travel[1],points)
   }
   return reply(200,result)
  }
  const match=path.match(/^\/rooms(?:\/([0-9a-f-]{36}))?$/)
  if(!match)return reply(404,{})
  const id=match[1]
  if(req.method==='GET'){
   const room=db.prepare('SELECT * FROM rooms WHERE id=?').get(id||'')
   if(!room)return reply(404,{})
   const saved=JSON.parse(room.payload)
   const country=saved.country||'JP'
   const names=[...saved.members.flatMap(m=>[m.place,...(m.extras||[]).map(w=>w.place)]),...saved.plan.flatMap(d=>d.stops)]
   const korean=country==='JP'?await koreanNames(names.filter(n=>n.includes(' › '))):{}
   return reply(200,{korean,version:room.version,country,cities:country==='JP'?['오사카','교토']:[],...saved})
  }
  if(req.method!=='POST'||req.headers['content-type']!=='application/json')return reply(405,{})
  let body=''
  req.setEncoding('utf8')
  for await(const buf of req){body+=buf;if(body.length>50000)return reply(413,{})}
  const {version,title,members,plan,demo,country:requestedCountry,duration=null,tripStart=null,flight=null,cities=[],stays={},hotel=null}=JSON.parse(body)
  const previous=id&&db.prepare('SELECT payload FROM rooms WHERE id=?').get(id)
  if(id&&!previous)return reply(404,{})
  const country=fixedCountry?(previous?JSON.parse(previous.payload).country||fixedCountry:fixedCountry):requestedCountry
  if(requestedCountry&&requestedCountry!==country)return reply(400,{})
  if(!stays||typeof stays!=='object'||Array.isArray(stays)||Object.values(stays).some(n=>!Number.isInteger(n)||n<1||n>1440))return reply(400,{})
  if(!Array.isArray(cities)||cities.some(c=>!validText(c,50))||new Set(cities).size!==cities.length)return reply(400,{})
  if(!Array.isArray(members)||members.some(m=>m.city!==undefined&&!validText(m.city,50)||m.category!==undefined&&!validText(m.category,30)))return reply(400,{})
  if(typeof country!=='string'||!Object.hasOwn(countries,country))return reply(400,{})
  if(typeof title!=='string'||!title.trim()||title.length>40||!Array.isArray(members)||members.length>12||!Array.isArray(plan))return reply(400,{})
  if(new Set(members.map(m=>m.name)).size!==members.length||!members.every(validMember)||!plan.every(d=>validDate(d.date)&&Array.isArray(d.stops)&&d.stops.length<=3&&d.stops.every(known))||(demo&&!members.length))return reply(400,{})
  if(duration!==null&&(!Number.isSafeInteger(duration)||duration<1))return reply(400,{})
  const days=duration&&(members.every(flexible)||duration<=maxDuration(members))?duration:null
  if(tripStart!==null&&!validDate(tripStart))return reply(400,{})
  const fixed=tripStart&&days&&days<=1+(Date.parse('9999-12-31')-Date.parse(tripStart))/86400000&&
   (members.every(flexible)||sharedRanges(members).some(r=>r.start<=tripStart&&r.end>=dateAt(tripStart,days-1)))?tripStart:null
  let fares=days&&validFlight(flight,days)&&flight.country===country?{...flight,cities:JSON.stringify(cities)}:null
  if(fares){
   const fallback=fares.fallback||fares.from
   const groups=flightGroups(members,fallback)
   const signature=groups.map(g=>g.from+g.adults).join(',')
   if(groups.some(g=>g.from===fares.to)||!/^[A-Z]{3}$/.test(fallback))fares=null
   else{
    if((fares.groupKey||fares.from+(fares.adults??1))!==signature||fares.groups&&fares.chosen!==fixed){
     fares={from:groups[0]?.from||fallback,to:fares.to,duration:days,country,cities:JSON.stringify(cities),bands:fares.bands,adults:members.length,prices:{}}
    }
    fares.fallback=fallback
    fares.groupKey=signature
    if(fares.groups&&(!Array.isArray(fares.groups)||fares.groups.length!==groups.length||!fares.groups.every((p,i)=>p?.from===groups[i].from&&p.adults===groups[i].adults&&[p.land,p.returnLeave].every(t=>Number.isInteger(t)&&t>=0&&t<1440))))return reply(400,{})
   }
  }
  if(fares&&(fares.adults??1)!==members.length){
   const {from,to,duration,country,cities,bands}=fares
   fares={from,to,duration,country,cities,bands,adults:members.length,prices:{}}
  }
  const lodging=hotel&&hotel.country===country&&cities.includes(hotel.city)&&hotel.adults===members.length&&days>1&&validDate(hotel.start)&&hotel.end===dateAt(hotel.start,days-1)&&validText(hotel.name,250)&&Number.isSafeInteger(hotel.total)&&hotel.total>0&&departures(planningMembers({members,duration:days,tripStart:fixed}),days).includes(hotel.start)&&(!fares?.chosen||fares.chosen===hotel.start)?hotel:null
  const payload=JSON.stringify({hotel:lodging,country,cities,title,members,plan,demo:!!demo,duration:days,tripStart:fixed,flight:fares,stays})
  if(!id){
   const code=randomUUID()
   db.prepare('INSERT INTO rooms VALUES(?,1,?)').run(code,payload)
   return reply(201,{id:code,version:1})
  }
  const result=db.prepare('UPDATE rooms SET version=version+1,payload=? WHERE id=? AND version=?').run(payload,id,version)
  return result.changes?reply(200,{version:version+1,duration:days,tripStart:fixed,flight:fares,hotel:lodging}):reply(409,{})
 }catch{reply(400,{})}
})
server.listen(Number(process.env.PORT||3581),process.env.HOST||'127.0.0.1',()=>console.log('http://'+server.address().address+':'+server.address().port))

