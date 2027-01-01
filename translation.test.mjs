import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
import {translator} from './translation.mjs'

test('중복 요청과 재조회는 한 번만 번역한다',async()=>{
 let calls=0
 const t=translator(':memory:',async url=>{
  calls++
  assert.equal(new URL(url).searchParams.get('langpair'),'ja|ko')
  return Response.json({responseStatus:200,responseData:{translatedText:'교토역'}})
 })
 t.enqueue(['京都駅','京都駅','교토역'])
 t.enqueue(['京都駅'])
 await tick()
 assert.equal(t.get('京都駅'),'교토역')
 t.enqueue(['京都駅'])
 assert.equal(calls,1)
})
test('한도 초과 시 대기 요청을 비우고 추가 호출을 중단한다',async()=>{
 let calls=0
 const t=translator(':memory:',async()=>{calls++;return Response.json({quotaFinished:true,responseStatus:429})})
 t.enqueue(['京都駅','東京駅'])
 await tick()
 assert.equal(t.pending('東京駅'),false)
 assert.equal(t.get('京都駅'),undefined)
 t.enqueue(['東京駅'])
 assert.equal(calls,1)
})
test('직접 입력한 장소는 송신하지 않고 번역 오류 시 로컬 표기를 사용한다',async()=>{
 process.env.DB_PATH=':memory:'
 const {koreanNames,translatePublicPlaces,translating}=await import('./korean.mjs')
 const calls=[]
 const original=globalThis.fetch
 try{
  globalThis.fetch=async url=>{calls.push(new URL(url).searchParams.get('q'));throw Error('offline')}
  await koreanNames(['개인 › 東京駅'])
  translatePublicPlaces(['さぼうる','京都駅'])
  await tick()
  assert.deepEqual(calls,['京都駅'])
  assert.equal(translating('京都駅'),false)
  assert.equal((await koreanNames(['京都駅']))['京都駅'],'교토역')
 }finally{globalThis.fetch=original}
})