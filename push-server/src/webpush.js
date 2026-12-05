// Web Push standard, sans dépendance : chiffrement du message (RFC 8291, aes128gcm) et signature VAPID (RFC 8292).
// Fonctionne dans Cloudflare Workers et dans Node ≥ 20 (WebCrypto). La clé privée VAPID n'est jamais dans le code :
// elle arrive par la variable secrète VAPID_PRIVATE_KEY (Workers) ou par l'environnement (tests locaux).
const enc = new TextEncoder();
const subtle = globalThis.crypto.subtle;

export function b64u(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(str) {
  const s = String(str).replace(/-/g, '+').replace(/_/g, '/'); const p = s + '==='.slice((s.length + 3) % 4);
  const bin = atob(p); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
}
const concat = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { out.set(x, o); o += x.length; } return out; };

// Clé publique P-256 non compressée (65 octets) ↔ JWK
function pubJwk(raw) { if (raw.length !== 65 || raw[0] !== 4) throw new Error('clé publique P-256 invalide'); return { kty: 'EC', crv: 'P-256', x: b64u(raw.slice(1, 33)), y: b64u(raw.slice(33, 65)), ext: true }; }
export function privJwk(d, pubRaw) { return { ...pubJwk(pubRaw), d: typeof d === 'string' ? d : b64u(d) }; }

async function hmac(key, data) { const k = await subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return new Uint8Array(await subtle.sign('HMAC', k, data)); }
async function hkdf(salt, ikm, info, len) { const prk = await hmac(salt, ikm); const t = await hmac(prk, concat(info, new Uint8Array([1]))); return t.slice(0, len); }

// Génère une paire VAPID : { publicKey (b64url, 65 octets), privateKey (b64url, 32 octets « d ») }
export async function generateVapidKeys() {
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await subtle.exportKey('jwk', kp.privateKey); const raw = new Uint8Array(await subtle.exportKey('raw', kp.publicKey));
  return { publicKey: b64u(raw), privateKey: jwk.d };
}

// Chiffrement aes128gcm (RFC 8188 + RFC 8291). opts.salt / opts.asKeys : uniquement pour le vecteur de test du RFC.
export async function encrypt(plaintext, p256dh, authSecret, opts = {}) {
  const uaPub = typeof p256dh === 'string' ? unb64u(p256dh) : p256dh;
  const auth = typeof authSecret === 'string' ? unb64u(authSecret) : authSecret;
  if (auth.length !== 16) throw new Error('secret auth invalide');
  let asPriv, asPubRaw;
  if (opts.asKeys) { asPubRaw = unb64u(opts.asKeys.publicKey); asPriv = await subtle.importKey('jwk', privJwk(opts.asKeys.privateKey, asPubRaw), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']); }
  else { const kp = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); asPriv = kp.privateKey; asPubRaw = new Uint8Array(await subtle.exportKey('raw', kp.publicKey)); }
  const uaKey = await subtle.importKey('jwk', pubJwk(uaPub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPriv, 256));
  const ikm = await hkdf(auth, ecdh, concat(enc.encode('WebPush: info\0'), uaPub, asPubRaw), 32);
  const salt = opts.salt ? unb64u(opts.salt) : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const data = typeof plaintext === 'string' ? enc.encode(plaintext) : plaintext;
  if (data.length > 3800) throw new Error('message trop long pour Web Push');
  const key = await subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(data, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // taille d'enregistrement 4096
  return concat(salt, rs, new Uint8Array([asPubRaw.length]), asPubRaw, ct);
}

// En-tête Authorization VAPID : JWT ES256 signé, valable 12 h.
export async function vapidHeader(endpoint, subject, keys, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const k = await subtle.importKey('jwk', privJwk(keys.privateKey, unb64u(keys.publicKey)), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc.encode(`${header}.${claims}`)));
  return `vapid t=${header}.${claims}.${b64u(sig)}, k=${keys.publicKey}`;
}

// Services push reconnus (évite que le serveur serve de relais vers n'importe quelle adresse).
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /^web\.push\.apple\.com$/, /^jmt\d+\.google\.com$/];
export function validEndpoint(endpoint, extraHosts = []) {
  try { const u = new URL(endpoint); return u.protocol === 'https:' && [...PUSH_HOSTS, ...extraHosts].some((r) => r.test(u.hostname)); } catch { return false; }
}

// Envoi : renvoie { ok, status, gone } — gone = abonnement expiré (404/410), à supprimer.
export async function sendPush(sub, payload, { keys, subject, ttl = 3600, urgency = 'high', topic, fetchFn = fetch } = {}) {
  const body = await encrypt(JSON.stringify(payload), sub.keys.p256dh, sub.keys.auth);
  const headers = { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: urgency, Authorization: await vapidHeader(sub.endpoint, subject, keys) };
  if (topic) headers.Topic = String(topic).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  const r = await fetchFn(sub.endpoint, { method: 'POST', headers, body });
  return { ok: r.status >= 200 && r.status < 300, status: r.status, gone: r.status === 404 || r.status === 410, text: r.ok ? '' : (await r.text().catch(() => '')).slice(0, 200) };
}
