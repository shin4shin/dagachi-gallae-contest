import test from 'node:test'
import assert from 'node:assert/strict'
import {dailyHours} from './osm.mjs'

test('요일별 영업시간과 휴무를 구분한다',()=>{
 const dates=['2027-01-15','2027-01-16','2027-01-17']
 const hours=dailyHours('Mo-Fr 10:00-18:00; Sa 12:00-15:00','JP',[139,35],dates)
 assert.deepEqual(Object.values(hours),[[[600,1080]],[[720,900]],[]])
})
test('웹 운임은 귀국일이 맞는 왕복 또는 양방향 편도가 모두 있는 날짜만 채운다',async t=>{
 const {webPrices}=await import('./web-fares.mjs')
 const room={duration:3,members:[{start:'2027-03-01',end:'2027-03-06'}]}
 function row(from,to,d,price,end){
  return `<tr data-sort-price="${price}" data-date="${d}" data-trip="${end?'return':'one-way'}"><a href="https://book.airhint.com/book/XY/${from}/${to}/${d}/${end?end+'/':''}KRW?price=${price}"></a></tr>`
 }
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.includes('/return/'))return new Response(row('ICN','NRT','2027-03-01',350000,'2027-03-03')+row('ICN','NRT','2027-03-04',100000,'2027-03-05'))
  if(url.includes('/ICN/NRT/'))return new Response(row('ICN','NRT','2027-03-02',120000)+row('ICN','NRT','2027-03-03',110000))
  return new Response(row('NRT','ICN','2027-03-04',150000))
 })
 const result=await webPrices(room,'ICN','NRT','2027-03-01')
 assert.deepEqual(result.prices,{'2027-03-01':350000,'2027-03-02':270000})
 assert.equal(result.sources['2027-03-02'],'pair')
 assert.deepEqual(result.partial['2027-03-03'],{leg:'out',price:110000})
})

test('시간표의 요일과 운항 기간, 화물편 제외',async()=>{
 const {parseTimetable}=await import('./schedules.mjs')
 const html='<tr><td>Mon-Fri 09:00 <a href="/airport/ICN">Seoul (ICN)</a> 11:20 <a href="/airport/NRT">Tokyo (NRT)</a> KE 102 Non-stop A321 2:20 Effective 2027-01-10 through 2027-01-20</td></tr>'
 const lookup=d=>parseTimetable(html,'ICN','NRT',d)
 assert.equal(lookup('2027-01-14')[0].minutes,140)
 assert.deepEqual(parseTimetable(html.replace('KE 102','OZ 102'),'ICN','NRT','2027-01-14'),[])
 assert.equal(lookup('2027-01-16').length,0)
 assert.equal(lookup('2027-01-21').length,0)
 assert.equal(parseTimetable(html.replace('A321','Freighter'),'ICN','NRT','2027-01-14').length,0)
})
