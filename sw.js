/* keeps the app working offline: app files are cached; photos stay in the phone's storage */
const C='yourseason-1797615451',FILES=["./", "index.html", "local-store.js", "manifest.webmanifest", "fonts/Heejoy-Regular.woff2", "vendor/jszip.min.js", "luts/autumn.cube", "luts/spring.cube", "luts/summer.cube", "luts/winter.cube", "icons/apple-touch-icon.png", "icons/icon-1024.png", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png"];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))))});
