// Tests unitaires sans dépendance : node tests/unit.mjs
import { computeTargets, bmrMifflin, goalAnalysis } from '../js/nutrition.js';
import { generatePlan, mealTotals, MEALS, shoppingList, replaceInMeal } from '../js/meals.js';
import { programDay, isTrainingType, cardioKcal } from '../js/training.js';
import { dayScore } from '../js/score.js';
import { freshState, emptyDay } from '../js/store.js';
import { localReply, excuseReply, patterns, reminderShouldFire, expectedWater } from '../js/coach.js';
import { addWater, removeWater, sleepFromTimes, distanceKm, checklist, dayStatus, eveningReport, reportToText } from '../js/tracking.js';
import { migrate, SCHEMA } from '../js/store.js';
import { challengeDays, archiveCurrentCycle, startNewCycle, archiveView } from '../js/cycle.js';
import { stats, challengeIndex } from '../js/score.js';
import { weekCount, weekRange } from '../js/meals.js';
import { needsRebuild, applyRebuild, REBUILD } from '../js/rebuild.js';
import { milestones, nextMilestone, milestoneAt } from '../js/milestones.js';
import { contextFor, displayDays } from '../js/cycle.js';
import { analyze } from '../js/coach.js';
import { BRAND } from '../js/brand.js';
import { programDay60, weekOf, isDeload, paceOf, fmtPace, cardioKcal60, fatigue, setProgram60 } from '../js/program60.js';
import { disciplineScore, normWeights, freshDiscipline, newTask, journalAnswers } from '../js/discipline.js';
import { dayTimes, freshPrayerSettings, rangeStats, prayerStreak, nextPrayer } from '../js/prayers.js';
import { newProspect, setStatus, addFollowUp, metrics as kdMetrics, revenueByMonth } from '../js/crm.js';
import { stats as trStats, riskOf, rMultiple, accountProgress, newTrade, newAccount, byWeek } from '../js/trading.js';
import { evaluate as ideaEval, compare as ideaCompare, newIdea } from '../js/ideas.js';
import { buildWeekList, listTotal, setQty, SHOP_CATS } from '../js/shop.js';
import { computeReview, dueReviews, REVIEW_DAYS } from '../js/reviews.js';
import { needsV60, applyV60, confirmProfile, HISTORIC_RUN } from '../js/rebuild.js';
import { toCSV } from '../js/csv.js';

