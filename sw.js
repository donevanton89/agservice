/* AGservice: программа открывается и без интернета (берётся последняя скачанная версия).
   Есть интернет — берём свежую версию, но ждём не больше 4 секунд, иначе открываем сохранённую. */
const C = 'ag-v104';
// The offline viewer has its own release; do not tie it to the app cache version.
const COPY_VIEWER_RELEASE = '100';
const home = new URL('./', self.location.href);
const viewer = new URL('./AGservice-copy-viewer.html', home);
self.addEventListener('install', e => { e.waitUntil((async()=>{
  // Do not discard the old offline shell if the new one cannot be read.
  const page=await fetch(home.href,{cache:'no-cache'});
  if(!page.ok||!page.headers.get('content-type')?.includes('text/html'))throw Error('AGservice page unavailable');
  if(!(await page.clone().text()).includes(`<meta name="ag-release" content="${C.slice(4)}">`))throw Error('AGservice page not updated');
  const copyViewer=await fetch(viewer.href,{cache:'no-cache'});
  if(!copyViewer.ok||!copyViewer.headers.get('content-type')?.includes('text/html')||
    !(await copyViewer.clone().text()).includes(`<meta name="ag-copy-viewer" content="${COPY_VIEWER_RELEASE}">`))throw Error('AGservice offline viewer not updated');
  const cache=await caches.open(C);
  await cache.put(viewer.href,copyViewer);
  await cache.put(home.href,page);
  await Promise.allSettled(['./manifest.webmanifest','./agw-192.png','./agw-512.png','./icon-maskable-192.png','./icon-maskable-512.png','./apple-touch-icon.png'].map(p=>cache.add(p)));
  await self.skipWaiting();
})()); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => /^ag-v\d+$/.test(k)&&k!==C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  if (u.pathname === viewer.pathname) {
    e.respondWith(caches.open(C).then(c=>c.match(viewer.href)).then(saved=>saved||fetch(e.request)));
    return;
  }
  const home = new URL('./', self.location.href);
  if (e.request.mode === 'navigate' && (u.pathname === home.pathname || u.pathname === home.pathname + 'index.html')) {
    const cache = caches.open(C);
    const saved = cache.then(c => c.match(home.href));
    const network = fetch(e.request, { cache: 'no-cache' });
    const update = network.then(async response => {
      if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
        const copy = response.clone();
        if(!(await copy.clone().text()).includes(`<meta name="ag-release" content="${C.slice(4)}">`))return;
        await (await cache).put(home.href, copy);
      }
    });
    e.waitUntil(update.catch(() => {}));
    e.respondWith(saved.catch(() => null).then(response => response || network));
    return;
  }
  const cached = () => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./'));
  const net = fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; });
  e.respondWith(new Promise(resolve => {
    let done = false;
    const t = setTimeout(() => cached().then(r => { if (r && !done) { done = true; resolve(r); } }), 4000);
    net.then(r => { if (!done) { done = true; clearTimeout(t); resolve(r); } })
       .catch(() => cached().then(r => { if (!done) { done = true; clearTimeout(t); resolve(r || Response.error()); } }));
  }));
});
