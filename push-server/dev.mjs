// Serveur push LOCAL (tests sur le Mac) : exécute exactement le même code que la Worker Cloudflare,
// avec un stockage en mémoire et une tâche planifiée chaque minute. Les clés sont lues dans push-server/.dev.vars.
//   node push-server/dev.mjs            (port 8787)
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { handle, tick } from './src/worker.js';
const vars = {}; const f = new URL('./.dev.vars', import.meta.url);
if (existsSync(f)) for (const l of readFileSync(f, 'utf8').split('\n')) { const m = /^([A-Z_]+)=(.*)$/.exec(l.trim()); if (m) vars[m[1]] = m[2]; }
const mem = new Map();
const env = { ...vars, ...Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(VAPID_|REGISTRATION_CODE|ALLOWED_ORIGINS|MAX_SUBSCRIPTIONS|EXTRA_PUSH_HOSTS)/.test(k))),
  KV: { get: async (k) => mem.get(k) ?? null, put: async (k, v) => { mem.set(k, v); }, delete: async (k) => { mem.delete(k); } } };
env.ALLOWED_ORIGINS ||= 'http://localhost:5173,http://localhost:8765';
const PORT = Number(process.env.PUSH_PORT || 8787);
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : Buffer.concat(chunks);
  const r = await handle(new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers, body }), env);
  if (process.env.DEBUG_PUSH) console.log(new Date().toISOString().slice(11, 19), req.method, req.url.replace(/k=[^&]+/, 'k=…'), r.status);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, () => console.log(`Serveur push local : http://localhost:${PORT} (clés ${env.VAPID_PUBLIC_KEY ? 'chargées' : 'ABSENTES — lance npm run push:keys'})`));
// Envoi : comme l'alarme du Durable Object, on vérifie toutes les 5 s (le curseur évite tout doublon).
let busy = false;
setInterval(async () => { if (busy) return; busy = true; try { const r = await tick(Date.now(), env); if (r.log?.length) console.log(new Date().toISOString(), 'envoyés', JSON.stringify(r.log)); } catch (e) { console.error('tick', e.message); } finally { busy = false; } }, 5000);
