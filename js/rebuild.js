// Passage au challenge « 60 DAYS — REBUILD YOURSELF » (décision du 05/12/2026).
// Appliqué une seule fois, automatiquement au démarrage, sur une donnée issue du cycle de 14 jours :
// 1) le cycle de 14 jours est archivé jusqu'au 04/12/2026 (aucune journée déplacée ni supprimée) ;
// 2) nouveau cycle de 60 jours : J1 = 05/12/2026, J60 = 02/02/2027 ;
// 3) poids de départ = dernière pesée connue au plus tard le 05/12 ; objectifs et plan repas recalculés pour 60 jours.
// Une copie de sécurité complète est faite par app.js juste avant (store.backupState).
import { replaceLegacyReminders } from './notifcenter.js';
import { startNewCycle, challengeDays, NEW_CYCLE_DAYS } from './cycle.js';
import { computeTargets } from './nutrition.js';
import { generatePlan } from './meals.js';
import { BRAND } from './brand.js';
import { emptyDay } from './store.js';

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

// ——— Étape « modules 60 DAYS » (v3), appliquée une fois sur le cycle de 60 jours ———
// Programme sportif 60 jours, objectif 70 kg, alimentation halal sans avoine, première séance historique.
// Le poids de départ n'est PAS inventé : profile.startWeight reste vide tant qu'il n'est pas saisi,
// et les objectifs nutritionnels sont marqués « provisoires » jusqu'à confirmation du profil.
export const HISTORIC_RUN = { id: 'hist-2026-12-05', date: '2026-12-05', type: 'course', km: 5.71, min: 45, comment: 'Première séance historique du challenge 60 DAYS.', historic: true };
export const needsV60 = (s) => !!s?.profile && challengeDays(s) === NEW_CYCLE_DAYS && !s.v60Applied;

export function applyV60(s, { today } = {}) {
  const p = { ...s.profile, program: 'v60', goalWeight: 70 };
  if (p.startWeight === undefined) p.startWeight = null;
  if (!p.diet || p.diet === 'omnivore') p.diet = 'sans_porc';
  const dl = String(p.dislikes || '');
  if (!/avoine/i.test(dl)) p.dislikes = [dl, 'avoine', 'muesli'].filter(Boolean).join(', ');
  p.halal = true; p.riceCap = true;
  p.confirmed60 = !!(p.startWeight && p.confirmed60);
  s.profile = p;
  s.targets = { ...computeTargets(p, NEW_CYCLE_DAYS), provisional: !p.confirmed60 };
  s.plan = generatePlan(s.targets, p, NEW_CYCLE_DAYS);
  // Première séance réelle (05/12/2026) : ajoutée une seule fois, seulement pour le cycle qui commence ce jour-là.
  if (p.startDate === HISTORIC_RUN.date) {
    const d = s.days[HISTORIC_RUN.date] || (s.days[HISTORIC_RUN.date] = emptyDay());
    d.cardio = Array.isArray(d.cardio) ? d.cardio : [];
    if (!d.cardio.some((c) => c.id === HISTORIC_RUN.id)) d.cardio.push({ ...HISTORIC_RUN, rpe: null, kcal: null, t: Date.parse('2026-12-05T07:00:00') });
  }
  replaceLegacyReminders(s); // rappels en double remplacés par le centre de notifications
  s.v60Applied = today || new Date().toISOString().slice(0, 10);
  return s;
}
// Profil confirmé (poids de départ réel, taille, âge, activité) → objectifs définitifs.
export function confirmProfile(s, f) {
  const p = { ...s.profile, ...f, confirmed60: true };
  p.weight = p.startWeight;
  s.profile = p;
  s.targets = { ...computeTargets(p, NEW_CYCLE_DAYS), provisional: false };
  s.plan = generatePlan(s.targets, p, NEW_CYCLE_DAYS);
  return s;
}
