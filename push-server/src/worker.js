// Serveur Web Push de 60 DAYS — Cloudflare Worker (offre gratuite) + stockage KV.
// Rôle minimal : garder l'abonnement push de l'iPhone et la liste des rappels déjà calculés par l'app,
// puis, chaque minute (Cron Trigger), envoyer ceux qui tombent dans la minute écoulée.
//
// Sécurité :
// - la clé privée VAPID n'existe que dans le secret VAPID_PRIVATE_KEY (jamais dans le dépôt ni dans le JS public) ;
// - inscription protégée par un code d'enregistrement (secret REGISTRATION_CODE) et un nombre maximal d'abonnements ;
// - chaque abonnement reçoit un jeton secret (stocké haché) exigé pour toute modification, test ou suppression ;
// - flux calendrier en lecture seule avec un second jeton distinct ;
// - adresses push limitées aux services officiels (Apple, Google, Mozilla, Microsoft), tailles bornées, CORS restreint.
import { sendPush, validEndpoint } from './webpush.js';
import { buildCalendar } from '../../js/ics.js';

const MAX_BODY = 1_000_000; const MAX_ITEMS = 3000;
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (t) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(t))));
const randomToken = () => { const b = crypto.getRandomValues(new Uint8Array(32)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
function safeEqual(a, b) { a = String(a); b = String(b); let r = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return r === 0; }
const str = (v, n) => String(v ?? '').slice(0, n);
const extraHosts = (env) => (env.EXTRA_PUSH_HOSTS ? String(env.EXTRA_PUSH_HOSTS).split(',').filter(Boolean).map((h) => new RegExp('^' + h.trim().replace(/[.]/g, '\\.') + '$')) : []);

function cors(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin);
  return { ok, headers: ok ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,Authorization', 'Access-Control-Max-Age': '600', Vary: 'Origin' } : { Vary: 'Origin' } };
}
function cleanItems(items, now) {
  if (!Array.isArray(items)) throw new Error('items');
  return items.slice(0, MAX_ITEMS).map((c) => ({ id: str(c.id, 60), k: str(c.k, 12), d: str(c.d, 10), l: str(c.l, 5), z: str(c.z, 40), s: Number(c.s) || 0, t: Number(c.t) || 0, a: Math.max(0, Math.min(1440, Number(c.a) || 0)), u: Math.max(0, Math.min(600, Number(c.u) || 15)), ti: str(c.ti, 90), b: str(c.b, 220), g: str(c.g, 40), c: c.c ? 1 : 0, url: /^\.\/index\.html(#[a-z0-9-]*)?$/.test(c.url) ? c.url : './index.html#home' }))
    .filter((c) => c.t > now - 86400000 && /^\d{4}-\d{2}-\d{2}$/.test(c.d) && /^\d{2}:\d{2}$/.test(c.l)).sort((a, b) => a.t - b.t);
}
function cleanSub(sub, env) {
  if (!sub || typeof sub !== 'object' || !validEndpoint(sub.endpoint, extraHosts(env))) throw new Error('abonnement push invalide ou service non reconnu');
  const keys = sub.keys || {}; if (!/^[A-Za-z0-9_-]{80,100}$/.test(keys.p256dh || '') || !/^[A-Za-z0-9_-]{16,32}$/.test(keys.auth || '')) throw new Error('clés de l\'abonnement invalides');
  return { endpoint: str(sub.endpoint, 1000), keys: { p256dh: keys.p256dh, auth: keys.auth } };
}
async function readJSON(req) {
  const len = Number(req.headers.get('Content-Length') || 0); if (len > MAX_BODY) throw new Error('trop volumineux');
  const t = await req.text(); if (t.length > MAX_BODY) throw new Error('trop volumineux'); return JSON.parse(t || '{}');
}
const getIndex = async (env) => JSON.parse((await env.KV.get('index')) || '[]');
const CHUNK = 250; // rappels par bloc : chaque valeur stockée reste petite (< 100 Ko)
async function getSub(env, id) {
  if (!/^[a-z0-9]{8,40}$/.test(id || '')) return null;
  const rec = JSON.parse((await env.KV.get('sub:' + id)) || 'null'); if (!rec) return null;
  if (Array.isArray(rec.items)) return rec; // ancien format (un seul bloc)
  const items = []; for (let i = 0; i < (rec.chunks || 0); i++) items.push(...JSON.parse((await env.KV.get(`items:${id}:${i}`)) || '[]'));
  rec.items = items; return rec;
}
async function putSub(env, rec, { items = true } = {}) {
  const { items: list = [], ...meta } = rec; const old = JSON.parse((await env.KV.get('sub:' + rec.id)) || 'null');
  if (items) {
    const n = Math.ceil(list.length / CHUNK); meta.chunks = n;
    for (let i = 0; i < n; i++) await env.KV.put(`items:${rec.id}:${i}`, JSON.stringify(list.slice(i * CHUNK, (i + 1) * CHUNK)));
    for (let i = n; i < (old?.chunks || 0); i++) await env.KV.delete(`items:${rec.id}:${i}`);
  } else meta.chunks = old?.chunks || 0;
  await env.KV.put('sub:' + rec.id, JSON.stringify(meta));
}
async function auth(req, env) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,100}):([a-z0-9]{8,40})$/.exec(req.headers.get('Authorization') || ''); if (!m) return null;
  const rec = await getSub(env, m[2]); if (!rec) return null;
  return safeEqual(rec.tokenHash, await sha256(m[1])) ? rec : null;
}
const keysOf = (env) => ({ publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY });
const subject = (env) => env.VAPID_SUBJECT || 'https://karim2193.github.io/14days-no-excuses/';
const configured = (env) => !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.KV);

export async function handle(req, env, fetchFn = fetch) {
  const url = new URL(req.url); const c = cors(req, env); const H = c.headers; const now = Date.now();
  if (req.method === 'OPTIONS') return new Response(null, { status: c.ok ? 204 : 403, headers: H });
  try {
    // Abonnement calendrier (lecture seule, pas de CORS : c'est l'app Calendrier qui le lit)
    const cal = /^\/cal\/([a-z0-9]{8,40})\.ics$/.exec(url.pathname);
    if (cal && req.method === 'GET') {
      const rec = await getSub(env, cal[1]); const k = url.searchParams.get('k') || '';
      if (!rec || !rec.calHash || !safeEqual(rec.calHash, await sha256(k))) return new Response('Introuvable', { status: 404 });
      const items = rec.items.filter((x) => x.c).map((x) => ({ id: x.id, key: x.d, local: x.l, tz: x.z, start: x.s, alarm: x.a, dur: x.u, title: x.ti, body: x.b, kindLabel: x.k }));
      return new Response(buildCalendar(items, { refreshHours: 6, now }), { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    if (!c.ok && url.pathname !== '/health') return json({ error: 'origine non autorisée' }, 403, H);
    if (url.pathname === '/health' && req.method === 'GET') return json({ ok: configured(env), publicKey: env.VAPID_PUBLIC_KEY || null, codeRequired: !!env.REGISTRATION_CODE }, 200, H);
    if (!configured(env)) return json({ error: 'serveur non configuré (clés VAPID ou KV manquants)' }, 503, H);

    if (url.pathname === '/subscribe' && req.method === 'POST') {
      const body = await readJSON(req);
      if (env.REGISTRATION_CODE && !safeEqual(body.code || '', env.REGISTRATION_CODE)) return json({ error: 'code d\'enregistrement incorrect' }, 401, H);
      const sub = cleanSub(body.subscription, env); const items = cleanItems(body.items || [], now);
      const index = await getIndex(env); const max = Number(env.MAX_SUBSCRIPTIONS || 5);
      // Même appareil (même adresse push) : on remplace l'ancien abonnement au lieu d'en créer un second.
      const kept = []; for (const id of index) { const r = await getSub(env, id); if (r && r.subscription.endpoint === sub.endpoint) await env.KV.delete('sub:' + id); else if (r) kept.push(id); }
      if (kept.length >= max) return json({ error: `nombre maximal d'abonnements atteint (${max})` }, 429, H);
      const id = randomToken().replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 24); const token = randomToken(); const calToken = randomToken();
      await putSub(env, { id, tokenHash: await sha256(token), calHash: await sha256(calToken), subscription: sub, items, tz: str(body.tz, 40), created: now, since: now, updated: now, sent: 0, lastSend: null, lastTest: 0 });
      await env.KV.put('index', JSON.stringify([...kept, id]));
      return json({ id, token, calToken, items: items.length }, 201, H);
    }
    const rec = await auth(req, env);
    if (!rec) return json({ error: 'abonnement inconnu ou jeton invalide' }, 401, H);
    if (url.pathname === '/schedule' && req.method === 'PUT') {
      const body = await readJSON(req); if (Array.isArray(body.items)) rec.items = cleanItems(body.items, now); rec.tz = str(body.tz || rec.tz, 40); rec.updated = now; rec.warned = false;
      if (body.subscription) rec.subscription = cleanSub(body.subscription, env);
      await putSub(env, rec); return json({ ok: true, items: rec.items.length, next: rec.items.find((x) => x.t > now)?.t || null }, 200, H);
    }
    if (url.pathname === '/status' && req.method === 'GET') return json({ ok: true, items: rec.items.length, next: rec.items.find((x) => x.t > now)?.t || null, sent: rec.sent, lastSend: rec.lastSend, updated: rec.updated }, 200, H);
    if (url.pathname === '/test' && req.method === 'POST') {
      if (now - (rec.lastTest || 0) < 20000) return json({ error: 'attends 20 secondes entre deux tests' }, 429, H);
      rec.lastTest = now;
      const r = await sendPush(rec.subscription, { title: '60 DAYS — Test', body: 'Notification push reçue. Tes rappels arriveront même app fermée.', tag: 'ndne-test', url: './index.html#rappels' }, { keys: keysOf(env), subject: subject(env), ttl: 300, fetchFn });
      rec.lastSend = { at: now, status: r.status, kind: 'test' }; if (r.ok) rec.sent = (rec.sent || 0) + 1;
      if (r.gone) { await removeSub(env, rec.id); return json({ ok: false, status: r.status, error: 'abonnement expiré côté Apple/Google : reconnecte les notifications' }, 410, H); }
      await putSub(env, rec); return json({ ok: r.ok, status: r.status, error: r.ok ? null : r.text }, r.ok ? 200 : 502, H);
    }
    if (url.pathname === '/subscription' && req.method === 'DELETE') { await removeSub(env, rec.id); return json({ ok: true }, 200, H); }
    return json({ error: 'route inconnue' }, 404, H);
  } catch (e) {
    return json({ error: String(e.message || e).slice(0, 200) }, 400, H);
  }
}
async function removeSub(env, id) {
  const old = JSON.parse((await env.KV.get('sub:' + id)) || 'null');
  for (let i = 0; i < (old?.chunks || 0); i++) await env.KV.delete(`items:${id}:${i}`);
  await env.KV.delete('sub:' + id); const index = await getIndex(env); await env.KV.put('index', JSON.stringify(index.filter((x) => x !== id)));
}
// Prochain rappel à envoyer, tous appareils confondus (pour programmer l'alarme).
export async function nextDue(env, now = Date.now()) {
  let next = null;
  for (const id of await getIndex(env)) { const rec = await getSub(env, id); const x = rec?.items.find((it) => it.t > now); if (x && (next == null || x.t < next)) next = x.t; }
  return next;
}

// Envoi des rappels dus. Un curseur mémorise l'instant jusqu'auquel tout a été traité :
// une exécution retardée ou sautée rattrape les rappels manqués (jusqu'à CATCHUP), sans jamais envoyer deux fois.
export const CATCHUP = 10 * 60000;
export async function tick(now, env, fetchFn = fetch) {
  if (!configured(env)) return { sent: 0 };
  const cursor = Number(await env.KV.get('cursor')) || now - 60000;
  const from = Math.max(cursor, now - CATCHUP); let sent = 0; const log = [];
  for (const id of await getIndex(env)) {
    const rec = await getSub(env, id); if (!rec) continue;
    // Jamais de rappel antérieur à l'inscription de l'appareil (pas de « rattrapage » d'avant son arrivée).
    const start = Math.max(from, rec.since || 0); const due = rec.items.filter((x) => x.t > start && x.t <= now);
    let changed = false; let gone = false;
    for (const x of due) {
      const r = await sendPush(rec.subscription, { title: x.ti, body: x.b, tag: x.g, url: x.url }, { keys: keysOf(env), subject: subject(env), ttl: x.k === 'water' ? 1800 : 3600, topic: x.g, fetchFn });
      log.push({ id: x.id, status: r.status, late: Math.round((now - x.t) / 1000) });
      if (r.gone) { await removeSub(env, id); gone = true; break; }
      rec.lastSend = { at: now, status: r.status, kind: x.k }; if (r.ok) { rec.sent = (rec.sent || 0) + 1; sent++; } changed = true;
    }
    if (gone) continue;
    // Plus aucun rappel prévu dans les 24 h : un seul message pour inviter à ouvrir l'app (qui recalcule la liste).
    const last = rec.items.length ? rec.items[rec.items.length - 1].t : 0;
    if (!rec.warned && last < now + 86400000 && rec.updated < now - 3600000) {
      const r = await sendPush(rec.subscription, { title: '60 DAYS', body: 'Ouvre l\'app une fois pour recharger tes prochains rappels.', tag: 'ndne-refresh', url: './index.html#rappels' }, { keys: keysOf(env), subject: subject(env), fetchFn });
      if (r.gone) { await removeSub(env, id); continue; } rec.warned = true; changed = true;
    }
    if (changed) await putSub(env, rec, { items: false });
  }
  await env.KV.put('cursor', String(now));
  return { sent, log };
}

// ——— Cloudflare : un Durable Object (stockage à cohérence forte, offre gratuite) garde les abonnements
// et programme une ALARME à l'heure exacte du prochain rappel. La tâche planifiée n'est qu'un filet de sécurité.
const storageAdapter = (storage) => ({ get: async (k) => (await storage.get(k)) ?? null, put: (k, v) => storage.put(k, v), delete: (k) => storage.delete(k) });
export class Scheduler {
  constructor(state, env) { this.state = state; this.env = { ...env, KV: storageAdapter(state.storage) }; this.running = Promise.resolve(); }
  // Les envois sont faits l'un après l'autre (alarme et filet de sécurité ne se chevauchent jamais).
  serial(fn) { const p = this.running.then(fn, fn); this.running = p.catch(() => {}); return p; }
  async arm() {
    const now = Date.now(); const next = await nextDue(this.env, now);
    const at = Math.min(next ?? Infinity, now + 15 * 60000); // au plus tard dans 15 min (vérification périodique)
    const cur = await this.state.storage.getAlarm();
    if (cur == null || Math.abs(cur - at) > 500) await this.state.storage.setAlarm(Math.max(at, now + 1000));
  }
  async fetch(req) {
    if (new URL(req.url).pathname === '/__tick') { const r = await this.serial(() => tick(Date.now(), this.env)); await this.arm(); return Response.json(r); }
    const res = await handle(req, this.env); await this.arm(); return res;
  }
  async alarm() { await this.serial(() => tick(Date.now(), this.env)); await this.arm(); }
}
const stub = (env) => env.SCHED.get(env.SCHED.idFromName('main'));

export default {
  fetch(req, env) {
    if (new URL(req.url).pathname.startsWith('/__')) return new Response('Introuvable', { status: 404 }); // routes internes
    return stub(env).fetch(req);
  },
  scheduled(event, env, ctx) { ctx.waitUntil(stub(env).fetch(new Request('https://scheduler/__tick', { method: 'POST' }))); },
};
