import {value,rows,records,commit,checkpoints,sync,api,info,seed,box,connect,invite,request,init,alerts,recover} from './core.js'
import QR from './qr.js'

const $=s=>document.querySelector(s), main=$('main'),modal=$('dialog')
const modules=['Today','Meal log','Reminders','Recipes','Presets','Groceries','Nutrition','Spending','Insights','Preferences','Devices']
const slots=['Breakfast','Lunch','Dinner','Snacks'],units=['kcal','g protein','g fiber','mg sodium','USD']
const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const now=()=>iso(new Date()),timeStr=d=>iso(d)+'T'+d.toTimeString().slice(0,5)
const fmt=t=>new Date(t).toLocaleString('en-US',{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const money=n=>'$'+Number(n||0).toFixed(2),round=n=>Math.round(n*10)/10
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const button=(action,title,key='',on=false)=>`<button type="button" data-action="${action}" data-key="${safe(key)}" class="${on?'primary':''}">${safe(title)}</button>`
const field=(name,title,v='',type='text',opts='')=>`<label>${title}<input name="${name}" value="${safe(v)}" type="${type}" ${type==='number'?'min="0" step="any"':''} ${opts}></label>`
const area=(name,title,v='')=>`<label>${title}<textarea name="${name}">${safe(v)}</textarea></label>`
const form=(content,label='Save')=>`<form>${content}<p id="error" role="alert"></p><div class="actions"><button class="primary">${label}</button>${button('close','Cancel')}</div></form>`
const table=(heads,rr)=>`<div class="panel wrap"><table><tr>${heads.map(h=>`<th>${safe(h)}</th>`).join('')}</tr>${rr.map(r=>`<tr>${r.map(c=>`<td>${safe(c)}</td>`).join('')}</tr>`).join('')}</table></div>`
const chips=v=>v?`<div class="chips">${v.map((x,i)=>`<span>${i===4?money(x):round(x)+' '+units[i]}</span>`).join('')}</div>`:''
const sum=items=>items.reduce((a,m)=>a.map((n,i)=>n+(+m.v?.[i]||0)),[0,0,0,0,0])
const total=(items,f)=>items.reduce((a,m)=>a+f(m),0)
const avg=(items,k)=>{const vals=items.filter(x=>x[k]!==''&&x[k]!=null);return vals.length?round(total(vals,x=>+x[k])/vals.length):'—'}
const prefs=()=>value('settings')||{},logs=()=>rows('l:').filter(l=>l.time&&!l.skip)
let date=now(),tab='',flash
function note(text){$('aside').hidden=false;$('aside').textContent=text;clearTimeout(flash);flash=setTimeout(()=>{$('aside').hidden=true},5000)}
function dialog(title,contents,submit){
 modal.innerHTML=`<div class="line"><h2>${safe(title)}</h2>${button('close','Close')}</div>`+contents
 if(submit)modal.querySelector('form').onsubmit=async e=>{
  e.preventDefault();const f=e.target,b=f.querySelector('button.primary');b.disabled=true
  try{await submit(Object.fromEntries(new FormData(f)));modal.close();render()}
  catch(err){f.querySelector('#error').textContent=err.message;b.disabled=false}
 }
 modal.showModal()
}
function dateBar(){return `<div class="actions">${button('prev','←')}<input type="date" aria-label="Day" id="date" value="${safe(date)}">${button('next','→')}${button('today','Today')}</div>`}
const when=m=>m?.skip?'Skipped':m?.time?'Finished '+fmt(m.time):'Planned'
function mealCard(m,k){
 const l=value('l:'+k.slice(2))
 return `<article><b class="tag">${slots[k.slice(-1)]} · ${when(l)}</b><h2>${safe(m?.name||'Choose a dish')}</h2>${chips(m?.v)}
 ${m?.steps?`<details><summary>Portion & prep</summary><p>${safe(m.steps)}</p></details>`:''}
 ${l?`<p>Taste ${safe(l.rating||'—')} / 5 · 2h ${safe(l.h2||'—')} · 4h ${safe(l.h4||'—')}</p>`:''}
 <div class="actions">${m?button('log',l?'Update log':'Log meal',k,true):''}${button('edit',m?'Edit plan':'Add dish',k)}${button('pick','Recipes',k)}</div></article>`
}
function today(){
 return dateBar()+(!rows('m:').length?`<div class="panel"><h2>Start your week</h2><p>Load a private plan from this device, connect a paired device or add your own dishes.</p>${button('load','Import my plan','',true)} <a class="button" href="#Devices">Pair device</a></div>`:'')+
 `<div class="hero"><div class="line"><h2>Planned for ${safe(date)}</h2>${button('copy','Copy day')}</div>${chips(sum(rows('m:'+date+':')))}</div><section>`+slots.map((_,j)=>{const k=`m:${date}:${j}`;return mealCard(value(k),k)}).join('')+'</section>'
}
function rating(key,label,n,choices=[1,2,3,4,5]){
 return `<b>${label}</b><div class="rating">${[...choices,''].map(v=>`<label><input type="radio" name="${key}" value="${v}" ${String(n??'')===String(v)?'checked':''}>${v||'Clear'}</label>`).join('')}</div>`
}
function log(k){
 const key='l:'+k.slice(2),l=value(key)||{},m=l.name?l:value(k)
 dialog(m.name,form(field('finished','Finished eating',timeStr(new Date(l.time||Date.now())),'datetime-local','required')+
 field('prep','Active prep · minutes',l.prep??'','number')+rating('rating','Enjoyment · disliked to loved',l.rating)+rating('urge','Felt like ordering takeout?',l.urge,['Yes','No'])+
 '<p>Fullness · 1 very hungry to 5 very full. Leave future ratings blank.</p>'+rating('h2','After 2 hours',l.h2)+rating('h4','After 4 hours',l.h4)+area('notes','Notes or changes',l.notes)+`<label><input type="checkbox" name="skip" ${l.skip?'checked':''}> Skipped this meal</label>`,'Save meal'),async x=>{
 const time=Date.parse(x.finished)
 if(!x.skip&&time>Date.now()+60000)throw Error('Choose a finish time in the past.')
 await commit({[key]:{...m,...x,skip:!!x.skip,time}})
 note(api?'Saved here. Check sync status for alerts.':'Saved locally. Connect Devices for push alerts.')
 })
}
function edit(k){
 const m=value(k)||{},isPreset=k.startsWith('p:'),isRecipe=k.startsWith('r:')
 dialog(isPreset?'Appliance preset':isRecipe?'Recipe or sauce':'Planned serving',form(
 field('name','Name',m.name,'text','required maxlength=120')+
 (isRecipe?`<select name="kind" aria-label="Category"><option>Meal</option><option ${m.kind==='Sauce'?'selected':''}>Sauce</option></select>`:'')+
 area('steps',isPreset?'Portion, setting, doneness & adjustments':'Portions and preparation',m.steps)+
 field('mins','Timer · minutes',m.mins??'','number')+(isPreset?'':`<div class="pair">${units.map((u,i)=>field('v'+i,u,m.v?.[i]??0,'number','required')).join('')}</div>`)),x=>commit({[k]:{name:x.name,steps:x.steps,kind:x.kind,mins:x.mins,v:units.map((_,i)=>+x['v'+i]||0)}}))
}
function match(m){
 const text=(m.name+' '+m.steps).toLowerCase()
 const terms=s=>String(s||'').toLowerCase().split(',').map(x=>x.trim()).filter(x=>x.length>2&&text.includes(x))
 const avoid=terms(prefs().avoid),likes=terms(prefs().likes)
 const votes=logs().filter(x=>x.name===m.name&&x.rating)
 const score=(6+total(votes,v=>+v.rating))/(2+votes.length)
 return {score:score+likes.length*.15-(avoid.length?6:0),note:[avoid.length?'Check ingredients • '+avoid.join(', '):'',likes.length?'Matches '+likes.join(', '):'',votes.length?'Your adjusted rating '+score.toFixed(2):''].filter(Boolean).join(' · ')}
}
function library(p){
 return `<div class="line">${button('edit',p==='p:'?'Add preset':'Add recipe or sauce',p+crypto.randomUUID(),true)}</div><input type="search" id="filter" placeholder="Search by name, ingredient or method" aria-label="Search collection"><section>`+rows(p).map(m=>({...m,match:match(m)})).sort((a,b)=>b.match.score-a.match.score).map(m=>`<article class="searchable"><b class="tag">${safe(m.kind||'Kitchen preset')} ${m.mins?'· '+safe(m.mins)+' min':''}</b><h2>${safe(m.name)}</h2><small>${safe(m.match.note)}</small>${p==='p:'?'':chips(m.v)}<details><summary>Instructions</summary><p>${safe(m.steps)}</p></details><div class="actions">${button('edit','Edit',m.key)}${p==='r:'?button('plan','Plan a serving',m.key):''}${+m.mins?button('timer','Start timer',m.key):''}</div></article>`).join('')+'</section>'
}
function historyPage(){
 return '<section>'+rows('l:').sort((a,b)=>b.time-a.time).map(l=>`<article><b class="tag">${safe(when(l))}</b><h2>${safe(l.name)}</h2>${chips(l.v)}<p>Prep ${safe(l.prep||'—')} min · Taste ${safe(l.rating||'—')} · Fullness ${safe(l.h2||'—')} / ${safe(l.h4||'—')} · Takeout ${safe(l.urge||'—')}</p><p>${safe(l.notes)}</p>${button('log','Edit entry','m:'+l.key.slice(2))}</article>`).join('')+'</section>'
}
function reminders(){
 return `<p>${api&&info?.list.some(d=>d.alerts)?'Check device status before relying on alerts.':'On-screen only. Connect push under Devices.'} Alerts follow your recorded finish time.</p><section>`+checkpoints().map(j=>`<article><b class="tag">${j.at<=Date.now()?'Due':'Upcoming'} · ${j.h} hours</b><h2>${safe(value(j.key).name)}</h2><p>${fmt(j.at)}</p>${button('log','Rate fullness','m:'+j.key.slice(2),true)}</article>`).join('')+'</section>'
}

function groceries(){
 const list=rows('g:'),packs=g=>Math.max(0,Math.ceil((g.need-g.stock)/g.qty))
 return `<div class="hero"><h2>${money(total(list,g=>g.buy?packs(g)*g.cost:0))} on the list</h2>Based on entered needs and stock. Update these when you change your plan. Prices are snapshots, not live offers.</div>${button('grocery','Add item','g:'+crypto.randomUUID(),true)}<input id="filter" placeholder="Search groceries"><section>`+list.map(g=>`<article class="searchable"><b class="tag">${g.buy?'Shopping list':'Off list'} · ${safe(g.shop)}</b><h3>${safe(g.name)}</h3>
 <p>${money(g.cost)} per ${safe(g.qty)} ${safe(g.unit)} · ${(+g.cost/g.qty).toFixed(3)} USD per unit</p><p>Need ${safe(g.need)} · Have ${safe(g.stock)} · Buy ${g.buy?packs(g):0} packs</p>
 <div class="actions">${button('grocery','Edit stock & price',g.key)}${button('toggle',g.buy?'Remove from list':'Add to list',g.key)}</div></article>`).join('')+'</section>'
}
function grocery(k){
 let g=value(k)||{}
 dialog('Grocery item',form(field('name','Product',g.name,'text','required')+field('shop','Store and price date',g.shop)+field('unit','Unit e.g. oz or eggs',g.unit,'text','required')+field('qty','Units per pack',g.qty,'number','required')+field('cost','Pack price ($)',g.cost,'number','required')+field('need','Units needed',g.need??1,'number','required')+field('stock','Units on hand',g.stock??0,'number','required')),x=>{
 if(+x.qty<=0)throw Error('Enter a positive pack size.')
 return commit({[k]:{...x,buy:g.buy??true}})
 })
}
function nutrition(){
 const actual=logs(),plan=rows('m:'),days=[...new Set([...plan.map(x=>x.key.slice(2,12)),...actual.map(l=>iso(new Date(l.time)))])].sort()
 const heads=['Date','Servings',...units]
 const summarize=(d,list)=>[d,list.length,...sum(list).map((v,i)=>i===4?money(v):round(v))]
 return '<p>Estimated per serving. Logged totals use the dish as planned at first log, on its actual finish date. Notes do not adjust portions.</p><h2>Logged</h2>'+table(heads,days.map(d=>summarize(d,actual.filter(l=>iso(new Date(l.time))===d))))+'<h2>Planned</h2>'+table(heads,days.map(d=>summarize(d,plan.filter(m=>m.key.slice(2,12)===d))))
}
function spending(){
 const month=date.slice(0,7),list=rows('s:').filter(s=>s.day.startsWith(month)),spent=type=>total(list.filter(s=>s.kind===type),s=>+s.amount)
 const home=spent('Groceries')+spent('Delivery'),out=spent('Takeout'),budget=+prefs().budget||0,base=+prefs().baseline
 return dateBar()+`<div class="hero"><h2>${month} · ${money(home+out)} spent</h2><p>Home ${money(home)} · Takeout ${money(out)} · Waste ${money(spent('Waste'))} (already in purchases)</p>${budget?`<progress max="${budget}" value="${home}"></progress>${money(budget-home)} left in the home budget`:''}<p>${base?money(base-home-out)+' remaining vs a full typical month':'Set your typical monthly spending in Preferences to compare.'}</p></div>
 <p>${money(sum(logs().filter(l=>iso(new Date(l.time)).startsWith(month)))[4])} in logged portions. Only record purchases after payment. The grocery list is a forecast.</p>${button('expense','Add transaction','s:'+crypto.randomUUID(),true)}`+list.map(s=>`<div class="line panel">${safe(s.day)} · ${safe(s.kind)} · ${safe(s.name)} · ${money(s.amount)} ${button('expense','Edit',s.key)} ${button('delete','Delete',s.key)}</div>`).join('')
}
function insights(){
 const ll=logs(),groups=[...new Set(ll.map(l=>l.name))].map(name=>ll.filter(l=>l.name===name))
 const score=g=>{const answered=g.filter(l=>l.rating);return (6+total(answered,l=>+l.rating))/(2+answered.length)}
 const answered=ll.filter(l=>l.urge)
 return `<div class="hero"><h2>${ll.length} meals & snacks</h2>Takeout urge on ${answered.filter(l=>l.urge==='Yes').length} of ${answered.length} answered entries · ${avg(ll,'prep')} min average prep</div><p>Personal taste starts with two neutral votes of 3/5. Ratings move the ranking as you log. Missing values stay blank. Efficiency uses only servings with a four-hour rating.</p>`+
 table(['Dish','Rated','Taste / 5','2h','4h','Min','4h per $','4h per 100 kcal','Takeout urge'],groups.sort((a,b)=>score(b)-score(a)).map(g=>{
 const a=g.filter(m=>m.h4),eff=i=>sum(a)[i]?round(total(a,m=>+m.h4)*(i===0?100:1)/sum(a)[i]):'—'
 return [g[0].name,g.filter(l=>l.rating).length,score(g).toFixed(2),avg(g,'h2'),avg(g,'h4'),avg(g,'prep'),eff(4),eff(0),g.filter(l=>l.urge==='Yes').length+'/'+g.filter(l=>l.urge).length]
 }))
}
function preferences(){
 const p=prefs()
 return `<div class="panel"><h2>Flavor notes</h2><p>${safe(p.likes||'Add your favorites.')}</p><b>Avoid or check</b><p>${safe(p.avoid||'No notes yet.')}</p>These are reminders. Check ingredient labels before cooking.</div>${button('prefs','Edit preferences','',true)}<h2>Most enjoyed</h2>`+logs().filter(l=>l.rating>=4).map(l=>`<p>${safe(l.name)} · ${safe(l.rating)}/5 · ${safe(l.notes)}</p>`).join('')
}
function devices(){
 return `<div class="panel"><h2>${api?'Paired workspace':'Local workspace'}</h2><p>Only pair trusted devices. The key is stored on this browser. Install to your iPhone Home Screen before pairing. Notifications need internet access.</p>
 <div class="actions">${!api?button('owner','Connect owner')+button('join','Pair this device','',true):button('sync','Sync now')+(info?.owner?button('invite','Pair another device','',true):'')}</div>
 ${info?info.list.map(d=>`<p>${d.self?'This device':'Device '+safe(d.id.slice(0,6))} · ${fmt(d.created)} · ${d.alerts?'Alerts enabled':'No alerts'} ${info.owner&&!d.self?button('remove','Revoke',d.id):''}</p>`).join('')+button('alerts','Enable alerts')+button('test','Test push')+button('off','Disable alerts'):''}</div>
 <div class="panel"><h2>Backup & recovery</h2><p>Save your recovery key separately from the encrypted backup. Losing both your devices and the key makes the data unrecoverable. Backups restore the latest edit per entry.</p><div class="actions">${button('key','Show recovery key')}${button('backup','Encrypted backup')}${button('load','Import plan or backup')}${button('csv','Export unencrypted CSV')}</div></div>`
}
const views=[today,historyPage,reminders,()=>library('r:'),()=>library('p:'),groceries,nutrition,spending,insights,preferences,devices]
function render(){
 tab=decodeURIComponent(location.hash.slice(1))
 if(!modules.includes(tab))tab='Today'
 $('nav').innerHTML=modules.map(t=>`<a href="#${encodeURIComponent(t)}" class="${t===tab?'on':''}">${t}</a>`).join('')
 main.innerHTML=`<h1>${tab}</h1>`+views[modules.indexOf(tab)]()
 if($('#date'))$('#date').onchange=e=>{if(e.target.value){date=e.target.value;render()}}
 if($('#filter'))$('#filter').oninput=e=>document.querySelectorAll('.searchable').forEach(a=>a.style.display=a.textContent.toLowerCase().includes(e.target.value.toLowerCase())?'':'none')
}
function download(txt,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'application/octet-stream'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function loadFile(){
 const f=document.createElement('input');f.type='file';f.accept='.json'
 f.onchange=async()=>{try{
 const doc=JSON.parse(await f.files[0].text())
 if(doc.format==='meal-journal-import-1'){
  const entries=Object.entries(doc.records)
  if(!entries.every(([k,v])=>/^(settings|[mrpg]:[\w:-]+)$/.test(k)&&v&&typeof v==='object'&&(!v.v||Array.isArray(v.v)&&v.v.length===5&&v.v.every(Number.isFinite))))throw Error('Invalid plan')
  await commit(Object.fromEntries(entries.filter(([k])=>!value(k))))
  date=rows('m:').map(m=>m.key.slice(2,12)).sort()[0]||now();location.hash='Today'
 }else if(doc.format==='journal-backup-1'){
  dialog('Restore backup',form(field('key','Recovery key','','password','required')),async x=>{await recover(x.key.trim(),doc.blob);if(api)await sync()})
 }else throw Error('Choose a Sprig plan or backup.')
 render()
 }catch(e){note(e.message)}}
 f.click()
}

function qr(text){
 const q=new QR(0,1);q.addData(text);q.make()
 const c=modal.querySelector('canvas'),n=q.getModuleCount(),ctx=c.getContext('2d')
 c.width=c.height=(n+8)*6;ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#103f35'
 for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(q.isDark(i,j))ctx.fillRect(6*(j+4),6*(i+4),6,6)
}
function pair(join,automatic){
 dialog(join?'Pair this device':'Connect owner',form(`<p>Only enter the personal Worker URL you deployed. Never share the owner token.</p>`+field('base','Worker URL',automatic?.base||api||'','url','required')+field('code',join?'Single-use pairing code':'Owner token',automatic?.code||'','password','required autocomplete="off"'),'Connect'),x=>connect(x.base,x.code,join))
}
async function action(a,k){
 const v=value(k)||{}
 switch(a){
 case 'close':return modal.close()
 case 'today':date=now();break
 case 'prev':case 'next':{const d=new Date(date+'T12:00');d.setDate(d.getDate()+(a==='next'?1:-1));date=iso(d);break}
 case 'log':return log(k)
 case 'edit':return edit(k)
 case 'pick':case 'plan':{
 const recipes=rows('r:')
 if(!recipes.length){location.hash='Recipes';return}
 return dialog('Plan a serving',form(field('date','Date',date,'date','required')+`<select name="slot" aria-label="Meal">${slots.map((x,i)=>`<option value="${i}" ${k===`m:${date}:${i}`?'selected':''}>${x}</option>`).join('')}</select><select name="recipe" aria-label="Recipe">${recipes.map(r=>`<option value="${safe(r.key)}" ${k===r.key?'selected':''}>${safe(r.name)}</option>`).join('')}</select><p>Replaces this slot in the plan. Saved logs stay unchanged.</p>`),async x=>{
 date=x.date;await commit({['m:'+date+':'+x.slot]:value(x.recipe)});location.hash='Today'
 })
 }
 case 'copy':return dialog('Copy into empty slots',form(field('date','Destination',date,'date','required')),async x=>{
 const updates={}
 slots.forEach((_,i)=>{const key='m:'+x.date+':'+i,source=value('m:'+date+':'+i);if(source&&!value(key))updates[key]=source})
 if(!Object.keys(updates).length)throw Error('No empty slots to fill.')
 await commit(updates);date=x.date
 })
 case 'timer':{
 dialog(v.name,'<p>Keep this view open. Check doneness before serving.</p><h1 id="timer"></h1>')
 const target=Date.now()+Number(v.mins)*60000
 const tick=()=>{const left=Math.ceil((target-Date.now())/1000);$('#timer').textContent=left>0?Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'Time to check'}
 tick();let timer=setInterval(tick,500);modal.addEventListener('close',()=>clearInterval(timer),{once:true});return
 }
 case 'grocery':return grocery(k)
 case 'toggle':await commit({[k]:{...v,buy:!v.buy}});break
 case 'delete':if(confirm('Delete this transaction?'))await commit({[k]:null});break
 case 'expense':return dialog('Transaction',form(field('day','Date',v.day||date,'date','required')+field('name','Description',v.name)+`<select name="kind" aria-label="Type">${['Groceries','Delivery','Takeout','Waste'].map(x=>`<option ${v.kind===x?'selected':''}>${x}</option>`).join('')}</select>`+field('amount','Amount ($)',v.amount,'number','required')),async x=>{date=x.day;await commit({[k]:x})})
 case 'prefs':return dialog('Preferences',form(area('likes','Favorites',prefs().likes)+area('avoid','Avoid or check',prefs().avoid)+field('budget','Monthly home budget ($)',prefs().budget,'number')+field('baseline','Typical monthly food spend ($)',prefs().baseline,'number')),x=>commit({settings:x}))
 case 'load':return loadFile()
 case 'sync':await sync();break
 case 'owner':return pair(false)
 case 'join':return pair(true)
 case 'invite':{
 const code=await invite()
 dialog('Pair within 10 minutes',`<canvas></canvas><p>Scan privately or paste this Worker URL and code into Devices on the new device. The latest code works once.</p><code>${safe(api)}</code><p><code>${safe(code)}</code></p>`)
 qr(location.href.split('#')[0]+'#pair='+encodeURIComponent(api)+'&code='+code);return
 }
 case 'remove':if(confirm('Block future sync and pushes? Existing local copies stay on that device.')){await request('remove',{id:k});await sync()}break
 case 'alerts':case 'off':await alerts(a==='alerts');break
 case 'test':await request('test');note('Push service accepted the test. Check this device.');break
 case 'key':return dialog('Recovery key',`<p>Store privately in a password manager.</p><code>${safe(seed)}</code>`)
 case 'backup':return download(JSON.stringify({format:'journal-backup-1',blob:await box(seed,records)}),'Sprig-backup.json')
 case 'csv':{
 const header=['finished','dish','rating','prep','urge','h2','h4','notes']
 const csv=[header,...logs().map(l=>[new Date(l.time).toISOString(),l.name,l.rating,l.prep,l.urge,l.h2,l.h4,l.notes])].map(r=>r.map(v=>'"'+String(v??'').replace(/^(?=\s*[=+@-])/,"'").replaceAll('"','""')+'"').join(',')).join('\r\n')
 return download(csv,'Sprig-log.csv')
 }
 }
 render()
}
async function refresh(){
 if(api&&await sync()&&!modal.open&&!document.activeElement.matches('input,textarea,select')&&!$('#filter')?.value)render()
}
async function boot(){
 const params=new URLSearchParams(location.hash.slice(1))
 if(params.has('pair'))history.replaceState(null,'',location.pathname+'#Devices')
 await init()
 if(!rows('m:'+date+':').length&&rows('m:').length)date=rows('m:').map(m=>m.key.slice(2,12)).sort()[0]||date
 render()
 if(params.has('pair'))pair(true,{base:params.get('pair'),code:params.get('code')})
 $('#status').onclick=()=>location.hash='Devices'
 document.addEventListener('click',async e=>{
  const btn=e.target.closest('[data-action]');if(!btn)return
  btn.disabled=true
  try{await action(btn.dataset.action,btn.dataset.key)}catch(err){note(err.message)}finally{btn.disabled=false}
 })
 window.onhashchange=()=>{modal.close();render();scrollTo(0,0)}
 if('serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js').catch(()=>note('Offline cache unavailable'))
  navigator.serviceWorker.onmessage=()=>{location.hash='Reminders';refresh()}
 }
 window.addEventListener('online',refresh)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
 setInterval(()=>{if(!document.hidden&&!modal.open){if(api)refresh();else if(tab==='Reminders')render()}},60000)
 await refresh()
}
boot().catch(e=>{main.textContent='Could not open stored data. Keep your browser data intact. '+e.message})
