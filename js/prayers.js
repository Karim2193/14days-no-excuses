// Cinq prières : calcul local des horaires (hors ligne), suivi quotidien et statistiques.
// Algorithme astronomique classique (position du soleil, équation du temps), même principe que PrayTimes.org.
// Les horaires sont calculés en UTC pour la position choisie, puis affichés dans le fuseau horaire choisi
// (voyages : changer de ville ou de fuseau suffit). Ce module ne touche jamais au score de discipline.
import { addDays, dateKey, parseKey } from './util.js';

export const PRAYERS = [['fajr', 'Fajr'], ['dhuhr', 'Dhuhr'], ['asr', 'Asr'], ['maghrib', 'Maghrib'], ['isha', 'Isha']];
export const PRAYER_LABEL = Object.fromEntries(PRAYERS);
export const STATUSES = [['ontime', 'À l\'heure'], ['late', 'En retard'], ['missed', 'Non accomplie']];
export const EXTRAS = [['quran', 'Lecture du Coran'], ['dhikr', 'Dhikr'], ['dua', 'Invocations']];

export const METHODS = {
  UOIF: { label: 'UOIF — France (12° / 12°)', fajr: 12, isha: 12 },
  MWL: { label: 'Ligue islamique mondiale (18° / 17°)', fajr: 18, isha: 17 },
  ISNA: { label: 'ISNA — Amérique du Nord (15° / 15°)', fajr: 15, isha: 15 },
  EGYPT: { label: 'Autorité égyptienne (19,5° / 17,5°)', fajr: 19.5, isha: 17.5 },
  MAKKAH: { label: 'Umm al-Qura — La Mecque (18,5° / Isha 90 min)', fajr: 18.5, ishaMin: 90 },
  KARACHI: { label: 'Université de Karachi (18° / 18°)', fajr: 18, isha: 18 },
};
export const CITIES = [
  ['Dijon', 47.3220, 5.0415, 'Europe/Paris'], ['Paris', 48.8566, 2.3522, 'Europe/Paris'], ['Lyon', 45.7640, 4.8357, 'Europe/Paris'],
  ['Marseille', 43.2965, 5.3698, 'Europe/Paris'], ['Lille', 50.6292, 3.0573, 'Europe/Paris'], ['Strasbourg', 48.5734, 7.7521, 'Europe/Paris'],
  ['Bruxelles', 50.8503, 4.3517, 'Europe/Brussels'], ['Genève', 46.2044, 6.1432, 'Europe/Zurich'], ['Londres', 51.5072, -0.1276, 'Europe/London'],
  ['Casablanca', 33.5731, -7.5898, 'Africa/Casablanca'], ['Alger', 36.7538, 3.0588, 'Africa/Algiers'], ['Tunis', 36.8065, 10.1815, 'Africa/Tunis'],
  ['Istanbul', 41.0082, 28.9784, 'Europe/Istanbul'], ['Dubaï', 25.2048, 55.2708, 'Asia/Dubai'], ['La Mecque', 21.3891, 39.8579, 'Asia/Riyadh'],
  ['Médine', 24.5247, 39.5692, 'Asia/Riyadh'], ['Kuala Lumpur', 3.1390, 101.6869, 'Asia/Kuala_Lumpur'], ['New York', 40.7128, -74.0060, 'America/New_York'],
];
export const freshPrayerSettings = () => ({
  city: 'Dijon', lat: 47.3220, lon: 5.0415, tz: 'Europe/Paris', method: 'UOIF', asr: 'standard', highLat: 'angle',
  offsets: { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 }, overrides: {}, notify: false, lastFired: {},
});

