// Web Push côté app : abonnement, envoi de la liste des rappels au serveur, test, désabonnement.
// Le serveur (push-server/) n'invente rien : il envoie, à l'heure, les rappels calculés ici.
import * as store from './store.js';
import { buildSchedule, compactItem, hashItems, mergeNotifCenter, tzOfCenter } from './reminders.js';

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const P = () => mergeNotifCenter(store.get().notifCenter).push;
const setP = (patch) => store.update((s) => { s.notifCenter = mergeNotifCenter(s.notifCenter); Object.assign(s.notifCenter.push, patch); }, { silent: true });
export const pushActive = () => { const p = P(); return p.status === 'on' && !!p.id; };

export function normalizeUrl(u) {
  const t = String(u || '').trim().replace(/\/+$/, ''); if (!t) return '';
  const url = new URL(t); // lève une erreur si l'adresse est invalide
  if (url.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(url.hostname)) throw new Error('L\'adresse du serveur doit commencer par https://');
  return url.origin + url.pathname.replace(/\/+$/, '');
}
async function call(path, { method = 'GET', body, auth = true } = {}) {
  const p = P(); const headers = { 'Content-Type': 'application/json' };
  if (auth) headers.Authorization = `Bearer ${p.token}:${p.id}`;
  let r; try { r = await fetch(p.url + path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }); }
  catch { throw new Error('Serveur push injoignable (connexion Internet ou adresse incorrecte).'); }
  const data = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(data.error || `Erreur serveur ${r.status}`); e.status = r.status; throw e; }
  return data;
}
const b64ToBytes = (b) => { const s = b.replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(s + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(bin, (c) => c.charCodeAt(0)); };
const sameKey = (sub, key) => { try { const a = new Uint8Array(sub.options.applicationServerKey); const b = b64ToBytes(key); return a.length === b.length && a.every((x, i) => x === b[i]); } catch { return false; } };

function schedulePayload() {
  const s = store.get(); const items = buildSchedule(s).map(compactItem);
  return { items, hash: hashItems(items), tz: tzOfCenter(mergeNotifCenter(s.notifCenter)) };
}
// Le service worker garde l'adresse du serveur pour se réabonner seul si Apple renouvelle l'abonnement.
async function saveSwConfig() {
  try { const p = P(); const c = await caches.open('ndne-push-config'); await c.put('./__push-config', new Response(JSON.stringify(p.status === 'on' ? { url: p.url, id: p.id, token: p.token, publicKey: p.publicKey } : {}), { headers: { 'Content-Type': 'application/json' } })); } catch { /* sans effet sur l'envoi */ }
}

// Connexion complète. Doit être appelée depuis un geste de l'utilisateur (bouton) : exigence d'Apple.
export async function connect(rawUrl, code) {
  if (!pushSupported()) throw new Error('Web Push indisponible ici : sur iPhone, iOS 16.4 ou plus et app ouverte depuis l\'écran d\'accueil.');
  const url = normalizeUrl(rawUrl); if (!url) throw new Error('Indique l\'adresse de ton serveur push.');
  setP({ url, code: code || '', error: '' });
  const health = await call('/health', { auth: false });
  if (!health.publicKey) throw new Error('Serveur joignable mais non configuré (clé publique absente).');
  let perm = Notification.permission;
  if (perm === 'default') perm = await Notification.requestPermission();
  if (perm !== 'granted') { setP({ status: 'denied', error: 'Autorisation refusée' }); throw new Error(perm === 'denied' ? 'Notifications refusées. Réglages iPhone → Notifications → 60 DAYS → Autoriser.' : 'Autorisation non accordée.'); }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, health.publicKey)) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(health.publicKey) });
  const { items, hash, tz } = schedulePayload();
  const r = await call('/subscribe', { method: 'POST', auth: false, body: { subscription: sub.toJSON(), items, tz, code: code || '' } });
  setP({ id: r.id, token: r.token, calToken: r.calToken, status: 'on', host: new URL(sub.endpoint).hostname, publicKey: health.publicKey, lastSync: Date.now(), lastHash: hash, error: '', items: r.items });
  await saveSwConfig();
  return r;
}

// Synchronise la liste des rappels si elle a changé (ou chaque jour pour prolonger la période couverte).
let syncing = null;
export function sync(force = false) {
  if (!pushActive()) return Promise.resolve(null);
  if (syncing) return syncing;
  syncing = (async () => {
    const p = P(); const { items, hash, tz } = schedulePayload();
    if (!force && hash === p.lastHash && Date.now() - p.lastSync < 20 * 3600000) return { skipped: true };
    try {
      let body = { items, tz };
      // L'abonnement a pu être renouvelé par le système : on renvoie l'actuel.
      try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) body.subscription = sub.toJSON(); else { setP({ status: 'error', error: 'Abonnement push perdu sur cet appareil : reconnecte.' }); return null; } } catch { /* ignore */ }
      const r = await call('/schedule', { method: 'PUT', body });
      setP({ lastSync: Date.now(), lastHash: hash, error: '', items: r.items, next: r.next });
      return r;
    } catch (e) { setP({ error: e.message, ...(e.status === 401 ? { status: 'error' } : {}) }); return null; }
  })().finally(() => { syncing = null; });
  return syncing;
}
export async function test() { if (!pushActive()) throw new Error('Push non connecté.'); return call('/test', { method: 'POST' }); }
export async function serverStatus() { return call('/status'); }
export async function disconnect() {
  const p = P();
  if (p.id && p.token) { try { await call('/subscription', { method: 'DELETE' }); } catch { /* serveur indisponible : on nettoie quand même localement */ } }
  try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch { /* ignore */ }
  setP({ id: null, token: null, calToken: null, status: 'off', lastSync: 0, lastHash: '', error: '', host: '' });
  await saveSwConfig();
}
// Adresse d'abonnement calendrier (mise à jour automatique, sans doublon).
export function calendarUrl() { const p = P(); if (!pushActive() || !p.calToken) return null; return `${p.url}/cal/${p.id}.ics?k=${encodeURIComponent(p.calToken)}`; }

// Synchronisation automatique : au démarrage, au retour dans l'app, et après une modification (regroupée).
let t = null;
export function startAutoSync() {
  if (!pushSupported()) return;
  sync(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
  store.subscribe(() => { if (!pushActive()) return; clearTimeout(t); t = setTimeout(() => sync(), 4000); });
}
