
const utf=new TextEncoder()
const b64=b=>btoa(Array.from(new Uint8Array(b),c=>String.fromCharCode(c)).join('')).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const raw=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const id=()=>b64(crypto.getRandomValues(new Uint8Array(32)))
const valid=s=>/^[\w-]{43}$/.test(s)&&b64(raw(s))===s
async function derive(seed,role){
 const key=await crypto.subtle.importKey('raw',raw(seed),'HKDF',false,['deriveBits'])
 return b64(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:utf.encode('meal-journal-v1'),info:utf.encode(role)},key,256))
}
async function box(seed,obj,channel='journal',opening=false){
 const key=await crypto.subtle.importKey('raw',raw(seed),'AES-GCM',false,['encrypt','decrypt'])
 const buf=opening?raw(obj):null,iv=opening?buf.slice(0,12):crypto.getRandomValues(new Uint8Array(12))
 const params={name:'AES-GCM',iv,additionalData:utf.encode('meal-journal-v1/'+channel)}
 if(opening)return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(params,key,buf.slice(12))))
 const ct=await crypto.subtle.encrypt(params,key,utf.encode(JSON.stringify(obj)))
 return b64([...iv,...new Uint8Array(ct)])
}
const prefix='meal-journal-v1/'
const get=k=>localStorage.getItem(prefix+k),put=(k,v)=>localStorage.setItem(prefix+k,v)
let seed=get('key'),token=get('token'),api=get('api'),info,records={},pending=false,revision=0
if(!seed){seed=id();put('key',seed)}
const open=async s=>box(seed,s,'journal',true)
const report=msg=>{document.querySelector('#status').textContent=msg}
const value=k=>records[k]?.value
const rows=p=>Object.entries(records).filter(([k,r])=>k.startsWith(p)&&r.value).map(([key,r])=>({...r.value,key}))
const checkpoints=()=>rows('l:').filter(m=>m.time&&!m.skip).flatMap(m=>[2,4].filter(h=>!m['h'+h]).map(h=>({key:m.key,h,at:m.time+h*3600000}))).sort((a,b)=>a.at-b.at)
async function request(action,body={},auth=token,base=api){
 const response=await fetch(base+'/'+action,{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(14000)})
 if(!response.ok)throw Object.assign(new Error('Worker '+response.status),{code:response.status})
 return response.json()
}
let queue=Promise.resolve()
function serial(f){
 const next=queue.then(f)
 queue=next.catch(e=>report('Could not save • '+e.message))
 return next
}
async function persist(){
 const blob=await box(seed,records)
 if(blob.length>400000)throw Error('Archive this journal before adding more.')
 put('snapshot',JSON.stringify({blob,pending,revision}))
}
function commit(changes){
 return serial(async()=>{
  for(const [key,obj] of Object.entries(changes))records[key]={value:obj,stamp:Math.max(Date.now(),(records[key]?.stamp||0)+1),nonce:id()}
  pending=true;await persist();report(api?'Saved here • syncing':'Saved on this device')
 }).then(()=>{if(api)sync()})
}
function merge(incoming){
 for(const [key,r] of Object.entries(incoming)){
  const old=records[key]
  if(!old||r.stamp>old.stamp||(r.stamp===old.stamp&&r.nonce>old.nonce))records[key]=r
 }
}
function sync(){
 return serial(async()=>{
  if(!api||!token)return
  try{
   for(let attempt=0;attempt<3;attempt++){
    const state=await request('read',{version:revision})
    info=state
    if(state.blob){merge(await open(state.blob));revision=state.version;await persist()}
    if(pending){
     const times=checkpoints().map(x=>x.at).filter(t=>t>Date.now()&&t<Date.now()+31*86400000)
     try{
      const res=await request('save',{version:state.version,blob:await box(seed,records),times})
      revision=res.version;pending=false;await persist()
     }catch(e){if(e.code===409)continue;throw e}
    }
    report(state.failed?'Synced • check push delivery':'Synced • '+new Date().toLocaleTimeString())
    return true
   }
   throw Error('Busy')
  }catch(e){report(e.code===403?'Device access denied':'Sync paused • saved locally');return false}
 })
}
function verifyBase(s){
 const u=new URL(s)
 if(!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(u.origin))throw Error('Use the personal workers.dev URL.')
 return u.origin
}
async function connect(base,code,joining){
 base=verifyBase(base);code=code.trim()
 if(!valid(code))throw Error('Check the 43-character code.')
 let auth=code
 if(joining){
  if(Object.keys(records).length)throw Error('Pair from an empty browser to keep existing data safe.')
  auth=id()
  const r=await request('redeem',{device:auth},await derive(code,'invite'),base)
  seed=await box(code,r.wrapped,'pairing',true);put('key',seed)
 }else{
  const state=await request('read',{},auth,base)
  if(!state.owner)throw Error('Owner only')
  if(state.blob)await open(state.blob)
 }
 api=base;token=auth;put('api',api);put('token',auth)
 revision=0;await sync()
}
async function invite(){
 const code=id()
 await request('invite',{ticket:await derive(code,'invite'),wrapped:await box(code,seed,'pairing')})
 return code
}
async function alerts(enable){
 if(!('PushManager' in window)||!('Notification' in window))throw Error('On iPhone, install to Home Screen and open from there.')
 if(enable&&await Notification.requestPermission()!=='granted')throw Error('Notification permission needed.')
 const reg=await navigator.serviceWorker.ready
 let sub=await reg.pushManager.getSubscription()
 if(enable&&!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:new Uint8Array([4,...raw(info.x),...raw(info.y)])})
 await request('subscribe',{endpoint:enable?sub.endpoint:null})
 if(!enable&&sub)await sub.unsubscribe()
 await sync()
}

export {get,put,seed,api,info,records,open,box,raw,b64,value,rows,checkpoints,commit,sync,connect,invite,alerts,request,report,persist,merge,serial,valid}
export async function init(){
 const s=JSON.parse(get('snapshot')||'null')
 if(s){records=await open(s.blob);revision=s.revision;pending=s.pending}
 report(api?'Connecting…':'Local only')
}
export async function recover(key,blob){
 if(!valid(key))throw Error('Invalid recovery key')
 const restored=await box(key,blob,'journal',true)
 if(!Object.keys(records).length&&!api){seed=key;put('key',seed)}
 merge(restored);pending=true;await persist()
}
