// Point d'entrée : chargement des données, navigation, délégation d'événements, rendu.
import * as store from './store.js';
import * as notify from './notify.js';
import { dateKey, esc } from './util.js';
import { icon, toast, sheet, closeSheet, sheetOpen } from './ui.js';
import { bindTips, setChartDays } from './charts.js';
import { computeTargets } from './nutrition.js';
import { generatePlan } from './meals.js';
import { challengeIndex, challengeDays } from './score.js';
import { BRAND } from './brand.js';
import { needsRebuild, applyRebuild, REBUILD, needsV60, applyV60 } from './rebuild.js';
import * as home from './views/home.js';
import * as dash from './views/dash.js';
import * as discipline from './views/discipline.js';
import * as prieres from './views/prieres.js';
import * as journalView from './views/journal.js';
import * as kd from './views/kd.js';
import * as trading from './views/trading.js';
import * as business from './views/business.js';
import * as bilans from './views/bilans.js';
import * as plus from './views/plus.js';
import { setProgram60 } from './program60.js';
import { dayTimes, todayIn, instantOf } from './prayers.js';
import * as nutrition from './views/nutrition.js';
import * as sport from './views/sport.js';
import * as coach from './views/coach.js';
import * as suivi from './views/suivi.js';
import * as statsView from './views/stats.js';
import * as body from './views/body.js';
import * as report from './views/report.js';
import * as settings from './views/settings.js';
import { profileForm, readProfileForm, resultsHTML } from './views/onboarding.js';

const VIEWS = { home: dash, jour: home, discipline, nutrition, sport, prieres, journal: journalView, kd, trading, business, bilans, plus, suivi, coach, body, report, settings, stats: statsView };
const ALIAS = { today: 'jour' };
const NAV = [['home', 'Accueil', 'home'], ['discipline', 'Discipline', 'target'], ['sport', 'Sport', 'sport'], ['nutrition', 'Nutrition', 'food'], ['plus', 'Plus', 'grid']];
const IN_NAV = new Set(NAV.map((n) => n[0]));
const ACTIONS = {};
for (const v of Object.values(VIEWS)) Object.assign(ACTIONS, v.actions || {});

let current = 'home';
let ctx = {};
let onboardStep = { p: null };
const main = () => document.getElementById('main');

function route() {
  let h = (location.hash || '#home').slice(1).split('?')[0];
  h = ALIAS[h] || h;
  current = VIEWS[h] ? h : 'home';
}

let raf = 0;
function scheduleRender() { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); }

