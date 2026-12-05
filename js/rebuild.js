// Passage au challenge « 60 DAYS — REBUILD YOURSELF » (décision du 05/12/2026).
// Appliqué une seule fois, automatiquement au démarrage, sur une donnée issue du cycle de 14 jours :
// 1) le cycle de 14 jours est archivé jusqu'au 04/12/2026 (aucune journée déplacée ni supprimée) ;
// 2) nouveau cycle de 60 jours : J1 = 05/12/2026, J60 = 02/02/2027 ;
// 3) poids de départ = dernière pesée connue au plus tard le 05/12 ; objectifs et plan repas recalculés pour 60 jours.
// Une copie de sécurité complète est faite par app.js juste avant (store.backupState).
import { startNewCycle, challengeDays, NEW_CYCLE_DAYS } from './cycle.js';
import { computeTargets } from './nutrition.js';
import { generatePlan } from './meals.js';
import { BRAND } from './brand.js';

export const REBUILD = { startDate: '2026-12-05', days: NEW_CYCLE_DAYS, label: BRAND.name, previousLabel: '14 DAYS — NO EXCUSES' };

export const needsRebuild = (s) => !!s?.profile && !s.rebuildApplied && challengeDays(s) !== REBUILD.days;

export function applyRebuild(s) {
  let archived = null;
  if (s.profile.startDate < REBUILD.startDate) {
    archived = startNewCycle(s, { startDate: REBUILD.startDate, days: REBUILD.days, label: REBUILD.label, archiveLabel: REBUILD.previousLabel });
  } else { // cas théorique : un cycle de 14 jours commencé après le 05/12 → on l'allonge sans rien archiver
    s.challengeDays = REBUILD.days; s.cycleLabel = REBUILD.label;
  }
  const start = s.profile.startDate;
  const lastK = Object.keys(s.days).filter((k) => k <= start && s.days[k].weight != null).sort().pop();
  if (lastK) s.profile = { ...s.profile, weight: s.days[lastK].weight };
  s.targets = computeTargets(s.profile, REBUILD.days);
  s.plan = generatePlan(s.targets, s.profile, REBUILD.days);
  s.rebuildApplied = REBUILD.startDate;
  return archived;
}
