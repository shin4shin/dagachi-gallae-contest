import {translator} from './translation.mjs'
import kuromoji from 'kuromoji'
import {readFileSync} from 'node:fs'
const labels=new Map(Object.entries(JSON.parse(readFileSync('place-names.json'))))
const curated=new Set(labels.keys())
const service=translator(process.env.DB_PATH===':memory:'?':memory:':'translations.sqlite')
export function translatePublicPlaces(names){
 service.enqueue(names.filter(n=>!curated.has(n)))
}
export const translating=name=>service.pending(name)
const common=new Map(Object.entries({'東京':'도쿄','京都':'교토','大阪':'오사카','神戸':'고베','駅':'역','タワー':'타워','カフェ':'카페','ホテル':'호텔','ラーメン':'라멘','温泉':'온천','本店':'본점','店':'점','駅前':'역 앞','珈琲':'커피','コーヒー':'커피','サウナ':'사우나'}))
let dictionary
const kana=new Map()
for(const pair of ['アイウエオ:아이우에오','カキクケコ:카키쿠케코','ガギグゲゴ:가기구게고','サシスセソ:사시스세소','ザジズゼゾ:자지즈제조','タチツテト:타치쓰테토','ダヂヅデド:다지즈데도','ナニヌネノ:나니누네노','ハヒフヘホ:하히후헤호','バビブベボ:바비부베보','パピプペポ:파피푸페포','マミムメモ:마미무메모','ヤユヨ:야유요','ラリルレロ:라리루레로','ワヲヴ:와오부','ァィゥェォ:아이우에오','ャュョ:야유요']){
 const [from,to]=pair.split(':')
 Array.from(from).forEach((k,i)=>kana.set(k,to[i]))
}
for(const [i,k] of Array.from('キギシジチニヒビピミリ').entries()){
 const to=['캬큐쿄','갸규교','샤슈쇼','자주조','차추초','냐뉴뇨','햐휴효','뱌뷰뵤','퍄퓨표','먀뮤묘','랴류료'][i]
 Array.from('ャュョ').forEach((v,j)=>kana.set(k+v,to[j]))
}
for(const pair of 'ティ티 ディ디 ファ파 フィ피 フェ페 フォ포 ウィ위 ウェ웨 ウォ워 チェ체 シェ셰 ジェ제 ヴィ비 ヴァ바 ヴェ베 ヴォ보'.split(' '))kana.set(pair.slice(0,2),pair[2])
function hangul(text){
 const s=text.replace(/[ぁ-ゖ]/g,x=>String.fromCharCode(x.charCodeAt(0)+96))
 let out=''
 for(let i=0;i<s.length;i++){
  const c=s[i],last=out.at(-1)
  if(c==='ー'||c==='・')continue
  if(c==='ン'||c==='ッ'){
   if(last&&/[가-힣]/.test(last)&&(last.charCodeAt(0)-44032)%28===0)out=out.slice(0,-1)+String.fromCharCode(last.charCodeAt(0)+(c==='ン'?4:19))
   continue
  }
  if((c==='ウ'&&'오코고소조토도노호모요로쿄쇼초교'.includes(last))||(c==='オ'&&last==='오'))continue
  const combined=kana.get(s.slice(i,i+2))
  if(combined&&i+1<s.length){out+=combined;i++;continue}
  out+=kana.get(c)||c
 }
 return out
}
async function label(raw){
 if(labels.has(raw))return labels.get(raw)
 if(!/[ぁ-ヿ一-龯]/.test(raw))return raw
 dictionary??=new Promise((resolve,reject)=>kuromoji.builder({dicPath:'node_modules/kuromoji/dict'}).build((err,d)=>err?reject(err):resolve(d)))
 const tokens=(await dictionary).tokenize(raw.normalize('NFKC'))
 const value=tokens.map(t=>common.get(t.surface_form)||hangul(t.reading||t.surface_form)).join('')
 labels.set(raw,value)
 return value
}
export async function koreanNames(names){
 const map={}
 for(const full of new Set(names)){
  const raw=full.split(' › ').at(-1)
  const ko=curated.has(raw)?labels.get(raw):service.get(raw)||await label(raw)
  if(ko!==raw)map[full]=ko
 }
 return map
}