const CACHE_NAME = 'isabella-shell-v210';
const SHELL = [
  './',
  './index.html',
  './live/index.html?v=8',
  './live/live.js?v=10',
  './live/transcript.js?v=1',
  './live/canonical.js?v=4',
  './live/voice-chat.js?v=1',
  './live/live.css?v=5',
  './app.css?v=70',
  '../shared/minds-design-tokens.css?v=1',
  './design-system.css?v=8',
  './dashboard.css?v=1',
  './dashboard-fixes.css?v=1',
  './dashboard-95-2.css?v=3',
  './work-team.css?v=1',
  './work-buckets.css?v=1',
  './work-apple.css?v=1',
  './work-polish.css?v=1',
  './minds-unified-surface.css?v=2',
  './voice-output.css?v=6',
  './chat-apple-finish.css?v=2',
  './minds-detail-parity.css?v=1',
  './minds-sections-parity.css?v=1',
  './minds-calendar-shell.css?v=2',
  './ahora-bandeja.css?v=2',
  './task-detail.css?v=2',
  './task-team.css?v=1',
  './time-plan.css?v=1',
  './calendar-spans.css?v=1',
  './day-interactions.css?v=1',
  './dashboard-week.css?v=1',
  './dashboard-workload.css?v=1',
  './dashboard-daily-polish.css?v=1',
  './daily-controls.css?v=1',
  './mobile-refinement.css?v=1',
  './shell.js?v=113',
  './situation.js?v=6',
  './turn-integrity.js?v=13',
    './calendar-plan.js?v=2',
  './day-layout.js?v=1',
'./voice-output.js?v=2',
  './app.js?v=153',
  './work-team.js?v=1',
  './datei-vorbereitung.js?v=1',
  './work.js?v=36',
  './ahora.js?v=1',
  './bandeja.js?v=1',
  './sync.js?v=pwa41',
    './task-team.js?v=1',
'./task-detail.js?v=5',
  './time-plan-model.js?v=2',
  './time-plan.js?v=3',
  './chat-stream-recovery.js?v=1',
  './final-round.js?v=2',
  './ai.js?v=65',
  './ambient.js?v=2',
  './dashboard-model.js?v=5',
  './credit-model.js?v=1',
  './credit.js?v=1',
  './akte-skills.js?v=1',
  './calendar-colors.js?v=1',
  './dashboard.js?v=8',
  './manifest.webmanifest?v=2',
  './icon.svg?v=2',
  './apple-touch-icon.png?v=2',
  './icon-192.png?v=2',
  './icon-512.png?v=2',
  '../shared/supabase-client.js',
  '../shared/human-surface.js?v=2'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(SHELL))
      .catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const isFreshAsset =
    event.request.mode === 'navigate' ||
    ['script','style','document','manifest'].includes(event.request.destination) ||
    /\.(?:js|css|html|webmanifest)(?:\?|$)/.test(url.pathname + url.search);

  if (isFreshAsset) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request).then(x => x || caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
        }
        return response;
      });
    })
  );
});


self.addEventListener('push', event => {
  let payload = {};
  try {
    payload = event.data?.json?.() || {};
  } catch {
    payload = { body: event.data?.text?.() || '' };
  }
  const title = String(payload.title || 'Isabella');
  const options = {
    body: String(payload.body || 'Hay algo que merece tu atención.'),
    icon: './icon-192.png?v=2',
    badge: './icon-192.png?v=2',
    tag: payload.tag ? String(payload.tag) : undefined,
    renotify: true,
    data: { url: String(payload.url || './') }
  };
  event.waitUntil(
    self.registration.showNotification(title, options)
      .then(() => self.navigator?.setAppBadge?.(1))
      .catch(() => undefined)
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './', self.location.origin).href;
  event.waitUntil((async () => {
    try { await self.navigator?.clearAppBadge?.(); } catch {}
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const base = new URL('./', self.location.href).href;
    const existing = windows.find(client => client.url.startsWith(base));
    if (existing) {
      try { await existing.navigate(target); } catch {}
      await existing.focus();
      return;
    }
    await self.clients.openWindow(target);
  })());
});
