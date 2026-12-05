// Test RÉEL de bout en bout du Web Push (aucune simulation) :
//   navigateur Chromium → abonnement auprès du vrai service push (Google) → serveur push local (même code que la Worker)
//   → envoi chiffré via Internet → réception par le service worker ALORS QUE TOUTES LES PAGES DE L'APP SONT FERMÉES.
// Vérifie aussi l'envoi planifié (tâche de chaque minute) et l'abonnement calendrier.
// Les clés VAPID de ce test sont créées en mémoire et jamais écrites sur disque.
// Prérequis : connexion Internet. Lancement : npm run test:push
const pw = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path'); const os = require('os');
const ROOT = path.join(__dirname, '..');
// Mode « serveur déployé » : PUSH_URL=https://… APP_URL=http://localhost:5173 npm run test:push
// (le code d'enregistrement est lu dans push-server/.dev.vars et n'est jamais affiché).
const REMOTE = !!process.env.PUSH_URL;
const APP = (process.env.APP_URL || 'http://localhost:8765').replace(/\/$/, ''); const PUSH = (process.env.PUSH_URL || 'http://localhost:8787').replace(/\/$/, '');
const results = []; const ok = (n, c, i = '') => { results.push(c); console.log(`${c ? 'PASS' : 'FAIL'} · ${n}${i ? ' · ' + i : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms, step = 500) { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn().catch(() => null); if (v) return v; await wait(step); } return null; }

(async () => {
  const { generateVapidKeys } = await import(path.join(ROOT, 'push-server/src/webpush.js'));
  const keys = await generateVapidKeys();
  const code = REMOTE ? (/^REGISTRATION_CODE=(.*)$/m.exec(fs.readFileSync(path.join(ROOT, 'push-server/.dev.vars'), 'utf8')) || [])[1] : 'test-' + Math.random().toString(36).slice(2, 10);
  const procs = [];
  const start = (args, env) => { const p = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); procs.push(p); p.stdout.on('data', (d) => process.env.DEBUG_PUSH && process.stdout.write('[srv] ' + d)); return p; };
  if (!REMOTE) start(['server.mjs'], { PORT: '8765' });
  if (!REMOTE) start(['push-server/dev.mjs'], { PUSH_PORT: '8787', VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, REGISTRATION_CODE: code, ALLOWED_ORIGINS: APP });
  const stopAll = () => { for (const p of procs) { try { p.kill(); } catch { /* déjà arrêté */ } } };
  process.on('exit', stopAll);
  try {
    await until(() => fetch(APP + '/index.html').then((r) => r.ok), 10000);
    await until(() => fetch(PUSH + '/health').then((r) => r.ok), 10000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ndne-push-'));
    // Chromium complet (nouveau mode sans fenêtre) : c'est lui qui dispose du service push de Google.
    const ctx = await pw.chromium.launchPersistentContext(dir, { channel: 'chromium', headless: true, permissions: ['notifications'] });
    let page = ctx.pages()[0] || await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(APP + '/index.html'); await page.waitForTimeout(1500);
    await page.evaluate(async () => { const st = window.__ndne.store; const s = { schema: 3, profile: { age: 23, sex: 'M', height: 174, weight: 77, goalWeight: 70, startDate: new Date().toISOString().slice(0, 10), activity: 'modere', diet: 'sans_porc', allergies: [], dislikes: '', program: 'v60', startWeight: 77, confirmed60: true }, days: {}, challengeDays: 60, rebuildApplied: 'x', v60Applied: 'x', settings: { reminders: [] } }; await st.importJSON(JSON.stringify({ state: s })); });
    await page.reload(); await page.waitForTimeout(1200);
    await page.evaluate(() => location.hash = '#rappels'); await page.waitForSelector('#push-form');
    await page.fill('#push-form [name=url]', PUSH); await page.fill('#push-form [name=code]', code); await page.click('#push-form button');
    const P = await until(() => page.evaluate(() => { const p = window.__ndne.store.get().notifCenter.push; return p.status === 'on' ? p : null; }), 20000);
    ok('Abonnement réel auprès du service push + inscription sur le serveur', !!P && /google\.com$|googleapis\.com$/.test(P.host), P ? `${P.host}, ${P.items} rappels programmés` : await page.evaluate(() => window.__ndne.store.get().notifCenter.push.error));
    if (!P) throw new Error('abonnement impossible');
    ok('Écran : connexion Push affichée comme active', (await page.textContent('#nc-push-state')).includes('Connecté'));
    const auth = { Authorization: `Bearer ${P.token}:${P.id}`, Origin: APP, 'Content-Type': 'application/json' };

    // 1) App FERMÉE : plus aucune page ouverte, seul le service worker peut recevoir.
    await page.close(); ok('Toutes les pages de l\'app fermées', ctx.pages().length === 0);
    const tr = await fetch(PUSH + '/test', { method: 'POST', headers: auth }); const tj = await tr.json();
    ok('Notification test acceptée par le service push réel', tr.status === 200 && tj.ok && tj.status >= 200 && tj.status < 300, `HTTP ${tj.status}`);
    await wait(6000);
    // 2) Notification planifiée : rappel injecté pour la minute en cours, envoyé par la tâche de chaque minute.
    const due = Math.ceil(Date.now() / 60000) * 60000 - 5000 + (Date.now() % 60000 > 50000 ? 60000 : 0) + (REMOTE ? 180000 : 0);
    const item = { id: 'test-cron', k: 'bilan', d: new Date().toISOString().slice(0, 10), l: '00:00', z: 'Europe/Paris', s: due, t: due, a: 0, u: 15, ti: 'Rappel planifié (test)', b: 'Envoyé par la tâche de chaque minute', g: 'ndne-cron-test', c: 1, url: './index.html#rappels' };
    const sr = await fetch(PUSH + '/schedule', { method: 'PUT', headers: auth, body: JSON.stringify({ items: [item] }) });
    ok('Rappel planifié enregistré sur le serveur', sr.status === 200, `prévu à ${new Date(due).toISOString().slice(11, 19)} UTC`);
    await wait(Math.max(0, due - Date.now()) + (REMOTE ? 25000 : 8000));
    // Réouverture d'une page uniquement pour LIRE les notifications affichées par le service worker.
    page = await ctx.newPage(); await page.goto(APP + '/index.html#rappels'); await page.waitForTimeout(1000);
    const shown = await until(() => page.evaluate(async () => { const reg = await navigator.serviceWorker.ready; const n = await reg.getNotifications(); return n.length >= 2 ? n.map((x) => ({ title: x.title, tag: x.tag, body: x.body })) : null; }), 15000) || await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((x) => ({ title: x.title, tag: x.tag })));
    ok('Notification test REÇUE et affichée app fermée', shown.some((n) => n.tag === 'ndne-test' && n.title === '60 DAYS — Test'), JSON.stringify(shown.map((n) => n.title)));
    ok('Rappel planifié REÇU et affiché app fermée (tâche de chaque minute)', shown.some((n) => n.tag === 'ndne-cron-test'), JSON.stringify(shown.map((n) => n.title)));
    const st = await (await fetch(PUSH + '/status', { headers: auth })).json();
    ok('Serveur : 2 envois réussis comptés', st.sent >= 2, JSON.stringify(st));
    // 3) Abonnement calendrier
    await fetch(PUSH + '/schedule', { method: 'PUT', headers: auth, body: JSON.stringify({ items: (await page.evaluate(async () => { const R = await import('./js/reminders.js'); return R.buildSchedule(window.__ndne.store.get()).map(R.compactItem); })) }) });
    const calUrl = await page.evaluate(() => window.__ndne.push.calendarUrl());
    const cal = await (await fetch(calUrl)).text();
    ok('Abonnement calendrier servi (Europe/Paris, alertes)', cal.startsWith('BEGIN:VCALENDAR') && cal.includes('TZID:Europe/Paris') && (cal.match(/BEGIN:VALARM/g) || []).length > 50, calUrl.replace(/k=.*/, 'k=…'));
    // 4) Désabonnement
    if (!(await page.isVisible('[data-act=nc-disconnect]'))) console.log('ÉTAT PUSH AVANT DÉCONNEXION', JSON.stringify(await page.evaluate(() => { const p = window.__ndne.store.get().notifCenter.push; return { status: p.status, error: p.error, id: p.id }; })), page.url());
    await page.click('[data-act=nc-disconnect]'); await page.waitForTimeout(1500);
    const after = await fetch(PUSH + '/status', { headers: auth });
    ok('Déconnexion : abonnement supprimé du serveur et de l\'appareil', after.status === 401 && await page.evaluate(async () => !(await (await navigator.serviceWorker.ready).pushManager.getSubscription())));
    ok('Aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
    await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) { ok('Exécution', false, e.message); }
  stopAll();
  const n = results.filter(Boolean).length; console.log(`\n${n}/${results.length} tests push réels réussis`); process.exit(n === results.length ? 0 : 1);
})();
