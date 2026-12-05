// KD Studio : CRM de prospection, entonnoir commercial, chiffre d'affaires et revenus récurrents.
// Aucune donnée d'exemple : tout ce qui s'affiche provient des prospects saisis.
import { uid, dateKey, addDays } from './util.js';

export const STATUSES = [['nouveau', 'Nouveau'], ['contacte', 'Contacté'], ['reponse', 'Réponse reçue'], ['rdv', 'Rendez-vous'], ['devis', 'Devis envoyé'], ['gagne', 'Gagné'], ['perdu', 'Perdu']];
export const STATUS_LABEL = Object.fromEntries(STATUSES);
const RANK = { nouveau: 0, contacte: 1, reponse: 2, rdv: 3, devis: 4, gagne: 5 };
export const OFFERS = [
  { id: 'vitrine', label: 'Site vitrine', price: 900 },
  { id: 'premium', label: 'Offre supérieure', price: 1800 },
  { id: 'suivi', label: 'Accompagnement mensuel seul', price: 0, monthly: 90 },
  { id: 'autre', label: 'Autre / sur mesure', price: 0 },
];
export const MONTHLY_RANGE = [60, 120];
export const freshKD = () => ({ prospects: [], goal: 10000 });

export function newProspect(f, today = dateKey()) {
  const status = f.status || 'nouveau';
  return {
    id: 'pr_' + uid(), company: '', contact: '', phone: '', email: '', sector: '', date: today, offer: 'vitrine', amount: 900, monthly: 0,
    nextAction: '', nextDate: '', notes: '', ...f, status,
    history: [{ at: today, type: 'status', status }], wonAt: status === 'gagne' ? today : null, createdAt: Date.now(), updatedAt: Date.now(),
  };
}
// Changement de statut : historisé (sert aux statistiques et aux tâches automatiques « Prospection »).
export function setStatus(p, status, today = dateKey()) {
  if (p.status === status) return p;
  p.status = status; p.updatedAt = Date.now();
  p.history = [...(p.history || []), { at: today, type: 'status', status }];
  if (status === 'gagne' && !p.wonAt) p.wonAt = today;
  if (status !== 'gagne') p.wonAt = status === 'perdu' ? p.wonAt : null;
  return p;
}
export function addFollowUp(p, note = '', today = dateKey()) { p.history = [...(p.history || []), { at: today, type: 'relance', note }]; p.updatedAt = Date.now(); return p; }

// Étape la plus avancée atteinte (un prospect « Perdu » après un devis compte quand même comme devis envoyé).
export const reached = (p) => Math.max(0, ...(p.history || []).filter((h) => h.type === 'status' && RANK[h.status] != null).map((h) => RANK[h.status]), RANK[p.status] ?? 0);
const monthOf = (k) => String(k || '').slice(0, 7);

export function metrics(kd, today = dateKey()) {
  const P = kd?.prospects || [];
  const won = P.filter((p) => p.status === 'gagne');
  const m = monthOf(today);
  const revenueMonth = won.filter((p) => monthOf(p.wonAt) === m).reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const mrr = won.reduce((a, p) => a + (Number(p.monthly) || 0), 0);
  const pipeline = P.filter((p) => ['rdv', 'devis', 'reponse'].includes(p.status)).reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const count = (r) => P.filter((p) => reached(p) >= r).length;
  const contacted = count(1); const responses = count(2); const rdv = count(3); const quotes = count(4);
  const due = P.filter((p) => p.nextDate && p.nextDate <= addDays(today, 7) && !['gagne', 'perdu'].includes(p.status)).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  return {
    total: P.length, contacted, responses, rdv, quotes, signed: won.length, lost: P.filter((p) => p.status === 'perdu').length,
    revenueTotal: won.reduce((a, p) => a + (Number(p.amount) || 0), 0), revenueMonth, mrr, monthTotal: revenueMonth + mrr, pipeline,
    goal: kd?.goal || 10000, goalPct: Math.min(100, Math.round(((revenueMonth + mrr) / (kd?.goal || 10000)) * 100)),
    responseRate: contacted ? Math.round((responses / contacted) * 100) : 0, closeRate: quotes ? Math.round((won.length / quotes) * 100) : 0, due,
  };
}
// Chiffre d'affaires par mois (signatures du mois + revenus récurrents actifs ce mois-là).
export function revenueByMonth(kd, months = 6, today = dateKey()) {
  const out = []; const [y, mo] = today.split('-').map(Number);
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(y, mo - 1 - i, 1); const m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const won = (kd?.prospects || []).filter((p) => p.status === 'gagne' && p.wonAt);
    const oneOff = won.filter((p) => monthOf(p.wonAt) === m).reduce((a, p) => a + (Number(p.amount) || 0), 0);
    const rec = won.filter((p) => monthOf(p.wonAt) <= m).reduce((a, p) => a + (Number(p.monthly) || 0), 0);
    out.push({ m, oneOff, rec, total: oneOff + rec });
  }
  return out;
}
export const CSV_COLUMNS = [['company', 'Entreprise'], ['contact', 'Contact'], ['phone', 'Téléphone'], ['email', 'Email'], ['sector', 'Secteur'], ['date', 'Date de prospection'],
  [(p) => STATUS_LABEL[p.status], 'Statut'], ['amount', 'Montant potentiel (€)'], ['monthly', 'Mensuel (€)'], ['nextAction', 'Prochaine action'], ['nextDate', 'Date prochaine action'], ['wonAt', 'Signé le'], ['notes', 'Notes']];
