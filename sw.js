const CACHE='sa-scanner-personal-20261220-v1';
const ASSETS=['./','./index.html','./scalp.html','./scalp-v3.html','./reversal.html','./reversal-engine.js','./reversal-journal.html','./journal-engine.js','./journal-sync.js','./mtf.html','./mtf-engine.js','./mtf-sync.js','./mtf-ui.js','./style.html','./style-engine.js','./style-ui.js','./personal.html','./personal-engine.js','./personal-sync.js','./personal-ui.js','./manifest.webmanifest'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(Promise.all([clients.claim(),caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('sa-scanner-')&&k!==CACHE).map(k=>caches.delete(k))))])));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==self.location.origin)return; // never cache market data
 event.respondWith((async()=>{
  try{
   const response=await fetch(event.request);
   if(response.ok){const cache=await caches.open(CACHE);await cache.put(event.request,response.clone());}
   return response;
  }catch(error){
   const cached=await caches.match(event.request);if(cached)return cached;
   return new Response('Offline · reconnect and refresh.',{status:503,headers:{'Content-Type':'text/plain'}});
  }
 })());
});

