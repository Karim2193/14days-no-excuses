// Journal de trading NQ / MNQ (comptes prop firm) : trades, statistiques, suivi des évaluations.
// Aucune donnée fictive. Les alertes protègent le capital (limites de perte) ; rien n'incite à augmenter le risque.
import { uid, dateKey, parseKey, addDays } from './util.js';

export const INSTRUMENTS = { NQ: 20, MNQ: 2 }; // $ par point
export const SESSIONS = [['asie', 'Asie'], ['londres', 'Londres'], ['ny_am', 'New York matin'], ['ny_pm', 'New York après-midi']];
export const SESSION_LABEL = Object.fromEntries(SESSIONS);
export const ACCOUNT_STATUS = [['eval', 'Évaluation en cours'], ['funded', 'Compte financé'], ['passed', 'Évaluation réussie'], ['failed', 'Évaluation échouée'], ['paused', 'En pause']];
export const ACCOUNT_LABEL = Object.fromEntries(ACCOUNT_STATUS);
export const freshTrading = () => ({ trades: [], accounts: [], noTrade: {}, maxRiskPct: 1 });

export const num = (v) => { if (v === '' || v == null) return null; const x = parseFloat(String(v).replace(',', '.')); return isNaN(x) ? null : x; };

// Risque théorique en $ = distance au stop (points) × valeur du point × contrats.
export function riskOf(t) {
  const e = num(t.entry), sl = num(t.sl), n = num(t.contracts) || 1; const pv = INSTRUMENTS[t.instrument] || 2;
  if (e == null || sl == null) return num(t.risk);
  return Math.round(Math.abs(e - sl) * pv * n * 100) / 100;
}
export function plannedRR(t) { const e = num(t.entry), sl = num(t.sl), tp = num(t.tp); if (e == null || sl == null || tp == null || e === sl) return null; return Math.round((Math.abs(tp - e) / Math.abs(e - sl)) * 100) / 100; }
export function rMultiple(t) { const r = riskOf(t); const res = num(t.result); return r && res != null ? Math.round((res / r) * 100) / 100 : null; }
export function newTrade(f) { return { id: 'tr_' + uid(), date: dateKey(), session: 'ny_am', instrument: 'MNQ', direction: 'long', contracts: 1, followedPlan: true, shots: [], createdAt: Date.now(), ...f }; }
export function newAccount(f) { return { id: 'ac_' + uid(), firm: '', name: '', size: 50000, target: 3000, maxLoss: 2000, dailyLoss: 1000, status: 'eval', startDate: dateKey(), trailing: true, ...f }; }

const sorted = (trades) => [...trades].sort((a, b) => (a.date + (a.time || '') + a.createdAt).localeCompare(b.date + (b.time || '') + b.createdAt));
export function stats(trades) {
  const T = sorted(trades).filter((t) => num(t.result) != null);
  const wins = T.filter((t) => num(t.result) > 0); const losses = T.filter((t) => num(t.result) < 0);
  const gw = wins.reduce((a, t) => a + num(t.result), 0); const gl = losses.reduce((a, t) => a + num(t.result), 0);
  let eq = 0, peak = 0, maxDD = 0; const curve = [];
  for (const t of T) { eq += num(t.result); peak = Math.max(peak, eq); maxDD = Math.max(maxDD, peak - eq); curve.push({ date: t.date, eq: Math.round(eq * 100) / 100 }); }
  const rs = T.map(rMultiple).filter((x) => x != null);
  return {
    n: T.length, wins: wins.length, losses: losses.length, be: T.length - wins.length - losses.length,
    winRate: wins.length + losses.length ? Math.round((wins.length / (wins.length + losses.length)) * 100) : null,
    profitFactor: gl < 0 ? Math.round((gw / -gl) * 100) / 100 : null, avgWin: wins.length ? Math.round(gw / wins.length) : null, avgLoss: losses.length ? Math.round(gl / losses.length) : null,
    total: Math.round((gw + gl) * 100) / 100, maxDrawdown: Math.round(maxDD * 100) / 100, curve, avgR: rs.length ? Math.round((rs.reduce((a, x) => a + x, 0) / rs.length) * 100) / 100 : null,
    planRate: T.length ? Math.round((T.filter((t) => t.followedPlan !== false).length / T.length) * 100) : null,
  };
}
export function byDay(trades) { const m = {}; for (const t of trades) if (num(t.result) != null) m[t.date] = Math.round(((m[t.date] || 0) + num(t.result)) * 100) / 100; return m; }
// Semaine commençant le lundi.
export const weekStart = (k) => { const d = parseKey(k).getDay(); return addDays(k, -((d + 6) % 7)); };
export function byWeek(trades) { const m = {}; for (const t of trades) if (num(t.result) != null) { const w = weekStart(t.date); m[w] = Math.round(((m[w] || 0) + num(t.result)) * 100) / 100; } return m; }

