// Cycles du challenge : un cycle = une date de départ + une durée (14, 60 jours…).
// Les journées (state.days) sont indexées par date et ne sont JAMAIS déplacées ni supprimées :
// archiver un cycle copie seulement son contexte (profil, objectifs, plan, courses) dans state.cycles,
// pour pouvoir le consulter plus tard sur sa propre plage de dates.
import { addDays, diffDays, uid } from './util.js';

export const DEFAULT_DAYS = 14;      // durée des données antérieures aux cycles (v1)
export const NEW_CYCLE_DAYS = 60;    // durée d'un nouveau challenge
const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));

// Durée du cycle en cours.
export const challengeDays = (s) => (s && Number(s.challengeDays)) || DEFAULT_DAYS;

// Dernier jour (date) du cycle en cours.
export const cycleEndKey = (s) => addDays(s.profile.startDate, challengeDays(s) - 1);

// Archive le cycle en cours (sans rien effacer). endDate = dernier jour inclus dans l'archive.
export function archiveCurrentCycle(s, { endDate, label } = {}) {
  if (!s.profile?.startDate) return null;
  const start = s.profile.startDate;
  const plannedEnd = cycleEndKey(s);
  const end = endDate && endDate < plannedEnd ? endDate : plannedEnd;
  const n = challengeDays(s);
  const entry = {
    id: 'cy_' + uid(),
    label: label || `${n} jours`,
    startDate: start,
    endDate: end,
    plannedDays: n,
    lastIndex: Math.max(0, diffDays(start, end) + 1), // jours réellement couverts
    archivedAt: Date.now(),
    profile: clone(s.profile),
    targets: clone(s.targets),
    plan: clone(s.plan),
    shopping: clone(s.shopping),
    dayKeys: Object.keys(s.days).filter((k) => k >= start && k <= end).sort(),
  };
  s.cycles = s.cycles || [];
  s.cycles.push(entry);
  return entry;
}

// Démarre un nouveau cycle : archive l'actuel (jusqu'à la veille du départ), puis change date et durée.
// Le plan alimentaire et les objectifs sont recalculés par l'appelant (dépend du profil).
export function startNewCycle(s, { startDate, days, label, archiveLabel } = {}) {
  if (!startDate || !days) throw new Error('startDate et days sont obligatoires');
  let archived = null;
  if (s.profile?.startDate && s.profile.startDate < startDate) {
    archived = archiveCurrentCycle(s, { endDate: addDays(startDate, -1), label: archiveLabel });
  }
  s.profile = { ...s.profile, startDate };
  s.challengeDays = days;
  s.cycleLabel = label || `${days} jours`;
  s.shopping = {};
  return archived;
}

// Archive qui contient la date k (ou null).
export const cycleFor = (s, k) => (s.cycles || []).find((c) => k >= c.startDate && k <= c.endDate) || null;
// Contexte à utiliser pour lire la journée k : cycle en cours, ou archive si k est antérieur au départ.
export function contextFor(s, k) {
  if (!s.profile || k >= s.profile.startDate) return s;
  const c = cycleFor(s, k);
  return c ? archiveView(s, c) : s;
}
// Durée affichée (« Jour 3/14 » dans une archive arrêtée à J10).
export const displayDays = (s) => s.archived?.plannedDays || challengeDays(s);

// Contexte « comme si » pour lire une archive avec les fonctions existantes (score, stats…).
// Les journées restent celles de l'état courant (même référence, lecture seule par convention).
export function archiveView(s, entry) {
  return { ...s, profile: entry.profile, targets: entry.targets, plan: entry.plan, shopping: entry.shopping || {}, challengeDays: entry.lastIndex, archived: entry };
}
