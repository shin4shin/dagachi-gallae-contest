import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {applyTransit,fillEmptyDays,flightGroups,groupChoice,groupWindow,tripRoute,bestWindow,maxDuration,commonDays,available,sample,catalog,schedule,candidates,fulfilled} from './public/planner.mjs'
const rows=JSON.parse(readFileSync('snapshot.json'))
const places=catalog(rows)
const late=()=>{
 const r=sample(places)
 r.members[0].start=r.members[0].day='2027-02-08'
 return r
}
test('교토 쇼핑은 2곳, 시장은 1곳',()=>{
 assert.equal(places.length,44)
 assert.equal(candidates(places,'교토','쇼핑').length,2)
 assert.equal(candidates(places,'교토','시장').length,1)
})
test('공동 초안과 변경안은 별도로 유지',()=>{
 const {members,plan}=late()
 const revised=schedule(members,places,plan)
 assert.deepEqual(plan.map(d=>d.stops),[['구로몬시장'],['USJ'],['청수사']])
 assert.deepEqual(revised[2].stops,['청수사','니시키시장'])
 assert.equal(fulfilled(members[0],plan,places),false)
 assert.equal(fulfilled(members[0],revised,places),true)
 members[0].start='2027-02-07'
 assert.deepEqual(schedule(members,places,plan),plan)
})
test('시장 데이터가 없으면 임의 장소 생성 금지',()=>{
 const {members,plan}=late()
 const limited=catalog(rows.filter(r=>r.name!=='니시키시장'))
 assert.deepEqual(schedule(members,limited,plan),plan)
})
test('필수 시장은 다른 시장으로 대체하지 않음',()=>{
 const {members,plan}=late()
 members[0].tag=''
 assert.deepEqual(schedule(members,places,plan),plan)
})
test('공통일 우선, 날짜와 입력 순서가 달라도 정렬',()=>{
 const {members}=late()
 members.forEach(m=>m.day='')
 const result=schedule(members,places)
 assert.deepEqual(result.map(d=>d.date),['2027-02-08','2027-02-09'])
})

test('세 명이 모두 만날 수 없는 경우 공동 초안을 만들지 않음',()=>{
 const {members}=sample(places)
 assert.equal(members.length,3)
 members[2].start=members[2].end='2027-02-12'
 assert.deepEqual(schedule(members,places),[])
})

test('떨어진 기간과 하루 일정의 교집합만 표시',()=>{
 const a={start:'2027-02-07',end:'2027-02-09',extraRanges:[{start:'2027-02-20',end:'2027-02-20'}]}
 const b={start:'2027-02-09',end:'2027-02-21'}
 assert.deepEqual(commonDays([a,b]),['2027-02-09','2027-02-20'])
 assert.equal(available(a,'2027-02-10'),false)
 assert.equal(available(a,'2027-02-20'),true)
})

test('공통 기간의 공백을 건너뛰지 않고 희망일이 많은 기간을 우선한다',()=>{
 const a={start:'2027-01-01',end:'2027-01-03',extraRanges:[{start:'2027-01-30',end:'2027-02-02'}]}
 const b={start:'2027-01-01',end:'2027-02-03'}
 assert.equal(maxDuration([a,b]),4)
 assert.equal(bestWindow([a,b],5),null)
 assert.equal(bestWindow([a,b],1).start,a.start)
 assert.deepEqual(bestWindow([{...a,day:'2027-02-01'},{...b,day:'2027-02-02'}],3),{start:'2027-01-31',end:'2027-02-02',count:2})
})

test('공동 장소는 한 번만 배치하고 하루 세 곳을 넘으면 별도 표시',()=>{
 const a={name:'가',start:'2027-01-01',end:'2027-01-04',place:'A',extras:[{place:'B'},{place:'C'},{place:'D'}]}
 const b={...a,name:'나',extras:[]}
 const result=tripRoute([a,b],1,['A','B','C','D'].map(name=>({name,city:'서울'})))
 assert.equal(result.days.length,1)
 assert.equal(result.days[0].stops.length,3)
 assert.deepEqual(result.days[0].stops[0].owners,['가','나'])
 assert.equal(result.omitted[0].name,'D')
})

test('휴무일을 제외하고 동일한 방문 수에서 싼 왕복 가격을 선택한다',()=>{
 const m=[{name:'A',start:'2027-01-01',end:'2027-01-03',place:'P',extras:[{place:'Q'}]}]
 const places=['P','Q'].map(name=>({name,city:'도쿄'}))
 const hours=Array.from({length:7},()=>[[600,1080]])
 hours[5]=[]
 const result=tripRoute(m,1,places,{points:[{name:'P',hours}],legs:[{from:'P',to:'Q',minutes:40,meters:9000},{from:'Q',to:'P',minutes:10,meters:3000}]},{'2027-01-01':100,'2027-01-02':300,'2027-01-03':200})
 assert.equal(result.start,'2027-01-03')
 assert.equal(result.days[0].stops[1].leg.minutes,10)
 assert.equal(result.days[0].stops[1].arrival,640)
})