// Un re-rendu (rappel, sauvegarde, minuit…) pendant la saisie remplacerait le champ et effacerait le texte tapé.
// On mémorise le champ actif, puis on le restaure (texte, curseur, focus) et on enregistre sa valeur.
function typingField() {
  const ae = document.activeElement;
  return ae && main()?.contains(ae) && ae.matches('[data-chg]') && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && !/^(checkbox|radio|range|file)$/.test(ae.type))) ? ae : null;
}
const fieldSelector = (el) => el.tagName.toLowerCase() + Object.entries(el.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}="${CSS.escape(v)}"]`).join('');
function render() {
  const tf = typingField();
  const keep = tf ? { sel: fieldSelector(tf), value: tf.value, a: tf.selectionStart, b: tf.selectionEnd } : null;
  try { renderNow(); } finally {
    if (keep) {
      const n = main().querySelector(keep.sel);
      if (n) {
        const changed = n.value !== keep.value;
        if (changed) n.value = keep.value;
        n.focus({ preventScroll: true }); try { n.setSelectionRange(keep.a, keep.b); } catch { /* type sans curseur */ }
        if (changed) { const fn = ACTIONS[n.dataset.chg]; if (fn) Promise.resolve().then(() => fn(n, { type: 'restore' })).catch((e) => console.error(e)); }
      }
    }
  }
}
function renderNow() {
  const s = store.get();
  const nav = document.getElementById('nav');
  if (!s.profile) { nav.hidden = true; renderOnboarding(); return; }
  nav.hidden = false;
  setChartDays(challengeDays(s));
  setProgram60(s.program60);
  const navOn = IN_NAV.has(current) ? current : 'plus';
  nav.innerHTML = `<div class="nav-brand">${BRAND.html}</div>` + NAV.map(([id, l, ic]) => `<button class="nb ${navOn === id ? 'on' : ''}" data-act="nav" data-v="${id}" aria-label="${l}">${icon(ic)}<span>${l}</span></button>`).join('')
    + `<div class="nav-side">${dash.MODULES.map(([id, l, ic]) => `<button class="${current === id ? 'on' : ''}" data-act="nav" data-v="${id}">${icon(ic)}<span>${esc(l)}</span></button>`).join('')}</div>`;
  const y = window.scrollY;
  const v = VIEWS[current];
  try {
    main().innerHTML = `<div class="view v-${current}">${v.render(ctx)}</div>`;
  } catch (e) {
    console.error(e);
    main().innerHTML = `<section class="card"><h3>Oups</h3><p class="muted">Erreur d'affichage : ${esc(e.message)}. Tes données sont intactes.</p><button class="btn primary" data-act="nav" data-v="home">Retour à l'accueil</button></section>`;
  }
  ctx = {};
  bindTips(main());
  v.after?.(main());
  window.scrollTo(0, y);
}

function renderOnboarding() {
  const m = main();
  if (!onboardStep.p) {
    m.innerHTML = `<div class="onboard"><div class="ob-hero"><div class="brand big">${BRAND.html}</div>
      <p>${challengeDays(store.get())} jours. Un plan. Zéro excuse. Réponds honnêtement : tes calories, tes macros, tes repas et ton programme sont calculés à partir de ça.</p></div>
      <section class="card">${profileForm({}, {})}</section>
      <p class="fine center">Données stockées uniquement sur ton téléphone. Ce programme ne remplace pas un avis médical : en cas de pathologie, demande l'avis de ton médecin.</p></div>`;
    const form = m.querySelector('#profile-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const { p, errs } = readProfileForm(form, challengeDays(store.get()));
      const er = m.querySelector('#pf-err');
      if (errs.length) { er.textContent = 'À corriger : ' + errs.join(', '); er.hidden = false; return; }
      onboardStep.p = p; renderOnboarding(); window.scrollTo(0, 0);
    });
  } else {
    m.innerHTML = `<div class="onboard"><div class="ob-hero"><div class="eyebrow">Ton plan</div><h1>Les chiffres</h1></div>
      <section class="card">${resultsHTML(onboardStep.p, challengeDays(store.get()))}</section>
      <div class="row gap"><button class="btn ghost" id="ob-back">Modifier</button><button class="btn primary grow" id="ob-go">Je m'engage. On commence.</button></div></div>`;
    m.querySelector('#ob-back').onclick = () => { const p = onboardStep.p; onboardStep.p = null; renderOnboarding(); const f = m.querySelector('#profile-form'); for (const [k, v] of Object.entries(p)) { const el = f.elements[k]; if (!el) continue; if (k === 'allergies') f.querySelectorAll('[name=allergies]').forEach((c) => { c.checked = v.includes(c.value); }); else if (v != null) el.value = v; } };
    m.querySelector('#ob-go').onclick = () => {
      const p = onboardStep.p;
      store.update((s) => {
        s.profile = p; s.targets = computeTargets(p, challengeDays(s)); s.plan = generatePlan(s.targets, p, challengeDays(s));
        if (needsV60(s)) { s.profile.startWeight = p.weight; s.profile.confirmed60 = true; applyV60(s, { today: dateKey() }); } // poids saisi à l'instant = poids de départ réel
        const d = store.day(p.startDate <= dateKey() ? dateKey() : p.startDate);
        if (p.startDate === dateKey()) { d.weight = p.weight; if (p.waist) d.waist = p.waist; }
        if (p.trainTime) { const r = s.settings.reminders.find((x) => x.id === 'sport'); if (r) r.time = p.trainTime; }
        const nowM = new Date().getHours() * 60 + new Date().getMinutes();
        for (const r of s.settings.reminders) { const [h, mi] = r.time.split(':').map(Number); if (h * 60 + mi <= nowM) s.settings.lastFired[`${dateKey()}:${r.id}`] = Date.now(); }
      });
      store.saveNow(); onboardStep.p = null; location.hash = '#home'; toast('Challenge lancé. Jour 1.', 'good');
    };
  }
}

