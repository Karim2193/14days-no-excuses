// Centre de rappels : UNE source de vérité pour les trois canaux.
//   1) notifications locales (app ouverte ou en arrière-plan récent),
//   2) Web Push via le serveur (app fermée) — le serveur ne fait qu'envoyer les rappels calculés ici,
//   3) Apple Calendrier (.ics ou abonnement).
// Les rappels sportifs suivent le planning réel (programDay) : aucun rappel sportif les jours de repos / récupération.
// Les prières utilisent les horaires calculés chaque jour par prayers.js (ou tes corrections manuelles), jamais des heures fixes.
import { addDays, dateKey } from './util.js';
import { programDay } from './training.js';
import { challengeIndex, inChallenge, workoutProgress } from './score.js';
import { cardioDone } from './program60.js';
import { challengeDays } from './cycle.js';
import { dayTimes, instantOf, todayIn } from './prayers.js';
import { ALL_DAYS, DAY_LABELS, KINDS, KIND_LABEL, freshNotifCenter, mergeNotifCenter } from './notifcenter.js';
export { ALL_DAYS, DAY_LABELS, KINDS, KIND_LABEL, freshNotifCenter, mergeNotifCenter };

export const tzOfCenter = (nc) => (nc.tz && nc.tz !== 'auto' ? nc.tz : Intl.DateTimeFormat().resolvedOptions().timeZone);
const weekdayIdx = (key) => { const [y, m, d] = key.split('-').map(Number); return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; };
const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const clip = (t, n = 170) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// Heures d'hydratation : de « from » à « to » inclus, toutes les « every » minutes.
export function waterTimes(w) {
  const a = toMin(w.from || '08:00'); const b = toMin(w.to || '20:00'); const step = Math.max(30, Number(w.every) || 120);
  const out = []; for (let m = a; m <= b && out.length < 24; m += step) out.push(fromMin(m)); return out;
}