test('항공편에 맞춰 입국 후 시작하고 출국 전 방문을 마친다',()=>{
 const m=[{name:'A',place:'P',start:'2027-01-14',end:'2027-01-15',extras:[{place:'Q'}]}]
 const places=[{name:'P',city:'서울'},{name:'Q',city:'부산'}]
 const flights={'2027-01-14':[{land:680,minutes:140},{leave:780,minutes:150}]}
 const r=tripRoute(m,2,places,{}, {},null,flights)
 assert.equal(r.days[0].stops[0].arrival,800)
 assert.equal(r.days[1].finish,570)
 assert.equal(r.days[1].stops.length,0)
 assert.equal(r.omitted.length,1)
 assert.equal(tripRoute(m,1,places,{}, {},'2027-01-14',flights),null)
})

test('날짜 미입력 참가자는 순서와 관계없이 공통 일수를 제한하지 않는다',()=>{
 const free={start:'',end:'',name:'A',place:'A'}
 const b={start:'2027-01-01',end:'2027-01-03',extraRanges:[{start:'2027-01-07',end:'2027-01-07'}]}
 assert.equal(available(free,'2030-10-10'),true)
 for(const members of [[free,b],[b,free]]){
  assert.deepEqual(commonDays(members),['2027-01-01','2027-01-02','2027-01-03','2027-01-07'])
  assert.equal(maxDuration(members),3)
  assert.equal(tripRoute(members,3,[{name:'A',city:'서울'}]).days[0].stops[0].name,'A')
 }
 assert.deepEqual(commonDays([free,b,{start:'2027-01-04',end:'2027-01-06'}]),[])
 assert.deepEqual(commonDays([free,free]),[])
})

test('전원 날짜 미정이면 입력한 일수로 항공편과 요일을 가정하지 않고 루트를 만든다',()=>{
 const r=tripRoute([{start:'',end:'',name:'A',place:'P'}],4,[{name:'P',city:'도쿄'}])
 assert.equal(r.days.length,4)
 assert.ok(r.days.every(d=>d.date===null))
 assert.equal(r.days[0].stops[0].name,'P')
 assert.equal(r.price,null)
})

test('stay changes shift visits and respect closing times',()=>{
 const start='2027-01-25',end='2027-01-26'
 const members=[{name:'A',start,end,place:'X',extras:[{place:'Y'}]}]
 const places=['X','Y'].map(name=>({name,city:'Tokyo'}))
 const plan=stay=>tripRoute(members,2,places,{legs:[{from:"X",to:"Y",minutes:10,meters:500}],points:places.map(p=>({...p,byDate:{[start]:[[540,720]],[end]:[[540,720]]}}))},{},start,{}, {X:stay})
 assert.equal(plan(45).days[0].stops[1].arrival,595)
 assert.equal(plan(140).days[1].stops[0].name,'Y')
 assert.equal(plan(200).omitted[0].stay,200)
})

test('shorter roads win even when the longer route is faster',()=>{
 const places=['A','B'].map(name=>({name,city:'Tokyo'}))
 const legs=[{from:'A',to:'B',meters:12000,minutes:8},{from:'B',to:'A',meters:3000,minutes:30}]
 const result=tripRoute([{name:'x',place:'A',extras:[{place:'B'}]}],1,places,{legs})
 assert.deepEqual(result.days[0].stops.map(x=>x.name),['B','A'])
 assert.equal(result.days[0].stops[1].arrival,660)
})
test('group nearby stops across days while keeping preferred dates',()=>{
 const places=['A','B','C','D'].map(name=>({name,city:'Tokyo'}))
 const legs=places.flatMap(a=>places.filter(b=>a!==b).map(b=>({from:a.name,to:b.name,meters:['AC','CA','BD','DB'].includes(a.name+b.name)?500:8000,minutes:10})))
 const start='2027-01-25',end='2027-01-26'
 const result=tripRoute([{start,end,name:'x',place:'A',day:start,extras:[{place:'B'},{place:'C'},{place:'D',day:end}]}],2,places,{legs})
 assert.deepEqual(result.days.map(d=>d.stops.map(x=>x.name).sort()),[['A','C'],['B','D']])
})

