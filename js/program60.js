// Programme sportif « 60 DAYS » : cardio le matin (3 courses + 2 marches rapides / semaine),
// musculation le soir (4 séances : haut / bas / haut / bas), 1 jour de repos complet, 1 jour de récupération active.
// Périodisation : semaines 1-3 progression, semaine 4 allégée, semaines 5-7 progression, semaine 8 allégée, J57-J60 consolidation.
// Le programme de musculation est entièrement modifiable (setProgram60) ; les séances déjà enregistrées gardent leur copie.

const X = (id, name, sets, reps, rest, cue, load = true) => ({ id, name, sets, reps, rest, cue, load });

export const DEFAULT_SESSIONS = {
  HA: { code: 'HA', title: 'Haut du corps A — Force', ex: [
    X('ha1', 'Développé couché (barre)', 4, '6-8', 150, 'Omoplates serrées, pieds ancrés, barre au bas des pectoraux.'),
    X('ha2', 'Rowing barre (ou machine)', 4, '6-8', 120, 'Buste à 45°, tire vers le nombril, sans élan.'),
    X('ha3', 'Développé militaire haltères', 3, '8-10', 90, 'Abdos serrés, ne cambre pas.'),
    X('ha4', 'Tractions (ou tirage vertical)', 3, '6-10', 120, 'Amplitude complète, coudes vers les hanches.'),
    X('ha5', 'Curl haltères', 2, '10-12', 60, 'Coudes fixes, descente contrôlée.'),
    X('ha6', 'Extension triceps à la poulie', 2, '10-12', 60, 'Coudes collés au corps.'),
  ] },
  BA: { code: 'BA', title: 'Bas du corps A — Force', ex: [
    X('ba1', 'Squat barre', 4, '6-8', 150, 'Gainage fort, descends contrôlé, pousse dans les talons.'),
    X('ba2', 'Soulevé de terre roumain', 3, '8-10', 120, 'Hanches vers l\'arrière, dos neutre, barre près des jambes.'),
    X('ba3', 'Fentes marchées haltères', 3, '10 / jambe', 90, 'Grand pas, buste droit.'),
    X('ba4', 'Leg curl', 3, '10-12', 75, 'Contrôle la descente.'),
    X('ba5', 'Mollets debout', 3, '12-15', 60, 'Pause d\'une seconde en haut.'),
    X('ba6', 'Gainage planche', 3, '45 s', 45, 'Corps aligné, fesses serrées.', false),
  ] },
  HB: { code: 'HB', title: 'Haut du corps B — Volume', ex: [
    X('hb1', 'Développé incliné haltères', 4, '8-10', 120, 'Banc à 30°, descente en 2 secondes.'),
    X('hb2', 'Tirage horizontal à la poulie', 4, '10-12', 90, 'Poitrine sortie, serre les omoplates.'),
    X('hb3', 'Élévations latérales', 3, '12-15', 60, 'Monte jusqu\'aux épaules, pas plus.'),
    X('hb4', 'Dips (ou pompes)', 3, '8-12', 90, 'Corps gainé, amplitude contrôlée.'),
    X('hb5', 'Face pull', 3, '15', 60, 'Tire vers le front, coudes hauts.'),
    X('hb6', 'Curl marteau + extension triceps (superset)', 3, '12 + 12', 60, 'Enchaîne les deux, repos après.'),
  ] },
  BB: { code: 'BB', title: 'Bas du corps B — Volume', ex: [
    X('bb1', 'Presse à cuisses', 4, '10-12', 120, 'Bas du dos collé au dossier.'),
    X('bb2', 'Hip thrust', 3, '10-12', 90, 'Pause d\'une seconde en haut, pousse avec les fessiers.'),
    X('bb3', 'Fentes bulgares', 3, '10 / jambe', 90, 'Pied arrière sur le banc, genou avant stable.'),
    X('bb4', 'Leg extension', 3, '12-15', 60, 'Contraction en haut, descente lente.'),
    X('bb5', 'Mollets assis', 3, '15', 60, 'Amplitude complète.'),
    X('bb6', 'Crunch à la poulie', 3, '12-15', 45, 'Enroule la colonne.'),
  ] },
};

