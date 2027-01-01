import test from 'node:test'
import assert from 'node:assert/strict'
import {homePage,guide} from './guide.mjs'
import {readFileSync} from 'node:fs'

const rows=JSON.parse(readFileSync('national-jp.json'))
test('공개 첫 화면은 초기 HTML에 설명을 넣고 여행방은 색인에서 제외한다',()=>{
 const home=homePage(false)
 assert.match(home,/출발지는 달라도/)
 assert.match(home,/og:image/)
 assert.doesNotMatch(home,/noindex/)
 assert.match(homePage(true),/noindex,nofollow/)
 assert.doesNotMatch(homePage(true),/id="try"/)
})
test('도시별 쇼핑과 장소 상세는 실제 전국 순위, 측정일, 출처를 표시한다',()=>{
 const row=rows.find(r=>r.city==='도쿄'&&r.key==='places-shopping'&&r.rank===3)
 const path='/japan/'+encodeURIComponent(row.city)
 const category=guide(path+'/'+row.key,rows)
 assert.ok(category.includes('/place/'+row.id))
 assert.ok(category.includes(row.week))
 assert.match(category,/3위/)
 assert.match(category,/genrank.com\/ja-jp\/c\/places-shopping/)
 assert.ok(guide('/place/'+row.id,rows).includes(row.jp))
 assert.equal(guide(path+'/missing',rows),null)
 assert.equal(guide('/place/not-a-place',rows),null)
})