let pass = 0, fail = 0;
const t = (name, cond, info = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'PASS' : 'FAIL'} · ${name}${info ? ' · ' + info : ''}`); };

const P = { age: 23, height: 174, weight: 77, goalWeight: 74, sex: 'M', activity: 'modere', sessions: 4, level: 'intermediaire', diet: 'omnivore', allergies: [], dislikes: '', startDate: '2026-11-25', stepsGoal: 10000, trainTime: '18:30' };
t('BMR homme Mifflin-St Jeor (77 kg, 174 cm, 23 ans = 1747,5)', Math.abs(bmrMifflin(P) - 1747.5) < 0.01);
t('BMR femme Mifflin-St Jeor', Math.abs(bmrMifflin({ ...P, sex: 'F' }) - 1581.5) < 0.01);
const T = computeTargets(P);
t('TDEE = BMR × 1,55 = 2709', T.tdee === 2709);
t('Déficit modéré (≤ 25 % et ≤ 750 kcal)', T.deficit <= 750 && T.deficit / T.tdee <= 0.25, T.deficit + ' kcal');
t('Jamais sous le métabolisme de base', T.kcal >= T.bmr);
t('Macros = calories (±15)', Math.abs(T.protein * 4 + T.carbs * 4 + T.fat * 9 - T.kcal) <= 15);
const small = computeTargets({ ...P, sex: 'F', weight: 52, height: 158, age: 45, activity: 'sedentaire' });
t('Plancher de sécurité femme (≥ 1300 kcal)', small.kcal >= 1300, small.kcal + ' kcal');
t('Eau 35 ml/kg (77 kg → 2,7 L)', T.water === 2700);
const g = goalAnalysis(P, T);
t('Analyse honnête de l\'objectif -3 kg', g.fat < 3 && g.verdict.length > 10, `graisse ≈ ${g.fat} kg`);

const plan = generatePlan(T, P);
let worst = 0;
for (let d = 1; d <= 14; d++) { const k = MEALS.reduce((a, m) => a + mealTotals(plan[d][m.key].items).kcal, 0); worst = Math.max(worst, Math.abs(k - T.kcal) / T.kcal); }
t('Plan : chaque jour à ±10 % des calories', worst <= 0.1, `écart max ${(worst * 100).toFixed(1)} %`);
for (const diet of ['vegetarien', 'vegan', 'pescetarien', 'sans_porc']) {
  const pl = generatePlan(T, { ...P, diet });
  const ids = Object.values(pl).flatMap((d) => Object.values(d).flatMap((m) => m.items.map((i) => i.id)));
  const bad = { vegetarien: ['poulet', 'dinde', 'boeuf5', 'thon', 'saumon', 'crevettes', 'cabillaud', 'porc_filet', 'rumsteck'], vegan: ['oeuf', 'skyr', 'whey', 'poulet', 'thon'], pescetarien: ['poulet', 'dinde', 'boeuf5', 'porc_filet'], sans_porc: ['porc_filet', 'jambon'] }[diet];
  t(`Plan ${diet} respecté`, !ids.some((i) => bad.includes(i)));
}
const m0 = plan[1].l; const rep = replaceInMeal(m0, 'P', 'dinde', T, P);
const a = mealTotals(m0.items), b = mealTotals(rep.items);
t('Remplacement : protéines du repas conservées (±10 %)', Math.abs(a.p - b.p) / a.p < 0.1, `${a.p.toFixed(0)} → ${b.p.toFixed(0)} g`);
t('Liste de courses semaine 1', shoppingList(plan, 1, 7).rows.length > 15);

const types = Array.from({ length: 14 }, (_, i) => programDay(P, i + 1).type);
t('Programme : 8 séances sur 14 jours pour 4/sem.', types.filter(isTrainingType).length === 8, types.join(','));
t('Programme : récupération chaque semaine', types.filter((x) => x === 'repos' || x === 'recup').length >= 4);
t('Cardio : estimation positive', cardioKcal('tapis', 1, 30, 77) > 100);

const s = freshState(); s.challengeDays = 14; s.profile = P; s.targets = T; s.plan = plan; // cycle de 14 jours (comportement historique)
const key = '2026-11-28'; // J4 = récupération pour 4 séances/sem.
s.days[key] = emptyDay();
const rest = dayScore(s, key);
t('Jour de récupération non pénalisé (25/25)', rest.parts.find((p) => p.key === 'training').pts === 25, programDay(P, 4).type);
s.days[key] = { ...emptyDay(), foods: [{ kcal: T.kcal, p: T.protein, c: 0, f: 0 }], water: 3500, steps: 12000, sleep: 8, weight: 76.5, energy: 7, motivation: 7, noDeviation: true };
t('Journée parfaite = 100/100', dayScore(s, key).total === 100);
t('Coach : jamais de restriction dangereuse', !/jeûne de|ne mange pas|saute le repas/i.test(localReply(s, 'je veux perdre 3kg vite')));
t('Coach : maladie → repos sans pénalité', excuseReply('malade', s).action === 'convert');
// ——— Suivi quotidien ———
t('Sommeil 23:30 → 07:00 = 7,5 h', sleepFromTimes('23:30', '07:00') === 7.5);
t('Sommeil 00:15 → 06:45 = 6,5 h', sleepFromTimes('00:15', '06:45') === 6.5);
const wd = emptyDay(); addWater(wd, 250, '08:00'); addWater(wd, 500, '10:00'); removeWater(wd, 0);
t('Eau : historique et total cohérents', wd.water === 500 && wd.waterLog.length === 1 && wd.waterLog[0].t === '10:00');
t('Distance estimée depuis les pas', distanceKm(s, { steps: 10000 }).km === 7.2 && distanceKm(s, { distance: 5 }).km === 5);
t('Contrôle : 8 objectifs, journée parfaite = 7 cochés sur 8 sans pas', (() => { const c = checklist(s, key); return c.length === 8 && c.filter((x) => x.done).length === 8; })(), JSON.stringify(checklist(s, key).map((c) => c.done)));
t('Statut d\'une journée complète', dayStatus(s, key, '2026-11-29').status === 'complete', dayStatus(s, key, '2026-11-29').status);
const R = eveningReport(s, key);
t('Bilan du soir : score, sections et priorité', R.score === 100 && R.i === 4 && R.good.length >= 4 && typeof R.priority === 'string' && reportToText(R).startsWith('BILAN DU JOUR 4/14'));
const s2 = freshState(); s2.challengeDays = 14; s2.profile = P; s2.targets = T; s2.plan = plan;
for (const [k, kc] of [['2026-11-25', 1200], ['2026-11-26', 1250], ['2026-11-27', 1150]]) s2.days[k] = { ...emptyDay(), foods: [{ kcal: kc, p: 60, c: 100, f: 30 }], sleep: 5.5, water: 1000 };
const pk = patterns(s2, new Date(2026, 10, 28, 12)).map((x) => x.key);
t('Coach : repère sous-alimentation, protéines basses, sommeil court, eau', ['under', 'prot', 'sleep', 'water'].every((x) => pk.includes(x)), pk.join(','));
t('Rythme d\'eau attendu à 14 h 30 ≈ 50 %', Math.abs(expectedWater(2700, new Date(2026, 10, 28, 14, 30)) - 1350) < 10);
const old = freshState(); old.profile = P; old.targets = T; old.plan = plan; old.days['2026-11-25'] = { foods: [], energy: 4, motivation: 3, water: 1500 };
const mig = migrate(JSON.parse(JSON.stringify(old)));
t('Migration v1.1 : échelles /5 → /10, eau → historique, rien de perdu', mig.days['2026-11-25'].energy === 8 && mig.days['2026-11-25'].motivation === 6 && mig.days['2026-11-25'].water === 1500 && mig.days['2026-11-25'].waterLog[0].ml === 1500);
const mig2 = migrate(JSON.parse(JSON.stringify(mig)));
t('Migration idempotente (pas de double conversion)', mig2.days['2026-11-25'].energy === 8);
// ——— Étape 0 (60 DAYS) : cycles, durée variable, migration v2 ———
{
  const v1 = JSON.parse(JSON.stringify(old)); delete v1.challengeDays; delete v1.cycles; v1.schema = 1;
  const m = migrate(v1);
  t('Migration v2 : ancienne donnée = cycle de 14 jours, archives vides', m.challengeDays === 14 && Array.isArray(m.cycles) && m.cycles.length === 0 && m.schema === SCHEMA);
  t('Migration v2 : aucune journée perdue', Object.keys(m.days).length === Object.keys(old.days).length);
  t('Nouveau profil : 60 jours par défaut, sans bascule à refaire', challengeDays(freshState()) === 60 && !needsRebuild({ ...freshState(), profile: P }));
  // Cycle de 14 jours démarré le 25/11, nouveau cycle de 60 jours le 05/12.
  const c = migrate(JSON.parse(JSON.stringify(s)));
  for (const k of ['2026-11-25', '2026-11-30', '2026-12-04', '2026-12-05']) c.days[k] = { ...emptyDay(), weight: 76 };
  const nDaysBefore = Object.keys(c.days).length;
  const arch = startNewCycle(c, { startDate: '2026-12-05', days: 60, label: '60 jours', archiveLabel: '14 DAYS — NO EXCUSES' });
  t('Nouveau cycle : l\'ancien est archivé jusqu\'à la veille (25/11 → 04/12, 10 jours)', arch && arch.startDate === '2026-11-25' && arch.endDate === '2026-12-04' && arch.lastIndex === 10 && arch.plannedDays === 14);
  t('Nouveau cycle : archive avec profil, objectifs et plan', arch.profile.startDate === '2026-11-25' && arch.targets.kcal === T.kcal && Object.keys(arch.plan).length === 14);
  t('Nouveau cycle : aucune journée supprimée', Object.keys(c.days).length === nDaysBefore && arch.dayKeys.includes('2026-12-04') && !arch.dayKeys.includes('2026-12-05'));
  t('Nouveau cycle : 60 jours, J1 = 05/12, J60 = 02/02/2027', challengeDays(c) === 60 && challengeIndex(c, '2026-12-05') === 1 && challengeIndex(c, '2027-02-02') === 60);
  const av = archiveView(c, arch);
  t('Archive consultable : J1 = 25/11, stats sur 10 jours', challengeIndex(av, '2026-11-25') === 1 && stats(av, '2027-01-01').rows.length === 10);
  t('Cycle en cours : stats limitées au nouveau cycle', stats(c, '2026-12-06').rows.length === 2 && stats(c, '2026-12-06').rows[0].k === '2026-12-05');
  const st60 = stats(c, '2027-03-01');
  t('Stats 60 jours : 60 lignes, séances prévues sur 60 jours', st60.rows.length === 60 && st60.sessionsPlanned > 30, st60.sessionsPlanned + ' séances');
  const plan60 = generatePlan(T, P, 60);
  let w60 = 0; for (let d = 1; d <= 60; d++) { const k = MEALS.reduce((a, mm) => a + mealTotals(plan60[d][mm.key].items).kcal, 0); w60 = Math.max(w60, Math.abs(k - T.kcal) / T.kcal); }
  t('Plan 60 jours : 60 jours, chacun à ±10 % des calories', Object.keys(plan60).length === 60 && w60 <= 0.1, `écart max ${(w60 * 100).toFixed(1)} %`);
  t('Semaines : 60 jours = 9 semaines, la 9e = J57-J60', weekCount(60) === 9 && weekRange(9, 60).join('-') === '57-60' && weekRange(2, 14).join('-') === '8-14');
  t('Courses semaine 9 (4 jours) non vide', shoppingList(plan60, 57, 60).rows.length > 10);
  const T60 = computeTargets(P, 60);
  t('Objectifs : perte de graisse estimée sur 60 jours ≈ 60/14 × 14 jours', T60.days === 60 && Math.abs(T60.fatLoss - T60.fatLoss14 * 60 / 14) < 0.15 && T60.kcal === T.kcal, `${T60.fatLoss} kg`);
  t('Analyse d\'objectif sur 60 jours', goalAnalysis(P, T60).days === 60);
  const c14 = { ...c, challengeDays: 14 };
  t('Bilan du soir : « BILAN DU JOUR 4/60 » dans un cycle de 60 jours', reportToText(eveningReport({ ...c, days: { ...c.days, '2026-12-08': s.days[key] } }, '2026-12-08')).startsWith('BILAN DU JOUR 4/60') && challengeDays(c14) === 14);
}
// ——— Étape 1 : 60 DAYS — REBUILD YOURSELF ———
{
  t('Identité : 60 DAYS — REBUILD YOURSELF', BRAND.name === '60 DAYS — REBUILD YOURSELF' && BRAND.exportId === '14DAYS-NO-EXCUSES');
  // Donnée réelle simulée : cycle de 14 jours commencé le 26/11 (v1), pesées les 26/11, 01/12 et 04/12.
  const v1 = migrate({ ...JSON.parse(JSON.stringify(old)), schema: 1, challengeDays: undefined, cycles: undefined, rebuildApplied: undefined });
  v1.profile = { ...P, startDate: '2026-11-26' }; v1.targets = computeTargets(v1.profile, 14); v1.plan = generatePlan(v1.targets, v1.profile, 14);
  for (const [k, w] of [['2026-11-26', 77], ['2026-12-01', 76.1], ['2026-12-04', 75.6]]) v1.days[k] = { ...emptyDay(), weight: w, foods: [{ kcal: 2100, p: 150, c: 230, f: 60 }] };
  const before = JSON.stringify(v1.days);
  t('Bascule 60 jours nécessaire pour une donnée du cycle de 14 jours', needsRebuild(v1) && v1.challengeDays === 14);
  const arch = applyRebuild(v1);
  t('Bascule : J1 = 05/12/2026, J60 = 02/02/2027', v1.profile.startDate === '2026-12-05' && challengeDays(v1) === 60 && challengeIndex(v1, '2027-02-02') === 60);
  t('Bascule : 14 premiers jours archivés (26/11 → 04/12, 9 jours sur 14)', arch.label === '14 DAYS — NO EXCUSES' && arch.startDate === '2026-11-26' && arch.endDate === '2026-12-04' && arch.lastIndex === 9 && arch.plannedDays === 14 && arch.profile.weight === 77);
  t('Bascule : aucune journée modifiée ni supprimée', JSON.stringify(v1.days) === before);
  t('Bascule : poids de départ = dernière pesée (75,6 kg), objectif conservé', v1.profile.weight === 75.6 && v1.profile.goalWeight === P.goalWeight);
  t('Bascule : objectifs et plan recalculés pour 60 jours', v1.targets.days === 60 && Object.keys(v1.plan).length === 60 && v1.targets.kcal === computeTargets(v1.profile, 60).kcal);
  t('Bascule : appliquée une seule fois', !needsRebuild(v1) && v1.rebuildApplied === REBUILD.startDate && v1.cycles.length === 1);
  const again = migrate(JSON.parse(JSON.stringify(v1)));
  t('Bascule : persistante après rechargement', !needsRebuild(again) && again.challengeDays === 60);
  // Jour archivé : lu dans le contexte de son cycle
  const cs = contextFor(v1, '2026-11-28');
  t('Jour archivé : « Jour 3/14 » avec le profil du cycle archivé', cs.archived && challengeIndex(cs, '2026-11-28') === 3 && displayDays(cs) === 14 && cs.profile.weight === 77);
  t('Jour du cycle en cours : contexte courant', contextFor(v1, '2026-12-06') === v1);
  v1.days['2026-11-28'] = { ...emptyDay(), weight: 76.8 };
  t('Bilan du soir d\'un jour archivé : « BILAN DU JOUR 3/14 »', reportToText(eveningReport(cs, '2026-11-28')).startsWith('BILAN DU JOUR 3/14'));
  // Jalons
  const m0 = milestones(v1, '2026-12-10');
  t('Jalons : J15, J30, J45, J60 aux bonnes dates', m0.map((m) => `${m.day}:${m.key}`).join(',') === '15:2026-12-19,30:2027-01-03,45:2027-01-18,60:2027-02-02', m0.map((m) => m.key).join(','));
  t('Jalons : statuts au J6 (prochain = J15)', m0.map((m) => m.status).join(',') === 'next,future,future,future' && m0[0].daysLeft === 9);
  t('Jalons : phases de 15 jours', m0.map((m) => `${m.from}-${m.to}`).join(',') === '1-15,16-30,31-45,46-60');
  for (const [k, w] of [['2026-12-05', 75.5], ['2026-12-12', 75.0], ['2026-12-19', 74.6], ['2026-12-25', 74.3]]) v1.days[k] = { ...emptyDay(), weight: w };
  const m1 = milestones(v1, '2026-12-25');
  t('Jalons au J21 : J15 atteint, J30 prochain', m1[0].status === 'done' && m1[1].status === 'next' && nextMilestone(v1, '2026-12-25').day === 30);
  t('Bilan de phase J15 : poids 75,5 → 74,6 (−0,9 kg), 15 jours', m1[0].summary.weight.diff === -0.9 && m1[0].summary.days === 15, JSON.stringify(m1[0].summary.weight));
  t('Bilan de phase J30 : part de la dernière pesée de la phase 1', m1[1].summary.weight.start === 74.6 && m1[1].summary.weight.diff === -0.3);
  t('Jalon du jour détecté (J30)', milestoneAt(v1, 30)?.name === 'Mi-parcours' && milestoneAt(v1, 29) === null);
  t('Archive de 14 jours : aucun jalon', milestones(contextFor(v1, '2026-11-28'), '2027-01-01').length === 0);
  const a15 = analyze(v1, new Date(2026, 11, 19, 7, 0));
  t('Coach : message de jalon le J15', /Jalon J15 : Fondations/.test(a15.main.text), a15.main.text);
  const a13 = analyze(v1, new Date(2026, 11, 17, 7, 0));
  t('Coach : annonce du jalon 2 jours avant', a13.insights.some((x) => /Jalon J15 \(Fondations\) dans 2 jours/.test(x.text)));
}

// ——— 60 DAYS : modules ———
{
  const P0 = { age: 23, sex: 'M', height: 174, weight: 77, goalWeight: 74, startDate: '2026-12-05', activity: 'modere', diet: 'omnivore', allergies: [], dislikes: '', sessions: 4, level: 'debutant' };
  const base = () => { const s = freshState(); s.profile = { ...P0 }; s.challengeDays = 60; s.targets = computeTargets(P0, 60); s.days = {}; return s; };
  // Programme
  const wk = Array.from({ length: 7 }, (_, x) => programDay60(x + 1));
  t('Programme : 4 muscu (haut/bas/haut/bas), 3 courses + 2 marches rapides, 1 repos complet / semaine', wk.filter((d) => d.pm).map((d) => d.pm.code).join() === 'HA,BA,HB,BB' && wk.filter((d) => d.am?.kind === 'course').length === 3 && wk.filter((d) => d.am?.kind === 'marche_rapide').length === 2 && wk.filter((d) => d.rest).length === 1);
  t('Programme : repos complet sans séance, jamais 2 jours de suite le même groupe', wk.every((d) => !d.rest || (!d.am && !d.pm)) && wk.every((d, i) => !(d.pm && wk[i + 1]?.pm && d.pm.code[0] === wk[i + 1].pm.code[0])));
  t('Programme : semaines 4 et 8 allégées (une série de moins)', isDeload(22) && isDeload(50) && !isDeload(15) && programDay60(22).ex[0].sets === programDay60(1).ex[0].sets - 1 && weekOf(60) === 9);
  t('Programme : cardio progressif (≈ +10 % / semaine)', programDay60(8).am.min > programDay60(1).am.min && programDay60(8).am.min <= Math.ceil(programDay60(1).am.min * 1.15));
  setProgram60({ sessions: { HA: { code: 'HA', title: 'Haut perso', ex: [{ id: 'x', name: 'Pompes', sets: 3, reps: '12', rest: 60, load: false }] } } });
  t('Programme modifiable (séance personnalisée appliquée)', programDay60(1).title === 'Haut perso' && programDay60(1).ex[0].name === 'Pompes'); setProgram60(null);
  t('Allure : 5,71 km en 45 min = 7:53 /km', fmtPace(paceOf(5.71, 45)) === '7:53 /km', fmtPace(paceOf(5.71, 45)));
  t('Kcal cardio : non calculées sans poids réel', cardioKcal60('course', 5.71, 45, null) === null && cardioKcal60('course', 5, 30, 80) === 400);
  t('Fatigue : 2 signaux → adaptation conseillée', fatigue({ sleep: 5, soreness: 8 }).level === 'high' && fatigue({}).level === 'ok');
  // Mise à niveau 60 DAYS
  const s = base(); delete s.profile.program; s.v60Applied = undefined;
  t('V60 nécessaire pour un profil 60 jours existant', needsV60(s));
  applyV60(s, { today: '2026-12-05' });
  t('V60 : poids de départ NON inventé, objectifs provisoires, objectif 70 kg', s.profile.startWeight === null && s.targets.provisional === true && s.profile.goalWeight === 70);
  t('V60 : halal (sans porc), sans avoine/muesli, riz ≤ 75 g cru', (() => { const ids = Object.values(s.plan).flatMap((d) => Object.values(d).flatMap((m) => m.items.map((i) => [i.id, i.g]))); return !ids.some(([id]) => ['porc_filet', 'avoine', 'muesli'].includes(id)) && ids.filter(([id]) => id === 'riz').every(([, g]) => g <= 75); })());
  t('V60 : 3 repas + 1 collation par jour, 60 jours', Object.keys(s.plan).length === 60 && Object.keys(s.plan[1]).sort().join() === 'b,d,l,s');
  applyV60(s, { today: '2026-12-05' });
  t('V60 : première course historique ajoutée une seule fois', s.days['2026-12-05'].cardio.filter((c) => c.id === HISTORIC_RUN.id).length === 1 && !needsV60(s));
  const sNew = base(); sNew.profile.startDate = '2026-12-10'; applyV60(sNew);
  t('V60 : pas de course historique pour un autre cycle', !sNew.days['2026-12-05']);
  confirmProfile(s, { startWeight: 78.4, height: 174, age: 23, activity: 'modere' });
  t('Profil confirmé : objectifs recalculés, déficit modéré (≥ BMR, ≤ 750)', s.targets.provisional === false && s.profile.weight === 78.4 && s.targets.kcal >= s.targets.bmr && s.targets.deficit <= 750);
  // Migration v3
  const old = JSON.parse(JSON.stringify(base())); old.schema = 2; for (const f of ['discipline', 'prayerSettings', 'kd', 'trading', 'ideas', 'reviews', 'shopLists']) delete old[f]; old.days['2026-12-01'] = { foods: [], weight: 77 };
  const m3 = migrate(old);
  t('Migration v3 : nouveaux modules ajoutés, aucune journée perdue', m3.schema === SCHEMA && SCHEMA === 3 && m3.discipline.tasks.length >= 21 && m3.prayerSettings.city === 'Dijon' && Array.isArray(m3.kd.prospects) && m3.days['2026-12-01'].weight === 77 && typeof m3.days['2026-12-01'].prayers === 'object');
  const mTwice = migrate(JSON.parse(JSON.stringify(m3)));
  t('Migration v3 idempotente (tâches non dupliquées)', mTwice.discipline.tasks.length === m3.discipline.tasks.length);
  // Discipline
  t('Pondération normalisée à 100', Object.values(normWeights({ a: 1, b: 1, c: 1 }, ['a', 'b', 'c'])).reduce((x, y) => x + y, 0) === 100);
  const sd = base(); applyV60(sd); sd.discipline = freshDiscipline();
  const k = '2026-12-05';
  const d0 = disciplineScore(sd, k);
  sd.days[k].tasks = { tr_formation: true, tr_analyse: true, tr_backtest: true, tr_plan: true }; sd.trading = { trades: [], noTrade: { [k]: true } };
  const d1 = disciplineScore(sd, k);
  t('Score : catégorie trading complète = 20 pts', d1.parts.find((p) => p.key === 'trading').pts === 20 && d1.total > d0.total);
  t('Score : cardio validé automatiquement par la 1re course', d0.tasks.find((x) => x.id === 'cardio').autoOk === true);
  sd.days[k].prayers = { fajr: 'ontime', dhuhr: 'ontime', asr: 'ontime', maghrib: 'ontime', isha: 'ontime' };
  t('Score : prières sans aucun effet', disciplineScore(sd, k).total === d1.total);
  sd.discipline.weights.trading = 0;
  t('Score : pondération configurable (trading à 0)', disciplineScore(sd, k).parts.find((p) => p.key === 'trading').max === 0);
  t('Score : muscu non exigée un jour sans séance du soir', !disciplineScore(sd, '2026-12-07').tasks.some((x) => x.id === 'muscu'));
  t('Score : tâche personnalisée ajoutée', (sd.discipline.tasks.push(newTask('Lire', 'business')), disciplineScore(sd, k).tasks.some((x) => x.label === 'Lire')));
  t('Journal : comptage des réponses', journalAnswers({ journal: { accomplished: 'a', learned: ' ', priority: 'b' } }) === 2);
  // Prières
  const pc = freshPrayerSettings(); const dj = dayTimes('2026-12-05', pc).rows.map((r) => r.time);
  t('Prières Dijon 05/12 (UOIF) : horaires plausibles et ordonnés', dj.join() === [...dj].sort().join() && dj[0] > '06:00' && dj[0] < '07:30' && dj[1] > '12:15' && dj[1] < '12:45' && dj[3] > '16:40' && dj[3] < '17:00', dj.join(' '));
  const jun = dayTimes('2026-06-21', pc).rows.map((r) => r.time);
  t('Prières : heure d\'été cohérente', jun[3] > '21:30' && jun[3] < '21:55' && jun[1] > '13:30' && jun[1] < '13:55', jun.join(' '));
  t('Prières : décalage manuel (+5 min) appliqué', dayTimes('2026-12-05', { ...pc, offsets: { dhuhr: 5 } }).rows[1].time !== dj[1]);
  t('Prières : horaire saisi à la main prioritaire', dayTimes('2026-12-05', { ...pc, overrides: { '2026-12-05': { fajr: '06:30' } } }).rows[0].time === '06:30');
  t('Prières : changement de ville → horaires différents (voyage)', dayTimes('2026-12-05', { ...pc, lat: 41.0082, lon: 28.9784, tz: 'Europe/Istanbul' }).rows[1].time !== dj[1]);
  t('Prières : prochaine prière trouvée', !!nextPrayer(pc, new Date('2026-12-05T10:00:00Z')));
  const sp = { days: { '2026-12-04': { prayers: { fajr: 'ontime', dhuhr: 'ontime', asr: 'late', maghrib: 'ontime', isha: 'ontime' } }, '2026-12-05': { prayers: { fajr: 'missed' } } } };
  const rs = rangeStats(sp, '2026-12-04', '2026-12-05');
  t('Prières : statistiques (5 accomplies, 1 manquée, série 1)', rs.done === 5 && rs.missed === 1 && rs.full === 1 && prayerStreak(sp, '2026-12-05') === 1);
  // KD Studio
  const kd = { prospects: [], goal: 10000 };
  const a = newProspect({ company: 'A', amount: 900, monthly: 90 }, '2026-12-05'); setStatus(a, 'contacte', '2026-12-05'); setStatus(a, 'devis', '2026-12-06'); setStatus(a, 'gagne', '2026-12-08');
  const b2 = newProspect({ company: 'B', amount: 1800 }, '2026-12-05'); setStatus(b2, 'contacte', '2026-12-05'); setStatus(b2, 'devis', '2026-12-06'); setStatus(b2, 'perdu', '2026-12-09'); addFollowUp(b2, '', '2026-12-07');
  kd.prospects.push(a, b2); const km = kdMetrics(kd, '2026-12-10');
  t('KD : CA du mois, récurrent, entonnoir (perdu après devis compte comme devis)', km.revenueMonth === 900 && km.mrr === 90 && km.monthTotal === 990 && km.contacted === 2 && km.quotes === 2 && km.signed === 1 && km.closeRate === 50);
  t('KD : CA par mois (récurrent reporté)', revenueByMonth(kd, 3, '2027-01-15').map((x) => x.total).join() === '0,990,90');
  // Trading
  const T1 = newTrade({ date: '2026-12-05', instrument: 'MNQ', entry: '21000', sl: '20990', result: '40', accountId: 'acc' });
  const T2 = newTrade({ date: '2026-12-06', instrument: 'NQ', entry: '21000', sl: '20995', result: '-100', accountId: 'acc' });
  const T3 = newTrade({ date: '2026-12-08', instrument: 'MNQ', result: '60', accountId: 'acc' });
  const ts = trStats([T1, T2, T3]);
  t('Trading : risque MNQ 10 pts = 20 $, NQ 5 pts = 100 $, R multiple', riskOf(T1) === 20 && riskOf(T2) === 100 && rMultiple(T1) === 2);
  t('Trading : statistiques (réussite, PF, moyennes, drawdown)', ts.n === 3 && ts.winRate === 67 && ts.profitFactor === 1 && ts.avgWin === 50 && ts.avgLoss === -100 && ts.maxDrawdown === 100 && ts.total === 0, JSON.stringify(ts).slice(0, 150));
  t('Trading : résultats par semaine (lundi)', JSON.stringify(byWeek([T1, T2, T3])) === JSON.stringify({ '2026-11-30': -60, '2026-12-07': 60 }));
  const acc = newAccount({ id: 'acc', target: 3000, maxLoss: 50, dailyLoss: 1000 }); const ap = accountProgress(acc, [T1, T2, T3], '2026-12-08');
  t('Prop firm : drawdown suiveur, alerte de protection, jamais d\'incitation au risque', ap.pnl === 0 && ap.ddUsed === 40 && ap.ddLeft === 10 && ap.alerts.some((x) => /75 %/.test(x)) && !ap.alerts.some((x) => /augment/i.test(x)));
  // Idées
  const i1 = newIdea({ name: 'X', invest: 1000, monthlyCost: 200, revenue: 2000 }); const i2 = newIdea({ name: 'Y', invest: 5000, monthlyCost: 900, revenue: 1000, difficulty: 5, competition: 'forte' });
  const ev = ideaEval(i1);
  t('Business : bénéfice, marge, remboursement, comparaison', ev.profit === 1800 && ev.margin === 90 && ev.payback === 0.6 && ideaCompare([i2, i1])[0].name === 'X');
  // Courses
  const ss = base(); applyV60(ss);
  const L = buildWeekList(ss.plan, 1, 60, '2026-12-05', 70);
  t('Courses : 7 jours, catégories imposées, viandes halal, sans porc/avoine', L.days === 7 && L.from === '2026-12-05' && L.to === '2026-12-11' && L.items.every((i) => SHOP_CATS.some(([c]) => c === i.cat)) && !L.items.some((i) => /avoine|porc/i.test(i.name)) && L.items.filter((i) => i.cat === 'prot' && /Poulet|dinde|haché/i.test(i.name)).every((i) => /halal/.test(i.name)));
  const L9 = buildWeekList(ss.plan, 9, 60, '2026-12-05');
  t('Courses : semaine 9 = J57-J60 (4 jours)', L9.days === 4 && L9.to === '2027-02-02');
  const it0 = { ...L.items[0] }; const p0 = it0.price; setQty(it0, it0.qty * 2);
  t('Courses : quantité modifiée → prix estimé proportionnel', Math.abs(it0.price - p0 * 2) < 0.02 && listTotal(L) > 0);
  // Bilans
  const sr = base(); applyV60(sr); sr.reviews = {};
  t('Bilans : J7…J56 + J60', REVIEW_DAYS.join() === '7,14,21,28,35,42,49,56,60');
  t('Bilans : J7 dû seulement à partir de J8', dueReviews(sr, '2026-12-11').length === 0 && dueReviews(sr, '2026-12-12').join() === '7');
  const rv = computeReview(sr, 7);
  t('Bilan J7 : période, 4 muscu + 5 cardio prévus, km de la 1re course, 3 axes', rv.from === '2026-12-05' && rv.to === '2026-12-11' && rv.sessions.strengthPlanned === 4 && rv.sessions.cardioPlanned === 5 && rv.sessions.cardio === 1 && rv.km === 5.71 && rv.axes.length === 3, JSON.stringify(rv.sessions));
  t('Bilan J60 couvre J57-J60', computeReview(sr, 60).days === 4);
  // CSV
  const csv = toCSV([{ a: 'x;y', b: 'dit "ok"' }], [['a', 'A'], ['b', 'B']]);
  t('CSV : séparateur ;, guillemets échappés, BOM UTF-8', csv === '﻿A;B\r\n"x;y";"dit ""ok"""');
}
// ——— Centre de notifications, calendrier, Web Push (v2.1) ———
{
  const R = await import('../js/reminders.js');
  const { buildCalendar } = await import('../js/ics.js');
  const WP = await import('../push-server/src/webpush.js');
  const W = await import('../push-server/src/worker.js');
  const { instantOf, dayTimes: dT, freshPrayerSettings: fPS } = await import('../js/prayers.js');
  const base = (start = '2026-12-05') => ({ profile: { startDate: start, program: 'v60', weight: 77 }, challengeDays: 60, prayerSettings: fPS(), notifCenter: R.freshNotifCenter(), days: {}, settings: { reminders: [] } });
  const s = base(); const wk = R.buildSchedule(s, { from: '2026-12-05', days: 7 });
  const runs = wk.filter((i) => i.kind === 'cardio' && !i.title.startsWith('Marche')).length, walks = wk.filter((i) => i.kind === 'cardio' && i.title.startsWith('Marche')).length, mus = wk.filter((i) => i.kind === 'muscu').length;
  t('Rappels : 3 courses, 2 marches rapides, 4 musculations par semaine', runs === 3 && walks === 2 && mus === 4, `${runs}/${walks}/${mus}`);
  t('Rappels : aucun rappel sportif le jour de repos (J4) ni de récupération (J7)', !wk.some((i) => ['cardio', 'muscu'].includes(i.kind) && ['2026-12-08', '2026-12-11'].includes(i.key)));
  const j1 = wk.filter((i) => i.key === '2026-12-05');
  t('Rappels : cardio 06:30, musculation 20:00, bilan 22:00 (heure de Paris)', new Date(j1.find((i) => i.kind === 'cardio').at).toISOString() === '2026-12-05T05:30:00.000Z' && j1.find((i) => i.kind === 'muscu').local === '20:00' && new Date(j1.find((i) => i.kind === 'bilan').at).toISOString() === '2026-12-05T21:00:00.000Z');
  t('Rappels : hydratation toutes les 2 h de 08:00 à 20:00 (7 rappels)', j1.filter((i) => i.kind === 'water').map((i) => i.local).join() === '08:00,10:00,12:00,14:00,16:00,18:00,20:00');
  const dt = dT('2026-12-05', s.prayerSettings);
  t('Rappels : prières = horaires calculés (Dijon), pas des heures fixes', j1.filter((i) => i.kind === 'prayers').map((i) => i.local).join() === dt.rows.map((r) => r.time).join() && j1.find((i) => i.id.endsWith('prayer-fajr')).at === dt.rows[0].date.getTime());
  const sO = base(); sO.prayerSettings.overrides = { '2026-12-05': { maghrib: '17:00' } }; sO.notifCenter.prayers.before = 10;
  const mg = R.dayReminders(sO, '2026-12-05').find((i) => i.id.endsWith('prayer-maghrib'));
  t('Rappels : correction manuelle de prière + avance de 10 min', mg.local === '17:00' && mg.at === instantOf('2026-12-05', '17:00', sO.prayerSettings).getTime() - 600000 && mg.alarm === 10);
  const sD = base(); sD.notifCenter.cardio.days[0] = false; // lundi
  t('Rappels : jour décoché (lundi) → pas de cardio le lundi 07/12', !R.dayReminders(sD, '2026-12-07').some((i) => i.kind === 'cardio') && R.dayReminders(s, '2026-12-07').some((i) => i.kind === 'cardio'));
  const sM = base(); sM.notifCenter.enabled = false;
  t('Rappels : interrupteur général coupé → aucune notification, calendrier toujours exportable', R.buildSchedule(sM, { from: '2026-12-05', days: 3 }).length === 0 && R.calendarItems(sM, { from: '2026-12-05', days: 3 }).length > 0);
  t('Rappels : après J60, plus de rappel sportif', !R.dayReminders(s, '2027-02-04').some((i) => ['cardio', 'muscu'].includes(i.kind)) && R.dayReminders(s, '2027-02-03').length > 0);
  const sDone = base(); sDone.days['2026-12-05'] = { cardio: [{ type: 'course', km: 5.71, min: 45 }] };
  const dDone = R.dayReminders(sDone, '2026-12-05');
  t('Rappels : course déjà enregistrée → rappel cardio retiré, musculation maintenue', !dDone.some((i) => i.kind === 'cardio') && dDone.some((i) => i.kind === 'muscu'));
  // Changements d'heure (Europe/Paris)
  const sp = base('2027-03-22'); const a27 = R.dayReminders(sp, '2027-03-27'), a28 = R.dayReminders(sp, '2027-03-28');
  const b24 = R.dayReminders(base('2026-10-19'), '2026-10-24'), b25 = R.dayReminders(base('2026-10-19'), '2026-10-25');
  t('Heure d\'été (28/03/2027) : 22:00 reste 22:00 heure locale (20:00 UTC au lieu de 21:00)', new Date(a27.find((i) => i.kind === 'bilan').at).toISOString().endsWith('T21:00:00.000Z') && new Date(a28.find((i) => i.kind === 'bilan').at).toISOString().endsWith('T20:00:00.000Z'));
  t('Heure d\'hiver (25/10/2026) : 22:00 reste 22:00 heure locale (21:00 UTC au lieu de 20:00)', new Date(b24.find((i) => i.kind === 'bilan').at).toISOString().endsWith('T20:00:00.000Z') && new Date(b25.find((i) => i.kind === 'bilan').at).toISOString().endsWith('T21:00:00.000Z'));
  const f27 = a27.find((i) => i.id.endsWith('fajr')), f28 = a28.find((i) => i.id.endsWith('fajr'));
  t('Heure d\'été : Fajr avance d\'environ 1 h en heure locale, instant réel cohérent', Math.abs((f28.at - f27.at) / 60000 - 24 * 60 + 2) < 6 && Number(f28.local.slice(0, 2)) === Number(f27.local.slice(0, 2)) + 1, `${f27.local} → ${f28.local}`);
  const ioOK = ['2026-07-15', '2026-12-15', '2026-10-25', '2027-03-28'].every((k) => ['00:30', '06:30', '12:00', '20:00', '22:00', '23:30'].every((hh) => new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Paris' }).format(instantOf(k, hh, { tz: 'Europe/Paris' })) === hh && new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(instantOf(k, hh, { tz: 'Europe/Paris' })) === k));
  t('Conversion heure locale → instant : bon jour et bonne heure, été comme hiver (correctif 22:00 / 23:30)', ioOK);
  // Calendrier
  const items = R.calendarItems(s, { from: '2026-12-05', days: 60 });
  const ics1 = buildCalendar(items, { now: Date.UTC(2026, 11, 5) }), ics2 = buildCalendar(items, { now: Date.UTC(2026, 11, 6) });
  const lines = ics1.split('\r\n'); const uids = (x) => x.match(/^UID:.*$/gm);
  t('ICS : fuseau Europe/Paris décrit (règles été/hiver)', ics1.includes('TZID:Europe/Paris') && ics1.includes('RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU') && ics1.includes('RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU') && ics1.includes('DTSTART;TZID=Europe/Paris:20261205T063000'));
  t('ICS : un événement avec alerte par rappel (course, marche, muscu, prières, bilan ; pas l\'eau par défaut)', (ics1.match(/BEGIN:VEVENT/g) || []).length === items.length && (ics1.match(/BEGIN:VALARM/g) || []).length === items.length && !items.some((i) => i.kind === 'water') && ['cardio', 'muscu', 'prayers', 'bilan'].every((k) => items.some((i) => i.kind === k)), `${items.length} événements`);
  t('ICS : identifiants stables (réimportation sans doublon), version croissante', uids(ics1).join() === uids(ics2).join() && new Set(uids(ics1)).size === items.length && Number(/SEQUENCE:(\d+)/.exec(ics2)[1]) > Number(/SEQUENCE:(\d+)/.exec(ics1)[1]));
  t('ICS : lignes ≤ 75 octets, fins de ligne CRLF, texte échappé', lines.every((l) => new TextEncoder().encode(l).length <= 75) && !/[^\r]\n/.test(ics1) && buildCalendar([{ id: 'x', key: '2026-12-05', local: '08:00', tz: 'Europe/Paris', start: 0, title: 'a, b; c', body: 'l1\nl2' }]).includes('SUMMARY:a\\, b\; c'));
  t('ICS : jours de repos respectés', !items.some((i) => ['cardio', 'muscu'].includes(i.kind) && i.key === '2026-12-08'));
  const sB = base(); sB.notifCenter.prayers.before = 10;
  t('ICS : alerte 10 min avant la prière', buildCalendar(R.calendarItems(sB, { from: '2026-12-05', days: 1 }).filter((i) => i.kind === 'prayers')).includes('TRIGGER:-PT10M'));
  // Migration
  const old = migrate(JSON.parse(JSON.stringify({ ...freshState(), profile: { startDate: '2026-12-05', program: 'v60', weight: 77 }, challengeDays: 60, schema: 3 })));
  delete old.notifCenter; old.settings.reminders.forEach((r) => { r.on = true; }); old.days['2026-12-05'] = { ...emptyDay(), weight: 77, comment: 'garde' };
  const m1 = migrate(JSON.parse(JSON.stringify(old)));
  const on = (st, id) => st.settings.reminders.find((r) => r.id === id).on;
  t('Migration : centre ajouté, doublons de l\'ancienne version désactivés, autres rappels et données intacts', m1.notifCenter && m1.notifCenter.cardio.time === '06:30' && !on(m1, 'sport') && !on(m1, 'eau2') && !on(m1, 'journal') && on(m1, 'pesee') && on(m1, 'diner') && m1.days['2026-12-05'].comment === 'garde' && m1.notifCenter.legacyReplaced.includes('sport'));
  m1.settings.reminders.find((r) => r.id === 'sport').on = true; m1.notifCenter.cardio.time = '06:45';
  const m2 = migrate(JSON.parse(JSON.stringify(m1)));
  t('Migration : une seule fois (un rappel réactivé et un horaire modifié sont conservés)', on(m2, 'sport') && m2.notifCenter.cardio.time === '06:45' && m2.schema === SCHEMA);
  // Web Push : chiffrement et VAPID
  const vec = await WP.encrypt('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', { salt: 'DGv6ra1nlYgDCS1FRnbzlw', asKeys: { privateKey: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', publicKey: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8' } });
  t('Web Push : chiffrement identique au vecteur officiel RFC 8291', WP.b64u(vec) === 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  const keys = await WP.generateVapidKeys(); const now0 = Date.UTC(2026, 11, 5, 12);
  const hdr = await WP.vapidHeader('https://web.push.apple.com/QX/abc', 'https://karim2193.github.io/14days-no-excuses/', keys, now0);
  const [, jwt, kk] = /^vapid t=([^,]+), k=(.+)$/.exec(hdr); const [h64, c64, s64] = jwt.split('.'); const claims = JSON.parse(new TextDecoder().decode(WP.unb64u(c64)));
  const pub = await crypto.subtle.importKey('raw', WP.unb64u(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const okSig = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, WP.unb64u(s64), new TextEncoder().encode(`${h64}.${c64}`));
  t('Web Push : jeton VAPID ES256 valide (audience Apple, expiration ≤ 24 h, sans e-mail)', okSig && kk === keys.publicKey && claims.aud === 'https://web.push.apple.com' && claims.exp - now0 / 1000 <= 86400 && !claims.sub.includes('@'));
  t('Web Push : seuls les services push officiels sont acceptés', WP.validEndpoint('https://web.push.apple.com/x') && WP.validEndpoint('https://fcm.googleapis.com/fcm/send/x') && !WP.validEndpoint('https://evil.example/x') && !WP.validEndpoint('http://web.push.apple.com/x'));
  // Serveur (Worker) avec stockage en mémoire et service push factice (contrôle des requêtes, pas une notification réelle)
  const mem = new Map(); const env = { KV: { get: async (k) => mem.get(k) ?? null, put: async (k, v) => { mem.set(k, v); }, delete: async (k) => { mem.delete(k); } }, VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, REGISTRATION_CODE: 'code-secret-123', ALLOWED_ORIGINS: 'https://karim2193.github.io', MAX_SUBSCRIPTIONS: '2' };
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); const uaPub = WP.b64u(new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey)));
  const subOf = (n) => ({ endpoint: `https://web.push.apple.com/QX${n}abcdef`, keys: { p256dh: uaPub, auth: WP.b64u(crypto.getRandomValues(new Uint8Array(16))) } });
  const sent = []; let pushStatus = 201; const fakePush = async (url, init) => { sent.push({ url, init }); return new Response('', { status: pushStatus }); };
  const req = (path, { method = 'GET', body, token, origin = 'https://karim2193.github.io' } = {}) => W.handle(new Request('https://w.example' + path, { method, headers: { Origin: origin, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }), env, fakePush);
  const sched = R.buildSchedule(s, { from: '2026-12-05', days: 3 }).map(R.compactItem);
  const h = await (await req('/health')).json();
  t('Serveur : /health donne la clé publique, jamais la privée', h.publicKey === keys.publicKey && !JSON.stringify(h).includes(keys.privateKey));
  const st = async (p) => (await p).status;
  t('Serveur : origine non autorisée refusée (403), mauvais code refusé (401), adresse push inconnue refusée (400)',
    (await st(req('/subscribe', { method: 'POST', origin: 'https://evil.example', body: { subscription: subOf(1), items: [], code: 'code-secret-123' } }))) === 403
    && (await st(req('/subscribe', { method: 'POST', body: { subscription: subOf(1), items: [], code: 'faux' } }))) === 401
    && (await st(req('/subscribe', { method: 'POST', body: { subscription: { ...subOf(1), endpoint: 'https://evil.example/x' }, items: [], code: 'code-secret-123' } }))) === 400);
  const r1 = await req('/subscribe', { method: 'POST', body: { subscription: subOf(1), items: sched, tz: 'Europe/Paris', code: 'code-secret-123' } }); const j1r = await r1.json();
  const stored = [...mem.values()].join('');
  t('Serveur : inscription → jetons secrets, stockés uniquement hachés', r1.status === 201 && j1r.token && j1r.calToken && !stored.includes(j1r.token) && !stored.includes(j1r.calToken) && !stored.includes(keys.privateKey) && j1r.items === sched.length);
  { const m0 = JSON.parse(mem.get('sub:' + j1r.id)); m0.since = 0; mem.set('sub:' + j1r.id, JSON.stringify(m0)); } // abonnement « ancien » : les dates fictives du 05/12 sont après l'inscription
  const tok = `${j1r.token}:${j1r.id}`;
  t('Serveur : modification sans jeton ou avec un faux jeton refusée (401)', (await st(req('/schedule', { method: 'PUT', body: { items: [] } }))) === 401 && (await st(req('/schedule', { method: 'PUT', token: `${'x'.repeat(43)}:${j1r.id}`, body: { items: [] } }))) === 401);
  t('Serveur : mise à jour du planning avec le bon jeton', (await st(req('/schedule', { method: 'PUT', token: tok, body: { items: sched } }))) === 200);
  const card = sched.find((x) => x.k === 'cardio'); const minute = Math.ceil(card.t / 60000) * 60000;
  sent.length = 0; await W.tick(minute - 60000, env, fakePush); const before = sent.length; await W.tick(minute, env, fakePush); const atMin = sent.length - before; await W.tick(minute + 60000, env, fakePush);
  const sreq = sent[before];
  t('Serveur : rappel envoyé une seule fois, dans sa minute (cardio 06:30)', before === 0 && atMin >= 1 && sent.length === before + atMin && sreq.url === subOf(1).endpoint);
  t('Serveur : requête push conforme (aes128gcm, VAPID, TTL, urgence)', sreq.init.headers['Content-Encoding'] === 'aes128gcm' && /^vapid t=.+, k=/.test(sreq.init.headers.Authorization) && Number(sreq.init.headers.TTL) > 0 && sreq.init.headers.Urgency === 'high' && sreq.init.body.length > 100);
  t('Serveur : test limité à un toutes les 20 s', (await st(req('/test', { method: 'POST', token: tok }))) === 200 && (await st(req('/test', { method: 'POST', token: tok }))) === 429);
  const calBad = await W.handle(new Request(`https://w.example/cal/${j1r.id}.ics?k=faux`), env); const calOk = await W.handle(new Request(`https://w.example/cal/${j1r.id}.ics?k=${encodeURIComponent(j1r.calToken)}`), env); const calTxt = await calOk.text();
  t('Serveur : abonnement calendrier protégé par son jeton, sans rappels d\'eau', calBad.status === 404 && calOk.status === 200 && calTxt.startsWith('BEGIN:VCALENDAR') && (calTxt.match(/BEGIN:VEVENT/g) || []).length === sched.filter((x) => x.c).length && calTxt.includes('REFRESH-INTERVAL'));
  await req('/subscribe', { method: 'POST', body: { subscription: subOf(2), items: [], code: 'code-secret-123' } });
  t('Serveur : nombre maximal d\'abonnements respecté ; même appareil = remplacement', (await st(req('/subscribe', { method: 'POST', body: { subscription: subOf(3), items: [], code: 'code-secret-123' } }))) === 429 && (await st(req('/subscribe', { method: 'POST', body: { subscription: subOf(2), items: [], code: 'code-secret-123' } }))) === 201);
  pushStatus = 410; await W.tick(Math.ceil(sched.find((x) => x.k === 'muscu').t / 60000) * 60000, env, fakePush);
  t('Serveur : abonnement expiré (410) supprimé automatiquement', !mem.has('sub:' + j1r.id) && !JSON.parse(mem.get('index')).includes(j1r.id));
  // Exécutions sautées / décalées (constaté sur Cloudflare) : rattrapage sans doublon, et rien de trop ancien
  {
    const mem2 = new Map(); const env2 = { ...env, KV: { get: async (k) => mem2.get(k) ?? null, put: async (k, v) => { mem2.set(k, v); }, delete: async (k) => { mem2.delete(k); } } };
    pushStatus = 201; const rq = (path, o = {}) => W.handle(new Request('https://w.example' + path, { method: o.method || 'GET', headers: { Origin: 'https://karim2193.github.io', 'Content-Type': 'application/json', ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }), env2, fakePush);
    const T0 = Date.UTC(2026, 11, 5, 12, 0, 0);
    const mk = (id, t) => ({ id, k: 'bilan', d: '2026-12-05', l: '13:00', z: 'Europe/Paris', s: t, t, a: 0, u: 15, ti: id, b: 'x', g: 'ndne-' + id, c: 1, url: './index.html#home' });
    const items2 = [mk('a', T0 + 30000), mk('b', T0 + 95000), mk('c', T0 + 200000), mk('old', T0 - 20 * 60000)];
    const rr = await (await rq('/subscribe', { method: 'POST', body: { subscription: subOf(9), items: [], code: 'code-secret-123' } })).json();
    const sub9 = JSON.parse(mem2.get('sub:' + rr.id)); sub9.updated = T0; sub9.since = 0; mem2.set('sub:' + rr.id, JSON.stringify(sub9));
    await W.handle(new Request('https://w.example/schedule', { method: 'PUT', headers: { Origin: 'https://karim2193.github.io', Authorization: `Bearer ${rr.token}:${rr.id}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ items: items2 }) }), env2, fakePush);
    sent.length = 0; await W.tick(T0 + 10000, env2, fakePush); const s1 = sent.length;      // rien de dû (old trop ancien : ignoré)
    await W.tick(T0 + 130000, env2, fakePush); const s2 = sent.length;                      // exécution sautée : a et b rattrapés ensemble
    await W.tick(T0 + 131000, env2, fakePush); await W.tick(T0 + 140000, env2, fakePush); const s3 = sent.length; // rien de nouveau
    await W.tick(T0 + 205000, env2, fakePush); const s4 = sent.length;                      // c à l'heure
    t('Serveur : exécution sautée → rappels rattrapés une seule fois, rien de plus de 10 min', s1 === 0 && s2 === 2 && s3 === 2 && s4 === 3, `${s1}/${s2}/${s3}/${s4}`);
    t('Serveur : prochain rappel connu pour programmer l\'alarme', (await W.nextDue(env2, T0 + 130000)) === T0 + 200000);
    t('Serveur : planning découpé en blocs (taille des valeurs bornée)', [...mem2.keys()].some((k) => k.startsWith('items:')) && !JSON.parse(mem2.get('sub:' + rr.id)).items);
    {
      const mem4 = new Map(); const env4 = { ...env, KV: { get: async (k) => mem4.get(k) ?? null, put: async (k, v) => { mem4.set(k, v); }, delete: async (k) => { mem4.delete(k); } } };
      const now4 = Date.now(); sent.length = 0;
      await W.handle(new Request('https://w.example/subscribe', { method: 'POST', headers: { Origin: 'https://karim2193.github.io', 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: subOf(11), items: [mk('avant', now4 - 120000), mk('apres', now4 + 1000)], code: 'code-secret-123' }) }), env4, fakePush);
      await W.tick(now4 + 5000, env4, fakePush);
      t('Serveur : un appareil qui s\'inscrit ne reçoit pas les rappels déjà passés', sent.length === 1);
    }
    // Durable Object : alarme programmée à l'heure du prochain rappel, routes internes inaccessibles de l'extérieur
    const store3 = new Map(); let alarmAt = null;
    const state = { storage: { get: async (k) => store3.get(k), put: async (k, v) => { store3.set(k, v); }, delete: async (k) => { store3.delete(k); }, getAlarm: async () => alarmAt, setAlarm: async (a) => { alarmAt = a; } } };
    const so = new W.Scheduler(state, { ...env, KV: undefined });
    const resp = await so.fetch(new Request('https://w.example/subscribe', { method: 'POST', headers: { Origin: 'https://karim2193.github.io', 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: subOf(10), items: [mk('soon', Date.now() + 120000)], code: 'code-secret-123' }) }));
    t('Durable Object : inscription puis alarme réglée sur le prochain rappel', resp.status === 201 && Math.abs(alarmAt - (Date.now() + 120000)) < 3000);
    const ext = await W.default.fetch(new Request('https://w.example/__tick', { method: 'POST' }), env);
    t('Durable Object : route interne /__tick refusée depuis Internet', ext.status === 404);
  }
  // Aucun secret dans le dépôt
  const fs = await import('node:fs');
  const gi = fs.readFileSync(new URL('../.gitignore', import.meta.url), 'utf8'); const toml = fs.readFileSync(new URL('../push-server/wrangler.toml', import.meta.url), 'utf8');
  t('Sécurité : .dev.vars ignoré par Git, aucune clé privée dans wrangler.toml', gi.includes('.dev.vars') && !/VAPID_PRIVATE_KEY\s*=/.test(toml) && !/REGISTRATION_CODE\s*=/.test(toml));
}
console.log(`\n${pass}/${pass + fail} tests unitaires réussis`);
process.exit(fail ? 1 : 0);
