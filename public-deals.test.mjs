import test from 'node:test'
import assert from 'node:assert/strict'
import {koreanDeals,tripDeals,publicDeals} from './public-deals.mjs'

const start='2027-02-02',end='2027-02-07'
const url='https://kr.trip.com/flights/test/?ddate='+start+'&rdate='+end+'&dairportcode=ICN&aairportcode=NRT'
const leg=(code,back=false)=>({
 '@type':'Flight','@id':back?'#rt-in-1':'#rt-out-1',isNonstop:true,flightNumber:code,
 provider:{name:'테스트항공'},departureAirport:{'@id':back?'/NRT':'/ICN'},arrivalAirport:{'@id':back?'/ICN':'/NRT'},
 offers:{url,priceCurrency:'KRW',price:back?undefined:320000}
})
const page=rows=>'<script type="application/ld+json">'+JSON.stringify({'@graph':rows})+'</script>'
const flights=[leg('ZE607'),leg('ZG045',true)]
const visible=' ICN 16:25 2시간 35분 직항 NRT 19:00 서울 - 도쿄 | 2월 2일(화) | 테스트항공 요금 상세 정보 '
test('only pair matching direct flights and never infer ambiguous local times',()=>{
 assert.equal(tripDeals(page([flights[0]])).length,0)
 assert.equal(tripDeals(page([leg('OZ102'),flights[1]])).length,0)
 assert.equal(tripDeals(page(flights)+visible)[0].out,'16:25 → 19:00 · 2시간 35분')
 assert.equal(tripDeals(page(flights)+visible+visible.replace('16:25','14:25'))[0].out,'')
})
test('Korean Air returns only economy round trips priced in won',()=>{
 const row={journeyType:'ROUND_TRIP',airline:{iataCode:'KE'},outboundFlight:{fareClass:'ECONOMY',departureAirportIataCode:'ICN',arrivalAirportIataCode:'NRT'},priceSpecification:{totalPrice:420000,currencyCode:'KRW'},departureDate:start,returnDate:end}
 const data=[row,{...row,journeyType:'ONE_WAY'},{...row,priceSpecification:{totalPrice:200,currencyCode:'USD'}}]
 const deals=koreanDeals('<script id="__NEXT_DATA__">'+JSON.stringify(data)+'</script>')
 assert.equal(deals.length,1)
 assert.equal(deals[0].price,420000)
})
test('public deals match airports and both dates even with a failed source',async t=>{
 t.mock.method(globalThis,'fetch',async u=>u.includes('trip.com')?new Response(page(flights)):new Response('',{status:503}))
 const result=await publicDeals('SEL','TYO',[start],6)
 assert.equal(result.deals.length,1)
 assert(result.failed>0)
 assert.equal((await publicDeals('GMP','HND',[start],6)).deals.length,0)
 assert.equal((await publicDeals('ICN','NRT',[start],4)).deals.length,0)
})

test('새로 조회하면 같은 주소의 저장된 가격도 다시 수집한다',async t=>{
 let count=0
 t.mock.method(globalThis,'fetch',async url=>{
  if(!url.includes('trip.com'))return new Response('')
  count++
  return new Response(page(flights).replace('320000',String(320000+count)))
 })
 const price=async refresh=>(await publicDeals('ICN','NRT',[start],6,refresh)).deals[0].price
 assert.equal(await price(true),320001)
 assert.equal(await price(false),320001)
 assert.equal(await price(true),320002)
})
