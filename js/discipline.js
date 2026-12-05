// Discipline quotidienne : tâches personnalisables par catégorie + score /100 à pondération configurable.
// Certaines tâches se cochent automatiquement à partir des données réelles (cardio, calories, sommeil, journal,
// CRM, journal de trading) ; elles restent cochables à la main. Les prières ne font JAMAIS partie de ce score.
import { totals, challengeIndex } from './score.js';
import { programDay } from './training.js';
import { waterTarget } from './nutrition.js';
import { cardioDone } from './program60.js';
import { hhmmToMin, uid } from './util.js';

export const CATS = [['sport', 'Sport'], ['trading', 'Trading'], ['kd', 'KD Studio'], ['business', 'Business'], ['discipline', 'Discipline']];
export const CAT_LABEL = Object.fromEntries(CATS);
export const DEFAULT_WEIGHTS = { sport: 35, trading: 20, kd: 20, business: 10, discipline: 15 };

const T = (id, cat, label, auto = null, when = null) => ({ id, cat, label, auto, when, active: true, builtin: true });
export const DEFAULT_TASKS = [
  T('cardio', 'sport', 'Cardio du matin', 'cardio', 'am'),
  T('muscu', 'sport', 'Musculation du soir', 'muscu', 'pm'),
  T('kcal', 'sport', 'Calories respectées', 'kcal'),
  T('prot', 'sport', 'Protéines respectées', 'prot'),
  T('water', 'sport', 'Hydratation', 'water'),
  T('tr_formation', 'trading', 'Formation'),
  T('tr_analyse', 'trading', 'Analyse du marché'),
  T('tr_backtest', 'trading', 'Backtesting'),
  T('tr_journal', 'trading', 'Journal de trading', 'tradeJournal'),
  T('tr_plan', 'trading', 'Respect du plan'),
  T('kd_prod', 'kd', 'Travail de production'),
  T('kd_prospect', 'kd', 'Prospection', 'kdProspect'),
  T('kd_relance', 'kd', 'Relances', 'kdFollow'),
  T('kd_clients', 'kd', 'Suivi des clients'),
  T('bz_recherche', 'business', 'Recherche'),
  T('bz_analyse', 'business', 'Analyse'),
  T('bz_dev', 'business', 'Développement'),
  T('wake', 'discipline', 'Réveil à l\'heure', 'wake'),
  T('organisation', 'discipline', 'Organisation de la journée'),
  T('sleep', 'discipline', 'Sommeil (7 h et plus)', 'sleep'),
  T('bilan', 'discipline', 'Bilan quotidien (journal)', 'journal'),
];
export const AUTO_HINT = {
  cardio: 'auto : séance du matin enregistrée', muscu: 'auto : séance du soir terminée', kcal: 'auto : calories à ±10 %', prot: 'auto : protéines ≥ 90 %',
  water: 'auto : eau ≥ 90 %', tradeJournal: 'auto : trade noté ou journée sans trade notée', kdProspect: 'auto : prospect contacté aujourd\'hui',
  kdFollow: 'auto : relance notée aujourd\'hui', wake: 'auto : heure de réveil ≤ objectif + 15 min', sleep: 'auto : 7 h et plus', journal: 'auto : 3 réponses du journal ou plus',
};

export const freshDiscipline = () => ({ tasks: DEFAULT_TASKS.map((t) => ({ ...t })), weights: { ...DEFAULT_WEIGHTS }, wakeTime: '06:30' });
export const disc = (s) => s.discipline || freshDiscipline();

export const JOURNAL_QUESTIONS = [
  ['accomplished', 'Qu\'ai-je accompli aujourd\'hui ?'], ['learned', 'Qu\'ai-je appris ?'], ['proud', 'De quoi suis-je fier ?'],
  ['mistake', 'Quelle erreur ai-je commise ?'], ['timeWaste', 'Qu\'est-ce qui m\'a fait perdre du temps ?'], ['improve', 'Que dois-je améliorer ?'],
  ['priority', 'Quelle est ma priorité demain ?'],
];
export const JOURNAL_EXTRAS = [['reflection', 'Réflexion du jour'], ['gratitude', 'Gratitude'], ['win', 'Victoire du jour'], ['lesson', 'Leçon apprise'], ['notes', 'Notes libres']];
export const journalAnswers = (d) => JOURNAL_QUESTIONS.filter(([f]) => String(d?.journal?.[f] || '').trim()).length;