// ——— Astronomie ———
const rad = (d) => (d * Math.PI) / 180; const deg = (r) => (r * 180) / Math.PI;
const fix = (a, b) => { a -= b * Math.floor(a / b); return a < 0 ? a + b : a; };
const sin = (d) => Math.sin(rad(d)); const cos = (d) => Math.cos(rad(d)); const tan = (d) => Math.tan(rad(d));
const arcsin = (x) => deg(Math.asin(x)); const arccos = (x) => deg(Math.acos(Math.max(-1, Math.min(1, x)))); const arctan2 = (y, x) => deg(Math.atan2(y, x));
const arccot = (x) => deg(Math.atan(1 / x));
function julian(y, m, d) { if (m <= 2) { y -= 1; m += 12; } const A = Math.floor(y / 100); const B = 2 - A + Math.floor(A / 4); return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5; }
function sunPosition(jd) {
  const D = jd - 2451545.0; const g = fix(357.529 + 0.98560028 * D, 360); const q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * sin(g) + 0.020 * sin(2 * g), 360); const e = 23.439 - 0.00000036 * D;
  const RA = arctan2(cos(e) * sin(L), cos(L)) / 15; const eqt = q / 15 - fix(RA, 24); const decl = arcsin(sin(e) * sin(L));
  return { decl, eqt: eqt > 12 ? eqt - 24 : eqt < -12 ? eqt + 24 : eqt };
}

// Horaires du jour (clé AAAA-MM-JJ, date civile du lieu) → { fajr, sunrise, dhuhr, asr, maghrib, isha } en Date (instants UTC).
export function computeTimes(key, cfg) {
  const { lat, lon } = cfg; const M = METHODS[cfg.method] || METHODS.UOIF; const asrF = cfg.asr === 'hanafi' ? 2 : 1;
  const [y, m, d] = key.split('-').map(Number);
  const jd = julian(y, m, d) - lon / (15 * 24);
  const mid = (t) => fix(12 - sunPosition(jd + t).eqt, 24);
  const angleTime = (angle, t, ccw) => { const { decl } = sunPosition(jd + t); const noon = mid(t); const v = arccos((-sin(angle) - sin(decl) * sin(lat)) / (cos(decl) * cos(lat))) / 15; return noon + (ccw ? -v : v); };
  const asrTime = (f, t) => { const { decl } = sunPosition(jd + t); const a = -arccot(f + tan(Math.abs(lat - decl))); return angleTime(a, t, false); };
  // deux itérations pour la précision
  let h = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, isha: 18 };
  for (let it = 0; it < 2; it++) {
    const p = (x) => x / 24;
    h = {
      fajr: angleTime(M.fajr, p(h.fajr), true), sunrise: angleTime(0.833, p(h.sunrise), true), dhuhr: mid(p(h.dhuhr)),
      asr: asrTime(asrF, p(h.asr)), sunset: angleTime(0.833, p(h.sunset), false), isha: M.ishaMin ? null : angleTime(M.isha, p(h.isha), false),
    };
    if (M.ishaMin) h.isha = h.sunset + M.ishaMin / 60;
  }
  // Hautes latitudes (méthode « angle ») : Fajr/Isha bornés à une fraction de la nuit.
  const night = fix(h.sunrise - h.sunset, 24);
  const bound = (angle) => (angle / 60) * night;
  if (cfg.highLat !== 'none') {
    if (isNaN(h.fajr) || fix(h.sunrise - h.fajr, 24) > bound(M.fajr)) h.fajr = h.sunrise - bound(M.fajr);
    if (!M.ishaMin && (isNaN(h.isha) || fix(h.isha - h.sunset, 24) > bound(M.isha))) h.isha = h.sunset + bound(M.isha);
  }
  const base = Date.UTC(y, m - 1, d);
  const toDate = (hrs) => new Date(base + Math.round((hrs - lon / 15) * 3600) * 1000); // heure solaire locale → UTC
  const off = cfg.offsets || {};
  const out = { fajr: h.fajr, sunrise: h.sunrise, dhuhr: h.dhuhr, asr: h.asr, maghrib: h.sunset, isha: h.isha };
  const res = {};
  for (const [k, v] of Object.entries(out)) res[k] = new Date(toDate(v).getTime() + (off[k] || 0) * 60000);
  return res;
}

