// Prières : horaires du jour (calcul local), statut de chaque prière, pratiques facultatives, statistiques et réglages.
// Module indépendant : rien ici n'entre dans le score de discipline.
import * as store from '../store.js';
import { dateKey, addDays, esc, fmtDate } from '../util.js';
import { icon, toast, seg } from '../ui.js';
import { challengeIndex, challengeDays, keyForIndex } from '../score.js';
import { PRAYERS, STATUSES, EXTRAS, METHODS, CITIES, dayTimes, nextPrayer, dayPrayerStats, rangeStats, prayerStreak, freshPrayerSettings, todayIn, tzOf } from '../prayers.js';
import { barChart, lineChart } from '../charts.js';
import * as notify from '../notify.js';

export const state = { tab: 'jour', date: null };
const TZS = ['auto', 'Europe/Paris', 'Europe/London', 'Europe/Brussels', 'Europe/Zurich', 'Europe/Istanbul', 'Africa/Casablanca', 'Africa/Algiers', 'Africa/Tunis', 'Asia/Dubai', 'Asia/Riyadh', 'Asia/Kuala_Lumpur', 'America/New_York', 'America/Montreal'];

export function render() {
  const s = store.get(); const cfg = s.prayerSettings || freshPrayerSettings();
  const tabs = seg('pr-tab', [['jour', 'Aujourd\'hui'], ['stats', 'Statistiques'], ['hist', 'Historique'], ['reglages', 'Réglages']], state.tab);
  const body = state.tab === 'stats' ? renderStats(s) : state.tab === 'hist' ? renderHist(s) : state.tab === 'reglages' ? renderSettings(cfg) : renderDay(s, cfg);
  return `<header class="topbar"><div class="title">Prières</div><span class="pill">${esc(cfg.city || 'Position')}</span></header>${tabs}${body}
  <p class="fine">Suivi personnel et indépendant : il n'entre jamais dans le score de discipline.</p>`;
}