// La tâche s'applique-t-elle ce jour-là ? (cardio seulement si prévu le matin, musculation seulement si prévue le soir)
export function applicable(task, prog) {
  if (!task.active) return false;
  if (task.when === 'am') return !!prog?.am;
  if (task.when === 'pm') return !!prog?.pm;
  return true;
}

export function autoDone(s, k, task, prog) {
  const d = s.days[k];
  switch (task.auto) {
    case 'cardio': return cardioDone(d, prog?.am);
    case 'muscu': { if (!prog?.pm) return false; const w = d?.workout; if (w?.completedAt || w?.converted) return true; const ex = w?.snap?.ex || prog.pm.ex; const n = ex.length; const done = ex.filter((_, i) => w?.ex?.[i]?.done).length; return n > 0 && done / n >= (w?.express ? 0.5 : 0.8); }
    case 'kcal': { const t = totals(d); return !!d?.foods?.length && Math.abs(t.kcal / s.targets.kcal - 1) <= 0.1; }
    case 'prot': return totals(d).p >= s.targets.protein * 0.9;
    case 'water': return (d?.water || 0) >= waterTarget(s.targets, !!(prog?.pm || prog?.am)) * 0.9;
    case 'sleep': return d?.sleep != null && d.sleep >= 7;
    case 'wake': return !!d?.wakeAt && hhmmToMin(d.wakeAt) <= hhmmToMin(disc(s).wakeTime || '06:30') + 15;
    case 'journal': return journalAnswers(d) >= 3;
    case 'tradeJournal': return (s.trading?.trades || []).some((t) => t.date === k) || !!s.trading?.noTrade?.[k];
    case 'kdProspect': return (s.kd?.prospects || []).some((p) => (p.history || []).some((h) => h.at === k && h.type === 'status' && h.status === 'contacte'));
    case 'kdFollow': return (s.kd?.prospects || []).some((p) => (p.history || []).some((h) => h.at === k && h.type === 'relance'));
    default: return false;
  }
}

// Poids normalisés pour totaliser 100 (arrondis corrigés).
export function normWeights(weights, cats) {
  const tot = cats.reduce((a, c) => a + Math.max(0, Number(weights[c]) || 0), 0) || 1;
  const raw = cats.map((c) => (Math.max(0, Number(weights[c]) || 0) / tot) * 100);
  const out = raw.map(Math.floor); let rest = 100 - out.reduce((a, x) => a + x, 0);
  raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rest > 0) { out[i]++; rest--; } });
  return Object.fromEntries(cats.map((c, i) => [c, out[i]]));
}

export function dayTasks(s, k, prog = null) {
  const D = disc(s);
  const i = challengeIndex(s, k);
  prog = prog || (i >= 1 ? programDay(s.profile, i) : null);
  const manual = s.days[k]?.tasks || {};
  return D.tasks.filter((t) => applicable(t, prog)).map((t) => {
    const auto = t.auto ? autoDone(s, k, t, prog) : false;
    return { ...t, auto: t.auto, autoOk: auto, manual: !!manual[t.id], done: auto || !!manual[t.id] };
  });
}

// Score de discipline /100 : moyenne pondérée des catégories ayant au moins une tâche ce jour-là.
export function disciplineScore(s, k, prog = null) {
  const tasks = dayTasks(s, k, prog);
  const cats = CATS.map(([c]) => c).filter((c) => tasks.some((t) => t.cat === c));
  const W = normWeights(disc(s).weights || DEFAULT_WEIGHTS, cats);
  const parts = cats.map((c) => {
    const list = tasks.filter((t) => t.cat === c); const done = list.filter((t) => t.done);
    const pts = Math.round((W[c] * done.length) / list.length);
    const miss = list.filter((t) => !t.done).map((t) => t.label);
    return { key: c, label: CAT_LABEL[c], pts, max: W[c], why: miss.length ? 'manque : ' + miss.join(', ') : '', done: done.length, total: list.length };
  });
  const total = Math.min(100, parts.reduce((a, p) => a + p.pts, 0));
  return { total, parts, tasks, done: tasks.filter((t) => t.done).length, count: tasks.length };
}

export function newTask(label, cat) { return { id: 't_' + uid(), cat, label: String(label).trim(), auto: null, when: null, active: true, builtin: false }; }
