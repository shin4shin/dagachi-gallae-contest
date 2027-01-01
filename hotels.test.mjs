import test from 'node:test'
import assert from 'node:assert/strict'
import {matchHotel,bookingCards} from './hotels.mjs'

const stay={start:'2027-02-25',end:'2027-02-28',nights:3,adults:3,country:'jp'}
function card(overrides={}){
 const fields={
  'title-link':{href:'https://www.booking.com/hotel/jp/example.ja.html?checkin=2027-02-25&checkout=2027-02-28'},
  title:'新宿 ホテル','address-link':'新宿区, 東京','recommended-units':'トリプルルーム',
  'price-for-x-nights':'大人3名、3泊','price-and-discounted-price':'KRW 450,000',...overrides
 }
 return {querySelector(selector){
  const value=fields[selector.split('"')[1]]
  return typeof value==='string'?{innerText:value}:value
 }}
}
test('다른 지점이나 지역의 요금을 추천 숙소에 연결하지 않는다',()=>{
 const names=new Map([['新宿ホテル',{id:'one'}]])
 const row={name:'新宿 ホテル',address:'新宿区, 東京',point:[139,35]}
 assert.equal(matchHotel(names,row,'東京').id,'one')
 assert.equal(matchHotel(names,{...row,name:'新宿ホテル東口'},'東京'),null)
 assert.equal(matchHotel(names,{...row,address:'大阪'},'東京'),null)
})
test('예약 날짜와 인원, 숙박 일수, 객실이 확인된 총액만 사용한다',()=>{
 const old=globalThis.document
 globalThis.document={querySelectorAll:()=>[]}
 try{
  const cards=[card(),card({'price-for-x-nights':'大人2名、3泊'}),card({'price-for-x-nights':'大人3名、2泊'}),card({'recommended-units':''}),card({'price-and-discounted-price':'KRW 200,000～'})]
  const rows=bookingCards(cards,stay)
  assert.equal(rows.length,1)
  assert.equal(rows[0].total,450000)
  assert.equal(bookingCards(cards,{...stay,start:'2027-02-24'}).length,0)
  assert.equal(bookingCards(cards,{...stay,end:'2027-03-01'}).length,0)
 }finally{globalThis.document=old}
})
