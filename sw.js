// Versioned static snapshot, scoped to this installation. Never cache API or journal responses.
const absolute = path => new URL(path, self.registration.scope).href;
const CACHE = 'beyond-surface-v0.3.9:'+self.registration.scope;
const FILES = ['./index.html','./styles.css?v=039','./questions.js?v=039','./journal-crypto.js?v=039','./storage.js?v=039','./app.js?v=039','./scanner.js?v=039','./ocr-bridge.js?v=039','./ocr-frame.html?v=039','./couples.js?v=039','./round-crypto.js?v=039','./key-vault.js?v=039','./couples-config.js?v=039','./mobile.js?v=039','./manifest.json?v=039','./icon-192.png','./icon-512.png'];
const allowed = new Set(FILES.map(absolute));
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache=await caches.open(CACHE);
    try{
      await cache.addAll(FILES.map(path=>new Request(absolute(path),{cache:'reload'})));
      const shell=await cache.match(absolute('./index.html'));
      if(!shell||!(await shell.text()).includes('V0.3.9 BETA'))throw Error('Incomplete release snapshot');
    }catch(e){await caches.delete(CACHE);throw e;}
    // Do not skipWaiting: an active round or response editor must not be interrupted.
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    for(const key of await caches.keys())if(key.startsWith('beyond-surface-v')&&key.endsWith(':'+self.registration.scope)&&key!==CACHE)await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||['localhost','127.0.0.1','[::1]'].includes(url.hostname))return;
  const scope=new URL(self.registration.scope);
  const shellNavigation=request.mode==='navigate'&&(url.pathname===scope.pathname||url.pathname===new URL(absolute('./index.html')).pathname);
  if(!shellNavigation&&!allowed.has(url.href))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const cached=await cache.match(shellNavigation?absolute('./index.html'):request);
    // Use one release snapshot; never replace the shell with a mismatched online release.
    return cached||fetch(request,{cache:'no-store'});
  })());
});

// Read-only readiness query. No tokens, private data, or arbitrary message actions.
self.addEventListener('message',event=>{
  if(event.data?.type!=='BTS_OFFLINE_CHECK'||!event.ports?.[0])return;
  event.waitUntil((async()=>{
    let ready=false;
    try{if(await caches.has(CACHE)){const cache=await caches.open(CACHE);ready=(await Promise.all(FILES.map(path=>cache.match(absolute(path))))).every(Boolean);}}catch{}
    event.ports[0].postMessage({release:'v0.3.9',ready});
  })());
});