function renderDay(s, cfg) {
  const today = dateKey(); const k = state.date && state.date <= today ? state.date : today;
  let dt; try { dt = dayTimes(k, cfg); } catch (e) { return `<section class="card"><p class="red">Calcul impossible : ${esc(e.message)}. Vérifie la position dans Réglages.</p></section>`; }
  const d = s.days[k] || {}; const p = d.prayers || {}; const st = dayPrayerStats(d);
  const np = k === today ? nextPrayer(cfg) : null;
  return `<div class="daynav row between"><button class="iconbtn sm" data-act="pr-day" data-v="-1" aria-label="Jour précédent">${icon('back')}</button>
    <div class="center"><b>${k === today ? 'Aujourd\'hui' : fmtDate(k)}</b><div class="small muted">${st.done}/5 accomplies · lever ${esc(dt.sunrise)}</div></div>
    <button class="iconbtn sm flip" data-act="pr-day" data-v="1" ${k >= today ? 'disabled' : ''} aria-label="Jour suivant">${icon('back')}</button></div>
  ${np ? `<section class="card next-prayer"><small class="muted">Prochaine prière</small><div class="row between"><b class="np-name">${esc(np.label)}</b><b class="np-time">${esc(np.time)}</b></div><small class="muted">${np.key !== today ? 'demain · ' : ''}${esc(cfg.city)} · ${esc(tzOf(cfg))}</small></section>` : ''}
  <section class="card"><ul class="prayers" id="pr-list">${dt.rows.map((r) => `<li data-p="${r.id}"><div class="pr-h"><b>${esc(r.label)}</b><span class="pr-time">${esc(r.time)}${r.manual ? ' <small class="muted">(manuel)</small>' : ''}</span></div>
    <div class="pr-st">${STATUSES.map(([v, l]) => `<button class="chip-s st-${v} ${p[r.id] === v ? 'on' : ''}" data-act="pr-set" data-k="${k}" data-p="${r.id}" data-v="${v}">${esc(l)}</button>`).join('')}</div></li>`).join('')}</ul></section>
  <section class="card"><h3>Pratiques (facultatif)</h3><div class="row gap-s wrap">${EXTRAS.map(([v, l]) => `<label class="chip"><input type="checkbox" data-chg="pr-extra" data-k="${k}" data-v="${v}" ${d.spiritual?.[v] ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div></section>`;
}

function renderStats(s) {
  const today = dateKey(); const N = challengeDays(s); const ci = Math.min(N, challengeIndex(s, today));
  const w = rangeStats(s, addDays(today, -6), today); const all = ci >= 1 ? rangeStats(s, s.profile.startDate, today) : null;
  const per = PRAYERS.map(([id, l]) => { let ok = 0, on = 0, n = 0; for (let x = 0; x < 7; x++) { const v = s.days[addDays(today, -x)]?.prayers?.[id]; n++; if (v === 'ontime' || v === 'late') ok++; if (v === 'ontime') on++; } return { id, l, ok, on, n }; });
  const bars = Array.from({ length: 7 }, (_, x) => { const k = addDays(today, x - 6); const st = dayPrayerStats(s.days[k]); return { x: fmtDate(k, false).split(' ')[0], v: st.done, tip: `${fmtDate(k, false)} : ${st.done}/5 (${st.ontime} à l'heure)`, cls: st.done === 5 ? 'ok' : st.done >= 3 ? 'mid' : 'ko' }; });
  const pts = []; for (let i = 1; i <= ci; i++) { const st = dayPrayerStats(s.days[keyForIndex(s, i)]); pts.push({ x: i, y: st.done, label: `J${i} : ${st.done}/5` }); }
  return `<section class="card"><h3>7 derniers jours</h3><div class="grid3 kpis"><div><span>Accomplies</span><b>${w.done}/${w.possible}</b></div><div><span>À l'heure</span><b>${w.ontimePct} %</b></div><div><span>Série</span><b>${prayerStreak(s, today)} j</b></div></div>
    ${barChart(bars, { id: 'prw', max: 5, slots: 7 })}
    <ul class="mini-parts">${per.map((r) => `<li><span>${esc(r.l)}</span><b>${r.ok}/7</b><small class="muted">${r.on} à l'heure</small></li>`).join('')}</ul></section>
  <section class="card"><h3>Progression sur ${N} jours</h3>${all ? `<p class="small muted">${all.done}/${all.possible} prières accomplies (${all.pct} %) · ${all.full} journée(s) complète(s) · Coran ${all.extras.quran} j · Dhikr ${all.extras.dhikr} j · Invocations ${all.extras.dua} j</p>` : ''}
    ${lineChart(pts, { id: 'prall', unit: '/5', yPad: 0.5 })}</section>`;
}

function renderHist(s) {
  const keys = Object.keys(s.days).filter((k) => dayPrayerStats(s.days[k]).noted > 0 || Object.values(s.days[k].spiritual || {}).some(Boolean)).sort().reverse();
  if (!keys.length) return '<section class="card"><p class="muted">Aucune prière notée pour l\'instant.</p></section>';
  const lab = { ontime: '✓', late: '◔', missed: '✗' };
  return `<section class="card"><ul class="pr-hist">${keys.map((k) => { const p = s.days[k].prayers || {}; return `<li><button data-act="pr-open" data-k="${k}"><span>${fmtDate(k)}</span><span class="pr-row">${PRAYERS.map(([id, l]) => `<i class="st-${p[id] || 'none'}" title="${esc(l)}">${lab[p[id]] || '·'}</i>`).join('')}</span></button></li>`; }).join('')}</ul>
    <p class="fine">✓ à l'heure · ◔ en retard · ✗ non accomplie · · non noté</p></section>`;
}

function renderSettings(cfg) {
  const today = todayIn(cfg); let dt = null; try { dt = dayTimes(today, cfg); } catch { /* affiché plus bas */ }
  const ov = cfg.overrides?.[today] || {};
  return `<section class="card form" id="pr-settings"><h3>Position et calcul</h3>
    <label>Ville<select data-chg="pr-city">${CITIES.map(([n]) => `<option ${n === cfg.city ? 'selected' : ''}>${esc(n)}</option>`).join('')}<option value="__custom" ${CITIES.some(([n]) => n === cfg.city) ? '' : 'selected'}>Autre (coordonnées)</option></select></label>
    <div class="grid2"><label>Latitude<input type="number" step="0.0001" value="${cfg.lat}" data-chg="pr-coord" data-f="lat"></label><label>Longitude<input type="number" step="0.0001" value="${cfg.lon}" data-chg="pr-coord" data-f="lon"></label></div>
    <label>Fuseau horaire<select data-chg="pr-tz">${TZS.map((z) => `<option value="${z}" ${z === (cfg.tz || 'auto') ? 'selected' : ''}>${z === 'auto' ? 'Automatique (fuseau du téléphone)' : z}</option>`).join('')}</select></label>
    <label>Méthode de calcul<select data-chg="pr-method">${Object.entries(METHODS).map(([id, m]) => `<option value="${id}" ${id === cfg.method ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select></label>
    <label>Asr<select data-chg="pr-asr"><option value="standard" ${cfg.asr !== 'hanafi' ? 'selected' : ''}>Standard (Shafi'i, Maliki, Hanbali)</option><option value="hanafi" ${cfg.asr === 'hanafi' ? 'selected' : ''}>Hanafi</option></select></label>
    <p class="small muted">En voyage : choisis la ville (ou entre ses coordonnées) et laisse le fuseau sur « Automatique ». Les horaires sont calculés sur le téléphone, sans connexion.</p></section>
  <section class="card form"><h3>Ajustements permanents (minutes)</h3><div class="grid5">${PRAYERS.map(([id, l]) => `<label>${esc(l)}<input type="number" step="1" min="-60" max="60" value="${cfg.offsets?.[id] || 0}" data-chg="pr-offset" data-p="${id}"></label>`).join('')}</div>
    <p class="small muted">Pour coller aux horaires de ta mosquée : +2 = deux minutes plus tard.</p></section>
  <section class="card form"><h3>Horaires d'aujourd'hui (modification manuelle)</h3><div class="grid5">${PRAYERS.map(([id, l]) => `<label>${esc(l)}<input type="time" value="${esc(ov[id] || (dt ? dt.rows.find((r) => r.id === id).time : ''))}" data-chg="pr-override" data-k="${today}" data-p="${id}"></label>`).join('')}</div>
    ${Object.keys(ov).length ? `<button class="btn ghost sm" data-act="pr-override-clear" data-k="${today}">Revenir au calcul automatique</button>` : ''}</section>
  <section class="card"><h3>${icon('bell')} Notifications</h3><label class="row gap-s"><span class="switch"><input type="checkbox" data-chg="pr-notify" ${cfg.notify ? 'checked' : ''}><span></span></span><span>Me prévenir à l'heure de chaque prière</span></label>
    <p class="small muted">Fonctionne quand l'app est ouverte ou en arrière-plan récent (limite iOS). Pour des alertes fiables app fermée : exporte les horaires dans le Calendrier.</p>
    <button class="btn ghost block sm" data-act="pr-ics">Exporter les horaires des 60 jours (.ics)</button></section>`;
}

const upd = (fn) => store.update((s) => { s.prayerSettings = { ...freshPrayerSettings(), ...(s.prayerSettings || {}) }; fn(s.prayerSettings); });
export const actions = {
  'pr-tab'(el) { state.tab = el.dataset.v; },
  'pr-day'(el) { const t = dateKey(); const n = addDays(state.date || t, Number(el.dataset.v)); state.date = n > t ? t : n; },
  'pr-open'(el) { state.date = el.dataset.k; state.tab = 'jour'; },
  'pr-set'(el) { store.update(() => { const d = store.day(el.dataset.k); d.prayers = d.prayers || {}; d.prayers[el.dataset.p] = d.prayers[el.dataset.p] === el.dataset.v ? null : el.dataset.v; }); },
  'pr-extra'(el) { store.update(() => { const d = store.day(el.dataset.k); d.spiritual = d.spiritual || {}; d.spiritual[el.dataset.v] = el.checked; }); },
  'pr-city'(el) { if (el.value === '__custom') return false; const c = CITIES.find(([n]) => n === el.value); if (!c) return false; upd((p) => { p.city = c[0]; p.lat = c[1]; p.lon = c[2]; p.tz = 'auto'; }); toast(`Position : ${c[0]}`, 'good'); },
  'pr-coord'(el) { const v = parseFloat(el.value); const lim = el.dataset.f === 'lat' ? 66 : 180; if (isNaN(v) || Math.abs(v) > lim) { toast('Coordonnée invalide', 'bad'); return; } upd((p) => { p[el.dataset.f] = v; p.city = 'Position personnalisée'; }); },
  'pr-tz'(el) { upd((p) => { p.tz = el.value; }); },
  'pr-method'(el) { upd((p) => { p.method = el.value; }); },
  'pr-asr'(el) { upd((p) => { p.asr = el.value; }); },
  'pr-offset'(el) { const v = Math.max(-60, Math.min(60, Number(el.value) || 0)); upd((p) => { p.offsets = { ...(p.offsets || {}), [el.dataset.p]: v }; }); },
  'pr-override'(el) { upd((p) => { p.overrides = p.overrides || {}; const o = (p.overrides[el.dataset.k] = p.overrides[el.dataset.k] || {}); if (el.value) o[el.dataset.p] = el.value; else delete o[el.dataset.p]; }); },
  'pr-override-clear'(el) { upd((p) => { delete p.overrides[el.dataset.k]; }); },
  async 'pr-notify'(el) { if (el.checked && notify.permission() !== 'granted') { const r = await notify.requestPermission(); if (r !== 'granted') toast('Notifications non autorisées sur cet appareil', 'bad'); } upd((p) => { p.notify = el.checked; }); },
  async 'pr-ics'() {
    const s = store.get(); const cfg = s.prayerSettings; const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//60DAYS//Prieres//FR', 'CALSCALE:GREGORIAN'];
    const z = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    for (let i = 0; i < challengeDays(s); i++) { const k = addDays(s.profile.startDate, i); if (k < dateKey()) continue; const { rows } = dayTimes(k, cfg);
      for (const r of rows) { const at = r.date; lines.push('BEGIN:VEVENT', `UID:pr-${k}-${r.id}@60days`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(at)}`, `DTEND:${z(new Date(at.getTime() + 15 * 60000))}`, `SUMMARY:${r.label}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${r.label}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'); } }
    lines.push('END:VCALENDAR');
    const { downloadText } = await import('../csv.js'); await downloadText('60days-prieres.ics', lines.join('\r\n'), 'text/calendar'); return false;
  },
};
