const enc=new TextEncoder()
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),v=>v.toString(16).padStart(2,'0')).join('')
const json=(value,status=200)=>Response.json(value,{status})
const token=s=>typeof s==='string' && /^[\w-]{43}$/.test(s)
const fail=(status=400)=>json({error:status},status)
export function allowed(endpoint){
 try{
  const u=new URL(endpoint)
  return endpoint.length<2048 && u.protocol==='https:' && !u.port && !u.username && !u.password &&
   ['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com'].includes(u.hostname) &&
   u.pathname.length>5
 }catch{return false}
}
// No payload or meal identity leaves the scheduler.
export async function push(endpoint,env){
 if(!allowed(endpoint))return 400
 const jwk=JSON.parse(env.VAPID)
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign'])
 const part=o=>b64(enc.encode(JSON.stringify(o)))
 const data=part({typ:'JWT',alg:'ES256'})+'.'+part({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:env.ORIGIN+'/meal-journal/'})
 const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,enc.encode(data))
 const bytes=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0))
 const k=b64([4,...bytes(jwk.x),...bytes(jwk.y)])
 const r=await fetch(endpoint,{method:'POST',redirect:'error',headers:{TTL:'900',Urgency:'high',Authorization:'vapid t='+data+'.'+b64(sig)+', k='+k},body:new Uint8Array(),signal:AbortSignal.timeout(9000)})
 return r.status
}
export default {
 async fetch(req,env){
  if(!env.ORIGIN||req.headers.get('Origin')!==env.ORIGIN)return fail(403)
  const headers={'Access-Control-Allow-Origin':env.ORIGIN,'Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
  if(req.method==='OPTIONS')return new Response(null,{headers,status:204})
  if(req.method!=='POST'||!env.OWNER_HASH||!env.VAPID)return fail(403)
  if(Number(req.headers.get('Content-Length'))>450000)return fail(413)
  const res=await env.HOME.get(env.HOME.idFromName('home')).fetch(req)
  return new Response(res.body,{headers:{...headers,'Content-Type':'application/json'},status:res.status})
 }
}
export class Kitchen{
 constructor(ctx,env){this.ctx=ctx;this.db=ctx.storage;this.env=env}
 async fetch(req){
  const auth=req.headers.get('Authorization')||''
  if(!/^Bearer [\w-]{43}$/.test(auth))return fail(401)
  const id=await hash(auth.slice(7)),owner=id===this.env.OWNER_HASH
  const action=new URL(req.url).pathname.slice(1)
  let x
  try{x=await req.json();if(!x||typeof x!=='object')return fail()}catch{return fail()}
  return this.ctx.blockConcurrencyWhile(async()=>{
   const db=this.db,devices=await db.get('devices')||{},now=Date.now()
   if(action==='redeem'){
    const invite=await db.get('invite')
    if(!invite||invite.until<now||invite.id!==id||!token(x.device)||Object.keys(devices).length>=6)return fail(403)
    const device=await hash(x.device)
    devices[device]={created:now}
    await db.transaction(async tx=>{await tx.delete('invite');await tx.put('devices',devices)})
    return json({wrapped:invite.wrapped})
   }
   if(!owner&&!devices[id])return fail(403)
   if(owner&&!devices[id]){devices[id]={created:now};await db.put('devices',devices)}
   if(action==='invite'&&owner&&token(x.ticket)&&typeof x.wrapped==='string'&&x.wrapped.length<256){
    await db.put('invite',{id:await hash(x.ticket),wrapped:x.wrapped,until:now+600000})
    return json({ok:true})
   }
   if(action==='remove'&&owner&&devices[x.id]&&x.id!==id){
    delete devices[x.id];await db.put('devices',devices);return json({ok:true})
   }
   if(action==='subscribe'){
    if(x.endpoint!==null&&!allowed(x.endpoint))return fail()
    devices[id].endpoint=x.endpoint;await db.put('devices',devices);return json({ok:true})
   }
   if(action==='test'&&devices[id].endpoint){
    const status=await push(devices[id].endpoint,this.env).catch(()=>503)
    return json({status},status>=200&&status<300?200:502)
   }
   const version=await db.get('version')||0
   if(action==='read'){
    const jwk=JSON.parse(this.env.VAPID)
    const list=Object.entries(devices).map(([key,d])=>({id:key,created:d.created,alerts:!!d.endpoint,self:id===key}))
    const count=await db.get('count')||0
    let blob=''
    if(x.version!==version)for(let i=0;i<count;i++)blob+=await db.get('part'+i)
    return json({version,blob,owner,list,x:jwk.x,y:jwk.y,failed:await db.get('failed')||0})
   }
   if(action==='save'){
    if(version!==x.version)return fail(409)
    if(!/^[\w-]{38,400000}$/.test(x.blob)||typeof x.blob!=='string'||!Array.isArray(x.times)||x.times.length>80||
     x.times.some(n=>!Number.isSafeInteger(n)||n>now+32*86400000))return fail()
    const parts=x.blob.match(/.{1,60000}/g)
    const old=await db.get('count')||0
    const prior=await db.get('queue')||[]
    const times=[...new Set(x.times)].filter(t=>t>now).map(at=>prior.find(j=>j.at===at)||{at,next:at,tries:0})
    for(const job of prior)if(job.at<=now&&job.tries>0&&job.next>now)times.push(job)
    await db.transaction(async tx=>{
     for(let i=0;i<parts.length;i++)await tx.put('part'+i,parts[i])
     for(let i=parts.length;i<old;i++)await tx.delete('part'+i)
     await tx.put('count',parts.length);await tx.put('version',version+1)
     await plan(tx,times)
    })
    return json({version:version+1})
   }
   return fail()
  })
 }
 async alarm(){
  await this.ctx.blockConcurrencyWhile(async()=>{
   const db=this.db,now=Date.now(),jobs=await db.get('queue')||[],devices=await db.get('devices')||{}
   const due=jobs.filter(j=>j.next<=now),later=jobs.filter(j=>j.next>now)
   if(due.length){
    const retry=[]
    await Promise.all(Object.entries(devices).map(async([id,d])=>{
     if(!d.endpoint||!due.some(j=>!j.retry||j.retry.includes(id)))return
     const status=await push(d.endpoint,this.env).catch(()=>503)
     if(status===410||status===404)delete d.endpoint
     else if(status<200||status>=300)retry.push(id)
    }))
    for(const j of due)if(retry.length&&j.tries<2)later.push({...j,retry,next:now+60000,tries:j.tries+1})
    await db.put('devices',devices);await db.put('failed',retry.length)
   }
   await plan(db,later)
  })
 }
}
async function plan(db,jobs){
 await db.put('queue',jobs)
 if(jobs.length)await db.setAlarm(Math.min(...jobs.map(j=>j.next)))
 else await db.deleteAlarm()
}