// Semaine type (jour du cycle modulo 7). am = cardio du matin, pm = musculation du soir.
export const WEEK = [
  { am: 'run_easy', pm: 'HA' },
  { am: 'walk', pm: 'BA' },
  { am: 'run_int', pm: null },
  { am: null, pm: null, rest: true },        // repos complet
  { am: 'run_long', pm: 'HB' },
  { am: 'walk', pm: 'BB' },
  { am: null, pm: null, recovery: true },    // récupération active facultative (marche tranquille, mobilité)
];

export const CARDIO_KINDS = [
  ['course', 'Course à pied', 8.5],
  ['marche_rapide', 'Marche rapide', 4.5],
  ['marche', 'Marche tranquille', 3.0],
];
export const CARDIO_LABEL = Object.fromEntries(CARDIO_KINDS.map(([id, l]) => [id, l]));

// Durées (min) par semaine 1..9 — progression d'environ 10 %, semaines 4 et 8 allégées.
const EASY = [35, 38, 40, 30, 40, 42, 45, 30, 35];
const LONG = [45, 50, 55, 40, 55, 60, 65, 45, 50];
const WALK = [40, 45, 50, 40, 50, 55, 55, 40, 45];
const INTERVALS = [null, [6, 1, 2], [8, 1, 2], null, [6, 2, 2], [7, 2, 2], [5, 3, 2], null, [6, 1, 2]]; // [répétitions, min rapide, min récup]

export const weekOf = (i) => Math.min(9, Math.ceil(i / 7));
export const isDeload = (i) => [4, 8].includes(weekOf(i));
export const phaseOf = (i) => (i <= 15 ? 1 : i <= 30 ? 2 : i <= 45 ? 3 : 4);

function cardioSession(code, i) {
  const w = weekOf(i) - 1; const dl = isDeload(i);
  if (code === 'run_easy') return { code, kind: 'course', title: 'Course — endurance facile', min: EASY[w], met: 8, desc: `${EASY[w]} min en aisance respiratoire (tu peux parler). Allure libre, pas de chrono à battre.` };
  if (code === 'run_long') return { code, kind: 'course', title: 'Course — sortie longue', min: LONG[w], met: 8, desc: `${LONG[w]} min à allure facile et régulière. Ralentis si besoin : la durée compte plus que la vitesse.` };
  if (code === 'run_int') {
    const iv = INTERVALS[w];
    if (!iv || dl) return { code, kind: 'course', title: 'Course — footing facile', min: dl ? 25 : 30, met: 8, desc: `${dl ? 25 : 30} min très faciles. Semaine ${dl ? 'allégée' : 'd\'adaptation'} : pas de fractionné.` };
    const min = 10 + iv[0] * (iv[1] + iv[2]) + 5;
    return { code, kind: 'course', title: `Course — fractionné ${iv[0]} × ${iv[1]} min`, min, met: 9, desc: `10 min d'échauffement, puis ${iv[0]} × ${iv[1]} min rapide (7/10) / ${iv[2]} min marche ou trot, 5 min de retour au calme. Arrête en cas de douleur.` };
  }
  if (code === 'walk') return { code, kind: 'marche_rapide', title: 'Marche rapide', min: WALK[w], met: 4.5, desc: `${WALK[w]} min à pas soutenu (≈ 6 km/h), bras actifs. Récupération active pour les jambes.` };
  return null;
}

let CUSTOM = null; // { sessions: { HA: {...}, ... } } fourni par app.js depuis l'état (programme modifié)
export function setProgram60(cfg) { CUSTOM = cfg && cfg.sessions ? cfg : null; }
export const sessions60 = () => (CUSTOM?.sessions ? { ...DEFAULT_SESSIONS, ...CUSTOM.sessions } : DEFAULT_SESSIONS);

export function estimateDuration60(ex) { return Math.round(10 + ex.reduce((m, e) => m + (e.sets * (45 + (e.rest || 60))) / 60, 0)); }