// ——— Délégation d'événements ———
// Safari (iOS/macOS) ne retire pas le focus d'un champ quand on touche un bouton : l'événement « change »
// ne partirait jamais et la saisie serait perdue au re-rendu. On valide donc le champ actif avant toute action.
document.addEventListener('click', (e) => {
  const ae = document.activeElement;
  if (ae && ae !== e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.matches('[data-chg]') && !ae.contains(e.target)) ae.blur();
}, true);
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const act = el.dataset.act;
  if (act === 'nav') {
    e.preventDefault();
    if (el.dataset.chat) ctx.chat = true;
    if (sheetOpen()) closeSheet();
    if (location.hash === '#' + el.dataset.v) { route(); render(); window.scrollTo(0, 0); } else { location.hash = '#' + el.dataset.v; }
    return;
  }
  if (act === 'sheet-close') { closeSheet(); return; }
  if (act === 'goto-journal') { suivi.state.date = el.dataset.k > dateKey() ? dateKey() : el.dataset.k; location.hash = '#suivi'; return; }
  if (act === 'j-food') { nutrition.state.date = suivi.state.date || dateKey(); nutrition.state.tab = 'jour'; location.hash = '#nutrition'; return; }
  if (act === 'add-food-quick') { nutrition.state.date = dateKey(); ACTIONS['add-food']({ dataset: {} }); return; }
  const fn = ACTIONS[act]; if (!fn) return;
  e.preventDefault();
  try { const r = await fn(el, e); if (r !== false) scheduleRender(); } catch (err) { console.error(err); toast('Erreur : ' + err.message, 'bad'); }
});
document.addEventListener('change', async (e) => {
  const el = e.target.closest('[data-chg]'); if (!el) return;
  const fn = ACTIONS[el.dataset.chg]; if (!fn) return;
  try { const r = await fn(el, e); if (r !== false) scheduleRender(); } catch (err) { console.error(err); toast('Erreur : ' + err.message, 'bad'); }
});
document.addEventListener('submit', async (e) => {
  const form = e.target.closest('form[data-submit]'); if (!form) return;
  e.preventDefault();
  const fn = ACTIONS[form.dataset.submit]; if (!fn) return;
  try { const r = await fn(form, e); if (r !== false) scheduleRender(); } catch (err) { console.error(err); toast('Erreur : ' + err.message, 'bad'); }
});
let liveT = 0;
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-live]'); if (!el) return;
  const fn = ACTIONS[el.dataset.chg]; if (!fn) return;
  clearTimeout(liveT); liveT = setTimeout(() => { try { fn(el, e); } catch (err) { console.error(err); } }, 400);
});
window.addEventListener('hashchange', () => { if (sheetOpen()) closeSheet(); route(); render(); window.scrollTo(0, 0); });

// Prières : notification à l'heure (app ouverte ou en arrière-plan récent).
function checkPrayers() {
  const s = store.get(); const cfg = s?.prayerSettings; if (!s?.profile || !cfg?.notify) return;
  try {
    const k = todayIn(cfg); const now = Date.now(); const { rows } = dayTimes(k, cfg);
    for (const r of rows) {
      const at = (r.manual ? instantOf(k, r.time, cfg) : r.date).getTime(); const id = `${k}:${r.id}`;
      if (now >= at && now - at < 10 * 60000 && !cfg.lastFired?.[id]) {
        store.update((st) => { st.prayerSettings.lastFired = { ...(st.prayerSettings.lastFired || {}), [id]: now }; }, { silent: true });
        notify.show(`${r.label} · ${r.time}`, `C'est l'heure de ${r.label}.`, 'prayer-' + r.id); toast(`${r.label} · ${r.time}`, 'push');
      }
    }
  } catch (e) { console.warn('prières', e); }
}