// Évaluation prop firm : progression vers l'objectif et marge restante avant les limites de perte.
export function accountProgress(acc, trades, today = dateKey()) {
  const T = sorted(trades.filter((t) => t.accountId === acc.id && num(t.result) != null));
  let eq = 0, peak = 0;
  for (const t of T) { eq += num(t.result); peak = Math.max(peak, eq); }
  const ddUsed = acc.trailing ? peak - eq : Math.max(0, -eq);
  const dayPnl = T.filter((t) => t.date === today).reduce((a, t) => a + num(t.result), 0);
  const alerts = [];
  if (acc.maxLoss && ddUsed >= acc.maxLoss) alerts.push('Limite de perte maximale atteinte : le compte est perdu selon les règles. Stop.');
  else if (acc.maxLoss && ddUsed >= acc.maxLoss * 0.75) alerts.push('Plus de 75 % de la perte maximale utilisée : réduis la taille ou fais une pause.');
  if (acc.dailyLoss && -dayPnl >= acc.dailyLoss) alerts.push('Limite de perte journalière atteinte : plus aucun trade aujourd\'hui.');
  else if (acc.dailyLoss && -dayPnl >= acc.dailyLoss * 0.5) alerts.push('La moitié de la perte journalière autorisée est utilisée : arrête-toi là pour aujourd\'hui.');
  return {
    pnl: Math.round(eq * 100) / 100, peak, toTarget: acc.target ? Math.max(0, Math.round((acc.target - eq) * 100) / 100) : null,
    targetPct: acc.target ? Math.max(0, Math.min(100, Math.round((eq / acc.target) * 100))) : null,
    ddUsed: Math.round(ddUsed * 100) / 100, ddLeft: acc.maxLoss ? Math.round((acc.maxLoss - ddUsed) * 100) / 100 : null, dayPnl: Math.round(dayPnl * 100) / 100, trades: T.length, alerts,
  };
}
export const RISK_NOTE = 'Le risque par trade se fixe à l\'avance et ne s\'augmente jamais pour rattraper une perte ou atteindre un objectif plus vite.';
export const CSV_COLUMNS = [['date', 'Date'], ['time', 'Heure'], [(t) => SESSION_LABEL[t.session] || t.session, 'Session'], ['instrument', 'Instrument'], ['accountId', 'Compte'], ['setup', 'Configuration'],
  ['direction', 'Direction'], ['contracts', 'Contrats'], ['entry', 'Entrée'], ['sl', 'Stop loss'], ['tp', 'Take profit'], [(t) => riskOf(t), 'Risque ($)'], ['result', 'Résultat ($)'], [(t) => rMultiple(t), 'R'],
  [(t) => (t.followedPlan === false ? 'non' : 'oui'), 'Plan respecté'], ['emotions', 'Émotions'], ['mistakes', 'Erreurs'], ['lessons', 'Leçons']];