// Séance de musculation du jour i, avec allègement automatique en semaine de récupération.
export function strengthSession(code, i) {
  const base = sessions60()[code]; if (!base) return null;
  const dl = isDeload(i);
  const ex = base.ex.map((e) => ({ ...e, sets: dl ? Math.max(2, e.sets - 1) : e.sets, note: dl ? 'Semaine allégée : une série de moins, charges à ~85 %, aucune série à l\'échec.' : weekOf(i) >= 2 ? 'Double progression : quand toutes les séries atteignent le haut de la fourchette, ajoute 2,5 kg (haut du corps) ou 5 kg (bas du corps).' : 'Semaine 1 : trouve tes charges, garde 2 répétitions en réserve.' }));
  return { code, title: base.title + (dl ? ' (allégée)' : ''), ex, duration: estimateDuration60(ex), met: 5 };
}

// Jour i du challenge 60 jours → objet compatible avec l'ancien programDay (type/title/ex/duration) + am/pm.
export function programDay60(i) {
  const slot = WEEK[(i - 1) % 7];
  const am = slot.am ? cardioSession(slot.am, i) : null;
  const pm = slot.pm ? strengthSession(slot.pm, i) : null;
  const base = { v60: true, week: weekOf(i), phase: phaseOf(i), deload: isDeload(i), am, pm, rest: !!slot.rest, recovery: !!slot.recovery };
  if (pm) return { ...base, code: pm.code, title: pm.title, type: 'muscu', met: pm.met, ex: pm.ex, duration: pm.duration };
  if (am) return { ...base, code: am.code, title: am.title, type: 'cardio', met: am.met, ex: [], duration: am.min };
  if (slot.rest) return { ...base, code: 'REPOS', title: 'Repos complet', type: 'repos', met: 1.5, ex: [], duration: 0 };
  return { ...base, code: 'RECUP', title: 'Récupération active (facultative)', type: 'recup', met: 3, ex: [], duration: 30 };
}

// ——— Cardio enregistré ———
export const paceOf = (km, min) => (km > 0 && min > 0 ? min / km : null); // min/km
export const fmtPace = (p) => { if (p == null) return '—'; const s = Math.round(p * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} /km`; };
// Estimation (non ajoutée au budget alimentaire) : course ≈ 1 kcal/kg/km, marche rapide ≈ 0,55, marche ≈ 0,45 ; sinon MET × durée.
export function cardioKcal60(kind, km, min, kg) {
  if (!kg) return null;
  const perKm = { course: 1.0, marche_rapide: 0.55, marche: 0.45 }[kind];
  if (km > 0 && perKm) return Math.round(perKm * kg * km);
  const met = CARDIO_KINDS.find((c) => c[0] === kind)?.[2];
  return met && min ? Math.round((met - 1) * kg * (min / 60)) : null;
}

// Séance du matin réalisée ? (course prévue : une course compte ; marche rapide prévue : course ou marche rapide)
export function cardioDone(d, am) {
  if (!am) return false;
  const ok = am.kind === 'course' ? ['course'] : ['course', 'marche_rapide'];
  const min = (d?.cardio || []).filter((c) => ok.includes(c.type)).reduce((a, c) => a + (Number(c.min) || 0), 0);
  return min >= am.min * 0.6;
}
export const kmOf = (d, kinds = ['course', 'marche_rapide', 'marche']) => (d?.cardio || []).filter((c) => kinds.includes(c.type)).reduce((a, c) => a + (Number(c.km) || 0), 0);

// ——— Fatigue : adapter plutôt que forcer ———
export function fatigue(d) {
  const r = [];
  if (d?.sleep != null && d.sleep < 6) r.push(`sommeil court (${d.sleep} h)`);
  if (d?.recovery != null && d.recovery <= 4) r.push(`récupération ${d.recovery}/10`);
  if (d?.soreness != null && d.soreness >= 7) r.push(`courbatures ${d.soreness}/10`);
  if (d?.energy != null && d.energy <= 3) r.push(`énergie ${d.energy}/10`);
  const level = r.length >= 2 ? 'high' : r.length === 1 ? 'mid' : 'ok';
  const advice = level === 'high'
    ? 'Fatigue élevée : remplace la course par 30 min de marche tranquille et passe la musculation en version allégée (ou repos). Récupérer fait partie du programme.'
    : level === 'mid' ? 'Fatigue modérée : garde la séance mais retire une série par exercice et cours en aisance totale.' : '';
  return { level, reasons: r, advice };
}