test('기본 출발지를 공유하고 제주 참가자만 별도로 묶는다',()=>{
 const groups=flightGroups([{name:'가'},{name:'나',origin:'SEL'},{name:'다',origin:'CJU'}],'SEL')
 assert.deepEqual(groups.map(g=>[g.from,g.adults]),[['SEL',2],['CJU',1]])
})
test('합류 시간과 그룹 총액으로 추천하며 일부 구간이 없으면 합산하지 않는다',()=>{
 const options=[[{land:600,total:600000},{land:700,total:620000},{land:800,total:750000}],[{land:800,total:400000}]]
 assert.equal(groupChoice(options,'price').cost,1000000)
 assert.equal(groupChoice(options,'meet').gap,0)
 assert.equal(groupChoice(options).cost,1020000)
 assert.equal(groupChoice([options[0],[]]),null)
})
test('공항별 이동을 반영해 가장 늦은 합류와 가장 이른 귀국 이동을 기준으로 정한다',()=>{
 const limits=groupWindow([{land:650,returnLeave:1080,inboundMinutes:110,outboundMinutes:30},{land:680,returnLeave:1020,inboundMinutes:40,outboundMinutes:65}])
 assert.deepEqual(limits,{begin:820,finish:805})
 const route=tripRoute([{name:'가',start:'2027-02-22',end:'2027-02-25'}],4,[],{},{},null,{},{},limits)
 assert.equal(route.days[0].begin,820)
 assert.equal(route.days[3].finish,805)
})

test('GenRank 추천은 빈 날에만 넣고 휴무, 중복, 귀국 시간과 체류 시간을 반영한다',()=>{
 const date='2027-02-26'
 const days=[{stops:[{name:'A'}]},{date,begin:600,finish:720,stops:[]},{date:'2027-02-27',begin:600,finish:630,stops:[]}]
 const candidates=['A','B','C','D','E'].map(name=>({name,city:'도쿄',cat:'관광명소'}))
 const filled=fillEmptyDays({days,omitted:[{name:'B'}]},candidates,{points:[{name:'C',byDate:{[date]:[]}}]},{D:110})
 assert.deepEqual([...filled],[days[1]])
 assert.deepEqual(days[0].stops,[{name:'A'}])
 assert.deepEqual(days[1].stops.map(p=>[p.name,p.stay,p.recommended]),[['D',110,true]])
 assert.deepEqual(days[2].stops,[])
})

test('식사 추천은 가까운 영업 중인 식당을 한 번씩 넣고 기존 방문과 귀국 시간을 지킨다',async()=>{
 const city='도쿄',date='2027-02-26'
 const stop={name:'시부야',city,arrival:540,stay:90,meta:{point:[139.7,35.66]}}
 const days=[{city,date,begin:540,finish:1200,stops:[stop]},{city,date,begin:540,finish:710,stops:[stop]}]
 const meals=['멀리','휴무','A','B','C'].map(name=>({city,name,area:'시부야',near:['시부야']}))
 meals[0].meta={point:[139.8,35.66]}
 meals[1].meta={byDate:{[date]:[]}}
 await applyTransit({days,omitted:[]},null,async()=>null,null,meals)
 assert.deepEqual(days[0].stops.map(p=>[p.name,p.meal]),[['시부야',undefined],['A','점심'],['B','저녁']])
 assert.deepEqual(days[1].stops.map(p=>p.name),['시부야'])
})
test('이미 점심을 담았다면 저녁만 추천한다',async()=>{
 const city='교토',day={city,begin:720,finish:1260,stops:[{name:'식당',category:'음식점',arrival:720,stay:60}]}
 await applyTransit({days:[day],omitted:[]},null,async()=>null,null,[{city,name:'B',area:city,near:['식당']}])
 assert.deepEqual(day.stops.map(p=>p.meal),[undefined,'저녁'])
})

test('일본 전국 장소는 도시별로 분리하고 같은 장소의 분류별 순위를 유지한다',()=>{
 const national=JSON.parse(readFileSync('national-jp.json'))
 const jp=JSON.parse(readFileSync('attractions.json')).filter(x=>x.country==='JP')
 const all=catalog([...rows,...national,...jp])
 const shopping=candidates(all,'도쿄','쇼핑')
 assert.equal(shopping[0].name,'도고시긴자 상점가')
 assert.equal(shopping[0].tags['쇼핑'],3)
 assert.equal(shopping.length,18)
 assert.equal(all.filter(p=>p.name==='신주쿠').length,1)
 assert.equal(all.find(p=>p.name==='신주쿠').tags['관광명소'],108)
 assert.equal(all.find(p=>p.name==='신주쿠').tags['쇼핑'],12)
 assert.equal(all.find(p=>p.name==='도쿄 디즈니랜드').city,'우라야스')
 assert.equal(candidates(all,'도쿄','문화명소')[0].name,'도쿄국립박물관')
 assert.equal(new Set(national.map(p=>p.key)).size,15)
 for(const row of national){
  assert.ok(row.id&&row.jp&&row.rank>0&&row.city&&row.name)
  assert.equal(all.find(p=>p.name===row.name).city,row.city)
 }
})
