// Bilans automatiques : J7, J14, J21, J28, J35, J42, J49, J56 et J60.
// Calculés à partir des données réelles de la période ; enregistrés dans s.reviews (historique conservé).
import { keyForIndex, challengeIndex } from './score.js';
import { disciplineScore, CATS } from './discipline.js';
import { programDay } from './training.js';
import { rangeStats } from './prayers.js';
import { stats as tradeStats } from './trading.js';
import { kmOf, cardioDone } from './program60.js';
import { addDays } from './util.js';

export const REVIEW_DAYS = [7, 14, 21, 28, 35, 42, 49, 56, 60];

export function computeReview(s, n) {
  const i = REVIEW_DAYS.indexOf(n); const fromI = i > 0 ? REVIEW_DAYS[i - 1] + 1 : 1;
  const from = keyForIndex(s, fromI); const to = keyForIndex(s, n);
  const keys = []; for (let k = from; k <= to; k = addDays(k, 1)) keys.push(k);
  const scores = keys.map((k, x) => disciplineScore(s, k, programDay(s.profile, fromI + x)));
  const avg = Math.round(scores.reduce((a, r) => a + r.total, 0) / keys.length);
  const perCat = CATS.map(([c, l]) => { const ps = scores.flatMap((r) => r.parts.filter((p) => p.key === c)); const pct = ps.length ? Math.round((ps.reduce((a, p) => a + p.pts, 0) / (ps.reduce((a, p) => a + p.max, 0) || 1)) * 100) : null; return { c, l, pct }; });
  const weights = keys.map((k) => s.days[k]?.weight).filter((w) => w != null);
  const waists = keys.map((k) => s.days[k]?.waist).filter((w) => w != null);
  let strength = 0, strengthPlanned = 0, cardioN = 0, cardioPlanned = 0;
  keys.forEach((k, x) => { const p = programDay(s.profile, fromI + x); const d = s.days[k];
    if (p.pm) { strengthPlanned++; if (d?.workout?.completedAt || d?.workout?.converted) strength++; }
    if (p.am) { cardioPlanned++; if (cardioDone(d, p.am)) cardioN++; } });
  const km = Math.round(keys.reduce((a, k) => a + kmOf(s.days[k]), 0) * 100) / 100;
  const trades = (s.trading?.trades || []).filter((t) => t.date >= from && t.date <= to);
  const kdP = (s.kd?.prospects || []);
  const kd = {
    contacted: kdP.filter((p) => (p.history || []).some((h) => h.type === 'status' && h.status === 'contacte' && h.at >= from && h.at <= to)).length,
    signed: kdP.filter((p) => p.wonAt && p.wonAt >= from && p.wonAt <= to).length,
    revenue: kdP.filter((p) => p.wonAt && p.wonAt >= from && p.wonAt <= to).reduce((a, p) => a + (Number(p.amount) || 0), 0),
  };
  const pr = rangeStats(s, from, to);
  // Réussites, difficultés et 3 axes d'amélioration : déduits des chiffres, jamais inventés.
  const ranked = perCat.filter((x) => x.pct != null).sort((a, b) => b.pct - a.pct);
  const wins = []; const hard = [];
  ranked.filter((x) => x.pct >= 70).forEach((x) => wins.push(`${x.l} : ${x.pct} % des tâches tenues`));
  ranked.filter((x) => x.pct < 50).forEach((x) => hard.push(`${x.l} : seulement ${x.pct} % des tâches tenues`));
  if (strengthPlanned) (strength >= strengthPlanned ? wins : strength < strengthPlanned * 0.75 ? hard : []).push(`Musculation : ${strength}/${strengthPlanned} séances`);
  if (cardioPlanned) (cardioN >= cardioPlanned ? wins : cardioN < cardioPlanned * 0.75 ? hard : []).push(`Cardio du matin : ${cardioN}/${cardioPlanned} séances`);
  if (weights.length >= 2 && weights[weights.length - 1] < weights[0]) wins.push(`Poids : ${(weights[weights.length - 1] - weights[0]).toFixed(1)} kg sur la période`);
  if (!weights.length) hard.push('Aucune pesée enregistrée sur la période');
  const axes = ranked.slice().reverse().slice(0, 3).map((x) => AXIS[x.c]);
  while (axes.length < 3) axes.push(['Se peser 2 fois par semaine, à jeun, même heure.', 'Remplir le journal du soir chaque jour.', 'Préparer la journée de demain la veille au soir.'][axes.length]);
  return {
    n, from, to, days: keys.length, computedAt: Date.now(), avg, best: Math.max(...scores.map((r) => r.total)), perCat,
    weight: { start: weights[0] ?? null, end: weights[weights.length - 1] ?? null, },
    waist: { start: waists[0] ?? null, end: waists[waists.length - 1] ?? null },
    sessions: { strength, strengthPlanned, cardio: cardioN, cardioPlanned }, km,
    trading: (() => { const st = tradeStats(trades); return { n: st.n, total: st.total, winRate: st.winRate, planRate: st.planRate }; })(),
    kd, prayers: { pct: pr.pct, ontimePct: pr.ontimePct, full: pr.full },
    wins, hard, axes,
  };
}
const AXIS = {
  sport: 'Sport : caler le cardio dès le réveil et la musculation à heure fixe le soir.',
  trading: 'Trading : faire l\'analyse et le journal chaque jour, même sans trade.',
  kd: 'KD Studio : bloquer un créneau quotidien de prospection et de relances.',
  business: 'Business : réserver 30 min par jour à la recherche et à l\'analyse.',
  discipline: 'Discipline : heure de coucher fixe et bilan du soir systématique.',
};

// Bilans échus (jour atteint et terminé) pas encore enregistrés.
export function dueReviews(s, today) {
  const ci = challengeIndex(s, today);
  return REVIEW_DAYS.filter((n) => (ci > n || (n === 60 && ci >= 60)) && n <= (s.challengeDays || 60) && !s.reviews?.[n]);
}
export function nextReview(s, today) { const ci = challengeIndex(s, today); return REVIEW_DAYS.find((n) => n >= ci) ?? null; }
