// Nouveaux business : recenser, chiffrer et comparer des idées. Les montants sont des estimations saisies par l'utilisateur.
import { uid } from './util.js';

export const IDEA_STATUS = [['etudier', 'À étudier'], ['valide', 'Validé'], ['lancer', 'À lancer'], ['abandonne', 'Abandonné']];
export const IDEA_LABEL = Object.fromEntries(IDEA_STATUS);
export const COMPETITION = [['faible', 'Faible'], ['moyenne', 'Moyenne'], ['forte', 'Forte']];
export function newIdea(f) {
  return { id: 'id_' + uid(), name: '', desc: '', invest: 0, monthlyCost: 0, revenue: 0, difficulty: 3, launchWeeks: 4, competition: 'moyenne', pros: '', cons: '', decision: '', status: 'etudier', createdAt: Date.now(), ...f };
}
const n = (v) => Number(v) || 0;
// Indicateurs dérivés : bénéfice mensuel estimé, marge, délai de remboursement de l'investissement.
export function evaluate(i) {
  const profit = n(i.revenue) - n(i.monthlyCost);
  const margin = n(i.revenue) > 0 ? Math.round((profit / n(i.revenue)) * 100) : null;
  const payback = profit > 0 ? Math.round((n(i.invest) / profit) * 10) / 10 : null;
  // Score indicatif /100 : rentabilité, marge, difficulté, concurrence, rapidité de lancement.
  const s = Math.max(0, Math.min(100, Math.round(
    Math.min(35, profit / 100) + (margin != null ? Math.max(0, margin) * 0.25 : 0) + (6 - n(i.difficulty || 3)) * 4 + ({ faible: 10, moyenne: 5, forte: 0 }[i.competition] ?? 5) + Math.max(0, 10 - n(i.launchWeeks) / 2),
  )));
  return { profit, margin, payback, score: s };
}
export const SORTS = [['score', 'Score'], ['profit', 'Bénéfice mensuel'], ['payback', 'Remboursement'], ['invest', 'Investissement']];
export function compare(ideas, by = 'score') {
  const rows = ideas.map((i) => ({ ...i, ev: evaluate(i) }));
  const key = { score: (r) => -r.ev.score, profit: (r) => -r.ev.profit, payback: (r) => (r.ev.payback ?? 1e9), invest: (r) => n(r.invest) }[by] || ((r) => -r.ev.score);
  return rows.sort((a, b) => key(a) - key(b));
}
