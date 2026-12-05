// Jalons du challenge : J15, J30, J45, J60 découpent les 60 jours en 4 phases de 15 jours.
// Chaque jalon a un bilan de phase calculé à partir des données réelles (score, séances, poids, taille).
import { dateKey, r1 } from './util.js';
import { challengeDays, challengeIndex, keyForIndex, stats, SUCCESS } from './score.js';

export const MILESTONE_DEFS = [
  { day: 15, name: 'Fondations', goal: 'Habitudes installées : pesée, repas notés, séances tenues, sommeil réglé.' },
  { day: 30, name: 'Mi-parcours', goal: 'La moitié. On vérifie la tendance (poids, taille, force) et on ajuste.' },
  { day: 45, name: 'Accélération', goal: 'Dernière phase : intensité maîtrisée, zéro relâchement.' },
  { day: 60, name: 'Rebuild', goal: 'Bilan final : ce que tu as reconstruit en 60 jours.' },
];

// Jalons applicables au cycle en cours (aucun pour un cycle de moins de 15 jours).
export const milestoneDefs = (s) => MILESTONE_DEFS.filter((m) => m.day <= challengeDays(s));
export const milestoneAt = (s, i) => milestoneDefs(s).find((m) => m.day === i) || null;

const lastIn = (series, from, to) => series.filter((x) => x.i >= from && x.i <= to).pop()?.v ?? null;
const firstIn = (series, from, to) => series.find((x) => x.i >= from && x.i <= to)?.v ?? null;

export function milestones(s, today = dateKey()) {
  const defs = milestoneDefs(s);
  if (!defs.length || !s.profile) return [];
  const iToday = challengeIndex(s, today);
  const st = stats(s, today);
  const serie = (f) => Object.keys(s.days).filter((k) => s.days[k][f] != null).sort().map((k) => ({ i: challengeIndex(s, k), v: s.days[k][f] }));
  const ws = serie('weight'); const wa = serie('waist');
  let nextFound = false;
  return defs.map((m, x) => {
    const from = x === 0 ? 1 : defs[x - 1].day + 1; const to = m.day;
    const key = keyForIndex(s, m.day);
    let status = iToday > m.day ? 'done' : iToday === m.day ? 'today' : 'future';
    if (status !== 'done' && !nextFound) { nextFound = true; if (status === 'future') status = 'next'; }
    const rows = st.rows.filter((r) => r.i >= from && r.i <= to);
    const closed = rows.filter((r) => !r.isToday || iToday > m.day);
    const pool = closed.length ? closed : rows;
    const avg = pool.length ? Math.round(pool.reduce((a, r) => a + r.total, 0) / pool.length) : null;
    const sessionsPlanned = rows.length ? rows.filter((r) => r.prog && ['muscu', 'cardio'].includes(r.prog.type)).length : null;
    const sessionsDone = rows.filter((r) => r.prog && ['muscu', 'cardio'].includes(r.prog.type) && (s.days[r.k]?.workout?.completedAt || Object.values(s.days[r.k]?.workout?.ex || {}).some((e) => e?.done))).length;
    // Poids : dernière pesée avant la phase (ou poids de départ) → dernière pesée de la phase.
    const wStart = x === 0 ? (firstIn(ws, 1, to) ?? s.profile.weight) : (lastIn(ws, 1, from - 1) ?? s.profile.weight);
    const wEnd = lastIn(ws, from, to);
    const waStart = x === 0 ? (firstIn(wa, 1, to) ?? s.profile.waist ?? null) : (lastIn(wa, 1, from - 1) ?? s.profile.waist ?? null);
    const waEnd = lastIn(wa, from, to);
    return {
      ...m, from, to, key, status, daysLeft: Math.max(0, m.day - iToday),
      started: iToday >= from,
      summary: {
        days: rows.length, avg, successes: rows.filter((r) => r.total >= SUCCESS).length,
        sessionsDone, sessionsPlanned,
        weight: { start: wStart, end: wEnd, diff: wEnd != null && wStart != null ? r1(wEnd - wStart) : null },
        waist: { start: waStart, end: waEnd, diff: waEnd != null && waStart != null ? r1(waEnd - waStart) : null },
      },
    };
  });
}

export const nextMilestone = (s, today = dateKey()) => milestones(s, today).find((m) => m.status === 'today' || m.status === 'next') || null;
