// ============================================================
// climbtrack の service worker（アプリのファイルを手元に覚えておく仕組み。設計書 5.1）
//
// 段階0では「置くだけ」：ファイルを覚えず、通信にも手を出さない（fetch を扱わない）。
// 段階1で、アプリのファイルを版番号つきで覚え、電波の弱いジムでも開けるようにする。
// 開発中（localhost）は js/main.js が登録しない。
// ============================================================

const VERSION = 'climbtrack-v0';

self.addEventListener('install', () => {
  // 新しい版は待たずに入れ替える
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // 段階1より前の版で覚えたものがあれば消す（今は何も覚えていない）
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('climbtrack-') && k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});
