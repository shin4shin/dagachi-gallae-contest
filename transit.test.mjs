import test from 'node:test'
import assert from 'node:assert/strict'
import {direction} from './transit.mjs'
import {applyTransit} from './public/planner.mjs'
test('mismatched times stay estimates and valid transfers include waiting',()=>{
 const r={start_time:'오전 4:40',duration:1200,trips:[{travel_mode:'Walking',duration:120},{title:'JR'},{title:'Bus'}]}
 assert.equal(direction([r],600,true).timed,false)
 const trip=direction([{...r,start_time:'오전 10:08'}],600,true)
 assert.equal(trip.minutes,28)
 assert.equal(trip.transfers,1)
})
test('hotel travel, stay and closing times change the next leg',async()=>{
 const hotel={name:'H',point:[1,1],city:'Tokyo'}
 const stop={name:'X',stay:60,meta:{point:[2,2]}}
 const day={city:'Tokyo',date:'2027-01-25',begin:540,finish:700,stops:[stop,{...stop,name:'Y',meta:{point:[3,3],byDate:{'2027-01-25':[[600,680]]}}}]}
 const route={days:[day],omitted:[]}
 await applyTransit(route,hotel,async()=>({minutes:30}))
 assert.equal(day.stops[0].arrival,570)
 assert.equal(route.omitted[0].name,'Y')
 assert.equal(day.home.depart,630)
})
function itinerary(names){
 const stops=names.split('').map(name=>({name,stay:30,meta:{point:[name]}}))
 return {days:[{city:'Tokyo',date:'2027-01-25',begin:540,finish:1200,stops}],omitted:[]}
}
test('compare all six orders including transfers without adding the penalty to arrival',async()=>{
 const route=itinerary('ABC')
 await applyTransit(route,null,async([x],[y])=>{
  const key=x+y
  return {minutes:({AB:10,BC:10,CB:12,BA:12})[key]||45,transfers:key==='AB'?1:0}
 })
 const day=route.days[0]
 assert.equal(day.stops.map(p=>p.name).join(''),'CBA')
 assert.equal(day.stops[2].arrival,624)
 assert.equal(day.transfers,0)
})
test('hotel return time changes order and missing data does not win',async()=>{
 const hotel={point:['H'],name:'hotel',city:'Tokyo'}
 for(const cost of [80,null]){
  const route=itinerary('AB')
  await applyTransit(route,hotel,async([a],[b])=>a+b==='BH'?(cost?{minutes:cost}:null):{minutes:10})
  assert.equal(route.days[0].stops[0].name,'B')
  assert.equal(route.days[0].home.origin.name,'A')
 }
})
test('select feasible order before minimizing transit cost',async()=>{
 const route=itinerary('AB')
 route.days[0].finish=640
 route.days[0].stops[1].meta.byDate={'2027-01-25':[[540,575]]}
 await applyTransit(route,null,async()=>({minutes:15}))
 assert.equal(route.days[0].stops[0].name,'B')
 assert.equal(route.omitted.length,0)
})
test('a few extra minutes can avoid a transfer',()=>{
 const ride={travel_mode:'Transit'}
 const result=direction([{duration:600,trips:[ride,ride]},{duration:780,trips:[ride]}],540,false)
 assert.equal(result.minutes,13)
})
