import {categoryKey,rankUrl} from './sources.mjs'
import {flightGroups,groupChoice,groupWindow,flightMembers,flightToday,inFlightBand,airportAreas,fixedCountry,catalog,candidates,planningMembers,sharedRanges,flexible,available,fulfilled,schedule,sample,periods,commonDays,maxDuration,tripRoute,departures,dateAt} from './planner.mjs'
const $=s=>document.querySelector(s)
const app=$('#app'), modal=$('#modal')
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const id=new URLSearchParams(location.search).get('room')
let room,places,data,source,timer,countries
const find=n=>places.find(p=>p.name===n)
const local=['localhost','127.0.0.1'].includes(location.hostname)
const short=d=>d.slice(5).replace('-','.')
const palette=['#087c73','#ce501c','#525cc0','#ad3572','#967007','#347331','#007ca9','#8444a6','#aa3737','#43556c','#618b00','#99614a']
function assignColors(members){
 const free=new Set(palette.keys())
 const pending=members.filter(m=>!free.delete(m.color))
 for(const [i,color] of [...free].entries()){
  if(i>=pending.length)break
  pending[i].color=color
 }
}
const dot=m=>`<span class="colorDot" aria-hidden="true" style="background:${palette[m.color]}"></span>`
function notify(msg){
 $('#notice').textContent=msg
 clearTimeout(timer);timer=setTimeout(()=>$('#notice').textContent='',3300)
}
async function api(url,obj){
 const res=await fetch(url,obj?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(obj)}:{})
 if(!res.ok)throw Object.assign(Error(res.status===409?'일정이 바뀌었어요. 최신 내용을 확인한 뒤 다시 시도해 주세요.':'방 정보를 확인할 수 없습니다.'),{status:res.status})
 const result=await res.json()
 if(Array.isArray(result.members))assignColors(result.members)
 return result
}
function openForm(title,html,submit,callback){
 modal.innerHTML=`<form><div class="line"><h2>${title}</h2><button type="button" id="close" aria-label="닫기">×</button></div>${html}${submit?'<button class="primary wide">'+submit+'</button>':''}<small id="error"></small></form>`
 $('#close').onclick=()=>modal.close()
 modal.querySelector('form').onsubmit=async e=>{
  e.preventDefault()
  if(!callback)return
  e.submitter.disabled=true
  try{await callback(Object.fromEntries(new FormData(e.target)));modal.close()}
  catch(err){$('#error').textContent=err.message}
  finally{e.submitter.disabled=false}
 }
 modal.showModal()
}
async function create(obj){
 const result=await api('/rooms',obj)
 if(obj.members.length)localStorage.setItem(identityKey(result.id),obj.members[0].name)
 location.href='/?room='+result.id
}
async function save(changes,base=room){
 const next={...base,...changes}
 assignColors(next.members)
 const {korean,...payload}=next
 const {version,duration,flight,tripStart,hotel}=await api('/rooms/'+id,payload)
 room={...next,version,duration,flight,tripStart,hotel};if(view!=='hotels'&&!changes.flight)render();else updateSteps()
}
function rememberVisit(){
 localStorage.setItem('visited:'+id,String(Date.now()))
}
async function recentRooms(){
 const ids=Object.keys(localStorage).filter(k=>/^traveler:[0-9a-f-]{36}$/.test(k)).map(k=>k.slice(identityKey('').length))
 const visited=code=>Number(localStorage.getItem('visited:'+code))
 ids.sort((a,b)=>visited(b)-visited(a))
 const airports=ids.length?api('/airports.json').then(rows=>new Map(rows.map(([code,city])=>[code,city]))).catch(()=>new Map()):null
 const links=await Promise.all(ids.map(async code=>{
  try{
   const r=await api('/rooms/'+code)
   const start=r.tripStart||r.flight?.chosen||r.hotel?.start
   const period=start&&r.duration?short(start)+(r.duration>1?' – '+short(dateAt(start,r.duration-1)):''):r.duration?durationLabel(r.duration):'날짜 미정'
   const cities=await airports
   const city=key=>airportAreas[key]?.[0]||cities.get(key)||key
   const from=r.flight?.groups?.map(g=>city(g.from)||g.from).join('·')||city(r.flight?.from)||'출발지 미정'
   const to=city(r.flight?.to)||r.cities?.[0]||'도착지 미정'
   const names=r.members.map(m=>m.name)
   return `<a class="ticket" href="?room=${code}">
    <div><b>${esc(r.title)}</b><small>${r.demo?'체험용 · ':''}${esc(period)} · ${names.length}명</small></div>
    <div class="route"><span>${esc(from)}</span><i></i><span>${esc(to)}</span></div>
    <div class="question">${esc(names.slice(0,3).join(' · '))}${names.length>3?' 외 '+(names.length-3)+'명':''}</div>
   </a>`
  }catch{return ''}
 }))
 const section=$('#recentRooms')
 section.querySelector('div').innerHTML=links.join('')
 section.hidden=!links.some(Boolean)
}
function sourceLink(key,week,locale='ja-jp',label='출처 GenRank.com'){
 return `<a class="rankLink" href="${rankUrl(key,locale)}" target="_blank" rel="noopener noreferrer">${esc(label)}${week?' · '+esc(week)+' 기준':''} ↗</a>`
}
function placeSource(p,cat){
 if(p.regional){
  const key=categoryKey({cat:cat==='전체'?p.regional.cat:cat})
  return sourceLink(key,p.regional.week)
 }
 const rows=p.rows.filter(r=>cat==='전체'||r.cat===cat)
 const official=rows.find(r=>r.official)
 if(official)return `<a class="rankLink" href="${esc(official.official)}" target="_blank" rel="noopener noreferrer">공식 매장 안내 ↗</a>`
 const sources=[...new Map(rows.map(r=>[categoryKey(r),r])).values()]
 return sources.map(r=>sourceLink(categoryKey(r),r.week,'ja-jp',sources.length>1?'GenRank · '+r.cat:'출처 GenRank.com')).join(' ')
}
function trialRoom(){
 const start=dateAt(flightToday(),45)
 const members=sample(places).members.map((m,i)=>({...m,start:dateAt(start,i-2),end:dateAt(start,4+i),day:'',origin:i===2?'CJU':'SEL'}))
 return {title:'우리의 간사이 여행',country:'JP',cities:['오사카','교토'],demo:true,members,duration:3,tripStart:start,plan:[]}
}
function home(){
 $('#new').disabled=$('#try').disabled=false
 window.addEventListener('pageshow',e=>{if(e.persisted)recentRooms()})
 recentRooms()
 $('#try').onclick=()=>create(trialRoom()).catch(e=>notify(e.message))
 $('#new').onclick=()=>{
  openForm(fixedCountry?'일본 여행 만들기':'새 여행 만들기',`${fixedCountry?'':countryField}
  <label>내 이름 또는 별명<input name="nickname" required maxlength="15" autocomplete="nickname"></label>
  <label>여행 이름<input name="title" required maxlength="40" autocomplete="off"></label>
  <p>${local?'이 PC에서 친구들 일정까지 입력할 수 있어요.':'링크가 있는 사람은 누구나 일정을 수정할 수 있어요.'}</p>`,'방 만들기',({title,country=fixedCountry,nickname})=>{
   if(!nickname.trim())throw Error('이름을 입력해 주세요.')
   if(!country)throw Error('목록에서 여행 국가를 선택해 주세요.')
   if(!title.trim())throw Error('여행 이름을 입력해 주세요.')
   return create({country,title:title.trim(),members:[blank(nickname.trim())],plan:[]})
  })
  if(!fixedCountry)bindCountry()
 }
}
const countryField=`<label for="destination">여행 국가·지역</label>
  <div class="picker"><input id="destination" role="combobox" aria-autocomplete="list" aria-controls="destinations" aria-expanded="false" required placeholder="국가명 또는 국가 코드 검색" autocomplete="off">
  <input type="hidden" name="country"><div role="listbox" id="destinations" hidden></div></div>`
function bindCountry(onChange){
  const popular=['JP','KR','TW','VN','TH','US','FR']
  const codes=[...popular,...Object.keys(countries).filter(c=>!popular.includes(c))]
  const english=new Intl.DisplayNames(['en'],{type:'region'})
  const norm=value=>value.toLowerCase().replaceAll(' ','')
  const names=code=>[countries[code],english.of(code),code, ...({KR:['한국'],TW:['대만']}[code]||[])].map(norm)
  const labels=new Map(codes.map(c=>[c,names(c)]))
  const input=$('#destination'),list=$('#destinations'),selected=$('[name=country]')
  let matches=[],active=-1
  function setCountry(code){
   if(selected.value===code)return
   selected.value=code
   onChange?.(code)
  }
  function hide(){
   input.setAttribute('aria-expanded','false')
   input.removeAttribute('aria-activedescendant')
   list.hidden=true
  }
  function choose(code){
   setCountry(code)
   input.value=countries[code]
   hide()
  }
  function show(){
   const term=norm(input.value)
   matches=codes.filter(c=>labels.get(c).some(n=>n.includes(term)))
   const exact=matches.find(c=>labels.get(c).includes(term))
   setCountry(exact||'')
   active=exact?matches.indexOf(exact):-1
   list.innerHTML=matches.map((c,i)=>`<div role="option" id="dest-${c}" aria-selected="${i===active}" data-code="${c}">${esc(countries[c])} <small>${c}</small></div>`).join('')||'<p>일치하는 국가가 없어요.</p>'
   input.setAttribute('aria-expanded','true')
   input.removeAttribute('aria-activedescendant')
   list.hidden=false
   list.scrollTop=0
  }
  input.oninput=show
  input.onclick=()=>{if(input.value===countries[selected.value])input.select();show()}
  input.onblur=()=>{if(selected.value)choose(selected.value);else hide()}
  list.onmousedown=e=>e.preventDefault()
  list.onclick=e=>{
   const option=e.target.closest('[data-code]')
   if(option)choose(option.dataset.code)
  }
  input.onkeydown=e=>{
   if(e.isComposing||e.keyCode===229)return
   if(e.key==='Escape'&&!list.hidden){e.preventDefault();hide();return}
   if(e.key==='Enter'&&!list.hidden){
    e.preventDefault()
    if(matches.length)choose(matches[Math.max(0,active)])
    return
   }
   if(!['ArrowUp','ArrowDown'].includes(e.key))return
   e.preventDefault()
   if(list.hidden)show()
   if(!matches.length)return
   if(active>=0)list.children[active].setAttribute('aria-selected','false')
   active=e.key==='ArrowDown'?(active+1)%matches.length:active<=0?matches.length-1:active-1
   const item=list.children[active]
   item.setAttribute('aria-selected','true')
   item.scrollIntoView({block:'nearest'})
   input.setAttribute('aria-activedescendant',item.id)
  }
  return choose
}
const identityKey=code=>'traveler:'+code
const mine=()=>room.members.find(m=>m.name===localStorage.getItem(identityKey(id)))
const blank=name=>({name,start:'',end:'',day:'',place:'',tag:''})
const allPicks=m=>m.place?[m,...(m.extras||[]).map(p=>({...p,name:m.name,start:m.start,end:m.end,extraRanges:m.extraRanges,tag:'',day:''}))]:[]
const requests=()=>room.members.flatMap(allPicks)
function periodRow({start='',end=''}={}){
 return `<div class="periodRow"><div><input aria-label="시작일" type="date" name="start" value="${start}"><span aria-hidden="true">~</span><input aria-label="종료일" type="date" name="end" value="${end}"></div><button type="button" aria-label="기간 삭제">−</button></div>`
}
function periodFields(m){
 return `<fieldset class="travelDates"><legend>여행 가능한 날<button type="button" aria-label="기간 추가">+</button></legend>${periods(m).map(periodRow).join('')}</fieldset><small>날짜를 비워 두면 언제든 여행할 수 있는 것으로 표시돼요.</small>`
}
function bindPeriods(){
 const field=$('.travelDates')
 field.onclick=e=>{
  const button=e.target.closest('button')
  if(!button)return
  const row=button.closest('.periodRow')
  if(row)row.remove()
  else{
   field.insertAdjacentHTML('beforeend',periodRow())
   field.lastElementChild.querySelector('input').focus()
  }
  $('#error').textContent=''
 }
}
function readPeriods(){
 const rows=[]
 for(const row of modal.querySelectorAll('.periodRow')){
  const start=row.querySelector('[name=start]').value,end=row.querySelector('[name=end]').value
  if(!start&&!end)continue
  if(!start||!end)throw Error('시작일과 종료일을 모두 입력해 주세요.')
  if(start>end)throw Error('종료일이 시작일보다 빨라요.')
  rows.push({start,end})
 }
 const [first={start:'',end:''},...extraRanges]=rows
 return {...first,extraRanges}
}
async function editProfile(m){
 try{await loadAirports()}catch{return notify('공항 목록을 불러오지 못했어요.')}
 const self=mine()===m
 openForm('참가자 정보 수정',`<label>이름 또는 별명<input name="nickname" required maxlength="15" value="${esc(m.name)}"></label>
 ${airportField('origin','개별 출발지',m.origin||'').replace(' required placeholder="도시명 또는 공항명"',' placeholder="비우면 기본 출발지 사용"')}
 ${periodFields(m)}`,'저장',async({nickname,origin})=>{
  const name=nickname.trim()
  if(!name)throw Error('이름을 입력해 주세요.')
  const dates=readPeriods()
  if(m.day&&!available(dates,m.day))throw Error('희망 방문일 '+m.day+'을 포함해 주세요.')
  await updateMember(m,{...m,name,origin,...dates})
  if(self){localStorage.setItem(identityKey(id),name);render()}
 })
 bindPeriods()
 bindAirport(modal.querySelector('[name=origin]'),()=>{})
}
function identify(){
 const me=mine()
 openForm(me?'내 이름 수정':'여행에 참여하기',`<label>내 이름 또는 별명<input name="nickname" required maxlength="15" autocomplete="nickname" value="${esc(me?.name||'')}"></label>
 <p>고른 장소 옆에 이 이름이 표시돼요. 이 브라우저에서만 내 이름을 기억해요.</p>
 ${!me&&room.members.length?'<small>이미 명단에 있다면 등록된 이름을 입력하세요.</small>':''}`,me?'이름 저장':'참여하기',async({nickname})=>{
  const name=nickname.trim()
  if(!name)throw Error('이름을 입력해 주세요.')
  const existing=room.members.find(m=>m.name===name)
  if(!me&&existing){
   if(!confirm(name+'님으로 이미 등록된 일정을 이어서 사용할까요?'))throw Error('다른 이름을 입력해 주세요.')
  }else if(!me||me.name!==name){
   await updateMember(me,me?{...me,name}:blank(name))
  }
  localStorage.setItem(identityKey(id),name)
  render()
 })
 if(!me){
  $('#close').onclick=()=>location.href='/'
  modal.oncancel=e=>{e.preventDefault();location.href='/'}
  modal.addEventListener('close',()=>modal.oncancel=null,{once:true})
 }
}
async function toggleWish(p,cat){
 const m=mine()
 if(!m)return identify()
 const before=allPicks(m)
 const removing=before.some(w=>w.place===p.name)
 const next=before.filter(w=>w.place!==p.name).map(w=>({place:w.place,city:w.city||find(w.place)?.city,category:w.category||type(find(w.place))}))
 if(!removing)next.push({place:p.name,city:p.city,category:cat})
 const [first,...extras]=next
 const updated={...blank(m.name),start:m.start,end:m.end,extraRanges:m.extraRanges,...first,extras}
 if(first?.place===m.place){updated.day=m.day;updated.tag=m.tag}
 await updateMember(m,updated)
 notify(removing?'내 목록에서 뺐어요.':display(p.name)+' · 내 목록에 담았어요.')
}
async function updateMember(original,value){
 for(let attempt=0;attempt<3;attempt++){
  const latest=await api('/rooms/'+id)
  const members=latest.members
  const index=original?members.findIndex(m=>m.name===original.name):members.length
  if(original&&JSON.stringify(members[index])!==JSON.stringify(original))throw Error('이 사람의 일정이 이미 바뀌었어요. 창을 닫고 최신 내용을 확인해 주세요.')
  if(value&&members.some((m,j)=>j!==index&&m.name===value.name))throw Error('이미 등록된 이름이에요. 다른 별명을 사용해 주세요.')
  if(value)members[index]={...value,color:original?.color}
  else members.splice(index,1)
  if(members.length>12)throw Error('한 방에는 12명까지 참여할 수 있어요.')
  try{return await save(members.length?{members}:{members,plan:[]},latest)}
  catch(e){if(e.status!==409||attempt===2)throw e}
 }
}
let attractions=[],regions=[],city='',category='',regionError=false

