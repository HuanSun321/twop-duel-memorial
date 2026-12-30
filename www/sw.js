const CACHE_NAME = 'twop-duel-v6';

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './js/app.js',
  './js/audio.js',
  './js/store.js',
  './js/icons.js',
  './js/registry.js',
  './js/netConfig.js',
  './js/net.js',
  './js/engine/art.js',
  './js/engine/particles.js',
  './js/engine/canvasHost.js',
  './js/games/pingPong.js',
  './js/games/airHockey.js',
  './js/games/spinnerWar.js',
  './js/games/sumo.js',
  './js/games/tankBattle.js',
  './js/games/snakeDuel.js',
  './js/games/redHands.js',
  './js/games/tugOfWar.js',
  './js/games/penaltyKicks.js',
  './js/games/knifeHit.js',
  './js/games/whackAMole.js',
  './js/games/ticTacToe.js',
  './js/games/connect4.js',
  './js/games/memoryMatch.js',
  './js/games/dotsBoxes.js',
  './js/games/mathDuel.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (!event.request.url.startsWith(self.location.origin)) return;
  event.respondWith(
    fetch(event.request).then((res) => {
      if (res && res.status === 200) {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
      }
      return res;
    }).catch(() =>
      caches.match(event.request).then((cached) => cached || caches.match('./index.html'))
    )
  );
});
