import assert from 'node:assert/strict'
import {randomBytes,createHash,generateKeyPairSync} from 'node:crypto'
import worker,{Kitchen,allowed} from '../worker/index.mjs'
const secret=()=>randomBytes(32).toString('base64url')
const digest=v=>createHash('sha256').update(v).digest('hex')
const owner=secret(),ticket=secret(),device=secret()
const env={OWNER_HASH:digest(owner),ORIGIN:'https://example.org',VAPID:JSON.stringify(generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'}))}
const values=new Map()
const db={get:k=>structuredClone(values.get(k)),put:(k,v)=>values.set(k,structuredClone(v)),delete:k=>values.delete(k),transaction:f=>f(db),setAlarm:t=>db.at=t,deleteAlarm:()=>db.at=null}
const obj=new Kitchen({storage:db,blockConcurrencyWhile:f=>f()},env)
env.HOME={idFromName:n=>n,get:()=>obj}
async function call(a,x={},t=owner,code=200){
 const r=await worker.fetch(new Request('https://example.test/'+a,{method:'POST',headers:{Authorization:'Bearer '+t,Origin:env.ORIGIN},body:JSON.stringify(x)}),env)
 assert.equal(r.status,code,a)
 return r.json()
}
await call('read',{},secret(),403)
assert.equal((await call('read')).owner,true)
await call('invite',{ticket,wrapped:'opaque'})
await call('redeem',{device},ticket)
await call('redeem',{device:secret()},ticket,403)
await call('invite',{ticket,wrapped:'opaque'},device,400)
assert.equal(allowed('https://example.com/endpoint'),false)
await call('subscribe',{endpoint:'https://web.push.apple.com/example'},device)
const blob=secret().repeat(3000),t=Date.now()+60000
await call('save',{version:0,blob,times:[t,t+60000]})
assert.equal(db.at,t)
assert.equal((await call('read',{},device)).blob,blob)
await call('save',{version:0,blob,times:[]},device,409)
await call('save',{version:1,blob,times:[t+60000]},device)
assert.equal(db.at,t+60000)
let attempts=0
globalThis.fetch=async(url,init)=>{
 assert.equal(init.body.byteLength,0)
 assert.match(init.headers.Authorization,/^vapid t=.+, k=.{87}$/)
 return new Response('',{status:++attempts===1?503:201})
}
const clock=Date.now
Date.now=()=>t+60001
await obj.alarm()
assert.equal(db.at,t+120001)
Date.now=()=>t+120002
await obj.alarm()
assert.equal(attempts,2);assert.equal(db.at,null)
Date.now=clock
await call('remove',{id:digest(device)})
await call('read',{},device,403)
console.log('PASS owner gating, single-use pairing, encrypted snapshot chunks, conflict, alarm replacement, push signing, retry and device removal')