// Rappels déclenchés pendant que l'app est ouverte / rappels manqués à l'ouverture
function onReminders(fired) {
  const late = fired.filter((f) => f.late).slice(-3); const now = fired.filter((f) => !f.late);
  for (const f of now) toast(`${f.r.label} : ${f.body}`, 'push');
  if (late.length && !sheetOpen()) {
    sheet(`<h3>${icon('bell')} Rappels de la journée</h3><ul class="insights">${late.map((f) => `<li class="tone-${f.r.conditional ? 'warn' : 'info'}"><b>${esc(f.r.time)} · ${esc(f.r.label)}</b><br>${esc(f.body)}</li>`).join('')}</ul><button class="btn primary block" data-act="sheet-close">Compris</button>`);
  }
}

// Midnight / retour au premier plan : rafraîchit l'affichage si la date a changé
let lastDay = dateKey();
setInterval(() => { if (dateKey() !== lastDay) { lastDay = dateKey(); nutrition.state.date = null; suivi.state.date = null; scheduleRender(); } }, 30000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && store.get()?.profile) scheduleRender(); });

async function boot() {
  await store.load();
  // Recalcul après correction de profil (objectifs + programme des jours restants), sans toucher à l'historique.
  if (store.get().needsRecalc && store.get().profile) {
    store.update((st) => {
      st.targets = computeTargets(st.profile, challengeDays(st));
      st.plan = generatePlan(st.targets, st.profile, challengeDays(st)); // tous les jours du cycle, aucune portion calculée sur l'ancien profil n'est conservée
      delete st.needsRecalc;
    }, { silent: true });
    await store.saveNow();
  }
  // Passage au challenge de 60 jours (une seule fois) : copie de sécurité complète, puis archive du cycle de 14 jours.
  let rebuilt = false;
  if (needsRebuild(store.get())) {
    await store.backupState('avant-60-days');
    store.update((st) => { applyRebuild(st); }, { silent: true });
    await store.saveNow();
    rebuilt = true;
  }
  // Modules 60 DAYS (programme, objectif 70 kg, halal, première course du 05/12) : une seule fois, après copie de sécurité.
  if (needsV60(store.get())) {
    await store.backupState('avant-modules-60-days');
    store.update((st) => { applyV60(st, { today: dateKey() }); }, { silent: true });
    await store.saveNow();
  }
  // Bilans hebdomadaires échus : enregistrés automatiquement (historique conservé).
  try { const saved = bilans.autoSave(store.get()); if (saved.length) { await store.saveNow(); setTimeout(() => toast(`Bilan J${saved[saved.length - 1]} disponible dans Bilans.`, 'good'), 600); } } catch (e) { console.warn('bilans', e); }
  route();
  store.subscribe(scheduleRender);
  setInterval(checkPrayers, 30000); setTimeout(checkPrayers, 3000);
  render();
  document.getElementById('splash')?.remove();
  if (rebuilt) toast(`${BRAND.name} : J1 le 5 déc., J60 le 2 févr. Tes 14 premiers jours sont archivés (Bilan → Cycles précédents).`, 'good');
  if (store.get().profile) notify.start(onReminders);
  store.subscribe(() => { if (store.get().profile && !boot.started) { boot.started = true; notify.start(onReminders); } });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Mise à jour installée : elle sera active à la prochaine ouverture.'); });
      });
    } catch (e) { console.warn('SW', e); }
  }
}
boot.started = !!0;
boot().catch((e) => { console.error(e); document.getElementById('main').innerHTML = `<p style="padding:24px">Erreur de démarrage : ${esc(e.message)}</p>`; });

window.__ndne = { store, notify }; // pour les tests automatisés