// Rappels d'une journée. opts.ignoreMaster : pour le calendrier (indépendant de l'activation des notifications).
export function dayReminders(s, key, opts = {}) {
  const nc = mergeNotifCenter(s.notifCenter); if (!nc.enabled && !opts.ignoreMaster) return [];
  const tz = tzOfCenter(nc); const cfgTz = { tz }; const wd = weekdayIdx(key); const out = [];
  const add = (kind, local, z, start, extra) => out.push({ id: `${key}-${extra.sub || kind}`, kind, key, local, tz: z, start, at: start - (extra.alarm || 0) * 60000, alarm: extra.alarm || 0,
    dur: extra.dur || 15, title: extra.title, body: clip(extra.body), tag: `ndne-${extra.sub || kind}`, cal: extra.cal !== false, kindLabel: KIND_LABEL[kind], url: extra.url || './index.html#home' });
  const i = s.profile ? challengeIndex(s, key) : 0;
  const prog = s.profile && inChallenge(s, i) ? programDay(s.profile, i) : null;
  if (prog) {
    const am = prog.am || null; const pm = prog.pm || (!prog.v60 && prog.type !== 'repos' && prog.type !== 'recup' && prog.type !== 'cardio' && prog.ex?.length ? prog : null);
    // Séance déjà enregistrée dans l'app : le rappel est retiré (et le serveur push le reçoit à la synchronisation suivante).
    const d = s.days?.[key];
    const amDone = am && cardioDone(d, am); const pmDone = pm && (d?.workout?.converted || workoutProgress(d, prog).ratio >= 1);
    if (nc.cardio.on && nc.cardio.days[wd] && am && !amDone) {
      const t = nc.cardio.time; const walk = am.kind !== 'course';
      add('cardio', t, tz, instantOf(key, t, cfgTz).getTime(), { title: `${walk ? 'Marche rapide' : am.title} · ${am.min} min`, body: `J${i} — ${am.desc || am.title}`, dur: am.min, url: './index.html#sport' });
    }
    if (nc.muscu.on && nc.muscu.days[wd] && pm && !pmDone) {
      const t = nc.muscu.time;
      add('muscu', t, tz, instantOf(key, t, cfgTz).getTime(), { title: `Musculation — ${pm.title}`, body: `J${i} — environ ${pm.duration} min, ${pm.ex?.length || 0} exercices. Échauffement, puis la première série.`, dur: pm.duration || 60, url: './index.html#sport' });
    }
  }
  if (nc.water.on && nc.water.days[wd]) {
    for (const t of waterTimes(nc.water)) add('water', t, tz, instantOf(key, t, cfgTz).getTime(), { sub: `water-${t.replace(':', '')}`, title: 'Hydratation', body: 'Un grand verre d\'eau maintenant, puis note-le dans l\'app.', dur: 5, cal: !!nc.calWater, url: './index.html#nutrition' });
  }
  if (nc.bilan.on && nc.bilan.days[wd]) {
    const t = nc.bilan.time; const day = i >= 1 && i <= challengeDays(s) ? `J${i} — ` : '';
    add('bilan', t, tz, instantOf(key, t, cfgTz).getTime(), { title: 'Bilan quotidien', body: `${day}Journal du soir, score de discipline sur 100, et ta priorité de demain.`, dur: 15, url: './index.html#journal' });
  }
  if (nc.prayers.on && nc.prayers.days[wd] && s.prayerSettings) {
    const cfg = s.prayerSettings; const pz = cfg.tz && cfg.tz !== 'auto' ? cfg.tz : tz; const { rows } = dayTimes(key, cfg); const before = Math.max(0, Number(nc.prayers.before) || 0);
    for (const r of rows) {
      if (!nc.prayers.which[r.id]) continue;
      const at = r.manual ? instantOf(key, r.time, cfg) : r.date; if (!at || Number.isNaN(at.getTime())) continue;
      add('prayers', r.time, pz, at.getTime(), { sub: `prayer-${r.id}`, alarm: before, title: `${r.label} · ${r.time}`, body: before ? `${r.label} dans ${before} min (${r.time}, ${cfg.city || 'Dijon'}).` : `C'est l'heure de ${r.label} (${cfg.city || 'Dijon'}).`, dur: 15, url: './index.html#prieres' });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// Période couverte : d'aujourd'hui à la fin du challenge (au moins 30 jours, au plus 70).
export function horizonDays(s, today) {
  if (!s.profile) return 30;
  const end = addDays(s.profile.startDate, challengeDays(s) - 1);
  let n = 1; let k = today; while (k < end && n < 70) { k = addDays(k, 1); n++; }
  return Math.max(30, n);
}
export function buildSchedule(s, opts = {}) {
  const nc = mergeNotifCenter(s.notifCenter);
  const today = opts.from || todayIn({ tz: tzOfCenter(nc) }, opts.now || new Date());
  const n = opts.days || horizonDays(s, today);
  const out = []; for (let d = 0; d < n; d++) out.push(...dayReminders(s, addDays(today, d), opts));
  return out;
}
export const calendarItems = (s, opts = {}) => buildSchedule(s, { ...opts, ignoreMaster: true }).filter((it) => it.cal);

// Ce que reçoit le serveur push : le strict nécessaire (aucune donnée de santé ou de journal).
export const compactItem = (it) => ({ id: it.id, k: it.kind, d: it.key, l: it.local, z: it.tz, s: it.start, t: it.at, a: it.alarm, u: it.dur, ti: it.title, b: it.body, g: it.tag, c: it.cal ? 1 : 0, url: it.url });
export const expandItem = (c) => ({ id: c.id, kind: c.k, key: c.d, local: c.l, tz: c.z, start: c.s, at: c.t, alarm: c.a, dur: c.u, title: c.ti, body: c.b, tag: c.g, cal: !!c.c, url: c.url, kindLabel: KIND_LABEL[c.k] });
export function hashItems(items) {
  let h = 2166136261; const str = JSON.stringify(items);
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16) + ':' + items.length;
}
// Prochains rappels (pour l'écran « Notifications et rappels »).
export function upcoming(s, now = new Date(), n = 8) { return buildSchedule(s, { days: 3, now }).filter((it) => it.at > now.getTime()).slice(0, n); }
export const todayKeyFor = (s, now = new Date()) => todayIn({ tz: tzOfCenter(mergeNotifCenter(s.notifCenter)) }, now);
export { dateKey };