const loaded=new Map()
const localRows=()=>[...(room.country==='JP'?data:[]),...attractions.filter(x=>x.country===room.country)]
const cities=()=>room.cities??(room.country==='JP'?['오사카','교토']:[])
const localPlaces=()=>catalog(localRows())
const type=p=>p?.category||p?.rows?.[0]?.cat||'직접 입력'
const originals=new Map(),translated=new Map()
const rawName=n=>n.split(' › ').at(-1)
const original=n=>originals.get(n)||rawName(n)
const display=n=>translated.get(n)||rawName(n)
const bilingual=n=>[...new Set([display(n),original(n)])].join(' · ')
const label=n=>{
 const ko=display(n),jp=original(n)
 return esc(ko)+(jp===ko?'':'<span class="jp" lang="ja">'+esc(jp)+'</span>')
}
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+96)).replace(/[\s・·ー]/g,'')
const option=(n,value=n)=>`<option value="${esc(value)}">${esc(n)}</option>`
const region=c=>regions.find(r=>r.name===c)
const discovered=new Map()
const combined=(c)=>{
 const extra=discovered.get(c)?.items||[]
 const items=localPlaces().filter(p=>p.city===c)
 const names=new Set(items.flatMap(p=>[p.name,...p.rows.map(r=>r.jp)]).map(normalize))
 return items.concat(extra.filter(p=>!names.has(normalize(rawName(p.name)))))
}
function categories(c){
 const tags=new Set(localPlaces().filter(p=>p.city===c).flatMap(p=>p.rows.map(x=>x.cat)))
 const root=region(c)
 if(root){
  const areas=[root],seen=new Set([root.id])
  for(const a of areas){
   for(const type of a.types)tags.add(type)
   for(const child of regions)if(child.parent===a.id&&!seen.has(child.id)){areas.push(child);seen.add(child.id)}
  }
 }
 return [...tags].sort((a,b)=>Number(b==='관광명소')-Number(a==='관광명소'))
}
async function discover(c){
 if(!region(c)||discovered.has(c))return
 const state={items:[],running:true}
 discovered.set(c,state)
 async function update(){
  if(discovered.get(c)!==state)return
  if(!cities().includes(c)){discovered.delete(c);return}
  try{
   const result=await api('/discover?'+new URLSearchParams({country:room.country,city:c}))
   if(discovered.get(c)!==state)return
   const items=result.items.map(r=>{
    const name=c+' › '+r.name
    if(r.ko)translated.set(name,r.ko)
    return {name,city:c,category:r.cat,tags:{},regional:r}
   })
   Object.assign(state,result,{items})
   if(state.running||items.some(p=>p.regional.translating))setTimeout(update,state.running?3500:20000)
  }catch{state.running=false;state.failed=1}
  if(city===c&&$('#results'))refreshList?.()
  if(modal.open&&$('#visitCity')?.value===c&&$('#visitType')?.value!=='직접 입력'){
   const select=$('[name=place]')
   const options=await load(c,$('#visitType').value)
   const existing=new Set(Array.from(select.options,o=>o.value))
   for(const p of options)if(!existing.has(p.name))select.add(new Option(bilingual(p.name),p.name))
   if(options.length)select.options[0].text='장소 선택'
  }
 }
 await update()
}
let refreshList
async function load(c,t){
 const items=combined(c)
 if(t==='전체')return items
 return items.filter(p=>p.rows?.some(r=>r.cat===t)||p.regional?.types.includes(t))
}
function configure(fetchPlaces=true){
 for(const [n,k] of Object.entries(room.korean||{}))translated.set(n,k)
 if(room.country==='JP'){
  for(const r of localRows())if(r.jp&&!originals.has(r.name))originals.set(r.name,r.jp)
  translated.set('USJ','유니버설 스튜디오 재팬')
  originals.set('USJ','ユニバーサル・スタジオ・ジャパン (USJ)')
 }
 const active=cities()
 if(fetchPlaces)for(const c of active){
  discover(c)
  if(loaded.has(c)||!localRows().some(x=>x.city===c&&x.cat==='관광명소'))continue
  loaded.set(c,true)
  api('/regional?'+new URLSearchParams({country:room.country,city:c,cat:'관광명소'})).then(rows=>{
   for(const current of rows){
    const r=localRows().find(x=>x.city===c&&x.id===current.id&&x.cat===current.cat)
    if(r)Object.assign(r,current)
   }
   if(city===c)refreshList?.()
  }).catch(()=>loaded.delete(c))
 }
 const selected=localPlaces().filter(p=>active.includes(p.city))
 const byName=new Map(selected.map(p=>[p.name,p]))
 const previous=localPlaces()
 for(const name of [...requests().map(m=>m.place),...room.plan.flatMap(d=>d.stops)]){
  if(byName.has(name))continue
  const member=requests().find(m=>m.place===name)
  const item=previous.find(p=>p.name===name)
  const area=member?.city||item?.city||(name.includes(' › ')?name.split(' › ')[0]:countries[room.country])
  byName.set(name,{...(item||{name,tags:{},category:member?.category}),city:area,archived:!active.includes(area)})
 }
 places=[...byName.values()]
 if(!active.includes(city)){city=active[0]||'';category=''}
}
function editCities(nextUrl){
 const next=typeof nextUrl==='string'
 let country=room.country,current=[...cities()],options=next?[]:regions
 const namesFor=()=>[...new Set([...(country==='JP'?data:[]),...attractions.filter(x=>x.country===country),...options].map(p=>p.city||p.name))]
 let names=namesFor()
 openForm(next&&!fixedCountry?'여행 국가와 도시 선택':country==='JP'?'일본 여행 도시 선택':'여행 도시 선택',`${next&&!fixedCountry?countryField:''}<div id="picked" class="chips"></div>
 <label>도시 또는 동네<input id="cityInput" maxlength="50" autocomplete="off" placeholder="도시 이름 입력"></label>
 <div id="choices"></div>
 <small>여러 도시를 고를 수 있어요. 이미 담은 장소는 그대로 남아요.</small>`,next?'선택 완료':'도시 저장',async()=>{
  if(!country)throw Error('목록에서 국가를 선택해 주세요.')
  if($('#cityInput').value.trim())add($('#cityInput').value.trim())
  if(!current.length)throw Error('도시를 한 곳 이상 골라 주세요.')
  city=current.at(-1);category=''
  if(country!==room.country||JSON.stringify(current)!==JSON.stringify(cities()))await save({country,cities:current})
  if(next)location.href=nextUrl

 })
 const input=$('#cityInput')
 if(next){
  const loadCountry=async code=>{
   if(country!==code){
    current=code===room.country?[...cities()]:[]
    input.value=''
   }
   country=code
   options=[]
   names=code?namesFor():[]
   input.disabled=!code
   refresh()
   if(!code)return
   try{
    const rows=await api('/cities?country='+code)
    if(country!==code||!input.isConnected)return
    options=rows
    names=namesFor()
    refresh()
   }catch{
    if(country===code&&input.isConnected)$('#error').textContent='도시 목록을 불러오지 못했어요. 이름을 직접 입력해 주세요.'
   }
  }
  if(fixedCountry)loadCountry(room.country)
  else bindCountry(loadCountry)(room.country)
 }

 function add(value){
  const lower=value.toLowerCase()
  const name=names.find(n=>n.toLowerCase()===lower)||options.find(r=>r.aliases.some(a=>a.toLowerCase()===lower))?.name||value
  if(!current.includes(name))current.push(name)
  input.value='';refresh()
 }
 function refresh(){
  $('#picked').innerHTML=current.map((n,i)=>`<button type="button" data-delete="${i}">${esc(n)} ×</button>`).join('')
  const term=input.value.trim().toLowerCase()
  const choices=names.filter(n=>!current.includes(n)&&[n,...(options.find(r=>r.name===n)?.aliases||[])].some(s=>s.toLowerCase().includes(term)))
  $('#choices').innerHTML=choices.map(n=>`<button type="button" data-city="${esc(n)}">${esc(n)}</button>`).join('')+
   (term&&!choices.includes(input.value.trim())?`<button type="button" data-city="${esc(input.value.trim())}">＋ ${esc(input.value.trim())} 직접 추가</button>`:'')
  $('#choices').scrollTop=0
 }
 input.oninput=refresh
 input.onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing){e.preventDefault();if(input.value.trim())add(input.value.trim())}
 }
 $('#choices').onclick=e=>{if(e.target.dataset.city)add(e.target.dataset.city)}
 $('#picked').onclick=e=>{if(e.target.dataset.delete!==undefined){current.splice(+e.target.dataset.delete,1);refresh()}}
 refresh()
}
let searchTerm=''
let placeSort='default'
const scoreLists=new Map()
function categoryScores(){
 const key=JSON.stringify([room.country,city,category])
 if(!scoreLists.has(key))scoreLists.set(key,{items:new Map(),index:0,total:Infinity})
 return scoreLists.get(key)
}
async function loadScores(){
 if(placeSort!=='rank'||!category||category==='전체')return
 const state=categoryScores()
 if(state.loading||state.index>=state.total)return
 state.loading=true
 state.failed=false
 try{
  while(state.index<state.total&&placeSort==='rank'&&state===categoryScores()&&$('#placeSort')){
   const page=await api('/place-scores?'+new URLSearchParams({country:room.country,city,cat:category,index:state.index}))
   state.total=page.total
   for(const p of page.items){
    const name=normalize(p.name)
    const score=state.items.get(name)||{trials:0,mentions:0,positions:0,ranked:0}
    for(const k of Object.keys(score))score[k]+=p[k]
    state.items.set(name,score)
   }
   state.index++
   if(state===categoryScores())refreshList?.()
  }
 }catch{state.failed=true}
 finally{
  state.loading=false
  if(state===categoryScores())refreshList?.()
 }
}
function placeOrder(p){
 const rank=p.tags[category]
 const score=categoryScores().items.get(normalize(rawName(p.name)))
 return rank?[0,rank,0]:score?[1,-score.mentions/score.trials,score.ranked?score.positions/score.ranked:Infinity]:[2,0,0]
}
function explorer(oldScroll=0,previousCount=0){
 const me=mine()
 const focused=document.activeElement?.id==='placeSearch'
 const scroll=oldScroll
 const box=$('#explore')
 const cats=categories(city)
 if(cats.length)cats.unshift('전체')
 if(!cats.includes(category))category=cats[0]||''
 box.innerHTML=`<div class="line cityTop"><h2>여행 도시</h2><button id="manage">${city?'도시 편집':'＋ 도시 선택'}</button></div>
 <div class="chips">${cities().map(c=>`<button aria-pressed="${c===city}" data-area="${esc(c)}">${esc(c)}</button>`).join('')}</div>
 ${city?`<div class="tabs">${cats.map(t=>`<button data-type="${esc(t)}" aria-pressed="${category===t}">${esc(t)}</button>`).join('')}</div>`:''}
 ${category?'<div class="placeTools"><input type="search" id="placeSearch" aria-label="장소 이름 검색" placeholder="'+(room.country==='JP'?'한국어 또는 일본어로 검색':'장소 이름 검색')+'" value="'+esc(searchTerm)+'">'+(category==='전체'?'':'<select aria-label="장소 정렬" id="placeSort"><option value="default">기본순</option><option value="rank">GenRank 추천순</option></select>')+'</div>':''}

 <div id="results" aria-live="polite"></div>`
 $('#manage').onclick=editCities
 if(focused)$('#placeSearch')?.focus()
 box.querySelectorAll('[data-area]').forEach(b=>b.onclick=()=>{city=b.dataset.area;searchTerm='';explorer()})
 box.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>{category=b.dataset.type;searchTerm='';explorer()})
 const list=$('#results')
 refreshList=null
 if(!city){list.textContent='먼저 도시를 선택하면 가고 싶은 곳을 종류별로 살펴볼 수 있어요.';return}
 if(!category){list.textContent=regionError?'지역 정보를 불러오지 못했어요. 새로고침해 주세요.':regionsPending?'도시별 장소를 불러오는 중…':'등록된 장소가 없어요. 도시 편집에서 다른 도시를 선택해 주세요.';return}
 list.textContent='GenRank에서 '+city+' '+category+' 후보를 불러오는 중…'
 let limit=scroll?Math.max(60,previousCount):60
 refreshList=()=>load(city,category).then(items=>{
  if(!list.isConnected)return
  const status=discovered.get(city)
  const progress=status?.running?(status.total?'지역·분류 '+status.done+'/'+status.total+' 조회 중':'하위 지역 조회 중'):status?.failed?'일부 결과를 가져오지 못했어요.':''
  const position=list.querySelector('.candidates')?.scrollTop??scroll
  const filter=()=>{
   searchTerm=$('#placeSearch').value
   const query=normalize(searchTerm)
   const people=requests()
   const ranks=new Map()
   let sorted=items
   let ranking=''
   if(category!=='전체'&&placeSort==='rank'){
    const scores=categoryScores()
    const order=new Map(items.map(p=>[p,placeOrder(p)]))
    sorted=items.slice().sort((a,b)=>{
     const x=order.get(a),y=order.get(b)
     return x[0]-y[0]||x[1]-y[1]||x[2]-y[2]
    })
    let position=0,previous
    sorted.forEach((p,i)=>{
     const [kind,value,mean]=order.get(p)
     if(kind===2)return
     if(!previous||previous[0]!==kind||previous[1]!==value||previous[2]!==mean)position=i+1
     previous=order.get(p)
     ranks.set(p,{number:kind===0?value:position,source:kind===0?'GenRank 공식 순위':'도시 내 추천 비율 기준'})
    })
    ranking=scores.failed?'추천 자료 일부 조회 실패':scores.index<scores.total?'추천순 정렬 중'+(scores.index?' '+scores.index+'/'+scores.total:''):!ranks.size?'추천 자료 없음 · 기본순':scores.items.size?(items.some(p=>p.tags[category])?'전국 순위 우선 · 이후 지역 추천 비율순':'추천 비율순 · 동률은 평균 추천 순서순'):'GenRank 순위순'
   }
   const visible=sorted.filter(p=>[p.name,display(p.name),original(p.name),...(p.rows||[]).map(r=>r.jp),...(p.regional?.areas||[])].some(n=>n&&normalize(n).includes(query)))
   list.innerHTML=`<small>${esc(city)} · ${esc(category)} ${visible.length.toLocaleString()}곳　${ranking||progress||(!visible.length?'일치하는 장소가 없어요.':'누르면 내 목록에 담고, 다시 누르면 빼요.')}</small>
   <div class="candidates"></div>`
   const box=list.querySelector('.candidates')
   function row(p,i){
    const owners=room.members.filter(m=>people.some(w=>w.name===m.name&&w.place===p.name))
    const picked=owners.includes(me)
    const description=owners.length?'담은 사람: '+owners.map(m=>m.name).join(', '):'아직 담은 사람이 없어요'
    const bands=owners.map(m=>`<span style="background:${palette[m.color]}"></span>`).join('')
    const rank=ranks.get(p)
    return `<div class="placeResult"><button data-choice="${i}" aria-pressed="${picked}" aria-label="${rank?rank.source+' '+rank.number+'위 · ':''}${esc(bilingual(p.name))} · ${esc(description)} · ${picked?'내 목록에서 빼기':'담기'}">
     <span class="bands" aria-hidden="true">${bands}</span>
     ${rank?'<span class="placeRank" title="'+rank.source+'">'+rank.number+'위</span>':''}
     <span class="placeTitle"><small>${esc(category==='전체'?(p.regional?.types.join(' · ')||[...new Set(p.rows.map(r=>r.cat))].join(' · ')):category)} · ${esc(p.regional?.areas.join(', ')||p.city)}${p.rows?.[0]?.official?' · 공식 매장':''}</small>${label(p.name)}</span>
     <span class="owners" aria-hidden="true">${owners.map(dot).join('')}</span>
     <small>${picked?'✓ 담음':'＋ 담기'}</small></button><div class="placeSources">${placeSource(p,category)}</div></div>`
   }
   function append(){
    const start=box.childElementCount
    box.insertAdjacentHTML('beforeend',visible.slice(start,limit).map((p,i)=>row(p,start+i)).join(''))
   }
   append()
   box.onscroll=()=>{
    if(limit>=visible.length||box.scrollHeight-box.scrollTop-box.clientHeight>240)return
    limit+=60
    append()
   }
   box.onclick=async event=>{
    const b=event.target.closest('[data-choice]')
    if(!b||b.disabled)return
    b.disabled=true
    const p=visible[Number(b.dataset.choice)]
    try{await toggleWish(p,category==='전체'?type(p):category)}catch(e){notify(e.message)}finally{b.disabled=false}
   }
  }
  $('#placeSearch').oninput=()=>{limit=60;filter()}
  filter()
  list.querySelector('.candidates').scrollTop=position
 }).catch(()=>{list.textContent='목록을 불러오지 못했어요. 분류를 다시 눌러 주세요.'})
 const sort=$('#placeSort')
 if(sort){
  sort.value=placeSort
  sort.onchange=()=>{
   placeSort=sort.value
   limit=60
   const box=list.querySelector('.candidates')
   if(box)box.scrollTop=0
   refreshList()
   loadScores()
  }
  loadScores()
 }
 refreshList()
}
function bindPlace(m){
 const areas=$('#visitCity'),groups=$('#visitType'),select=$('[name=place]'),manual=$('#direct'),tag=$('[name=tag]')
 const prior=find(m?.place)
 const scope=[...new Set([...cities(),prior?.city].filter(Boolean))]
 areas.innerHTML=scope.map(n=>option(n)).join('')
 areas.value=prior?.city||city
 function options(){
  const p=find(select.value)||localPlaces().find(x=>x.name===select.value)
  tag.innerHTML=option('꼭 여기로 갈래요','')+Object.keys(p?.tags||{}).map(t=>option(t+' 중 다른 곳도 좋아요',t)).join('')
  if(m?.tag&&m.place===select.value&&p?.tags[m.tag])tag.value=m.tag
  tag.parentElement.hidden=tag.options.length<2
 }
 async function fill(first=false){
  const c=areas.value,t=groups.value,direct=t==='직접 입력'
  select.parentElement.hidden=direct;select.disabled=direct
  manual.parentElement.hidden=!direct;manual.disabled=!direct
  select.innerHTML=option('목록을 불러오는 중…','');options()
  if(direct){manual.value=first&&prior?rawName(prior.name):'';return}
  let items=[]
  try{items=await load(c,t)}catch{select.innerHTML=option('조회 실패 · 직접 입력 가능','')}
  if(c!==areas.value||t!==groups.value)return
  if(first&&prior&&!items.some(x=>x.name===prior.name))items.unshift(prior)
  select.innerHTML=option(items.length?'장소 선택':discovered.get(c)?.running?'장소 조회 중…':'결과 없음 · 직접 입력 가능','')+items.map(p=>option(bilingual(p.name),p.name)).join('')
  if(first&&prior)select.value=prior.name
  options()
 }
 function change(first=false){
  const tags=categories(areas.value)
  const group=m?.category||type(prior)
  if(first&&prior&&!tags.includes(group)&&group!=='직접 입력')tags.push(group)
  groups.innerHTML=[...tags,'직접 입력'].map(n=>option(n)).join('')
  if(first&&prior)groups.value=group
  else if(tags.includes(category))groups.value=category
  fill(first)
 }
 areas.onchange=()=>change();groups.onchange=()=>fill();select.onchange=options;change(true)
}
function edit(i){
 if(!city&&!room.members[i]?.place)return editCities()
 const m=room.members[i],base=m||room.members[0]||{start:'',end:''}
 openForm(m?esc(m.name)+' 일정 수정':i?'참가자 추가':'내 일정 입력',`<label>이름<input name="name" required maxlength="15" value="${esc(m?.name||'')}"></label>
 ${periodFields(base)}
 <div class="dates"><label>도시<select name="city" id="visitCity" required></select></label><label>분류<select name="category" id="visitType" required></select></label></div>
 <label>가고 싶은 곳<select name="place" required></select></label>
 <label hidden>장소 이름<input id="direct" name="place" required maxlength="60" disabled></label>
 <label hidden>다른 곳으로 바꿔도 될까요?<select name="tag"></select></label>
 <label>희망 방문일 (선택)<input type="date" name="day" value="${m?.day||''}"></label>
 <p>여기서는 첫 번째 장소를 수정해요. 다른 장소는 위쪽 도시 목록에서 더 담을 수 있어요.</p>${m&&!room.demo?'<button type="button" id="remove">참가자 삭제</button>':''}`, '일정 저장', async x=>{
 x.name=x.name.trim()
 x.place=x.place.trim()
 if(!x.place)throw Error('장소를 입력해 주세요.')
 if(x.category==='직접 입력')x.place=x.city+' › '+x.place
 if(!x.name)throw Error('이름이나 별명을 입력해 주세요.')
 Object.assign(x,readPeriods())
 if(x.day&&!available(x,x.day))throw Error('희망 방문일은 여행 기간 안에서 선택해 주세요.')
 if(m?.extras?.length){
  if(m.extras.some(w=>w.place===x.place))throw Error('이미 담은 장소입니다. 첫 번째 장소를 확인해 주세요.')
  x.extras=m.extras
 }
 const self=m&&mine()===m
 await updateMember(m,x)
 if(self){localStorage.setItem(identityKey(id),x.name);render()}
 })
 if($('#remove'))$('#remove').onclick=async()=>{
  if(!confirm(m.name+'님을 명단에서 삭제할까요? '+(room.members.length===1?'마지막 참가자를 삭제하면 일정도 비워집니다.':'참가자 수가 바뀌면 항공편과 숙소를 다시 확인해야 해요.')))return
  try{await updateMember(m,null);modal.close()}catch(e){$('#error').textContent=e.message}
 }
 bindPeriods()
 bindPlace(m)
}
function timeline(plan,previous){
 return plan.map(d=>{
 const present=room.members.filter(m=>available(m,d.date))
 return `<article><div><b>${d.date.slice(0,4)}. ${short(d.date)}</b><small>${esc(find(d.stops[0])?.city||'지역 확인 필요')} · ${present.length}명 참석</small></div>
 <div>${d.stops.map((n,i)=>`<button class="stop" data-place="${esc(n)}"><span>${i+1}</span><small>${esc(type(find(n)))}</small>${label(n)}${previous&&!previous.some(t=>t.date===d.date&&t.stops.includes(n))?'<em>추가</em>':''}</button>`).join('')}<small>${room.members.filter(m=>!present.includes(m)).map(m=>esc(m.name)+'님은 이날 못 와요').join(' · ')}</small></div></article>`
 }).join('')
}
function summary(plan){
 const missed=requests().filter(m=>!fulfilled(m,plan,places))
 if(!missed.length){
  const changed=requests().filter(m=>!plan.some(d=>available(m,d.date)&&d.stops.includes(m.place)))
  return changed.length?changed.map(m=>esc(m.name)+'님은 '+esc(bilingual(m.place))+' 대신 같은 종류의 다른 곳에 갈 수 있어요.').join('<br>'):room.members.length===1?'첫 일정이 준비됐어요. 친구의 날짜와 장소도 추가해 보세요.':'각자 고른 장소를 모두 넣었어요.'
 }
 return missed.map(m=>{
  const locations=new Set(plan.filter(d=>available(m,d.date)&&!d.stops.includes('USJ')&&d.stops.length<3).map(d=>find(d.stops[0])?.city).filter(Boolean))
  const why=m.tag?[...locations].map(city=>city+' '+m.tag+' 후보 '+candidates(places,city,m.tag).length+'곳').join(', '):'필수 장소는 다른 곳으로 바꾸지 않아요.'
  const conflict=plan.find(d=>d.stops.includes(m.place)&&!available(m,d.date))
  const reason=conflict?m.name+'님은 '+short(conflict.date)+' '+bilingual(m.place)+' 방문에 참여할 수 없어요.':m.name+'님의 희망 일정에 '+bilingual(m.place)+' 방문을 넣지 못했어요.'
  return '<strong>'+esc(reason)+'</strong><br>'+esc(why||'참석일에 추가 가능한 일정이 없어요.')
 }).join('<br>')
}
function changes(before,after){
 return before.flatMap(d=>d.stops.filter(n=>!after.some(t=>t.date===d.date&&t.stops.includes(n))).map(n=>short(d.date)+' '+esc(bilingual(n))))
}
function compare(plan,next,i){
 const added=changes(next,plan),removed=changes(plan,next)
 const action=removed.length?(added.length?'방문지 바꾸기':'방문지 빼기'):'원래 코스에 더하기'
 const label=removed.length?'변경안 적용':'추가 일정 적용'
 return `<section class="alt" ${i===0?'id="changes"':''}><h2>${action}</h2>
 ${removed.map(n=>`<p class="cut">제외　${n}</p>`).join('')}
 ${added.length||!removed.length?timeline(next.filter(d=>!plan.some(t=>JSON.stringify(t)===JSON.stringify(d))),plan):''}
 <p>${summary(next)}</p><button class="primary wide" data-apply="${i}">${label}</button></section>`
}
function wishes(members){
 const groups=new Map()
 for(const m of members){
  const cat=m.category||type(find(m.place))
  if(!groups.has(cat))groups.set(cat,[])
  groups.get(cat).push(m)
 }
 return [...groups].map(([cat,group])=>`<div class="wish"><b>${esc(cat)}</b><div>${group.map(m=>`<button data-index="${room.members.findIndex(x=>x.name===m.name)}">${label(m.place)}<small>${esc(m.name)} · ${esc(m.city||find(m.place)?.city||'')}</small></button>`).join('')}</div></div>`).join('')
}
const view=new URLSearchParams(location.search).get('view')
const overview=id&&view!=='flights'&&view!=='hotels'&&view!=='plan'&&view!=='route'
async function shareRoom(){try{await navigator.clipboard.writeText(location.href);notify(local?'복사했어요. 이 PC에서만 열리는 링크예요.':'초대 링크를 복사했어요.')}catch{openForm('초대 링크','<input readonly value="'+esc(location.href)+'">')}}
const durationLabel=n=>n===1?'당일치기 (1일)':(n-1)+'박 '+n+'일'
const selectedPeriod=()=>room.tripStart?room.tripStart+' ~ '+dateAt(room.tripStart,room.duration-1)+' · '+durationLabel(room.duration):''
async function loadAirports(){
 if(airportList)return
 airportList=await api('/airports.json')
 airportList.unshift(...Object.entries(airportAreas).map(([code,[city,ports]])=>[code,city,Object.values(ports).join('·')]))
 for(const a of airportList)a.search=[...a,a[1]+a[2]].map(airportKey)
}
function durationPicker(){
 const max=maxDuration(room.members)
 const title='<h2>모두 여행 가능한 날</h2>'
 if(!max&&!room.members.every(flexible))return title+'<p>모두 가능한 날이 없어요. 참가자별 날짜를 조정해 주세요.</p>'
 return title+`<div class="travelCalendar">
  <div class="monthNav">
   <button type="button" data-month="-1" aria-label="이전 달">‹</button>
   <h3 aria-live="polite"></h3>
   <button type="button" data-month="1" aria-label="다음 달">›</button>
  </div>
  <div class="calendarDays"></div>
  <output class="dateChoice" aria-live="polite">${selectedPeriod()||'날짜 미정'}</output>
  <button class="clearDates outline" type="button" ${room.tripStart?'':'hidden'}>날짜 선택 취소</button>
  <div class="graphTools">
   <label for="duration">여행 일수</label>
   <button type="button" data-delta="-1" aria-label="하루 줄이기">−</button>
   <input id="duration" type="number" inputmode="numeric" min="1" max="${max||365}" step="1" placeholder="${Math.min(max||4,4)}" value="${room.duration??''}">
   <button type="button" data-delta="1" aria-label="하루 늘리기">+</button>
  </div>
  <div class="airports"></div>
  <div class="airports timeBands">${['가는 편 출발','오는 편 출발'].map(label=>`<label>${label}<select data-band>${windows.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label>`).join('')}</div>
  <button class="primary wide saveDates" type="button">저장</button>
 </div>`
}
 const windows=[['','시간 무관'],['6,11','오전 06:00 – 12:00'],['12,17','오후 12:00 – 18:00'],['18,23','저녁 18:00 – 24:00'],['0,5','새벽 00:00 – 06:00']]
function setupCalendar(grid,picker){
 const panel=grid.querySelector('.travelCalendar')
 const today=flightToday(),ranges=sharedRanges(room.members)
 const free=room.members.every(flexible)
 const possible=(a,b)=>a>=today&&(free||ranges.some(r=>r.start<=a&&b<=r.end))
 let start=room.tripStart,choosingEnd=false
 const first=ranges.find(r=>r.end>=today)?.start
 let month=(start||(first>today?first:today)).slice(0,7)
 const dates=panel.querySelector('.calendarDays')
 const confirm=panel.querySelector('.saveDates')
 const clear=panel.querySelector('.clearDates')
 const bands=()=>Array.from(panel.querySelectorAll('[data-band]'),el=>el.value)
 const duration=()=>Number(picker.value)||1
 const end=()=>dateAt(start,duration()-1)
 function draw(){
  const [y,m]=month.split('-').map(Number)
  const offset=new Date(month+'-01').getUTCDay()
  const count=new Date(Date.UTC(y,m,0)).getUTCDate()
  panel.querySelector('h3').textContent=y+'년 '+m+'월'
  panel.querySelector('[data-month="-1"]').disabled=month<=today.slice(0,7)
  panel.querySelector('[data-month="1"]').disabled=month==='9999-12'
  dates.innerHTML=Array.from('일월화수목금토',d=>'<span>'+d+'</span>').join('')+
   Array.from({length:count},(_,i)=>{
    const d=dateAt(month+'-01',i)
    const selected=!!start&&d>=start&&d<=end()
    return `<button type="button" data-date="${d}" aria-label="${d}" aria-pressed="${selected}" ${i?'':'style="grid-column:'+(offset+1)+'"'} ${possible(d,d)?'':'disabled'}>${i+1}</button>`
   }).join('')
  panel.querySelector('.dateChoice').textContent=start?start+' ~ '+end()+' · '+durationLabel(duration()):'날짜 미정'
  clear.hidden=!start
  panel.querySelector('[data-delta="-1"]').disabled=duration()<=1
  panel.querySelector('[data-delta="1"]').disabled=duration()>=Number(picker.max)
  confirm.textContent=start&&duration()>1?'저장하고 항공편 검색':'저장'
 }
 dates.onclick=e=>{
  const d=e.target.dataset.date
  if(!d)return
  if(d===start){start=null;choosingEnd=false}
  else if(choosingEnd&&d>start){
   const days=1+(Date.parse(d)-Date.parse(start))/86400000
   if(days>Number(picker.max)||!possible(start,d))return notify('모두 가능한 날이 이어지는 기간을 선택해 주세요.')
   picker.value=days
   choosingEnd=false
  }else{
   start=d
   choosingEnd=true
   if(!picker.value||!possible(d,end()))picker.value=1
  }
  picker.setCustomValidity('')
  draw()
 }
 for(const b of panel.querySelectorAll('[data-month]'))b.onclick=()=>{
  const [y,m]=month.split('-').map(Number)
  month=new Date(Date.UTC(y,m-1+Number(b.dataset.month),1)).toISOString().slice(0,7)
  draw()
 }
 clear.onclick=()=>{start=null;choosingEnd=false;draw()}
 picker.oninput=()=>picker.setCustomValidity('')
 picker.onchange=()=>{
  if(!picker.reportValidity())return
  if(start&&!possible(start,end())){start=null;notify('선택한 일수에 맞는 출발일을 다시 골라 주세요.')}
  choosingEnd=false
  draw()
 }
 for(const b of panel.querySelectorAll('[data-delta]'))b.onclick=()=>{
  picker.value=duration()+Number(b.dataset.delta)
  picker.dispatchEvent(new Event('change'))
 }
 draw()
 panel.addEventListener('change',()=>{confirm.textContent=start&&duration()>1?'저장하고 항공편 검색':'저장'})
 grid.storeSearch=async()=>{
  if(!picker.reportValidity()||!picker.value)throw Error('여행 일수를 입력해 주세요.')
  const fallback=panel.querySelector('[name=from]')?.value,to=panel.querySelector('[name=to]')?.value
  const groups=flightGroups(room.members,fallback)
  const from=groups[0]?.from||fallback
  if(!fallback||!to||groups.some(g=>g.from===to))throw Error('출발지와 도착지를 확인해 주세요.')
  const old=room.flight,days=duration()
  if(start&&!possible(start,end()))throw Error('모두 가능한 기간을 선택해 주세요.')
  const same=old&&(old.fallback||old.from)===fallback&&old.from===from&&old.to===to&&room.tripStart===start&&days===room.duration&&JSON.stringify(old.bands)===JSON.stringify(bands())
  if(!same)await save({duration:days,tripStart:start,flight:{from,fallback,to,groupKey:groups.map(g=>g.from+g.adults).join(','),adults:room.members.length,bands:bands(),prices:{},duration:days,country:room.country,cities:JSON.stringify(cities())}})
  localStorage.removeItem('airports:'+id)
  if(days>1&&(!same||groups.length>1&&!old?.groups))await Promise.all(groups.map(g=>querySaved(true,false,start,g))).catch(()=>notify('항공편은 3단계에서 다시 조회해 주세요.'))
  confirm.textContent='저장됨'
 }
 confirm.onclick=async()=>{
  grid.inert=true
  try{await grid.storeSearch()}catch(e){notify(e.message)}finally{grid.inert=false}
 }
 async function init(){
  try{await loadAirports()}catch{notify('공항 목록을 불러오지 못했어요.');return}
  if(!grid.isConnected)return
  const stored=JSON.parse(localStorage.getItem('airports:'+id)||'null')
  const draft=stored?.context===JSON.stringify([room.country,cities(),room.flight?.from,room.flight?.to])?stored:null
  const dest=Object.keys(airportAreas).find(k=>airportAreas[k][0]===cities()[0])||airportList.find(a=>a[1]===cities()[0])?.[0]
  panel.querySelector('.airports').innerHTML=airportField('from','기본 출발지',draft?.from||room.flight?.fallback||room.flight?.from||'SEL')+airportField('to','도착지',draft?.to||room.flight?.to||dest||'TYO')
  const summary=document.createElement('p')
  summary.className='departureSummary'
  panel.querySelector('.airports').after(summary)
  function showGroups(){
   const groups=flightGroups(room.members,panel.querySelector('[name=from]').value)
   summary.textContent=groups.map(g=>(airportCity(g.from)||'출발지 미정')+' '+g.adults+'명').join(' · ')
  }
  showGroups()
  for(const field of panel.querySelectorAll('input[type=hidden]'))bindAirport(field,()=>{showGroups();draw()})
  panel.querySelectorAll('[data-band]').forEach((el,i)=>el.value=room.flight?.bands?.[i]??'')
  draw()
 }
 init()
}
let airportList
const airportNames=Object.assign({},...Object.values(airportAreas).map(a=>a[1]))
const airportRoute=f=>f.from&&f.to?(airportNames[f.from]||f.from)+' → '+(airportNames[f.to]||f.to):''
const airportText=([code,city,name])=>airportAreas[code]?city+' 전체 · '+name:(city?city+' · ':'')+name+' ('+code+')'
const airportKey=s=>s.normalize('NFKC').toLowerCase().replace(/[.\s·()-]/g,'').replace(/국제공항|공항/g,'')
function airportField(key,title,code){
 const row=airportList.find(a=>a[0]===code)
 return `<div><label for="${key}Search">${title}</label>
 <input id="${key}Search" role="combobox" aria-controls="${key}List" aria-autocomplete="list" aria-expanded="false" autocomplete="off" required placeholder="도시명 또는 공항명" value="${esc(row?airportText(row):code||'')}">
 <input type="hidden" name="${key}" value="${esc(code||'')}">
 <div class="airportList" id="${key}List" role="listbox" hidden></div></div>`
}
function bindAirport(field,changed){
 const input=field.previousElementSibling,list=field.nextElementSibling
 let active=-1,items=[]
 function hide(){
  list.hidden=true
  input.setAttribute('aria-expanded','false')
  input.removeAttribute('aria-activedescendant')
 }
 function select(i){
  const row=items[i]
  if(!row)return
  input.value=airportText(row)
  input.setCustomValidity('')
  field.value=row[0]
  hide()
  changed()
 }
 function show(){
  const q=airportKey(input.value)
  if(!q){hide();return}
  const matches=airportList.filter(a=>a.search.some(v=>v.includes(q)))
  items=matches.sort((a,b)=>Number(b.search.includes(q))-Number(a.search.includes(q))).slice(0,20)
  active=-1
  list.innerHTML=items.map((a,i)=>`<div id="${list.id}-${i}" role="option" aria-selected="false" data-i="${i}">${esc(airportText(a))}</div>`).join('')||'<small>일치하는 공항이 없어요.</small>'
  list.hidden=false
  list.scrollTop=0
  input.setAttribute('aria-expanded','true')
 }
 input.onfocus=()=>input.select()
 input.oninput=()=>{
  if(field.value){field.value='';changed()}
  input.setCustomValidity(field.name==='origin'&&!input.value.trim()?'':'검색 결과에서 지역 또는 공항을 선택해 주세요.')
  show()
 }
 input.onblur=hide
 list.onmousedown=e=>e.preventDefault()
 list.onclick=e=>{if(e.target.dataset.i!==undefined)select(+e.target.dataset.i)}
 input.onkeydown=e=>{
  if(e.isComposing||e.keyCode===229)return
  if(e.key==='Escape'&&!list.hidden){e.preventDefault();hide();return}
  if(e.key==='Enter'&&!list.hidden){e.preventDefault();select(Math.max(0,active));return}
  if(!['ArrowDown','ArrowUp'].includes(e.key))return
  e.preventDefault()
  if(list.hidden)show()
  if(!items.length)return
  if(active>=0)list.children[active].setAttribute('aria-selected','false')
  active=e.key==='ArrowDown'?(active+1)%items.length:active<=0?items.length-1:active-1
  const item=list.children[active]
  item.setAttribute('aria-selected','true')
  input.setAttribute('aria-activedescendant',item.id)
  item.scrollIntoView({block:'nearest'})
 }
}
const flightTime=n=>[Math.floor(n/60)?Math.floor(n/60)+'시간':'',n%60?n%60+'분':''].filter(Boolean).join(' ')
const flightLabel=f=>(airportRoute(f)?airportRoute(f)+' · ':'')+(f.airline?f.airline+' ':'')+f.code+' · '+clockTime(f.leave)+' → '+clockTime(f.land)+' · '+flightTime(f.minutes)
function fareSummary(total,adults,solo,stack=false,split=false){
 const kind=split?'편도 합계':'왕복'
 if(adults===1)return '1인 '+kind+' '+won(total)
 const each=Math.round(total/adults)
 const diff=Number.isSafeInteger(solo)&&solo>0?solo*adults-total:null
 const comparison=diff===null?'1인 운임 비교 불가':diff===0?'1인 예약과 동일 · 할인 없음':'개별 예약 대비 총 '+won(Math.abs(diff))+(diff>0?' 할인':' 추가')
 return adults+'인 '+(split?'편도 합계 ':'왕복 총 ')+won(total)+' · 1인'+(total%adults?' 약 ':' ')+won(each)+(stack?'\n':' · ')+comparison
}
function querySaved(warm=false,refresh=false,start=room.tripStart,group=room.flight){
 const {from,adults}=group,to=room.flight.to
 const params=new URLSearchParams({mode:'saved',from,to,start:start||departures(flightMembers(room),room.duration).find(d=>d>=flightToday()),duration:room.duration,adults:adults||room.members.length,refresh:refresh?'1':'0'})
 if(warm)params.set('warm','1')
 return api('/trip-search/'+id+'?'+params,{})
}
const airportCity=code=>airportAreas[code]?.[0]||airportList?.find(a=>a[0]===code)?.[1]||code
const minuteOf=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
function groupLegs(q){
 return `가는 편 ${esc(q.depart)} ${esc(q.time)} → ${esc(q.arrive)} ${esc(q.landing)}<br>오는 편 ${esc(q.returnFrom)} ${esc(q.back)} → ${esc(q.returnTo)} ${esc(q.returnLanding)}`
}
function renderGroupFlights(panel,groups,starts,nextUrl){
 const f=room.flight
 const offers=new Map(),plans=new Map()
 let fixed=f.chosen||'',manual=null,serial=0
 panel.innerHTML=`<form id="multiAir">
 <h2>${esc(airportCity(f.to))} 합류 · ${room.members.length}명</h2>
 <p>${groups.map(g=>esc(airportCity(g.from))+' '+g.adults+'명').join(' · ')}</p>
 <div class="airports timeBands">${['가는 편 출발','오는 편 출발'].map((t,i)=>`<label>${t}<select data-band>${windows.map(([v,label])=>`<option value="${v}" ${v===f.bands?.[i]?'selected':''}>${label}</option>`).join('')}</select></label>`).join('')}</div>
 <div id="dateFares" class="fareComparison"></div>
 <div id="groupChoices"></div>
 <button type="button" class="outline" id="checkAir">다시 조회</button>
 <div class="flightActions"><a class="skipFlight" href="${nextUrl}">${f.groups?'기존 항공편 유지':'항공권 선택 건너뛰기'}</a><button type="submit" class="primary" disabled>저장 · 숙소 선택 →</button></div>
 <small id="flightError" role="alert"></small></form>`
 const form=$('#multiAir'),chart=$('#dateFares'),details=$('#groupChoices')
 const bands=()=>Array.from(form.querySelectorAll('[data-band]'),el=>el.value)
 const submit=form.querySelector('[type=submit]')
 let date,picks
 function calculate(d){
  const ranges=bands()
  const lists=offers.get(d).map((rows,i)=>{
   const group=groups[i]
   const filtered=rows.filter(q=>q.landing&&q.back&&q.returnLanding&&inFlightBand(minuteOf(q.time),ranges[0])&&inFlightBand(minuteOf(q.back),ranges[1])&&minuteOf(q.landing)>minuteOf(q.time)&&minuteOf(q.returnLanding)>minuteOf(q.back))
   return filtered.map(q=>({...q,from:group.from,adults:group.adults,total:q.price*group.adults,land:minuteOf(q.landing),returnLeave:minuteOf(q.back)}))
  })
  const choice=groupChoice(lists)
  plans.set(d,{lists,choice})
 }
 function render(){
  const ranked=starts.filter(d=>plans.get(d)?.choice).sort((a,b)=>{
   const x=plans.get(a).choice,y=plans.get(b).choice
   return x.score-y.score||x.cost-y.cost
  })
  date=fixed||ranked[0]||starts[0]
  const max=Math.max(1,...ranked.map(d=>plans.get(d).choice.cost))
  const scroll=chart.querySelector('.fareColumns')?.scrollLeft||0
  const offsets=[...details.querySelectorAll('.fareColumns')].map(el=>el.scrollLeft)
  chart.innerHTML=`<h3>출발일별 전체 왕복 총액</h3><div class="fareRange"><b>${ranked.length?short(ranked[0])+' 출발 추천':''}</b><span>${plans.size} / ${starts.length}일 조회</span></div>
   <div class="fareColumns">${starts.map(d=>{
    const choice=plans.get(d)?.choice
    return `<button type="button" data-start="${d}" aria-pressed="${date===d}"><span class="fareScale"><span style="height:${choice?choice.cost/max*100:0}%"><b>${choice?won(choice.cost):plans.has(d)?'합산 불가':'조회 중'}</b></span></span><strong>${short(d)} 출발</strong><span>${short(dateAt(d,room.duration-1))} 귀국</span></button>`
   }).join('')}</div>`
  chart.querySelector('.fareColumns').scrollLeft=scroll
  const plan=plans.get(date)
  picks=manual||plan?.choice?.picks||[]
  submit.disabled=!picks.length
  if(!plan){details.textContent='출발지별 왕복 항공편을 조회하고 있어요.';return}
  details.innerHTML=groups.map((g,i)=>{
   const list=plan.lists[i],pick=picks[i]||list[0]
   const high=Math.max(1,...list.map(q=>q.total))
   return `<section><h3>${esc(airportCity(g.from))} 출발 · ${g.adults}명</h3><p>${esc(g.names.join(' · '))}</p>
   ${pick?`<div class="fareComparison"><output>${groupLegs(pick)}<br><b>${won(pick.total)}</b> · 1인 ${won(pick.price)} · ${pick.url?.startsWith('https://')?`<a href="${esc(pick.url)}" target="_blank" rel="noopener noreferrer">${esc(pick.source)} ↗</a>`:esc(pick.source)}</output>
   <div class="fareColumns">${list.map((q,j)=>`<button type="button" data-group="${i}" data-choice="${j}" aria-pressed="${q===pick}"><span class="fareScale"><span style="height:${q.total/high*100}%"><b>${won(q.total)}</b></span></span><strong>${esc(q.time)} 출발</strong><span>${esc(q.landing)} 도착</span><span>${esc(q.back)} 귀국</span><small>${esc(q.source)}</small></button>`).join('')}</div></div>`:'<p>공항과 왕복 시각이 모두 확인된 운임이 없어요. 출발 시간대를 넓히거나 다른 날짜를 선택해 주세요.</p>'}</section>`
  }).join('')
  details.querySelectorAll('.fareColumns').forEach((el,i)=>el.scrollLeft=offsets[i]??0)
  if(picks.length){
   const total=picks.reduce((sum,q)=>sum+q.total,0)
   details.insertAdjacentHTML('afterbegin',`<div class="groupTotal"><b>${short(date)} 출발 · 총 ${won(total)}</b></div>`)
  }
 }
 function reset(){
  fixed='';manual=null
  for(const d of offers.keys())calculate(d)
  render()
 }
 chart.onclick=e=>{
  const b=e.target.closest('[data-start]')
  if(b){fixed=b.dataset.start;manual=null;render()}
 }
 details.onclick=e=>{
  const b=e.target.closest('[data-group]')
  if(!b||!picks.length)return
  const i=Number(b.dataset.group)
  fixed=date;manual=[...picks]
  manual[i]=plans.get(date).lists[i][Number(b.dataset.choice)]
  render()
  details.querySelectorAll('[aria-pressed=true]').forEach(el=>{el.parentElement.scrollLeft=el.offsetLeft-el.parentElement.offsetLeft})
 }
 form.onchange=reset
 async function load(refresh){
  const token=++serial
  offers.clear();plans.clear();reset()
  const queue=[...starts]
  async function worker(){
   while(queue.length&&token===serial&&form.isConnected){
    const d=queue.shift()
    const lists=await Promise.all(groups.map(g=>querySaved(false,refresh,d,g).then(r=>r.all||[]).catch(()=>[])))
    if(token!==serial||!form.isConnected)return
    offers.set(d,lists);calculate(d)
    if(!refresh&&f.chosen===d&&f.groups&&plans.get(d).choice&&!manual&&!fixed){
     const selected=plans.get(d).lists.map((list,i)=>list.find(q=>['time','back','arrive','landing','source','price'].every(k=>q[k]===f.groups[i][k])))
     if(selected.every(Boolean)){fixed=d;manual=selected}
    }
    render()
   }
  }
  await Promise.all(Array.from({length:Math.max(1,Math.floor(5/groups.length))},worker))
 }
 $('#checkAir').onclick=()=>load(true)
 form.onsubmit=async e=>{
  e.preventDefault()
  if(!picks.length)return
  const total=picks.reduce((sum,q)=>sum+q.total,0)
  const {begin,finish}=groupWindow(picks)
  if(room.duration===1&&Math.max(begin,540)>=finish){$('#flightError').textContent='당일 여행에 쓸 시간이 없어요.';return}
  submit.disabled=true
  try{
   await save({tripStart:date,flight:{...f,chosen:date,prices:{[date]:total},bands:bands(),priority:'balance',groups:picks,flights:{}}})
   location.href=nextUrl
  }catch(e){$('#flightError').textContent=e.message;submit.disabled=false}
 }
 load(false)
}
async function renderFlights(){
 const nextUrl='?room='+encodeURIComponent(id)+'&view=hotels'
 const adults=room.members.length
 const airportStorageKey='airports:'+id
 const from=room.flight?.from,to=room.flight?.to
 document.title=room.title+' · 항공편 선택'
 app.innerHTML=`<section class="roomOverview"><h1>항공편 선택</h1>
 <a href="?room=${encodeURIComponent(id)}">← 날짜·공항 수정</a>
 <div id="flightPanel" class="flightPage"></div></section>`
 const panel=$('#flightPanel')
 panel.addEventListener('wheel',e=>{
  const columns=e.target.closest('.fareColumns')
  if(!columns||e.ctrlKey||e.shiftKey||Math.abs(e.deltaY)<=Math.abs(e.deltaX))return
  const left=columns.scrollLeft
  columns.scrollLeft+=e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?columns.clientWidth:1)
  if(left!==columns.scrollLeft)e.preventDefault()
 },{passive:false})
 if(!from||!to||!room.duration){
  panel.innerHTML=`<p>1단계에서 여행 일수와 공항을 저장해 주세요.</p><a href="${nextUrl}">항공편 건너뛰기 →</a>`
  return
 }
 await loadAirports().catch(()=>{})
 if(!panel.isConnected)return
 const openDates=!room.tripStart&&room.members.every(flexible)
 const today=flightToday()
 const starts=departures(flightMembers(room),room.duration).filter(d=>room.tripStart||d>=today)
 if(!starts.length){panel.textContent='여행 가능한 출발일이 없어요. 1단계에서 날짜를 확인해 주세요.';return}

 const groups=flightGroups(room.members,room.flight.fallback||from)
 if(groups.length>1)return renderGroupFlights(panel,groups,starts,nextUrl)
 const old=(room.flight?.adults??1)===adults&&from===room.flight?.from&&to===room.flight?.to?room.flight:null
 panel.innerHTML=`<form id="flightForm">
 <input type="hidden" name="from" value="${esc(from)}"><input type="hidden" name="to" value="${esc(to)}">
  <div id="dateFares" class="fareComparison"></div>
  <div id="searchedFlights"></div>
  <div class="airports timeBands">${['가는 편 출발','오는 편 출발'].map(label=>`<label>${label}<select data-band>${windows.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label>`).join('')}</div>
 <h3>일정에 반영할 직항편</h3>
 <div id="publicDeals"></div><div id="cheapDates" role="status"></div>
 <div class="fareTools" ${starts.length===1?"hidden":""}><label><input type="radio" name="chosen" value="" checked> 날짜 자동 추천</label>
 <select id="fareOrder" aria-label="항공권 정렬"><option value="date">날짜순</option><option value="price">낮은 가격순</option><option value="time">짧은 시간순</option></select></div>
 <div class="fareRows">${starts.map(d=>`<section class="fareItem">
 <label><input type="radio" name="chosen" value="${d}" ${starts.length===1||old?.chosen===d?'checked':''}> ${d} ~ ${dateAt(d,room.duration-1)}</label>
 <div class="fareInputs">
 ${['가는 편','오는 편'].map((title,i)=>`<label>${title}<span class="legField"><select data-leg="${i}" disabled><option>공항을 선택하세요</option></select><span aria-hidden="true"></span></span></label>`).join('')}
 </div><div class="ranks"></div><span class="fareLink"></span>
 <label class="manualFare">${adults}인 왕복 총액(원)<input type="number" min="1" step="1" inputmode="numeric" data-fare="${d}" placeholder="금액" value="${old?.prices[d]||''}"><small></small></label><output></output><div class="fareLoader" role="status">항공편 조회 중</div></section>`).join('')}</div>
 <button class="outline" type="button" id="checkAir">운임·시간표 다시 조회</button>
 <output id="fareStatus"></output>
 <small id="flightError" role="alert"></small>
 <div class="flightActions"><button class="skipFlight" type="button">${old?.flights?'기존 항공편 유지':'항공권 선택 건너뛰기'}</button>
 <button class="primary" type="submit">다음 · 숙소 선택 →</button></div>
 </form>`
 panel.querySelector('.skipFlight').onclick=()=>location.href=nextUrl
 const form=$('#flightForm')
 form.onsubmit=async e=>{
  e.preventDefault()
  const button=form.querySelector('.primary')
  if(button.disabled)return
  button.disabled=true
  try{
   await applyFlight(Object.fromEntries(new FormData(form)))
   localStorage.removeItem(airportStorageKey)
   button.disabled=false
   location.href=nextUrl
  }catch(err){$('#flightError').textContent=err.message;button.disabled=false}
 }
 async function applyFlight({from,to,chosen}){
  from=from.toUpperCase()
  to=to.toUpperCase()
  if(from===to)throw Error('서로 다른 공항을 선택하세요.')
  const prices=Object.fromEntries(rows.filter(r=>r.value).map(r=>[r.dataset.fare,Number(r.value)]))
  if(!chosen&&preferredDate)chosen=preferredDate
  if(openDates&&!chosen)chosen=cheapestRow()?.dataset.fare||''
  const times=Object.fromEntries(rows.filter(r=>timesOf(r).some(Boolean)).map(r=>[r.dataset.fare,timesOf(r)]))
  const flights=Object.fromEntries(rows.filter(r=>selected(r).some(Boolean)).map(r=>[r.dataset.fare,selected(r)]))
  const [out,back]=flights[chosen]||[]
  if(room.duration===1&&out&&back&&Math.max(540,out.land+120)>=back.leave-210)throw Error('당일 일정에 쓸 시간이 없어요. 항공편을 바꿔 주세요.')
  await save({...(chosen?{tripStart:chosen}:{}),flight:{from,fallback:old?.fallback||from,to,adults,prices,sources,times,flights,bands:bands.map(el=>el.value),chosen,duration:room.duration,country:room.country,cities:JSON.stringify(cities())}})
 }
 const [outbound,inbound]=form.querySelectorAll('[data-band]')
 const bands=[outbound,inbound]
 const cacheKey='flightResults:'+id
 const signature=()=>JSON.stringify(['web-only',adults,room.country,room.duration,starts,form.elements.from.value,form.elements.to.value])
 let cached=JSON.parse(localStorage.getItem(cacheKey)||'null')
 if(cached?.signature!==signature())cached=null
 if(cached&&old?.bands&&JSON.stringify(cached.bands)!==JSON.stringify(old.bands))cached=null
 const preferred=old?.bands||cached?.bands||['','']
 if(cached?.bands?.[2])cached=null
 bands.forEach((el,i)=>{el.value=preferred[i]||''})
 const list=$('#searchedFlights')
 let offers=[]
 const matches=(t,i)=>inFlightBand(Number(t.slice(0,2))*60+Number(t.slice(3)),bands[i].value)
 function showOffers(){
  const seen=new Set()
  const unique=offers.filter(q=>{
   const key=[q.source,q.time,q.back,q.price].join('/')
   if(seen.has(key)||!matches(q.time,0)||q.back&&!matches(q.back,1))return false
   seen.add(key)
   return true
  })
  const chart=bands[1].value?unique.filter(q=>q.back):unique
  list.innerHTML=`<h3>${short(shown)} 출발 · 1인 왕복 운임</h3>`
  if(!chart.length){
   list.insertAdjacentHTML('beforeend','<p>선택한 시간대에 맞는 운임이 없어요.</p>')
   return
  }
  const max=Math.max(...chart.map(q=>q.price))
  const barHeight=price=>price/max*100
  const graph=document.createElement('div')
  graph.className='fareComparison'
  graph.innerHTML=`<div class="fareRange"><b>최저 ${won(chart[0].price)}</b><span>${chart.length}건 · 최고 ${won(max)}</span></div>
   <output aria-live="polite"></output>
   <div class="fareColumns">${chart.map((q,i)=>`<button type="button" aria-label="${esc(q.source)} 가는 편 ${esc(q.time)} 오는 편 ${esc(q.back||'미확인')} ${won(q.price)}" data-index="${i}">
    <span class="fareScale"><span style="height:${barHeight(q.price)}%"><b>${won(q.price)}</b></span></span>
    <strong>${esc(q.time)}</strong><span>${esc(q.back||'미확인')}</span><small>${esc(q.source)}</small>
   </button>`).join('')}</div>`
  list.querySelector('h3').after(graph)
  const columns=graph.querySelector('.fareColumns')
  function highlight(index){
   const q=chart[index]
   const name=q.url?`<a href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">${esc(q.source)} ↗</a>`:esc(q.source)
   graph.querySelector('output').innerHTML=`<b>${won(q.price)}</b> · ${name}<br>가는 편 ${esc(q.time)} · 오는 편 ${esc(q.back||'미확인')}`
   for(const b of columns.children)b.setAttribute('aria-pressed',String(Number(b.dataset.index)===index))
  }
  columns.onclick=e=>{
   const b=e.target.closest('button')
   if(b)highlight(Number(b.dataset.index))
  }
  highlight(0)
 }
 const dateGraph=$('#dateFares')
 const results=new Map()
 let preferredDate='',generation=0,shown=''
 function renderDates(){
  const best=starts.map(d=>results.get(d)?.find(q=>matches(q.time,0)&&(!bands[1].value||q.back&&matches(q.back,1))))
  const prices=best.map(q=>q?.price||Infinity)
  const low=Math.min(...prices),high=Math.max(1,...prices.filter(Number.isFinite))
  preferredDate=Number.isFinite(low)?starts[prices.indexOf(low)]:''
  const selected=form.elements.chosen.value||preferredDate||starts[0]
  const count=results.size
  const scroll=dateGraph.querySelector('.fareColumns')?.scrollLeft||0
  dateGraph.innerHTML=`<h3>출발일별 1인 왕복 최저가</h3>
   <div class="fareRange"><b>${preferredDate?short(preferredDate)+' 출발 · '+won(low):count===starts.length?'조건에 맞는 운임 미확인':'항공편 조회 중'}</b>
   <span>${count} / ${starts.length}일 조회</span></div>
   <div class="fareColumns">${starts.map((d,i)=>{
    const q=best[i]
    return `<button type="button" data-start="${d}" aria-pressed="${selected===d}">
     <span class="fareScale"><span style="height:${q?q.price/high*100:0}%"><b>${q?won(q.price):results.has(d)?'미확인':'조회 중'}</b></span></span>
     <strong>${short(d)} 출발</strong><span>${short(dateAt(d,room.duration-1))} 귀국</span><small>${q?esc(q.time):'–'}</small></button>`
   }).join('')}</div>`
  dateGraph.querySelector('.fareColumns').scrollLeft=scroll
  const next=results.get(selected)
  if(shown===selected&&offers===next)return
  shown=selected
  offers=next||[]
  if(offers.length)showOffers()
  else list.textContent=short(selected)+(next?' 출발 운임 미확인':' 출발 항공편 조회 중')
 }
 dateGraph.onclick=e=>{
  const button=e.target.closest('[data-start]')
  if(!button)return
  form.elements.chosen.value=button.dataset.start
  renderDates()
  compareFares()
  rememberResults()
 }
 async function loadOffers(refresh=false){
  if(room.duration===1){list.textContent='당일 여행은 직항 시간표만 제공해요.';return}
  const current=++generation
  results.clear()
  shown=''
  renderDates()
  const remaining=[...starts]
  async function worker(){
   while(remaining.length&&current===generation&&form.isConnected){
    const d=remaining.shift()
    const res=await querySaved(false,refresh,d).catch(()=>null)
    if(current!==generation||!form.isConnected)return
    results.set(d,res?.all||[])
    renderDates()
   }
  }
  await Promise.all(Array.from({length:Math.min(5,starts.length)},worker))
 }
 const matchesBand=(f,i)=>inFlightBand(f.leave,bands[i].value)
 const rows=[...form.querySelectorAll('[data-fare]')]
 const item=r=>r.closest('.fareItem')
 const busy=(r,value)=>item(r).setAttribute('aria-busy',String(value))
 const legs=r=>[...item(r).querySelectorAll('[data-leg]')]
 const selected=r=>legs(r).map(el=>el.selectedOptions[0]?.flight||null)
 const timesOf=r=>selected(r).map(f=>f?.minutes||null)
 function fillFlights(options={},saved={}){
  for(const row of rows){
   const d=row.dataset.fare
   legs(row).forEach((el,i)=>{
    const previous=selected(row)[i]||saved[d]?.[i]
    el.onchange=null
    const list=(options[d]?.[i]||[]).filter(f=>matchesBand(f,i))
    el.replaceChildren()
    for(const f of list){
     const opt=new Option(flightLabel(f),f.code)
     opt.flight=f
     el.add(opt)
    }
    if(!list.length)el.add(new Option(options[d]?.[2]?.[i]?'조회된 직항편 모두 출발':'직항 시간표 미확인',''))
    if(previous&&list.some(f=>f.code===previous.code))el.value=previous.code
    el.disabled=!list.length
   })
  }
 }

 const total=r=>{const [a,b]=timesOf(r);return a&&b?a+b:Infinity}
 function rankText(f){
  return (f.airline||f.code.slice(0,2))+' '+(f.rank?f.rank+'위':f.week?'순위 미확인':'조회 불가')
 }
 function summarize(r){
  for(const el of legs(r)){
   const f=el.selectedOptions[0]?.flight,field=el.nextElementSibling
   if(!f){field.replaceChildren();continue}
   field.innerHTML=`<span class="legCarrier">${esc(f.airline||'')} <b>${esc(f.code)}</b><small>${esc(airportRoute(f))}</small></span><span class="legClock">${clockTime(f.leave)} → ${clockTime(f.land)}</span><span class="legDuration">${flightTime(f.minutes)}</span>`
  }
  const pair=selected(r).filter(Boolean)
  item(r).querySelector('.ranks').innerHTML=pair.length?esc([...new Set(pair.map(rankText))].join(' / '))+' · '+sourceLink('services-travel-airlines',pair.find(f=>f.week)?.week,'ko-kr'):''
  item(r).querySelector('output').textContent=r.value?fareSummary(Number(r.value),adults):''
 }
 const cheap=$('#cheapDates')
 const priced=r=>Number.isSafeInteger(Number(r.value))&&Number(r.value)>0
 const cheapestRow=()=>rows.filter(priced).sort((a,b)=>Number(a.value)-Number(b.value))[0]
 function recommend(){
  cheap.replaceChildren()
  if(rows.length<2||!valid())return
  if(rows.some(r=>item(r).getAttribute('aria-busy')==='true')){
   cheap.textContent='가능한 출발일별 운임을 비교하고 있어요.'
   return
  }
  const best=cheapestRow(),count=rows.filter(priced).length
  const scope=openDates?'내일부터 30일간':'여행 가능한 출발일'
  if(!best){
   if(room.duration>1)return
   cheap.textContent=scope+'의 참가자 전체 운임을 확인하지 못했어요.'
   return
  }
  const start=best.dataset.fare,total=Number(best.value)
  const dates=start+' ~ '+dateAt(start,room.duration-1)
  const ties=rows.filter(r=>Number(r.value)===total).length-1
  cheap.innerHTML=`<small>${scope} · ${rows.length}일 중 ${count}일 운임 확인</small>
   <strong>${count===1?'운임 확인':'조회 최저가'} · ${dates}${ties?' 외 '+ties+'일':''}</strong>
   <span>${adults}인 총 ${won(total)}${adults>1?' · 1인 약 '+won(Math.round(total/adults)):''}</span>
   <button class="outline" type="button">이 날짜 선택</button>`
  cheap.querySelector('button').onclick=()=>{
   const radio=item(best).querySelector('[name=chosen]')
   radio.click()
   item(best).scrollIntoView({block:'start'})
  }
 }
 function compareFares(){
  const sort=$('#fareOrder').value
  const score=r=>sort==='price'?Number(r.value)||Infinity:sort==='time'?total(r):0
  const sorted=[...rows].sort((a,b)=>score(a)-score(b)||a.dataset.fare.localeCompare(b.dataset.fare))
  sorted.forEach((r,i)=>{
   item(r).style.order=i
   summarize(r)
  })
  recommend()
 }
 $('#fareOrder').onchange=()=>{compareFares();$('.fareRows').scrollTop=0}
 $('.fareRows').addEventListener('change',e=>{
  if(e.target.matches('[data-leg]')){e.target.closest('.fareItem').querySelector('[name=chosen]').checked=true;renderDates()}
  compareFares()
 })
 $('.fareRows').addEventListener('input',e=>{
  if(e.target.type==='number'){
   const r=e.target.closest('.fareItem').querySelector('[data-fare]')
   summarize(r)
    recommend()
  }
 })
 const fields=[form.elements.from,form.elements.to]
 const check=$('#checkAir'),status=$('#fareStatus'),submit=form.querySelector('.primary')
 let revision=0,timer
 const sources={}
 const dealsPanel=$('#publicDeals')
 let publicRows=[]
 function showPublic(){
  dealsPanel.replaceChildren()
  if(!valid())return
  const chosen=form.elements.chosen.value
  const list=publicRows.filter(d=>!chosen||chosen===d.start)
  if(!list.length)return
  const details=document.createElement('details')
  details.open=true
  details.innerHTML='<summary>공개 왕복 특가 · 1인 참고가</summary><small>시간대 필터와 별개예요. 일행 전체 요금과 잔여 좌석은 판매처에서 확인하세요.</small>'+list.map(d=>{
   const route=airportRoute(d)
   const line=(i,time)=>esc(d.codes?.[i]||'')+' '+esc(time||'시간 미확인')
   return `<a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer"><span><b>${esc(d.source)} · ${esc(route)}</b><small>${short(d.start)} ~ ${short(d.end)}</small>${d.codes?'<small>'+line(0,d.out)+'<br>'+line(1,d.inbound)+'</small>':''}</span><strong>${won(d.price)} ↗</strong></a>`
  }).join('')
  dealsPanel.append(details)
 }
 async function loadPublic(refresh=false){
  const [from,to]=codes(),current=revision
  try{
   const {deals,failed}=await api('/travel/'+id+'?'+new URLSearchParams({provider:'public',from,to,refresh:refresh?'1':'0'}))
   if(current!==revision||!dealsPanel.isConnected)return
   publicRows=deals
   showPublic()
   if(!deals.length)dealsPanel.textContent=failed?'일부 공개 특가를 확인하지 못했어요.':'날짜가 일치하는 공개 왕복 특가가 없어요.'
   rememberResults()
  }catch{if(current===revision)dealsPanel.textContent='공개 특가를 불러오지 못했어요.'}
 }
 form.addEventListener('change',showPublic)
 function mark(row,kind){
  const d=row.dataset.fare
  sources[d]=kind
  row.parentElement.querySelector('small').textContent=kind==='pair'?'AirHint · 편도 합산':kind==='round'?'AirHint · 왕복':''
 }
 for(const row of rows){
  const source=old?.sources?.[row.dataset.fare]
  if(source&&!['pair','round'].includes(source))row.value=''
  mark(row,['pair','round'].includes(source)?source:null)
  row.oninput=()=>{mark(row,null);linkSearch(row)}
 }
 const codes=()=>fields.map(f=>f.value.toUpperCase())
 const valid=()=>codes().every(c=>/^[A-Z]{3}$/.test(c))&&codes()[0]!==codes()[1]
 compareFares()
 function linkSearch(row){
  if(!valid())return
  const d=row.dataset.fare
  const link=document.createElement('a')
  link.href='https://www.kayak.co.kr/flights/'+codes().join('-')+'/'+d+'/'+dateAt(d,room.duration-1)+'?sort=price_a'
  link.target='_blank'
  link.rel='noopener noreferrer'
  link.textContent='카약에서 검색 ↗'
  const links=item(row).querySelector('.fareLink')
  links.replaceChildren(link)
  if(!local)return
  const trip=document.createElement('button')
  trip.type='button'
  trip.className='outline'
  trip.textContent='트립닷컴에서 '+adults+'인 검색 ↗'
  trip.onclick=async()=>{
   const [from,to]=codes()
   if(!valid())return
   const params=new URLSearchParams({from,to,start:d,duration:room.duration,adults})
   trip.disabled=true
   trip.textContent='Chrome에서 검색 중…'
   try{
    const result=await api('/trip-search/'+id+'?'+params,{})
    notify(result.message)
   }catch{notify('트립닷컴 검색을 시작하지 못했어요. 방 정보를 확인하세요.')}
   finally{
    trip.disabled=false
    trip.textContent='트립닷컴에서 '+adults+'인 검색 ↗'
   }
  }
  links.prepend(trip)
 }
 function rememberResults(){
  if(!valid()||rows.some(r=>item(r).getAttribute('aria-busy')==='true'))return
  const results=rows.map(r=>({
   price:r.value,source:sources[r.dataset.fare],
   options:legs(r).map(el=>Array.from(el.options,o=>o.flight).filter(Boolean)),
   indices:legs(r).map(el=>el.selectedIndex),
   note:r.parentElement.querySelector('small').textContent,placeholder:r.placeholder
  }))
  const data={signature:signature(),publicRows,bands:bands.map(el=>el.value),chosen:form.elements.chosen.value,results}
  try{localStorage.setItem(cacheKey,JSON.stringify(data))}catch{notify('브라우저 저장 공간이 부족해 조회 결과를 저장하지 못했어요.')}
 }
 function restoreResults(){
  fillFlights(Object.fromEntries(rows.map((r,i)=>[r.dataset.fare,cached.results[i].options])))
  rows.forEach((row,i)=>{
   const result=cached.results[i]
   row.value=result.price
   row.placeholder=result.placeholder
   mark(row,result.source)
   row.parentElement.querySelector('small').textContent=result.note
   legs(row).forEach((el,j)=>{
    el.selectedIndex=result.indices[j]
    el.onchange?.()
   })
   linkSearch(row)
  })
  form.elements.chosen.value=cached.chosen
  if(cached.publicRows){publicRows=cached.publicRows;showPublic()}else loadPublic()
  compareFares()
 }
 $('.fareRows').addEventListener('change',rememberResults)
 $('.fareTools input').addEventListener('change',rememberResults)
 form.addEventListener('click',e=>{
  if(e.target.matches('input[name=chosen]')&&valid()){renderDates();search(true)}
 })
 async function search(refresh=false){
  clearTimeout(timer)
  if(!valid()||!check.isConnected)return
  const [from,to]=codes()
  const current=++revision
  const query={from,to,refresh:refresh?'1':'0'}
  publicRows=[]
  dealsPanel.textContent='공개 특가를 찾고 있어요.'
  check.disabled=submit.disabled=true
  status.textContent=''
  for(const r of rows){
   busy(r,true)
   if(sources[r.dataset.fare]){r.value='';mark(r,null)}
  }
  recommend()
  const timetable=api('/travel/'+id+'?'+new URLSearchParams({...query,provider:'schedule'})).catch(()=>({}))
  const deals=loadPublic(refresh)
  const months=new Set()
  if(adults===1&&!airportAreas[from]&&!airportAreas[to]){
   for(const row of rows){
    const start=row.dataset.fare,month=start.slice(0,7)
    if(months.has(month))continue
    months.add(month)
    const result=await api('/travel/'+id+'?'+new URLSearchParams({...query,start,provider:'web'})).catch(()=>null)
    if(current!==revision)return
    for(const r of rows){
     const d=r.dataset.fare
     if(!r.value&&result?.prices?.[d]){
      r.value=result.prices[d]
      mark(r,result.sources[d])
     }
    }
   }
  }
  const [options]=await Promise.all([timetable,deals])
  if(current!==revision||!check.isConnected)return
  fillFlights(options,old?.from===from&&old?.to===to?old.flights:{})
  for(const row of rows){
   linkSearch(row)
   busy(row,false)
  }
  check.disabled=submit.disabled=false
  compareFares()
  rememberResults()
 }
 for(const band of bands)band.onchange=()=>{
  if(!valid())return
  shown=""
  renderDates()
  rows.forEach(r=>busy(r,true))
  revision++
  clearTimeout(timer)
  for(const r of rows){
   r.value=''
   mark(r,null)
   legs(r).forEach(el=>{el.disabled=true;el.replaceChildren(new Option('조회 중…'))})
  }
  compareFares()
  check.disabled=submit.disabled=true
  timer=setTimeout(()=>search(true),550)
 }
 check.onclick=()=>{loadOffers(true);search(true)}
 if(valid()){
  if(cached)restoreResults()
  else search()
  loadOffers()
 }
}
const clockTime=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')
const won=n=>n.toLocaleString('ko-KR')+'원'
const unitTerms={
 '滞在時に宿泊施設へお支払いください':'숙소에서 결제','前払い不要':'선결제 없음','前払いが必要':'선결제 필요','キャンセル無料':'무료 취소','返金不可':'환불 불가','朝食込み':'조식 포함','朝食付き':'조식 포함','朝食なし':'조식 미포함','喫煙可':'흡연 가능','禁煙':'금연','喫煙':'흡연',
 'スタンダード':'스탠다드 ','スーペリア':'수페리어 ','デラックス':'디럭스 ','エコノミー':'이코노미 ','モデレート':'모더레이트 ','ファミリー':'패밀리','トリプル':'트리플','ツイン':'트윈','フォース':'4인','4人部屋':'4인실','和洋室':'일본식·서양식 혼합 객실','和室':'일본식 객실','スイート':'스위트','アパートメント':'아파트','スタジオ':'스튜디오','ルーム':'룸',
 'ソファベッド':'소파베드','二段ベッド':'이층 침대','エキストラベッド':'간이 침대','セミダブル':'세미 더블','シングル':'싱글','ダブル':'더블','クイーン':'퀸','キング':'킹','ベッド':'침대','布団':'요이불','または':' 또는 ','専用バスルーム':'전용 욕실','共用バスルーム':'공용 욕실','部屋':'객실'
}
const unitPattern=new RegExp(Object.keys(unitTerms).sort((a,b)=>b.length-a.length).join('|'),'g')
function koreanUnit(text){
 if(!/[ぁ-ヿ一-龯]/.test(text))return text
 return text.normalize('NFKC').replace(unitPattern,k=>unitTerms[k])
  .replace(/(싱글|더블|퀸|킹)(?=\s*\d+台)/g,'$1침대')
  .replace(/(\d+)台/g,' $1개').replace(/(\d+)名/g,' $1명').replace(/ +/g,' ').trim()
}
function hotelPrice(h){
 return `<span class="hotelPrice"><strong>총 ${won(h.total)}</strong><span>1인 약 ${won(Math.round(h.total/h.adults))}</span></span>`
}
function distanceKm([x,y],[a,b]){
 const rad=Math.PI/180
 const h=Math.sin((y-b)*rad/2)**2+Math.cos(y*rad)*Math.cos(b*rad)*Math.sin((x-a)*rad/2)**2
 return 12742*Math.asin(Math.min(1,Math.sqrt(h)))
}
function renderHotels(route){
 const next='?room='+encodeURIComponent(id)+'&view=route'
 const adults=room.members.length
 const start=route?.start,end=route?.end
 const old=room.hotel?.start===start&&room.hotel?.end===end?room.hotel:null
 const areas=cities()
 const current=old?.city||route?.days.find(d=>d.city)?.city||areas[0]
 const message=room.duration===1?'당일치기 여행이라 숙박이 필요하지 않아요.':!adults?'참가자를 먼저 등록해 주세요.':!start?'숙소를 찾으려면 여행 날짜를 먼저 정해 주세요.':!areas.length?'여행 도시를 먼저 선택해 주세요.':''
 app.innerHTML=`<section class="roomOverview hotelPage">
 <h1>숙소 선택</h1>
 ${message?`<p>${message}</p>`:`<p>${start} ~ ${end} · ${room.duration-1}박 · 성인 ${adults}명</p>
 <div class="hotelTools"><label>숙박 도시<select id="hotelCity">${areas.map(c=>`<option ${c===current?'selected':''}>${esc(c)}</option>`).join('')}</select></label>
 <label>정렬<select id="hotelSort"><option value="near">거리순</option><option value="cheap">낮은 가격순</option><option value="rank">추천순</option></select></label></div>
 <p id="hotelInfo" role="status"></p>
 <div id="hotelList"></div>`}
 <div class="flightActions"><a href="${esc(next)}">${old?'기존 숙소로 요약 보기':'숙소 선택 건너뛰기'}</a>
 ${message?'':'<button class="primary" id="chooseHotel" disabled>선택 완료 · 요약 보기 →</button>'}</div></section>`
 if(message)return
 const cityField=$('#hotelCity'),sort=$('#hotelSort'),list=$('#hotelList'),info=$('#hotelInfo'),choose=$('#chooseHotel')
 let items=[],selected,revision=0
 function draw(){
  const price=(a,b)=>a.total-b.total
  const near=(a,b)=>a.distance-b.distance||price(a,b)
  const rank=(a,b)=>(a.rank??Infinity)-(b.rank??Infinity)||near(a,b)
  items.sort({near,cheap:price,rank}[sort.value])
  list.innerHTML=items.map((h,i)=>`<label class="hotelRow"><input type="radio" name="hotel" value="${i}" ${selected===h?'checked':''}>
   <span class="hotelName"><strong>${esc(h.name)}</strong>
   ${h.original&&h.original!==h.name?'<span>'+esc(h.original)+'</span>':''}
   ${h.unit?'<span>'+esc(koreanUnit(h.unit))+'</span>':''}<span>${Number.isFinite(h.distance)?'평균 '+h.distance.toFixed(1)+' km':'거리 미확인'} · ${esc(h.area)} 추천${h.rank?' · '+(h.brand?'브랜드 ':'숙소 ')+h.rank+'위':''}</span>${sourceLink('places-accommodations',h.week)} <a href="${esc(h.link)}" target="_blank" rel="noopener noreferrer">Booking.com 객실 확인 ↗</a></span>
   ${hotelPrice(h)}</label>`).join('')
  choose.disabled=!selected
 }
 async function load(){
  const city=cityField.value,token=++revision
  items=[]
  sort.disabled=true
  selected=null
  list.replaceChildren()
  choose.disabled=true
  info.hidden=false
  info.textContent='GenRank 추천 숙소의 객실과 총액을 Booking.com에서 확인하고 있어요.'
  const names=new Set(requests().map(x=>x.place).filter(n=>places.some(p=>p.name===n&&p.city===city)))
  const points=(travelData.points||[]).filter(p=>names.has(p.name)&&p.point).map(p=>p.point)
  try{
   const result=await api('/travel/'+id+'?'+new URLSearchParams({provider:'hotels',city,start}))
   if(token!==revision||!list.isConnected)return
   items=result.items.map(h=>({...h,adults,city,start,end,country:room.country,distance:h.point&&points.length?points.reduce((sum,p)=>sum+distanceKm(h.point,p),0)/points.length:Infinity}))
   selected=items.find(h=>h.city===old?.city&&(old.genrankId?h.genrankId===old.genrankId:h.name===old.name))
   sort.disabled=!items.length
   sort.options[0].disabled=!items.some(h=>Number.isFinite(h.distance))
   if(sort.value==='near'&&sort.options[0].disabled)sort.value='cheap'
   info.hidden=items.length>0
   info.textContent=items.length?'':result.candidates?'추천 숙소 중 날짜와 인원에 맞는 객실 요금을 확인하지 못했어요.':'이 지역에 등록된 GenRank 추천 숙소가 없어요.'
   draw()
  }catch{
   if(token!==revision)return
   info.hidden=false
   info.textContent='숙박 요금을 불러오지 못했어요.'
   list.innerHTML='<button class="outline">다시 조회</button>'
   list.firstChild.onclick=load
  }
 }
 cityField.onchange=load
 sort.onchange=draw
 list.onchange=e=>{selected=items[e.target.value];choose.disabled=false}
 choose.onclick=async()=>{
  if(!selected||selected.city!==cityField.value)return
  choose.disabled=true
  try{
   const {distance,...hotel}=selected
   await save({hotel})
   location.href=next
  }catch(err){notify(err.message);choose.disabled=false}
 }
 load()
}
function summaryDates(){
 const start=room.tripStart||room.flight?.chosen||room.hotel?.start
 return start&&room.duration?[start,dateAt(start,room.duration-1)]:[]
}
async function renderTripRecap(){
 if(room.flight)await loadAirports().catch(()=>{})
 configure(false)
 const [start,end]=summaryDates()
 const f=room.flight,h=room.hotel
 const hotel=h&&h.start===start&&h.end===end?h:null
 const active=f&&(!f.chosen||f.chosen===start)?f:null
 const pair=active?.flights?.[start]
 const fare=active?.prices?.[start]
 const groups=flightGroups(room.members,f?.fallback||f?.from)
 const picked=new Map()
 for(const p of requests()){
  const city=p.city||places.find(x=>x.name===p.place)?.city||''
  if(city&&!cities().includes(city))continue
  const key=city+'|'+p.place
  if(!picked.has(key))picked.set(key,{city,name:p.place,owners:[]})
  picked.get(key).owners.push(p.name)
 }
 const heading=(title,page)=>`<div class="line"><h2>${title}</h2><a href="?room=${encodeURIComponent(id)}${page?'&amp;view='+page:''}" aria-label="${title} 수정">수정</a></div>`
 const row=(title,detail='')=>`<div class="summaryRow"><b>${title}</b>${detail?`<small>${detail}</small>`:''}</div>`
 const leg=(title,from,time,to,land)=>`<div class="recapLeg"><span>${title}</span><span>${esc(from||'')} <b>${esc(time||'미정')}</b></span><span>→</span><span>${esc(to||'')} <b>${esc(land||'미정')}</b></span></div>`
 const more=(title,body)=>body?`<details><summary>${title}</summary>${body}</details>`:''
 const flights=active?.groups?.map(p=>{
  const names=groups.find(g=>g.from===p.from)?.names||[]
  return `<div class="recapGroup"><div>${esc(airportCity(p.from))} 출발 · ${esc(names.join(', ')||p.adults+'명')}</div>
   ${leg('가는 편',p.depart,p.time,p.arrive,p.landing)}
   ${leg('오는 편',p.returnFrom,p.back,p.returnTo,p.returnLanding)}</div>`
 }).join('')||(pair?.some(Boolean)?pair.map((p,i)=>{
  const title=i?'오는 편':'가는 편'
  return p?leg(title,p.from||(i?active.to:active.from),clockTime(p.leave),p.to||(i?active.from:active.to),clockTime(p.land)):row(title+' 미선택')
 }).join('')+more('항공사·편명',pair.filter(Boolean).map(p=>esc(flightLabel(p))).join('<br>')):row('항공편 미선택',active?.from&&active.to?esc(airportCity(active.from)+' ↔ '+airportCity(active.to)):''))
 const costs=[
  fare?row('항공권 '+won(fare),active.groups?.map(p=>esc(airportCity(p.from))+' 출발 · '+won(p.total)+' · 1인 '+won(p.price)).join('<br>')):'',
  hotel?.total?row('숙박 '+won(hotel.total),'1인 약 '+won(Math.round(hotel.total/hotel.adults))):''
 ].join('')
 document.title=room.title+' · 여행 요약'
 app.innerHTML=`<section class="roomOverview tripSummary tripRoute recap">
  <div class="recapHead"><div>
   <h1>${esc(room.title)}</h1>
   <div class="recapDate">${start?start+(end!==start?' – '+end:''):'날짜 미정'}</div>
   <div>${esc([...cities(),room.duration?durationLabel(room.duration):'',room.members.length+'명'].filter(Boolean).join(' · '))} · <a href="?room=${encodeURIComponent(id)}">날짜·참가자 수정</a></div>
   <small>${esc(room.members.map(m=>m.name).join(' · '))}</small>
  </div>${more((fare&&hotel?.total?'항공권 · 숙박 합계':fare?'왕복 항공권':'숙박비')+' <b>'+won((fare||0)+(hotel?.total||0))+'</b>',costs)}</div>
  <section>${heading('항공편','flights')}${flights}</section>
  <section>${heading('숙소','hotels')}
   ${hotel?row(esc(hotel.name),esc(hotel.address||hotel.city||''))+more('객실 정보',esc(koreanUnit(hotel.unit||''))):row(room.duration===1?'당일치기':'숙소 미선택')}</section>
  <section>${heading('담은 장소 '+picked.size+'곳','plan')}
   ${[...picked.values()].map(p=>`<div class="summaryRow recapPlace"><div><b>${label(p.name)}</b>${p.city?'<small>'+esc(p.city)+'</small>':''}</div><span>${esc(p.owners.join(' · '))}</span></div>`).join('')||row('아직 담은 장소가 없어요.')}</section>
 </section>`
}
let travelKey='',travelData
async function prepareHotels(){
 configure(false)
 const key=JSON.stringify([room.country,room.cities,commonDays(planningMembers(room)),requests().map(p=>[p.place,p.city])])
 if(key!==travelKey){
  app.innerHTML='<p role="status">영업시간과 장소 사이의 도로 경로를 확인하고 있어요.</p>'
  const version=room.version
  const result=await api('/travel/'+id).catch(()=>({}))
  if(room.version!==version)return
  travelKey=key
  travelData=result
 }
 const together=room.flight?.groups
 const limits=together?groupWindow(together):null
 const route=tripRoute(planningMembers(room),room.duration,places,travelData,room.flight?.prices,room.flight?.chosen||room.hotel?.start,room.flight?.flights,room.stays,limits)
 return renderHotels(route)
}
function updateSteps(){
 const f=room.flight,chosen=f?.chosen||room.hotel?.start
 const dates=f&&room.duration?departures(planningMembers(room),room.duration):[]
 const picks=requests().filter(p=>p.place&&(!p.city||cities().includes(p.city)))
 const areas=[...new Set(picks.map(p=>p.city).filter(Boolean))]
 const count=new Set(picks.map(p=>[p.city,p.place].join('|'))).size
 const valid=dates.filter(d=>(!chosen||chosen===d)&&f.flights?.[d]?.length===2&&f.flights[d].every(Boolean))
 const [start,end]=summaryDates()
 const summaries=[
  room.members.length&&room.duration?room.members.length+'명 · '+(room.duration===1?'당일치기':durationLabel(room.duration)):'',
  count?(areas.join('·')||cities().join('·'))+' '+count+'곳':'',
  f?.groups?f.groups.length+'개 출발지':valid.length===1?'출국 '+clockTime(f.flights[valid[0]][0].leave):valid.length?valid.length+'개 날짜':'',
  room.hotel?.name||'',
  start?short(start)+(end!==start?' – '+short(end):''):''
 ]
 document.querySelectorAll('.tripSteps a').forEach((a,i)=>{
  a.classList.toggle('done',!!summaries[i])
  const state=a.querySelector('.stepState')
  state.textContent=summaries[i]
  state.title=summaries[i]
 })
}
function render(){
 if(id)updateSteps()
 if(view==='flights'&&id)return renderFlights()

 if(view==='route'&&id)return renderTripRecap()
 if(view==='hotels'&&id)return prepareHotels()
 if(overview){
  document.title=room.title+' · 날짜와 공항 · 다같이갈래'
  const me=mine()
  app.innerHTML=`<section class="roomOverview">
   <div class="line roomHeading"><h1>${esc(room.title)}</h1><button id="invite" class="outline">링크 공유</button></div>
   <div class="roster">
   <h2>참가자 <span>${room.members.length}명</span></h2>
   <ul>${room.members.map(m=>`<li>${dot(m)}${esc(m.name)}${m.origin?'<small>'+esc(airportNames[m.origin]||m.origin)+'</small>':''}${m===me?'<small>나</small>':''}${flexible(m)?'<small>언제든 가능</small>':''}<button class="profileMenu" aria-haspopup="dialog" aria-label="${esc(m.name)} 참가자 정보 수정">···</button></li>`).join('')}</ul>
   </div>
   <section class="availability">${durationPicker()}</section>
   <a class="primary nextStep" href="?room=${encodeURIComponent(id)}&amp;view=plan">다음 · 장소 선택 <span aria-hidden="true">→</span></a>
  </section>`
  $('#invite').onclick=shareRoom
  const picker=$('#duration')
  if(picker)setupCalendar($('.availability'),picker)
  $('.nextStep').onclick=async e=>{
   e.preventDefault()
   const url=e.currentTarget.href
   if(picker&&!picker.reportValidity())return
   try{
    if(picker&&$('.availability').storeSearch)await $('.availability').storeSearch()
    if(!countries)({data,countries,attractions}=await api('/places'))
    if(!modal.open)editCities(url)
   }catch(err){notify(err.message)}
  }
  app.querySelectorAll(".profileMenu").forEach((button,i)=>button.onclick=()=>editProfile(room.members[i]))
  return
 }
 renderSummary()
}
let regionCountry='',regionsPending=false
function renderSummary(){
 const oldScroll=$('.candidates')?.scrollTop||0
 const previousCount=$('.candidates')?.childElementCount||0
 const me=mine()
 if(regionCountry!==room.country){
  const country=regionCountry=room.country
  regions=[]
  regionError=false
  regionsPending=true
  discovered.clear()
  loaded.clear()
  api('/cities?country='+country).then(rows=>{
   if(country!==room.country)return
   regionsPending=false
   regions=rows
   renderSummary()
  }).catch(()=>{
   if(country!==room.country)return
   regionsPending=false
   regionError=true
   renderSummary()
  })
 }
 configure()
 document.title=room.title+' · 다같이갈래'
 const period=selectedPeriod()||(room.duration?durationLabel(room.duration):'여행 일수 미정')
 app.innerHTML=`<section class="roomOverview tripSummary">
  <h1>${esc(room.title)}</h1>
  <p>${period}</p>
  <ul aria-label="참가자">${room.members.map(m=>`<li>${dot(m)}${esc(m.name)}${m===me?'<small>나</small>':''}</li>`).join('')}</ul>
 </section>
 <section id="explore"></section>
 ${me?`<section id="mine"><h2>${esc(me.name)}님이 담은 곳</h2>
 <div class="chips">${allPicks(me).map((w,i)=>`<button data-drop="${i}" aria-label="${esc(display(w.place))} 빼기">${label(w.place)} ×</button>`).join('')||'<small>위에서 가고 싶은 장소를 눌러 담아 보세요.</small>'}</div></section>`:''}
 ${room.duration?'<button class="primary" id="nextRoute">다음 →</button>':'<a class="outline" href="?room='+encodeURIComponent(id)+'">여행 일수 입력</a>'}` 
 if($('#nextRoute'))$('#nextRoute').onclick=()=>{
  if(!requests().length)return notify('가고 싶은 장소를 한 곳 이상 담아 주세요.')
  location.href='?room='+encodeURIComponent(id)+'&view=flights'
 }
 explorer(oldScroll,previousCount)
 app.querySelectorAll('[data-drop]').forEach(b=>b.onclick=()=>toggleWish({name:allPicks(me)[+b.dataset.drop].place}).catch(e=>notify(e.message)))
}
function renderPlanner(){
 const oldScroll=$('.candidates')?.scrollTop||0
 const previousCount=$('.candidates')?.childElementCount||0
 const {members,plan,demo}=room

 const destination=countries[room.country]
 configure()
 document.title=room.title+' · '+destination+' | 다같이갈래'
 const me=mine()
 const picks=requests()
 const waiting=members.filter(m=>!m.place)
 const ready=waiting.length===0
 const initial=ready?schedule(members,places):[]
 const revised=ready?schedule(members,places,plan):[]
 const alternatives=[revised,initial].filter((a,i)=>plan.length&&a.length&&a.every(d=>members.some(m=>available(m,d.date)))&&JSON.stringify(a)!==JSON.stringify(plan)&&(!i||JSON.stringify(a)!==JSON.stringify(revised)))
 const shared=commonDays(members)
 app.innerHTML=`<div class="line head"><div><div class="kicker">${demo?'체험 여행':'공동 여행'}　 /　 ${esc(destination)}</div><h1>${esc(room.title)}</h1></div><div class="actions">${demo?'<button id="reset">체험 초기화</button>':''}<button id="invite" class="outline">${local?'이 PC용 링크 복사':'초대 링크 복사'}</button></div></div>
 ${demo?'<section class="prompt"><strong>“나 하루 늦게 도착해. 시장은 같이 갈 수 있을까?”</strong><button id="late" class="primary">'+(members[0].start==='2027-02-07'?'민지 합류일 하루 늦추기':'민지 합류일 되돌리기')+'</button></section>':''}
 <section id="explore"></section>
 ${me?`<section id="mine"><div class="line"><h2>${esc(me.name)}님의 가고 싶은 곳</h2><button id="myDates">${me.start?'내 일정 수정':'날짜 입력'}</button></div>
 <div class="chips">${allPicks(me).map((w,i)=>`<button data-drop="${i}" aria-label="${esc(display(w.place))} 빼기">${label(w.place)} ×</button>`).join('')||'<small>위 목록에서 장소를 골라 주세요.</small>'}</div></section>`:''}
 ${picks.length?`<details class="wishes"><summary>다 같이 고른 장소 · ${new Set(picks.map(m=>m.place)).size}곳</summary>${wishes(picks)}</details>`:''}<div class="layout"><aside id="people"><div class="line"><h2>참가자 ${members.length}명</h2><button id="add">${members.length?'＋ 참가자 추가':'내 일정 입력'}</button></div>
 ${members.map((m,i)=>`<button class="person" data-index="${i}"><b>${dot(m)}${esc(m.name)}${m===me?' (나)':''}　${m.start?periods(m).map(r=>short(r.start)+' – '+short(r.end)).join(', '):'언제든 가능'}</b><small>${allPicks(m).map(w=>label(w.place)).join(' · ')||'장소 미선택'}</small></button>`).join('')}
 <p>${!members.length?'먼저 이름과 여행할 수 있는 날짜를 입력해 주세요.':!ready?'장소를 모두 입력하면 일정을 맞춰요.':!shared.length?'모두 가능한 날이 없어요. 날짜를 조정해 주세요.':(members.length===1?'가능한 날　':'모두 가능한 날　')+shared.map(short).join(', ')}</p></aside>
 <section class="schedule"><div class="line"><h2>${plan.length?'현재 일정':'추천 일정'}</h2><a href="#people">참가자 추가·수정 ↓</a></div>
 ${!ready?`<p>${waiting.map(m=>esc(m.name)).join(' · ')}님의 입력을 기다리고 있어요. ${plan.length?'기존 일정은 유지됩니다.':''}</p>${timeline(plan)}`:members.length&&!shared.length?`<p>모두 가능한 날짜가 없어요. 날짜를 조정해 주세요.</p>${plan.length?'<strong>기존 일정은 그대로 두었어요.</strong>'+timeline(plan):''}`:members.length?`<p>${summary(plan.length?plan:initial)}</p>${alternatives.length?'<a class="jump" href="#changes">바뀌는 일정 비교하기 ↓</a>':''}${timeline(plan.length?plan:initial)}${!plan.length?'<button class="primary wide" data-apply="0">이 일정으로 정하기</button>':''}`:'가고 싶은 곳을 입력하면 날짜별로 방문 순서를 정해 드려요.'}
 ${alternatives.map((a,i)=>compare(plan,a,i)).join('')}
 ${plan.length||initial.length?'<p>지역별 추천은 방문 후보예요. 영업시간과 이동 시간은 따로 확인해 주세요.</p>':''}</section></div>`
 explorer(oldScroll,previousCount)
 if(me){
  $('#myDates').onclick=()=>edit(members.indexOf(me))
  document.querySelectorAll('[data-drop]').forEach(b=>b.onclick=()=>toggleWish({name:allPicks(me)[+b.dataset.drop].place}).catch(e=>notify(e.message)))
 }
 $('#add').onclick=()=>edit(members.length)
 document.querySelectorAll('[data-index]').forEach(b=>b.onclick=()=>edit(+b.dataset.index))
 document.querySelectorAll('[data-apply]').forEach(b=>b.onclick=()=>save({plan:plan.length?alternatives[+b.dataset.apply]:initial}).then(()=>notify('공동 일정에 반영했어요.')).catch(e=>notify(e.message)))
 document.querySelectorAll('[data-place]').forEach(b=>b.onclick=()=>{
  const p=find(b.dataset.place)
  if(!p)return notify('현재 자료에 없는 장소입니다.')
  if(!p.rows){
   const names=requests().filter(m=>m.place===p.name).map(m=>esc(m.name))
   return openForm(label(p.name),'<p>'+esc(countries[room.country])+' · 직접 입력</p><p>'+(names.length?'가고 싶은 사람　'+names.join(', '):'기존 일정에 남아 있는 장소예요.')+'</p>')
  }
  if(p.rows[0].official)return openForm(label(p.name),'<p>도쿄 · 쇼핑</p><a target="_blank" rel="noopener" href="'+esc(p.rows[0].official)+'">공식 매장 안내</a>')
  const market=p.tags['시장']?candidates(places,p.city,'시장'):[]
  openForm(label(p.name),`<p>${esc(p.city)} · ${p.rows.map(r=>r.cat+' '+r.rank+'위').join('<br>')}</p>${market.length?'<p>'+p.city+' 쇼핑 후보 '+candidates(places,p.city,'쇼핑').length+'곳 중 시장으로 분류한 곳은 '+market.length+'곳입니다.</p>':''}<small>출처 GenRank.com · ${p.rows[0].week}</small>`)
 })
 $('#invite').onclick=shareRoom
 if(demo){
 $('#reset').onclick=()=>save(sample(places)).then(()=>{localStorage.setItem(identityKey(id),'민지');render()}).catch(e=>notify(e.message))
 $('#late').onclick=()=>save({members:members.map((m,i)=>i?m:{...m,start:m.start==='2027-02-07'?'2027-02-08':'2027-02-07'})}).catch(e=>notify(e.message))
 }
}
if(id)document.body.classList.add('overview')
try{
 if(!id){
 ;({data,source,countries,attractions}=await api('/places'))
 places=catalog(data)
 $('#source').innerHTML='<a href="https://www.genrank.com/ja-jp/">출처 GenRank.com</a><span>'+esc(source)+' · 일본 지수 '+esc([...new Set(data.map(r=>r.week))].sort().join(' / '))+'</span>'
 $('#about').onclick=()=>openForm('데이터 안내',`<p>출처 GenRank.com · 일본 지수 ${esc([...new Set(data.map(r=>r.week))].sort().join(' / '))}</p><p>일본 전국 순위에서 도시별로 분류한 후보 ${places.length}곳을 사용합니다. 활동별 순위는 해당 분류 안에서만 비교해요. 지역과 시장 태그는 직접 분류했습니다.</p><p>방 링크를 공유한 사람은 일정을 수정할 수 있어요. 실제 예약이나 운영 여부는 확인하지 않습니다.</p>`)
 }
 if(id){
 room=await api('/rooms/'+id)
 const views=['','plan','flights','hotels','route']
 const step=views.indexOf(overview?'':view)
 const steps=['날짜·공항','장소 선택','항공편 선택','숙소 선택','여행 요약']
 document.title=room.title+' · '+(steps[step]||'여행방')+' · 다같이갈래'
 app.insertAdjacentHTML('beforebegin',`<ol class="tripSteps" aria-label="여행 계획 단계">${steps.map((name,i)=>`<li><a href="?room=${encodeURIComponent(id)}${i?'&amp;view='+views[i]:''}" ${i===step?'aria-current="step"':''}><span>${i+1}</span>${name}<b class="stepState"></b></a></li>`).join('')}</ol>`)
 if(!overview)({data,countries,attractions}=await api('/places'))
 render()
 if(!mine())identify()
 else rememberVisit()
 setInterval(async()=>{if(modal.open)return;try{const r=await api('/rooms/'+id);if(!modal.open&&r.version>room.version){room=r;render();if(!overview)notify('친구가 일정을 수정했어요.')}}catch{notify('연결을 확인하고 있어요.')}},3500)
 }else home()
}catch(e){app.textContent=e.message}
