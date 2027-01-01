import {airportIds} from './public/planner.mjs'
import {schedules} from './schedules.mjs'

const names={KE:'Korean Air',OZ:'아시아나항공',LJ:'진에어','7C':'제주항공',TW:'트리니티항공',BX:'에어부산',RS:'에어서울',ZE:'이스타항공',YP:'에어프레미아',RF:'에어로케이',JL:'일본항공',NH:'ANA All Nippon Airways',MM:'피치항공',SQ:'Singapore Airlines',QR:'Qatar Airways',CX:'Cathay Pacific',TK:'튀르키예항공',EK:'에미레이트항공',AF:'에어프랑스',DL:'델타 항공',BR:'EVA Air',VN:'베트남항공',UO:'HK Express',PR:'필리핀항공',LH:'루프트한자',VJ:'비엣젯항공',TG:'Thai Airways',CZ:'중국남방항공',EY:'Etihad',TR:'스쿠트 항공',QF:'콴타스항공'}
let ranks,expires=0
function rankings(){
 if(!process.env.GENRANK_API_KEY)return null
 if(Date.now()>=expires){
  expires=Date.now()+21600000
  ranks=fetch('https://www.genrank.com/api/v2/categories/services-travel-airlines/rankings?language=ko&limit=100&offset=0',{headers:{Authorization:'Bearer '+process.env.GENRANK_API_KEY},signal:AbortSignal.timeout(7000)})
   .then(r=>r.json()).then(d=>({week:d.week_start,map:new Map(d.rankings.map(x=>[x.name,x.rank]))}))
   .catch(()=>{expires=Date.now()+60000;return null})
 }
 return ranks
}
function annotate(f,data){
 const name=names[f.code.slice(0,2)]
 f.airline=({KE:'대한항공',NH:'전일본공수'})[f.code.slice(0,2)]||name||f.airline
 f.rank=data?.map.get(name)||data?.map.get(f.airline)
 f.week=data?.week
 return f
}
export async function rankedSchedules(room,from,to,refresh=false){
 const data=rankings()
 const routes=airportIds(from).split(',').flatMap(a=>airportIds(to).split(',').map(b=>[a,b]))
 const tables=await Promise.all(routes.map(([a,b])=>schedules(room,a,b,refresh)))
 const ranks=await data,result={}
 tables.forEach((table,index)=>{
  const [a,b]=routes[index]
  for(const [date,pair] of Object.entries(table)){
   const merged=result[date]??=[[],[],[false,false]]
   for(const i of [0,1]){
    for(const f of pair[i])merged[i].push(annotate({...f,from:i?b:a,to:i?a:b},ranks))
    merged[2][i]||=pair[2][i]
   }
  }
 })
 return result
}
