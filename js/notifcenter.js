// Configuration du centre de rappels (sans dépendance lourde : utilisée par le stockage pour la migration).
import { PRAYERS } from './prayers.js';

export const ALL_DAYS = [true, true, true, true, true, true, true]; // lundi → dimanche
export const DAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
export const KINDS = [
  ['cardio', 'Cardio ou marche', 'Course ou marche rapide du matin, seulement les jours prévus au programme.'],
  ['water', 'Hydratation', 'Toutes les 2 heures (réglable) sur ta plage horaire.'],
  ['muscu', 'Musculation', 'Séance du soir, seulement les jours prévus au programme.'],
  ['bilan', 'Bilan quotidien', 'Journal du soir et score de discipline.'],
  ['prayers', 'Prières', 'Les cinq prières, horaires calculés chaque jour.'],
];
export const KIND_LABEL = Object.fromEntries(KINDS.map(([k, l]) => [k, l]));

export function freshNotifCenter() {
  return {
    enabled: true, tz: 'Europe/Paris',
    cardio: { on: true, time: '06:30', days: [...ALL_DAYS] },
    water: { on: true, from: '08:00', to: '20:00', every: 120, days: [...ALL_DAYS] },
    muscu: { on: true, time: '20:00', days: [...ALL_DAYS] },
    bilan: { on: true, time: '22:00', days: [...ALL_DAYS] },
    prayers: { on: true, before: 0, which: Object.fromEntries(PRAYERS.map(([id]) => [id, true])), days: [...ALL_DAYS] },
    calWater: false,
    push: { url: '', code: '', id: null, token: null, calToken: null, status: 'off', host: '', lastSync: 0, lastHash: '', error: '' },
  };
}
// Complète une configuration existante (migration) sans écraser les choix déjà faits.
export function mergeNotifCenter(nc) {
  const f = freshNotifCenter(); const o = nc && typeof nc === 'object' ? nc : {};
  const out = { ...f, ...o };
  for (const k of ['cardio', 'water', 'muscu', 'bilan', 'prayers', 'push']) out[k] = { ...f[k], ...(o[k] || {}) };
  out.prayers.which = { ...f.prayers.which, ...(o.prayers?.which || {}) };
  for (const k of ['cardio', 'water', 'muscu', 'bilan', 'prayers']) if (!Array.isArray(out[k].days) || out[k].days.length !== 7) out[k].days = [...ALL_DAYS];
  return out;
}


// Anciens rappels « app ouverte » remplacés par le centre (évite les doublons). Fait une seule fois ; réversible
// dans Réglages → Autres rappels. Ne touche à aucune donnée de suivi.
export const LEGACY_REPLACED = ['sport', 'seance_nv', 'eau', 'eau2', 'eau3', 'journal', 'discipline'];
export function replaceLegacyReminders(s) {
  s.notifCenter = mergeNotifCenter(s.notifCenter);
  if (s.notifCenter.legacyDone || s.profile?.program !== 'v60') return [];
  const off = [];
  for (const r of s.settings?.reminders || []) if (LEGACY_REPLACED.includes(r.id) && r.on) { r.on = false; off.push(r.id); }
  s.notifCenter.legacyDone = true; s.notifCenter.legacyReplaced = off;
  return off;
}
