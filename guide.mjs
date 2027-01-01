import {readFileSync} from 'node:fs'
import {categoryKey,rankUrl} from './public/sources.mjs'

const template=readFileSync('public/index.html','utf8')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const base=process.env.PUBLIC_ORIGIN?new URL(process.env.PUBLIC_ORIGIN).origin:''
const encode=encodeURIComponent
const link=(path,name)=>`<a href="${esc(path)}">${esc(name)}</a>`
const cityPath=city=>'/japan/'+encode(city)
const categoryPath=r=>cityPath(r.city)+'/'+categoryKey(r)
const detailPath=r=>'/place/'+r.id
const unique=(list,key)=>[...new Map(list.map(r=>[key(r),r])).values()]
function meta(title,description){
 return `<title>${esc(title)}</title><meta name="description" content="${esc(description)}">
 <meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}">
 <meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${esc(base)}/share.png">`
}
export function homePage(privateRoom){
 const html=template.replace('<!--meta-->',meta('다같이갈래 · 친구와 일본 여행 준비','출발지가 다른 친구들과 여행 날짜를 맞추고, 일본에서 가고 싶은 곳과 각자의 항공편, 함께 묵을 숙소를 정하세요.'))
 return privateRoom?html.replace('<title>','<meta name="robots" content="noindex,nofollow"><title>').replace(/<main[\s\S]*?<\/main>/,'<main id="app">여행방을 불러오는 중…</main>'):html
}
export function guide(path,data){
 const rows=data.filter(r=>r.rank&&r.id&&categoryKey(r))
 const cities=[...new Set(rows.map(r=>r.city))].sort((a,b)=>a.localeCompare(b,'ko'))
 if(path==='/sitemap.xml'){
  const paths=['/','/japan',...cities.map(cityPath),...new Set(rows.flatMap(r=>[categoryPath(r),detailPath(r)]))]
  return base?'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(p=>'<url><loc>'+esc(base+p)+'</loc></url>').join('')+'</urlset>':null
 }
 const [,kind,slug,key,...extra]=path.split('/')
 if(extra.length||kind==='place'&&key||kind==='japan'&&slug===''||key==='')return null
 const entity=kind==='place'?rows.find(r=>r.id===slug):null
 if(kind==='place'&&!entity)return null
 const city=entity?.city||decodeURIComponent(slug||'')
 if(city&&!cities.includes(city))return null
 const list=rows.filter(r=>r.city===city&&(!key||categoryKey(r)===key)&&(!entity||r.id===entity.id)).sort((a,b)=>a.rank-b.rank)
 if(city&&!list.length)return null
 const title=entity?city+' '+entity.name:key?city+' '+list[0].cat:city?city+'에서 가고 싶은 곳':'일본 여행 도시 찾기'
 const description=entity?entity.jp+' · '+list.map(r=>r.cat+' '+r.rank+'위').join(' / '):city?unique(list,r=>r.name).length+'곳 · '+unique(list,r=>r.cat).slice(0,5).map(r=>r.cat).join(' · '):'일본 '+cities.length+'개 지역의 여행 후보를 찾아보세요.'
 const body=!city?cities.map(c=>link(cityPath(c),c)).join(''):!key&&!entity?unique(list,r=>r.cat).map(r=>link(categoryPath(r),r.cat)).join(''):
 unique(list,r=>entity?r.cat:r.name).map(r=>`<div class="guideRow"><b>${r.rank}위</b><div>${entity?link(categoryPath(r),r.cat):link(detailPath(r),r.name)}<small lang="ja">${esc(r.jp)}</small></div><small>${esc(r.week)} 기준 · ${link(rankUrl(categoryKey(r)),'출처 GenRank.com ↗')}</small></div>`).join('')
 return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${meta(title+' · 다같이갈래',description)}<link rel="stylesheet" href="/style.css"></head>
 <body><header><a href="/" class="brand">다같이갈래</a>${link('/','여행 만들기 →')}</header><main class="guide">
 <nav>${link('/japan','일본 여행')}${city?' / '+link(cityPath(city),city):''}</nav>
 <h1>${esc(title)}</h1><p>${esc(description)}</p>
 <div class="${key||entity?'guideList':'guideLinks'}">${body}</div>
 <p>일본어 지수의 분류별 전국 순위입니다. 도시별로 연결한 장소만 표시해 순위가 이어지지 않을 수 있어요.</p>
 </main><footer>${link('https://www.genrank.com/ja-jp','출처 GenRank.com')}</footer></body></html>`
}
