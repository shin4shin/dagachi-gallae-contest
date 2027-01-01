import {DatabaseSync} from 'node:sqlite'
import {setTimeout as pause} from 'node:timers/promises'

export function translator(file,request=(...args)=>fetch(...args)){
 const db=new DatabaseSync(file)
 db.exec(`CREATE TABLE IF NOT EXISTS translations(name TEXT PRIMARY KEY, ko TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS usage(time INTEGER, chars INTEGER);
 CREATE TABLE IF NOT EXISTS cooldown(until INTEGER)`)
 const lookup=db.prepare('SELECT ko FROM translations WHERE name=?')
 const pending=new Set()
 const failures=new Map()
 const blocked=()=>db.prepare('SELECT until FROM cooldown').get()?.until>Date.now()
 function stop(ms){
  db.exec('DELETE FROM cooldown')
  db.prepare('INSERT INTO cooldown VALUES(?)').run(Date.now()+ms)
  pending.clear()
 }
 async function run(){
  while(pending.size){
   const name=pending.values().next().value
   const now=Date.now()
   db.prepare('DELETE FROM usage WHERE time<=?').run(now-86400000)
   const used=db.prepare('SELECT coalesce(sum(chars),0) AS n FROM usage').get().n
   const length=Array.from(name).length
   if(used+length>5000){stop(3600000);break}
   db.prepare('INSERT INTO usage VALUES(?,?)').run(now,length)
   try{
    const params=new URLSearchParams({q:name,langpair:'ja|ko',mt:'1'})
    const res=await request('https://api.mymemory.translated.net/get?'+params,{signal:AbortSignal.timeout(7000),redirect:'error'})
    if(res.status===429){stop(86400000);break}
    if(!res.ok)throw Error('translation unavailable')
    const body=await res.json()
    if(body.quotaFinished||Number(body.responseStatus)===429){stop(86400000);break}
    const ko=body.responseData?.translatedText?.trim()
    if(Number(body.responseStatus)===200&&ko&&ko.length<=180&&/[가-힣]/.test(ko)&&!/[<>\r\n]|https?:/i.test(ko)){
     db.prepare('INSERT OR REPLACE INTO translations VALUES(?,?)').run(name,ko)
    }else failures.set(name,Date.now()+86400000)
   }catch{stop(60000);break}
   pending.delete(name)
   if(pending.size)await pause(400)
  }
 }
 return {
  get:name=>lookup.get(name)?.ko,
  pending:name=>pending.has(name),
  enqueue(names){
   if(blocked())return
   const running=pending.size>0
   for(const name of names){
    if(!/[ぁ-ヿ一-龯]/.test(name)||Buffer.byteLength(name)>500||lookup.get(name)||failures.get(name)>Date.now())continue
    pending.add(name)
   }
   if(!running&&pending.size)run().catch(()=>pending.clear())
  }
 }
}