// Formatage dans le fuseau choisi (« auto » = fuseau de l'appareil).
export const tzOf = (cfg) => (cfg.tz && cfg.tz !== 'auto' ? cfg.tz : Intl.DateTimeFormat().resolvedOptions().timeZone);
export function fmtTime(date, cfg) {
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tzOf(cfg) }).format(date);
}
// Date civile (AAAA-MM-JJ) « maintenant » dans le fuseau du lieu.
export function todayIn(cfg, now = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tzOf(cfg) }).format(now);
  return p;
}

// Horaires affichés (HH:MM) avec modifications manuelles du jour prioritaires.
export function dayTimes(key, cfg) {
  const t = computeTimes(key, cfg); const ov = cfg.overrides?.[key] || {};
  const rows = PRAYERS.map(([id, label]) => ({ id, label, time: ov[id] || fmtTime(t[id], cfg), manual: !!ov[id], date: t[id] }));
  return { rows, sunrise: fmtTime(t.sunrise, cfg), raw: t };
}

// Prochaine prière (dans le fuseau du lieu).
export function nextPrayer(cfg, now = new Date()) {
  const k = todayIn(cfg, now);
  for (const key of [k, addDays(k, 1)]) {
    const { rows } = dayTimes(key, cfg);
    for (const r of rows) {
      const at = r.manual ? instantOf(key, r.time, cfg) : r.date;
      if (at > now) return { ...r, key, at };
    }
  }
  return null;
}
// Instant correspondant à « HH:MM » à la date key dans le fuseau tz (pour les horaires saisis à la main).
export function instantOf(key, hhmm, cfg) {
  const [y, m, d] = key.split('-').map(Number); const [h, mi] = hhmm.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, h, mi);
  for (let i = 0; i < 2; i++) {
    const shown = fmtTime(new Date(guess), cfg).split(':').map(Number);
    // Écart ramené dans ±12 h : sinon un affichage passé de l'autre côté de minuit décalerait d'un jour (ex. 22:00 en été).
    const diff = (h * 60 + mi) - ((shown[0] % 24) * 60 + shown[1]);
    guess += ((((diff + 720) % 1440) + 1440) % 1440 - 720) * 60000;
  }
  return new Date(guess);
}

// ——— Suivi ———
export const prayersOf = (d) => d?.prayers || {};
export function dayPrayerStats(d) {
  const p = prayersOf(d);
  const ontime = PRAYERS.filter(([id]) => p[id] === 'ontime').length; const late = PRAYERS.filter(([id]) => p[id] === 'late').length;
  const missed = PRAYERS.filter(([id]) => p[id] === 'missed').length;
  return { ontime, late, missed, done: ontime + late, noted: ontime + late + missed };
}
export function rangeStats(s, from, to) {
  let ontime = 0, late = 0, missed = 0, days = 0, full = 0, extras = { quran: 0, dhikr: 0, dua: 0 };
  for (let k = from; k <= to; k = addDays(k, 1)) {
    days++; const st = dayPrayerStats(s.days[k]); ontime += st.ontime; late += st.late; missed += st.missed; if (st.done === 5) full++;
    for (const [x] of EXTRAS) if (s.days[k]?.spiritual?.[x]) extras[x]++;
  }
  const possible = days * 5;
  return { days, ontime, late, missed, done: ontime + late, possible, pct: possible ? Math.round(((ontime + late) / possible) * 100) : 0, ontimePct: possible ? Math.round((ontime / possible) * 100) : 0, full, extras };
}
// Série de jours consécutifs avec les 5 prières accomplies (jusqu'à hier, ou aujourd'hui si déjà complet).
export function prayerStreak(s, today = dateKey()) {
  let n = 0; let k = dayPrayerStats(s.days[today]).done === 5 ? today : addDays(today, -1);
  while (dayPrayerStats(s.days[k]).done === 5) { n++; k = addDays(k, -1); }
  return n;
}
export const weekdayOf = (k) => parseKey(k).getDay();
