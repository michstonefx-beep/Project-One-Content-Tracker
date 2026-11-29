// Network first, so updates arrive when online; cached copy when offline.
const CACHE='content-tracker-v6';
const FILES=['./','index.html','sync.js','app.js','app.css','desktop.html','desktop.css','desktop.webmanifest','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
 e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(e.request,copy)))}return r})
  .catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||Response.error())));
});
