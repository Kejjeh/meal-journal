const cacheName='sprig-v1',base=self.registration.scope
const files=['./','index.html','style.css','app.js','core.js','qr.js','icon.png','small.png','app.webmanifest'].map(x=>new URL(x,base).href)
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files))))
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const n of await caches.keys())if(n.startsWith('sprig-v')&&n!==cacheName)await caches.delete(n);await clients.claim()})()))
self.addEventListener('fetch',e=>{const url=e.request.url.split('#')[0];if(files.includes(url)&&e.request.method==='GET')e.respondWith(caches.open(cacheName).then(async c=>await c.match(url)||fetch(e.request)))})
self.addEventListener('push',e=>e.waitUntil(self.registration.showNotification('Fullness check',{body:'How full are you? Tap to rate from 1 to 5.',icon:'icon.png',tag:'sprig-check',renotify:true})))
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{const w=(await clients.matchAll({type:'window'})).find(c=>c.url.startsWith(base));if(w){w.postMessage('due');return w.focus()}return clients.openWindow(base+'#Reminders')})())})
