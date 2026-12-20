// 画面とコードを一組で更新する。開いている旧版が閉じるまで待つ。
// アプリのファイルを変えたら必ず version を上げる。追加・廃止時は files も更新する。
const version = 'climbtrack-v16';
const files = [
  'icons/ascent.svg','js/ui/overview.js','css/training.css',
  'js/ui/wall.js','js/systems/holds.js',
  'data/planner.json','js/systems/planner.js','js/ui/planner.js',
  'js/systems/reflection.js',
  'js/systems/guide.js','js/ui/guide.js','js/ui/poses.js',
  'data/gyms.json','js/ui/gyms.js','js/systems/gyms.js',
  'data/parameters.json','data/goals.json','js/ui/abilities.js','js/systems/metrics.js',
  'data/rules.json','data/demo.json','js/ui/today.js','js/systems/readiness.js',
  './','index.html','manifest.webmanifest','css/app.css','../_shared/save.js','../../css/auto-sync.css',
  'icons/icon.svg','icons/apple-touch-icon.png','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png',
  'js/main.js','js/core/backup.js','js/core/catalog.js','js/core/db.js','js/core/state.js','js/core/storage.js',
  'js/systems/posts.js','js/systems/video.js','js/ui/dom.js','js/ui/icons.js','js/ui/settings.js','js/ui/journal.js'
].map(path=>new URL(path,self.location.href).href);

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(version).then(cache=>cache.addAll(files.map(url=>new Request(url,{cache:'reload'})))));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()) {
      if(key.startsWith('climbtrack-')&&key!==version) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  const url = new URL(req.url);
  url.hash = '';
  if(url.search==='?demo') url.search='';
  if(req.method==='GET'&&files.includes(url.href)) {
    event.respondWith(caches.open(version).then(async cache=>await cache.match(url.href)??fetch(req)));
  }
});
