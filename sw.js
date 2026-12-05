// Service worker : app 100 % hors ligne (cache des fichiers) + clic sur notification.
// IMPORTANT : incrémenter VERSION à chaque déploiement. Les données (IndexedDB) ne sont jamais touchées.
const VERSION = 'ndne-v2.1.0';
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/util.js', './js/brand.js', './js/cycle.js', './js/milestones.js', './js/rebuild.js', './js/tracking.js', './js/foods.js', './js/nutrition.js', './js/meals.js', './js/training.js', './js/score.js',
  './js/coach.js', './js/store.js', './js/charts.js', './js/notify.js', './js/ui.js', './js/off.js',
  './js/views/home.js', './js/views/nutrition.js', './js/views/sport.js', './js/views/coach.js', './js/views/suivi.js', './js/views/stats.js',
  './js/views/body.js', './js/views/report.js', './js/views/settings.js', './js/views/onboarding.js',
  './js/program60.js', './js/discipline.js', './js/prayers.js', './js/csv.js', './js/crm.js', './js/trading.js', './js/ideas.js', './js/shop.js', './js/reviews.js',
  './js/views/dash.js', './js/views/discipline.js', './js/views/prieres.js', './js/views/journal.js', './js/views/kd.js', './js/views/trading.js', './js/views/business.js', './js/views/bilans.js', './js/views/rappels.js', './js/reminders.js', './js/notifcenter.js', './js/ics.js', './js/push.js', './js/views/plus.js',
  './js/vendor/zxing.min.js', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' : on contourne le cache HTTP (GitHub Pages garde les fichiers 10 min) pour ne jamais mélanger deux versions.
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // On garde la configuration push (ndne-push-config) : elle n'est pas un cache de fichiers.
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && !k.startsWith('ndne-push')).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // API externes : réseau direct
  // Réseau d'abord pour la page (mises à jour rapides), cache en secours ; cache d'abord pour le reste.
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(VERSION).then((c) => c.put('./index.html', cp)); return r; }).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, cp)); } return r; })));
});
// ——— Web Push : rappels envoyés par le serveur, reçus même app fermée ———
// iOS exige qu'une notification soit TOUJOURS affichée pour chaque push reçu.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  const title = String(d.title || '60 DAYS').slice(0, 90);
  e.waitUntil(self.registration.showNotification(title, {
    body: String(d.body || '').slice(0, 220), tag: d.tag || 'ndne', renotify: !!d.tag,
    icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: /^\.\/index\.html(#[a-z0-9-]*)?$/.test(d.url || '') ? d.url : './index.html#home' },
  }));
});
// Abonnement renouvelé par le système : on transmet le nouveau au serveur avec le jeton enregistré.
self.addEventListener('pushsubscriptionchange', (e) => {
  e.waitUntil((async () => {
    const res = await caches.open('ndne-push-config').then((c) => c.match('./__push-config')); if (!res) return;
    const cfg = await res.json(); if (!cfg.url || !cfg.token || !cfg.publicKey) return;
    const raw = atob(cfg.publicKey.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((cfg.publicKey.length + 3) % 4));
    const sub = e.newSubscription || await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
    await fetch(cfg.url + '/schedule', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.token}:${cfg.id}` }, body: JSON.stringify({ subscription: sub.toJSON() }) }).catch(() => {});
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const url = e.notification.data?.url || './index.html#home';
    for (const c of list) if ('focus' in c) { if ('navigate' in c && url !== './index.html#home') c.navigate(url).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
