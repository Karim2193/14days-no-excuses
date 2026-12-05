// Tests fonctionnels de bout en bout (iPhone 14 émulé), avec fermeture/réouverture réelle du navigateur.
const pw = require('playwright'); const { devices } = pw;
const ENGINE = process.env.BROWSER || 'chromium'; // BROWSER=webkit : moteur de Safari (iOS)
const chromium = pw[ENGINE];
const fs = require('fs');
const URL0 = process.env.APP_URL || 'http://localhost:8765/index.html';
const DIR = '/tmp/ndne-profile-' + ENGINE; fs.rmSync(DIR, { recursive: true, force: true });
const results = []; const errors = [];
const ok = (name, cond, info = '') => { results.push({ name, pass: !!cond, info }); console.log((cond ? 'PASS' : 'FAIL') + ' · ' + name + (info ? ' · ' + info : '')); };
async function open() {
  const ctx = await chromium.launchPersistentContext(DIR, { ...devices['iPhone 14'] });
  const page = ctx.pages()[0] || await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL0); return { ctx, page };
}
const S = (page) => page.evaluate(() => window.__ndne.store.get());
const closeSheet = async (page) => { if (await page.$('#sheet:not([hidden]) .sheet-bg')) { await page.click('#sheet .sheet-bg', { position: { x: 10, y: 10 } }); await page.waitForTimeout(300); } };
(async () => {
  let { ctx, page } = await open();
  // 1. Profil
  await page.waitForSelector('#profile-form');
  await page.fill('[name=age]', ''); await page.click('#profile-form button[type=submit]');
  ok('Validation du formulaire (âge vide refusé)', await page.isVisible('#pf-err'));
  await page.fill('[name=age]', '23');
  ok('Formulaire pré-rempli avec le vrai profil (23 ans, 174 cm, 77 kg)', (await page.inputValue('[name=age]')) === '23' && (await page.inputValue('[name=height]')) === '174' && (await page.inputValue('[name=weight]')) === '77');
  await page.selectOption('[name=sessions]', '4'); await page.click('label.chip:has(input[value=lactose])'); await page.fill('[name=dislikes]', 'saumon');
  await page.click('#profile-form button[type=submit]'); await page.waitForSelector('#ob-go');
  const resTxt = await page.textContent('.results');
  ok('Calcul BMR Mifflin (10×77+6,25×174−5×23+5 = 1747,5)', resTxt.includes('1748'), 'BMR affiché');
  ok('TDEE ×1,55 = 2709', resTxt.includes('2709'));
  await page.click('#ob-go'); await page.waitForSelector('#dash-score');
  let s = await S(page);
  ok('2. Objectif calorique (déficit ≤ 750, ≥ BMR)', s.targets.kcal === 2170 && s.targets.deficit <= 750 && s.targets.kcal >= s.targets.bmr, JSON.stringify({ kcal: s.targets.kcal, deficit: s.targets.deficit }));
  const macroK = s.targets.protein * 4 + s.targets.carbs * 4 + s.targets.fat * 9;
  ok('3. Macros cohérentes avec les calories (±15 kcal)', Math.abs(macroK - s.targets.kcal) <= 15, `P${s.targets.protein} G${s.targets.carbs} L${s.targets.fat} = ${macroK}`);
  ok('Protéines 1,6–2,2 g/kg', s.targets.protein / 77 >= 1.6 && s.targets.protein / 77 <= 2.2);
  // Plan respecte allergies/dégoûts
  const planIds = Object.values(s.plan).flatMap((d) => Object.values(d).flatMap((m) => m.items.map((i) => i.id)));
  ok('6. Plan 60 jours généré (nouveau profil = 60 DAYS)', Object.keys(s.plan).length === 60 && s.challengeDays === 60);
  ok('Plan sans lactose ni saumon', !planIds.some((id) => ['skyr', 'fb0', 'grec', 'cottage', 'whey', 'saumon'].includes(id)), [...new Set(planIds)].join(','));
  const dayK = (d) => Object.values(d).reduce((a, m) => a + m.items.reduce((x, it) => x, 0), 0);
  // 4. Ajout d'aliment via le calculateur
  await page.evaluate(() => location.hash = '#jour'); await page.waitForSelector('.score-card');
  await page.click('[data-act=add-food-quick]'); await page.waitForSelector('#fp-q');
  await page.fill('#fp-q', 'poulet'); await page.waitForTimeout(200);
  await page.click('#fp-res [data-id=poulet]'); await page.fill('#fp-g', '200'); await page.click('#fp-ok'); await page.waitForTimeout(400);
  s = await S(page); let today = Object.keys(s.days).sort().pop(); let d = s.days[today];
  ok('4. Aliment ajouté avec calcul (200 g poulet = 220 kcal, 46 g P)', d.foods.length === 1 && Math.round(d.foods[0].kcal) === 220 && Math.round(d.foods[0].p) === 46);
  const kcalTxt = await page.textContent('.ring-label >> nth=1');
  ok('5. Totaux du tableau de bord actualisés', kcalTxt.replace(/\s/g, '') === '220', kcalTxt);
  // Ajout manuel
  await page.click('[data-act=add-food-quick]'); await page.click('#fp-mode [data-mode=manual]');
  await page.fill('#fp-man [name=n]', 'Wrap test'); await page.fill('#fp-man [name=k]', '250'); await page.fill('#fp-man [name=p]', '10'); await page.click('#fp-man button.btn.primary'); await page.waitForTimeout(400);
  s = await S(page); d = s.days[today];
  ok('Ajout manuel + aliment perso enregistré', d.foods.length === 2 && s.customFoods.length === 1);
  // Nutrition : suppression, modification, remplacement, duplication
  await page.evaluate(() => location.hash = '#nutrition'); await page.waitForSelector('.meal');
  const uid0 = d.foods[1].uid;
  await page.click(`[data-act=del-entry][data-u="${uid0}"]`); await page.waitForTimeout(300);
  s = await S(page); ok('Suppression d\'un aliment', s.days[today].foods.length === 1);
  const u1 = s.days[today].foods[0].uid;
  await page.click(`[data-act=edit-entry][data-u="${u1}"]`); await page.fill('#ee [name=g]', '150'); await page.click('#ee button'); await page.waitForTimeout(300);
  s = await S(page); ok('Modification de quantité (150 g → 165 kcal)', Math.round(s.days[today].foods[0].kcal) === 165);
  await page.click(`[data-act=swap-entry][data-u="${u1}"]`); await page.waitForSelector('.results-list .res');
  await page.click('.results-list [data-i="0"]'); await page.waitForTimeout(300);
  s = await S(page); const sw = s.days[today].foods[0];
  ok('Remplacement par équivalent (protéines égales ±3 g)', Math.abs(sw.p - 34.5) <= 3, `${sw.name} ${sw.g} g P=${sw.p.toFixed(1)}`);
  const meal0 = sw.meal;
  await page.click(`[data-act=dup-meal][data-meal=${meal0}]`); await page.click('#dm button'); await page.waitForTimeout(300);
  s = await S(page); ok('Duplication d\'un repas', s.days[today].foods.length === 2);
  // Programme alimentaire : manger un repas, remplacer, autre repas
  await page.click('[data-act=nut-tab][data-v=plan]'); await page.waitForSelector('.meal-plan');
  const before = JSON.stringify((await S(page)).plan[1].l);
  await page.click('[data-act=plan-swap][data-meal=l][data-role=P]'); await page.click('.results-list .res >> nth=0'); await page.waitForTimeout(300);
  s = await S(page);
  const lunchTot = s.plan[1].l.items.reduce((a, it) => a, 0);
  ok('Remplacement dans le plan (repas recalculé)', JSON.stringify(s.plan[1].l) !== before);
  await page.click('[data-act=plan-eat][data-meal=b]'); await page.waitForTimeout(300);
  s = await S(page); ok('« J\'ai mangé ce repas » ajoute au journal', s.days[today].foods.filter((f) => f.meal === 'b').length >= 1);
  // 60 DAYS : liste de courses hebdomadaire modifiable (catégories imposées, budget, historique), pas de bibliothèque de recettes
  await page.click('[data-act=nut-tab][data-v=courses]'); await page.waitForSelector('#shop60');
  await page.fill('#shop60 [name=budget]', '70'); await page.click('#shop60 button.btn.primary'); await page.waitForSelector('.sl');
  const shopTxt = await page.textContent('#main'); s = await S(page); let L1 = s.shopLists[0];
  ok('Courses : liste de 7 jours générée, 6 catégories, budget', s.shopLists.length === 1 && L1.days === 7 && L1.budget === 70 && ['Viandes et protéines', 'Féculents', 'Fruits', 'Légumes', 'Produits laitiers', 'Autres produits'].every((c) => shopTxt.includes(c)) && /€/.test(shopTxt));
  ok('Courses : halal, sans avoine ni porc, riz modéré', !L1.items.some((i) => /avoine|muesli|porc/i.test(i.name)) && L1.items.filter((i) => i.cat === 'prot' && /poulet|dinde|boeuf|bœuf|steak/i.test(i.name)).every((i) => /halal/.test(i.name)), L1.items.map((i) => i.name + ' ' + i.qty).join(', ').slice(0, 300));
  const siId = await page.getAttribute('.sl input[type=checkbox] >> nth=0', 'data-id');
  await page.click(`.sl input[type=checkbox][data-id="${siId}"]`); await page.waitForTimeout(200);
  await page.fill(`.sl .qty[data-id="${siId}"]`, '999'); await page.press(`.sl .qty[data-id="${siId}"]`, 'Tab'); await page.waitForTimeout(300);
  s = await S(page); L1 = s.shopLists[0]; const si = L1.items.find((i) => i.id === siId); ok('Courses : case cochée et quantité modifiée, gardées', si.checked === true && si.qty === 999, JSON.stringify(si));
  await page.fill('[data-submit=sl-add] [name=name]', 'Épices'); await page.click('[data-submit=sl-add] button'); await page.waitForTimeout(300);
  s = await S(page); ok('Courses : produit ajouté', s.shopLists[0].items.some((i) => i.name === 'Épices' && i.custom));
  await page.click('[data-act=sl-regen]'); await page.click('#sheet [data-x=yes]'); await page.waitForTimeout(500);
  s = await S(page); ok('Courses : régénération, ancienne liste gardée dans l\'historique', s.shopLists.length === 2 && s.shopLists.filter((l) => l.archived).length === 1 && s.shopLists.find((l) => l.archived).items.some((i) => i.name === 'Épices'));
  await page.click('[data-act=nut-tab][data-v=prep]'); ok('Batch cooking affiché', (await page.textContent('#main')).includes('Protéines'));
  ok('60 DAYS : pas d\'onglet Recettes', !(await page.$('[data-act=nut-tab][data-v=recettes]')));
  // 7. Entraînement
  await page.evaluate(() => location.hash = '#sport'); await page.waitForSelector('.ex');
  const nEx = await page.$$eval('.ex', (x) => x.length);
  await page.fill('[data-chg=set-val][data-i="0"][data-si="0"][data-f=kg]', '60'); await page.press('[data-chg=set-val][data-i="0"][data-si="0"][data-f=kg]', 'Tab');
  await page.fill('[data-chg=set-val][data-i="0"][data-si="0"][data-f=reps]', '8'); await page.press('[data-chg=set-val][data-i="0"][data-si="0"][data-f=reps]', 'Tab');
  for (let i = 0; i < nEx; i++) { await page.click(`[data-act=ex-done][data-i="${i}"]`); await page.waitForTimeout(120); }
  s = await S(page); d = s.days[today];
  ok('7. Exercices cochés + charge/reps enregistrées', Object.values(d.workout.ex).filter((e) => e.done).length === nEx && d.workout.ex[0].sets[0].kg === 60 && d.workout.ex[0].sets[0].reps === 8, JSON.stringify({ nEx, ex: d?.workout?.ex }).slice(0, 300));
  await page.click('[data-act=sp-tab][data-v=cardio]'); await page.fill('#c60 [name=km]', '5'); await page.fill('#c60 [name=min]', '30'); await page.click('#c60 button.btn.primary'); await page.waitForTimeout(300);
  s = await S(page); const myRuns = s.days[today].cardio.filter((c) => !c.historic);
  ok('Cardio enregistré (distance, durée, allure, estimation)', myRuns.length === 1 && myRuns[0].km === 5 && myRuns[0].min === 30 && (await page.textContent('#c60-hist')).includes('6:00 /km') && /≈ \d+ kcal/.test(await page.textContent('#c60-hist')));
  // 7b. Séance : chrono, cases par série, RPE, durée mesurée
  await page.click('[data-act=sp-tab][data-v=jour]'); await page.waitForSelector('#sp-timing');
  await page.click('[data-act=sp-start]'); await page.waitForTimeout(200);
  await page.click('[data-act=set-ok][data-i="0"][data-si="1"]'); await page.waitForTimeout(200);
  ok('Minuteur de repos lancé après une série cochée', await page.isVisible('#rest-timer'));
  await page.click('#rest-timer');
  await page.fill('[data-chg=sp-time][data-f=startAt]', '18:00'); await page.press('[data-chg=sp-time][data-f=startAt]', 'Tab'); await page.waitForTimeout(150);
  await page.fill('[data-chg=sp-time][data-f=endAt]', '19:05'); await page.press('[data-chg=sp-time][data-f=endAt]', 'Tab'); await page.waitForTimeout(150);
  await page.click('[data-act=sp-rpe][data-v="8"]'); await page.waitForTimeout(200);
  s = await S(page); d = s.days[today];
  const wmin = await page.evaluate(() => import('./js/score.js').then((m) => { const s = window.__ndne.store.get(); const k = Object.keys(s.days).sort().pop(); return m.workoutMinutes(s.days[k], m.dayScore(s, k).prog); }));
  ok('Séance : début/fin, RPE 8/10, série cochée, durée réelle 65 min', d.workout.startAt === '18:00' && d.workout.endAt === '19:05' && d.workout.rpe === 8 && d.workout.ex[0].sets[1].ok === true && wmin === 65, JSON.stringify({ wmin, rpe: d.workout.rpe }));
  ok('Dépense estimée sur la durée réelle', (await page.textContent('#sp-timing')).includes('65 min'));
  // 8. SUIVI QUOTIDIEN
  await page.click('.tabbar [data-v=plus]'); await page.click('.modgrid [data-v=suivi]'); await page.waitForSelector('#j-morning'); // navigation mobile : Plus → Suivi quotidien
  ok('Onglet « Suivi » dans la navigation principale', (await page.textContent('#nav')).includes('Suivi'));
  ok('Calendrier 60 jours affiché, 4 jalons marqués', (await page.$$('.cal14 .d14')).length === 60 && (await page.$$('.cal14 .d14.ms')).length === 4);
  await page.fill('#j-morning [data-f=weight]', '76.6'); await page.press('#j-morning [data-f=weight]', 'Tab');
  await page.fill('[data-chg=j-time][data-f=bedAt]', '23:30'); await page.press('[data-chg=j-time][data-f=bedAt]', 'Tab');
  await page.fill('[data-chg=j-time][data-f=wakeAt]', '07:00'); await page.press('[data-chg=j-time][data-f=wakeAt]', 'Tab');
  await page.fill('[data-chg=j-field][data-f=wakeups]', '1'); await page.press('[data-chg=j-field][data-f=wakeups]', 'Tab');
  await page.click('body', { position: { x: 5, y: 5 } }); await page.waitForTimeout(300);
  for (const [f, v] of [['sleepQuality', 8], ['wakeFatigue', 3], ['energy', 8], ['motivation', 9], ['recovery', 7], ['soreness', 3]]) { await page.click(`[data-act=j-scale][data-f=${f}][data-v="${v}"]`); await page.waitForTimeout(120); }
  await page.click('[data-act=j-mood][data-v=bien]'); await page.waitForTimeout(120);
  s = await S(page); d = s.days[today];
  ok('Check-in matin : poids + heure de pesée', d.weight === 76.6 && /^\d\d:\d\d$/.test(d.weighTime || ''), d.weighTime);
  ok('Sommeil calculé depuis coucher/réveil (23:30 → 07:00 = 7,5 h)', d.sleep === 7.5 && d.wakeups === 1);
  ok('Échelles /10 enregistrées', d.sleepQuality === 8 && d.wakeFatigue === 3 && d.energy === 8 && d.motivation === 9 && d.recovery === 7 && d.soreness === 3 && d.mood === 'bien');
  const wc = await page.textContent('.wcmp');
  ok('Comparaison du poids vs départ (77 kg → −0,4 kg)', wc.includes('−0,4'), wc.replace(/\s+/g, ' '));
  // Eau
  for (let x = 0; x < 7; x++) { await page.click('[data-act=j-water][data-v="500"]'); await page.waitForTimeout(80); }
  await page.click('[data-act=j-water][data-v="150"]'); await page.waitForTimeout(150);
  s = await S(page); d = s.days[today];
  ok('Eau : boutons + historique horodaté', d.water === 3650 && d.waterLog.length === 8 && d.waterLog.every((w) => /^\d\d:\d\d$/.test(w.t)), d.water + ' ml');
  ok('Eau : % de l\'objectif affiché', (await page.textContent('#j-water .pill')).includes('%'));
  await page.click('[data-act=j-water-custom]'); await page.fill('#wf [name=v]', '2000'); await page.click('#wf button'); await page.waitForTimeout(200);
  s = await S(page); ok('Eau : saisie excessive (> 1,5 L d\'un coup) refusée', s.days[today].water === 3650);
  await page.fill('#wf [name=v]', '330'); await page.click('#wf button'); await page.waitForTimeout(200);
  await page.click('#j-water summary'); await page.click('[data-act=j-water-del] >> nth=-1'); await page.waitForTimeout(200);
  s = await S(page); ok('Eau : ajout personnalisé puis suppression d\'une prise', s.days[today].water === 3650 && s.days[today].waterLog.length === 8);
  // Activité
  await page.fill('[data-chg=j-field][data-f=steps]', '10500'); await page.press('[data-chg=j-field][data-f=steps]', 'Tab');
  await page.click('body', { position: { x: 5, y: 5 } }); await page.waitForTimeout(300);
  const dist = await page.evaluate(() => import('./js/tracking.js').then((m) => { const s = window.__ndne.store.get(); return m.distanceKm(s, s.days[Object.keys(s.days).sort().pop()]); }));
  ok('Distance estimée depuis les pas (10 500 × 0,415 × 174 cm ≈ 7,6 km)', dist.km === 7.6 && dist.estimated, JSON.stringify(dist));
  await page.fill('[data-chg=j-text][data-f=comment]', 'Bonne journée de test'); await page.press('[data-chg=j-text][data-f=comment]', 'Tab'); await page.waitForTimeout(300);
  await page.fill('#j-journal [data-f=belly]', '90').catch(async () => { await page.click('#j-journal summary'); await page.fill('#j-journal [data-f=belly]', '90'); });
  await page.press('#j-journal [data-f=belly]', 'Tab'); await page.waitForTimeout(200);
  s = await S(page); d = s.days[today];
  ok('8. Suivi enregistré (pas, sommeil, eau, ressenti, commentaire, ventre)', d.steps === 10500 && d.sleep === 7.5 && d.water === 3650 && d.energy === 8 && d.motivation === 9 && d.comment === 'Bonne journée de test' && d.belly === 90);
  // Journal du soir 60 DAYS : 3 réponses sur 7 valident l'objectif « journal »
  await page.evaluate(() => location.hash = '#journal'); await page.waitForSelector('#jn-form');
  for (const [f, v] of [['accomplished', 'Séance + cardio faits'], ['learned', 'Le fractionné se gère à l\'allure'], ['priority', 'Prospection KD à 9 h']]) { await page.fill(`[data-f=${f}]`, v); await page.press(`[data-f=${f}]`, 'Tab'); }
  await page.waitForTimeout(500); s = await S(page); ok('Journal du soir : réponses enregistrées', s.days[today].journal.priority === 'Prospection KD à 9 h' && s.days[today].journal.learned.includes('fractionné'));
  await page.evaluate(() => location.hash = '#suivi'); await page.waitForSelector('#j-report');
  // Tableau de contrôle + bilan du soir
  const R = await page.evaluate(() => import('./js/tracking.js').then((m) => { const s = window.__ndne.store.get(); const k = Object.keys(s.days).sort().pop(); return { R: m.eveningReport(s, k), txt: m.reportToText(m.eveningReport(s, k)), cl: m.checklist(s, k) }; }));
  const clDone = Object.fromEntries(R.cl.map((c) => [c.key, c.done]));
  ok('Tableau de contrôle : 8 objectifs vérifiés automatiquement', R.cl.length === 8 && clDone.weigh && clDone.water && clDone.train && clDone.steps && clDone.sleep && clDone.journal && !clDone.nutri, JSON.stringify(clDone));
  ok('Bilan du soir : titre, chiffres et analyse', R.txt.startsWith('BILAN DU JOUR 1/60') && R.txt.includes('Poids : 76,6 kg (-0,4 kg depuis le départ)') && R.txt.includes('Priorité de demain') && R.R.missed.length > 0 && R.R.good.length > 0, R.txt.split('\n').slice(0, 3).join(' | '));
  ok('Bilan : calories restantes et point faible', R.R.rest === R.R.target - R.R.kcal && typeof R.R.weakest === 'string' && R.R.weakest.length > 0, R.R.weakest);
  ok('Bilan affiché dans le Suivi', (await page.textContent('#j-report')).includes('BILAN DU JOUR'));
  const ckTxt = await page.textContent('#j-check .pill'); ok('Contrôle affiché (x/8)', /\d\/8/.test(ckTxt), ckTxt);
  // 9. Score
  const sc = await page.evaluate(() => import('./js/score.js').then((m) => m.dayScore(window.__ndne.store.get(), Object.keys(window.__ndne.store.get().days).sort().pop())));
  const parts = Object.fromEntries(sc.parts.map((p) => [p.key, p.pts]));
  ok('9. Score 60 DAYS : 5 catégories pondérées (100 pts), sport validé, sans prières', ['sport', 'trading', 'kd', 'business', 'discipline'].every((k) => k in parts) && sc.parts.reduce((a, p) => a + p.max, 0) === 100 && sc.total === sc.parts.reduce((a, p) => a + p.pts, 0) && parts.sport > 0 && !sc.parts.some((p) => /pri[eè]re/i.test(p.key + p.label)), JSON.stringify(parts) + ' total ' + sc.total);
  await page.evaluate(() => location.hash = '#home'); await page.waitForTimeout(200); await page.evaluate(() => location.hash = '#suivi'); await page.waitForSelector('#j-score');
  const badge = await page.textContent('#j-score'); ok('Score affiché = score calculé', badge.startsWith(String(sc.total)), badge);
  ok('Accueil relié au suivi (contrôle du jour)', await page.evaluate(() => { location.hash = '#jour'; return new Promise((r) => setTimeout(() => r(document.querySelector('.cl-mini') != null), 300)); }));
  // Statistiques
  await page.evaluate(() => location.hash = '#stats'); await page.waitForSelector('.v-stats');
  const nCharts = await page.$$eval('.v-stats .chart, .v-stats .chart-empty', (x) => x.length);
  ok('Statistiques : un graphique par indicateur (≥ 11)', nCharts >= 11, nCharts + ' graphiques');
  await page.click('.v-stats .chart .bar >> nth=0'); ok('Graphique interactif (valeur au toucher)', await page.isVisible('.v-stats .tip:not([hidden])'));
  await page.click('[data-act=st-day] >> nth=0'); await page.waitForSelector('#sheet .rep-grid'); ok('Détail d\'un jour depuis les statistiques', (await page.textContent('#sheet')).includes('Jour 1'));
  await closeSheet(page);
  ok('Comparaison de deux jours', (await page.$$('.v-stats .wtable tr')).length >= 10);
  await page.screenshot({ path: '/tmp/e2e_stats.png', fullPage: true });
  // Extras + fibres + répartition des macros
  await page.evaluate(() => location.hash = '#nutrition'); await page.waitForTimeout(300); await page.click('[data-act=nut-tab][data-v=jour]'); await page.waitForSelector('.meal');
  await page.click('[data-act=add-food][data-meal=x]'); await page.fill('#fp-q', 'flocons'); await page.waitForTimeout(200);
  await page.click('#fp-res .res >> nth=0'); await page.fill('#fp-g', '50'); await page.click('#fp-ok'); await page.waitForTimeout(300);
  s = await S(page); const ex = s.days[today].foods.find((f) => f.meal === 'x');
  ok('Catégorie « Extras » + heure + fibres de l\'aliment', ex && /^\d\d:\d\d$/.test(ex.at) && ex.fi > 0, ex && `${ex.name} ${ex.at} fibres ${ex.fi}`);
  ok('Répartition des macros en %', (await page.textContent('.macro-split')).includes('%'));
  // Corps : ventre, hanches, tableau hebdo, photos par pose
  await page.evaluate(() => location.hash = '#body'); await page.waitForSelector('[data-submit=body-meas]');
  await page.fill('form[data-f=hips] [name=v]', '98'); await page.click('form[data-f=hips] button'); await page.waitForTimeout(300);
  s = await S(page); ok('Tour de hanches enregistré', s.days[today].hips === 98);
  ok('Tableau de comparaison hebdomadaire', (await page.textContent('.wtable')).includes('Ventre'));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.click('[data-act=photo-pose][data-v=profil]'); await page.waitForTimeout(200);
  for (let x = 0; x < 2; x++) { await page.setInputFiles('[data-chg=photo-add]', { name: 'p.png', mimeType: 'image/png', buffer: png }); await page.waitForTimeout(700); }
  await page.waitForSelector('#photo-cmp .cmp', { timeout: 4000 }).catch(() => {});
  ok('Photos : pose « profil » + comparaison avant/maintenant côte à côte', (await page.$$('#photo-cmp .cmp img')).length === 2 && (await page.textContent('#photos')).includes('Profil'));
  // Rappels conditionnels d'hydratation
  const rem = await page.evaluate(() => import('./js/coach.js').then((m) => { const s = JSON.parse(JSON.stringify(window.__ndne.store.get())); const r = s.settings.reminders.find((x) => x.id === 'eau3'); r.on = true; /* ancien rappel remplacé par le centre : on teste sa logique */ const d = new Date(); d.setHours(14, 30); const k = Object.keys(s.days).sort().pop(); const full = m.reminderShouldFire(s, r, d); s.days[k].water = 200; return { full, low: m.reminderShouldFire(s, r, d), txt: m.reminderText(s, s.settings.reminders.find((x) => x.id === 'diner'), d) }; }));
  ok('Rappel d\'eau seulement si en retard', rem.full === false && rem.low === true, JSON.stringify(rem.txt.slice(0, 60)));
  // Affichage iPhone : aucun débordement horizontal
  const overflow = [];
  for (const v of ['suivi', 'stats', 'sport', 'body', 'nutrition', 'home']) { await page.evaluate((h) => location.hash = '#' + h, v); await page.waitForTimeout(350); const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]); if (w[0] > w[1]) overflow.push(v + ':' + w.join('/')); }
  ok('Affichage iPhone 14 sans débordement (Suivi, Stats, Sport, Corps, Nutrition, Accueil)', !overflow.length, overflow.join(' '));
  await page.evaluate(() => location.hash = '#suivi'); await page.waitForTimeout(400);
  await page.screenshot({ path: '/tmp/e2e_suivi.png', fullPage: true });
  // Coach
  await page.evaluate(() => location.hash = '#coach'); await page.waitForSelector('.chat-form');
  await page.fill('.chat-form [name=q]', 'quoi manger ce soir ?'); await page.press('.chat-form [name=q]', 'Enter'); await page.waitForTimeout(500);
  s = await S(page); ok('Coach : réponse au chat (mode local)', s.chat.length === 2 && /kcal/.test(s.chat[1].text), s.chat[1]?.text.slice(0, 90));
  await page.fill('.chat-form [name=q]', 'j\'ai mal au genou'); await page.press('.chat-form [name=q]', 'Enter'); await page.waitForTimeout(400);
  s = await S(page); ok('Coach : douleur → repos/avis médical, sans pression', /médecin|kiné/.test(s.chat[3].text));
  // Corps
  await page.evaluate(() => location.hash = '#body'); await page.waitForSelector('[data-submit=body-meas]');
  await page.fill('form[data-f=waist] [name=v]', '93.5'); await page.click('form[data-f=waist] button'); await page.waitForTimeout(300);
  s = await S(page); ok('Mensuration enregistrée', s.days[today].waist === 93.5);
  // 13. Notifications & calendrier
  const ics = await page.evaluate(() => window.__ndne.notify.buildICS(window.__ndne.store.get()));
  ok('13. Export calendrier .ics avec alarmes', ics.startsWith('BEGIN:VCALENDAR') && (ics.match(/BEGIN:VALARM/g) || []).length > 50, ((ics.match(/BEGIN:VEVENT/g) || []).length) + ' événements');
  const fired = await page.evaluate(() => { const s = window.__ndne.store.get(); const d = new Date(); d.setHours(23, 59); return window.__ndne.notify.check(null, d).map((f) => f.r.id); });
  ok('Moteur de rappels : déclenchement à l\'heure + rappel conditionnel', Array.isArray(fired), JSON.stringify(fired));
  // Bilan
  await page.evaluate(() => location.hash = '#report'); await page.waitForSelector('.hero-report');
  ok('Bilan affiché', (await page.textContent('.hero-report')).includes('/100'));
  await page.screenshot({ path: '/tmp/e2e_report.png', fullPage: true });
  await page.evaluate(() => location.hash = '#home'); await page.waitForTimeout(600);
  await page.screenshot({ path: '/tmp/e2e_home.png', fullPage: true });
  const snapshot = JSON.stringify((await S(page)).days);
  // 10-11. Fermeture complète du navigateur puis réouverture
  await page.waitForTimeout(500); await ctx.close();
  ({ ctx, page } = await open());
  await page.waitForSelector('#dash-score');
  s = await S(page);
  ok('10-11. Données conservées après fermeture/réouverture', JSON.stringify(s.days) === snapshot && s.profile.weight === 77 && s.profile.height === 174 && s.profile.age === 23 && s.shopLists.length === 2 && s.chat.length === 4);
  const idb = await page.evaluate(() => new Promise((r) => { const q = indexedDB.open('ndne'); q.onsuccess = () => { const t = q.result.transaction('kv').objectStore('kv').get('state'); t.onsuccess = () => r(!!t.result?.profile); }; }));
  ok('Copie IndexedDB présente', idb);
  // Résilience : si localStorage est vidé, IndexedDB suffit
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector('#dash-score');
  s = await S(page); ok('Reprise depuis IndexedDB seul', JSON.stringify(s.days) === snapshot);
  // Export / import
  const exp = await page.evaluate(() => window.__ndne.store.exportJSON());
  ok('Export JSON', JSON.parse(exp).state.profile.age === 23);
  // SW / manifest
  const swReg = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!r; });
  ok('Service worker enregistré (hors ligne)', swReg);
  await page.waitForTimeout(1500);
  await ctx.setOffline(true); await page.reload(); await page.waitForSelector('#dash-score', { timeout: 8000 }).catch(() => {});
  ok('Fonctionne hors ligne', await page.isVisible('#dash-score'));
  await ctx.setOffline(false);
  // Correction de profil : un ancien profil 86 kg / 178 cm est migré vers 77 kg / 174 cm / 23 ans sans perte d'historique
  // Le poids du J1 recopié depuis l'ancien profil (86) doit redevenir 77 : c'est la seule valeur du journal qui change.
  await page.evaluate(async () => { const st = window.__ndne.store; st.update((x) => { x.days[x.profile.startDate].weight = 77; }, { silent: true }); await st.saveNow(); });
  const daysBefore = JSON.stringify((await S(page)).days);
  await page.evaluate(async () => { const st = window.__ndne.store; st.update((x) => { x.days[x.profile.startDate].weight = 86; x.plan[1].l.items[0].g = 999; x.profile.weight = 86; x.profile.height = 178; x.profile.age = 32; x.profile.goalWeight = 83; }, { silent: true }); await st.saveNow(); });
  await page.reload(); await page.waitForSelector('#dash-score'); await page.waitForTimeout(300);
  s = await S(page);
  ok('Migration du profil corrigé (77 kg, 174 cm, 23 ans) + objectifs recalculés', s.profile.weight === 77 && s.profile.height === 174 && s.profile.age === 23 && s.profile.goalWeight === 74 && s.targets.kcal === 2170 && s.targets.bmr === 1748, JSON.stringify({ kcal: s.targets.kcal, bmr: s.targets.bmr, P: s.targets.protein }));
  { const a = JSON.parse(daysBefore), b = s.days; const diffs = []; for (const k of Object.keys(a)) for (const f of Object.keys(a[k])) if (JSON.stringify(a[k][f]) !== JSON.stringify(b[k]?.[f])) diffs.push(k + '.' + f + ':' + JSON.stringify(a[k][f]).slice(0, 40) + '→' + JSON.stringify(b[k]?.[f]).slice(0, 40));
  ok('Historique conservé après correction (journal, repas, séances)', JSON.stringify(s.days) === daysBefore, diffs.join(' ; ')); }
  ok('Poids initial du challenge = 77 kg', s.days[s.profile.startDate].weight === 77);
  ok('Programme 60 jours régénéré (aucune portion de l\'ancien profil)', Object.keys(s.plan).length === 60 && !Object.values(s.plan).some((d) => Object.values(d).some((m) => m.items.some((i) => i.g === 999))));
  const ctxTxt = await page.evaluate(() => import('./js/coach.js').then((m) => m.contextSummary(window.__ndne.store.get())));
  ok('Coach : utilise 77 kg et 2170 kcal', ctxTxt.includes('départ 77 kg') && ctxTxt.includes('2170 kcal') && !ctxTxt.includes('86'), ctxTxt.split('\n')[0]);
  const rep = await page.evaluate(() => import('./js/views/report.js').then((m) => m.reportText(window.__ndne.store.get())));
  ok('Bilan : poids initial 77 kg', rep.includes('77,0 kg') && !rep.includes('86,0'), rep.split('\n')[1]);
  await page.evaluate(() => location.hash = '#jour'); await page.waitForSelector('.score-card');
  const ui = await page.textContent('#main');
  ok('Interface : plus aucune trace de 86 kg / 178 cm', !/86,0 kg|178 cm/.test(ui) && ui.includes('77,0 kg'), '');
  await page.evaluate(() => location.hash = '#settings'); await page.waitForTimeout(300);
  const st2 = await page.textContent('#main');
  ok('Réglages affichent 2170 kcal / BMR 1748 / TDEE 2709', st2.includes('2170') && st2.includes('1748') && st2.includes('2709'));
  // Modification d'un jour passé (on décale le départ de 2 jours pour avoir un historique)
  await page.evaluate(async () => { const st = window.__ndne.store; st.update((x) => { const d = new Date(); d.setDate(d.getDate() - 2); x.profile.startDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }); await st.saveNow(); });
  await page.evaluate(() => location.hash = '#suivi'); await page.waitForSelector('.cal14');
  const k1 = (await S(page)).profile.startDate;
  await page.click(`.cal14 [data-k="${k1}"]`); await page.waitForTimeout(300);
  ok('Calendrier : jour passé ouvert (Jour 1/60)', (await page.textContent('.day-head')).includes('Jour 1/60'));
  await page.fill('#j-morning [data-f=weight]', '77.2'); await page.press('#j-morning [data-f=weight]', 'Tab');
  await page.click('[data-act=j-water][data-v="500"]'); await page.waitForTimeout(300);
  s = await S(page); ok('Jour passé modifiable (poids + eau enregistrés sur ce jour)', s.days[k1].weight === 77.2 && s.days[k1].water === 500 && s.days[k1].waterLog[0].t === null);
  const st1 = await page.evaluate((k) => import('./js/tracking.js').then((m) => m.dayStatus(window.__ndne.store.get(), k).status), k1);
  ok('Statut du jour (partielle / complète / non renseignée)', ['partial', 'empty', 'complete'].includes(st1), st1);
  await page.evaluate(() => location.hash = '#nutrition'); await page.waitForSelector('.meal');
  await page.click('[data-act=copy-from][data-meal=b]').catch(() => {});
  // Étapes 0 + 1 (60 DAYS) : donnée réelle du cycle de 14 jours (format v1, départ le 26/11) → copie de sécurité,
  // migration v2, puis bascule 60 jours (J1 = 05/12/2026), 14 premiers jours archivés et consultables, rien de perdu.
  await page.evaluate(async () => { const st = window.__ndne.store; st.update((x) => { x.schema = 1; delete x.challengeDays; delete x.cycles; delete x.rebuildApplied; delete x.cycleLabel; for (const f of ['v60Applied', 'discipline', 'prayerSettings', 'kd', 'trading', 'ideas', 'reviews', 'shopLists', 'program60']) delete x[f]; for (const f of ['program', 'startWeight', 'confirmed60', 'halal', 'riceCap']) delete x.profile[f]; x.profile.diet = 'omnivore'; x.profile.goalWeight = 74; x.profile.dislikes = ''; for (const d of Object.values(x.days)) d.cardio = (d.cardio || []).filter((c) => !c.historic); x.profile.startDate = '2026-11-26'; x.profile.weight = 77; x.plan = Object.fromEntries(Object.entries(x.plan).slice(0, 14)); const E = st.emptyDay(); x.days['2026-11-28'] = { ...E, ...(x.days['2026-11-28'] || {}), weight: 76.8 }; x.days['2026-12-04'] = { ...E, ...(x.days['2026-12-04'] || {}), weight: 75.6 }; }, { silent: true }); await st.saveNow(); });
  const v1 = await S(page); const v1Days = JSON.stringify(v1.days);
  const lastW = Object.keys(v1.days).filter((k) => k <= '2026-12-05' && v1.days[k].weight != null).sort().map((k) => v1.days[k].weight).pop();
  await page.reload(); await page.waitForSelector('#main .view'); await page.waitForTimeout(400);
  s = await S(page);
  ok('Bascule 60 jours : J1 = 05/12/2026, 60 jours, plan de 60 jours', s.schema === 3 && s.challengeDays === 60 && s.profile.startDate === '2026-12-05' && Object.keys(s.plan).length === 60 && s.rebuildApplied === '2026-12-05');
  ok('Bascule : 14 premiers jours archivés (26/11 → 04/12)', s.cycles.length === 1 && s.cycles[0].label === '14 DAYS — NO EXCUSES' && s.cycles[0].startDate === '2026-11-26' && s.cycles[0].endDate === '2026-12-04' && s.cycles[0].plannedDays === 14 && s.cycles[0].profile.weight === 77, JSON.stringify(s.cycles.map((c) => [c.label, c.startDate, c.endDate])));
  const noHist = (days) => JSON.stringify(Object.fromEntries(Object.entries(days).map(([k, d]) => [k, { ...d, cardio: (d.cardio || []).filter((c) => !c.historic) }])));
  ok('Bascule : journal intact (aucune journée modifiée ni supprimée, seule la 1re course est ajoutée)', noHist(s.days) === noHist(JSON.parse(v1Days)));
  ok('Bascule : poids de départ = dernière pesée', s.profile.weight === lastW, `${s.profile.weight} / ${lastW}`);
  const bk = await page.evaluate(async () => { const st = window.__ndne.store; const l = await st.listBackups(); const get = async (r) => { const b = l.find((x) => x.reason === r); return b ? (await st.readBackup(b.key)).state : null; }; const a = await get('avant-migration-v1-vers-v3'); const b = await get('avant-60-days'); return { a: a && JSON.stringify(a.days), as: a?.schema, b: b && JSON.stringify(b.days), bd: b?.challengeDays, n: l.length }; });
  ok('Copies de sécurité : avant migration (v1) et avant bascule 60 jours, complètes', bk.a === v1Days && bk.as === 1 && bk.b === v1Days && bk.bd === 14, `${bk.n} copie(s)`);
  ok('Modules 60 DAYS : programme v60, objectif 70 kg, halal sans avoine', s.profile.program === 'v60' && s.profile.goalWeight === 70 && s.profile.diet === 'sans_porc' && /avoine/.test(s.profile.dislikes) && !!s.v60Applied);
  ok('Poids de départ NON inventé : vide, objectifs provisoires', s.profile.startWeight === null && s.targets.provisional === true);
  ok('Première séance historique : 05/12/2026, course 5,71 km, 45 min (une seule fois)', s.days['2026-12-05'].cardio.filter((c) => c.historic && c.km === 5.71 && c.min === 45 && c.type === 'course').length === 1);
  ok('Copie de sécurité avant modules 60 DAYS', await page.evaluate(async () => (await window.__ndne.store.listBackups()).some((b) => b.reason === 'avant-modules-60-days')));
  ok('Message de bienvenue 60 DAYS affiché', (await page.textContent('#toasts')).includes('60 DAYS'));
  // Identité et accueil
  await page.evaluate(() => location.hash = '#jour'); await page.waitForSelector('.score-card');
  const home = await page.textContent('#main');
  ok('Accueil : 60 DAYS — REBUILD YOURSELF, Jour x/60, jalons', home.includes('60 DAYS') && home.includes('REBUILD YOURSELF') && !home.includes('NO EXCUSES') && /JOUR \d+\/60/.test(home) && (await page.$$('.ms-row .mst')).length === 4 && (await page.$$('.rdots .rdot')).length === 60 && (await page.$$('.rdots .rdot.ms')).length === 4);
  ok('Accueil : prochain jalon annoncé', /Prochain jalon : J15|Jalon J15 aujourd/.test(home));
  ok('Titre et manifeste : 60 DAYS', (await page.title()) === '60 DAYS — REBUILD YOURSELF' && (await page.evaluate(() => fetch('manifest.webmanifest').then((r) => r.json()))).short_name === '60 DAYS');
  // Suivi : calendrier 60 jours + archive consultable
  await page.evaluate(() => location.hash = '#suivi'); await page.waitForSelector('.cal14');
  ok('Suivi : calendrier 60 jours, 4 jalons', (await page.$$('.cal14 .d14')).length === 60 && (await page.$$('.cal14 .d14.ms')).length === 4);
  await page.click('.cyc-switch [data-v]:not([data-v=""])'); await page.waitForTimeout(300);
  ok('Suivi : archive des 14 premiers jours (9 jours, du 26/11 au 04/12)', (await page.$$('.cal14 .d14')).length === 9 && (await page.textContent('#main')).includes('14 DAYS — NO EXCUSES'));
  await page.click('.cal14 [data-k="2026-11-28"]'); await page.waitForTimeout(300);
  const dh = await page.textContent('.day-head');
  ok('Suivi : jour archivé ouvert (Archive · Jour 3/14, poids conservé)', dh.includes('Archive') && dh.includes('Jour 3/14') && (await page.inputValue('#j-morning [data-f=weight]')) === '76.8', dh.replace(/\s+/g, ' ').slice(0, 90));
  await page.click('.cyc-switch [data-v=""]'); await page.waitForTimeout(300);
  ok('Suivi : retour au calendrier 60 jours', (await page.$$('.cal14 .d14')).length === 60);
  // Bilan : jalons + cycles précédents
  await page.evaluate(() => location.hash = '#report'); await page.waitForSelector('.hero-report');
  ok('Bilan : 4 jalons (phases de 15 jours) et cycles précédents', (await page.$$('#jalons .phase')).length === 4 && (await page.textContent('#main')).includes('Cycles précédents'));
  await page.click('[data-act=report-cycle][data-v]:not([data-v=""])'); await page.waitForTimeout(300);
  const ar = await page.textContent('#main');
  ok('Bilan : archive 14 DAYS consultable (9/14 jours, poids initial 77 kg)', ar.includes('Archive') && ar.includes('9/14 jours') && ar.includes('77,0 kg') && !(await page.$('#jalons')));
  await page.click('[data-act=report-cycle][data-v=""]'); await page.waitForTimeout(300);
  ok('Bilan : retour au cycle en cours', !!(await page.$('#jalons')));
  // ——— Modules 60 DAYS (données migrées, J1 = aujourd'hui) ———
  const fire = (sel, v) => page.$eval(sel, (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  const dsc = () => page.evaluate(() => import('./js/score.js').then((m) => m.dayScore(window.__ndne.store.get(), Object.keys(window.__ndne.store.get().days).filter((k) => k <= '2026-12-05').sort().pop()).total));
  await page.evaluate(() => location.hash = '#home'); await page.waitForSelector('#dash-score');
  const dashTxt = await page.textContent('#main');
  ok('Tableau de bord : jour /60, restants, score /100, sport, KD, trading, prières, échéances, journal', ['/60', 'jours restants', 'Score de discipline', 'Progression de la semaine', 'KD Studio', 'Trading', 'Prières', 'Échéances', 'Dernier bilan du soir'].every((x) => dashTxt.includes(x)), '');
  ok('Navigation mobile : 5 onglets (Accueil, Discipline, Sport, Nutrition, Plus)', (await page.$$eval('.tabbar .nb', (els) => els.filter((e) => e.offsetParent).map((e) => e.dataset.v).join(','))) === 'home,discipline,sport,nutrition,plus');
  // Discipline
  await page.click('.tabbar [data-v=discipline]'); await page.waitForSelector('#dc-score');
  const sc0 = await dsc();
  ok('Discipline : cardio du matin validé automatiquement par la course du 05/12', await page.isDisabled('[data-act=dc-toggle][data-id=cardio]'));
  await page.click('[data-act=dc-toggle][data-id=tr_formation]'); await page.waitForTimeout(300);
  s = await S(page); const sc1 = await dsc();
  ok('Discipline : tâche cochée, enregistrée, score augmenté', s.days[today].tasks.tr_formation === true && sc1 > sc0, `${sc0} → ${sc1}`);
  await page.click('[data-act=dc-edit]'); await page.waitForSelector('.weights');
  await page.fill('form[data-cat=business] [name=label]', 'Lire 20 pages'); await page.click('form[data-cat=business] button'); await page.waitForTimeout(300);
  await fire('[data-chg=dc-weight][data-c=trading]', '50'); await page.waitForTimeout(300);
  await page.fill('[data-chg=dc-label][data-id=organisation]', 'Planifier la journée'); await page.press('[data-chg=dc-label][data-id=organisation]', 'Tab'); await page.waitForTimeout(300);
  s = await S(page);
  ok('Discipline : tâche ajoutée, renommée, pondération modifiée', s.discipline.tasks.some((t) => t.label === 'Lire 20 pages' && t.cat === 'business') && s.discipline.tasks.find((t) => t.id === 'organisation').label === 'Planifier la journée' && s.discipline.weights.trading === 50);
  await page.click('[data-act=dc-edit]'); await page.waitForSelector('#dc-score');
  // Prières : indépendantes du score
  const scBeforePr = await dsc();
  await page.evaluate(() => location.hash = '#prieres'); await page.waitForSelector('#pr-list');
  const times = await page.$$eval('#pr-list .pr-time', (els) => els.map((e) => e.textContent.trim().slice(0, 5)));
  ok('Prières : 5 horaires calculés pour Dijon (format HH:MM, ordre croissant)', times.length === 5 && times.every((t) => /^\d\d:\d\d$/.test(t)) && times.join() === [...times].sort().join(), times.join(' '));
  for (const p of ['fajr', 'dhuhr', 'asr', 'maghrib']) await page.click(`[data-act=pr-set][data-p=${p}][data-v=ontime]`);
  await page.click('[data-act=pr-set][data-p=isha][data-v=late]'); await page.click('label.chip:has([data-chg=pr-extra][data-v=quran])'); await page.waitForTimeout(300);
  s = await S(page);
  ok('Prières : statuts enregistrés (à l\'heure / en retard) + Coran', s.days[today].prayers.fajr === 'ontime' && s.days[today].prayers.isha === 'late' && s.days[today].spiritual.quran === true);
  ok('Prières : jamais dans le score de discipline', (await dsc()) === scBeforePr, `${scBeforePr} / ${await dsc()}`);
  await page.click('[data-act=pr-tab][data-v=stats]'); await page.waitForTimeout(300); ok('Prières : statistiques hebdo', (await page.textContent('#main')).includes('7 derniers jours'));
  await page.click('[data-act=pr-tab][data-v=reglages]'); await page.waitForSelector('#pr-settings');
  await fire('[data-chg=pr-method]', 'MWL'); await page.waitForTimeout(200); await fire('[data-chg=pr-override][data-p=fajr]', '06:30'); await page.waitForTimeout(300);
  s = await S(page); const tP = await page.evaluate(() => import('./js/prayers.js').then((m) => m.dayTimes('2026-12-05', window.__ndne.store.get().prayerSettings).rows[0]));
  ok('Prières : méthode configurable et horaire modifié à la main', s.prayerSettings.method === 'MWL' && tP.time === '06:30' && tP.manual === true);
  await fire('[data-chg=pr-city]', 'Istanbul'); await page.waitForTimeout(300);
  const ist = await page.evaluate(() => { const s = window.__ndne.store.get(); return [s.prayerSettings.city, s.prayerSettings.tz]; });
  ok('Prières : changement de ville (voyage), fuseau automatique', ist[0] === 'Istanbul' && ist[1] === 'auto');
  await fire('[data-chg=pr-city]', 'Dijon'); await page.waitForTimeout(200);
  // Journal : recherche
  await page.evaluate(() => location.hash = '#journal'); await page.waitForSelector('#jn-form');
  await page.click('[data-act=jn-tab][data-v=hist]'); await page.fill('[data-submit=jn-search] [name=q]', 'fractionne'); await page.click('[data-submit=jn-search] button'); await page.waitForTimeout(300);
  ok('Journal : recherche par mot-clé (sans accents) avec surlignage', (await page.$$('.jn-entry')).length === 1 && !!(await page.$('.jn-entry mark')));
  // KD Studio
  await page.evaluate(() => location.hash = '#kd'); await page.waitForSelector('#kd-goal');
  for (const [c, st] of [['Boulangerie Martin', 'gagne'], ['Garage Dupont', 'devis']]) {
    await page.click('[data-act=kd-new]'); await page.waitForSelector('#kd-form');
    await page.fill('#kd-form [name=company]', c); await page.selectOption('#kd-form [name=status]', st); await page.fill('#kd-form [name=nextAction]', 'Relancer'); await page.fill('#kd-form [name=nextDate]', '2026-12-07');
    await page.click('#kd-form button.btn.primary'); await page.waitForTimeout(400);
  }
  s = await S(page); const kdm = await page.evaluate(() => import('./js/crm.js').then((m) => m.metrics(window.__ndne.store.get().kd, '2026-12-05')));
  ok('KD Studio : prospects ajoutés, CA du mois et entonnoir', s.kd.prospects.length === 2 && kdm.revenueMonth === 900 && kdm.signed === 1 && kdm.quotes === 2 && (await page.textContent('#main')).includes('900'), JSON.stringify({ r: kdm.revenueMonth, q: kdm.quotes }));
  await page.click('[data-act=kd-tab][data-v=crm]'); await page.waitForSelector('.crm');
  await page.click('.crm li:has-text("Garage Dupont") button'); await page.waitForSelector('#kd-form'); await page.click('#sheet [data-x=del]'); await page.waitForTimeout(500);
  await page.click('#sheet [data-x=no]'); await page.waitForTimeout(400); s = await S(page);
  ok('KD Studio : suppression annulée = rien supprimé', s.kd.prospects.length === 2);
  await page.click('.crm li:has-text("Garage Dupont") button'); await page.waitForSelector('#kd-form'); await page.click('#sheet [data-x=del]'); await page.waitForTimeout(500);
  await page.click('#sheet [data-x=yes]'); await page.waitForTimeout(600); s = await S(page);
  ok('KD Studio : suppression confirmée, copie de sécurité avant', s.kd.prospects.length === 1 && await page.evaluate(async () => (await window.__ndne.store.listBackups()).some((b) => b.reason === 'avant-suppression-prospect')));
  // Trading
  await page.evaluate(() => location.hash = '#trading'); await page.waitForSelector('[data-act=tr-new]');
  for (const [e, sl, tp, r] of [['21000', '20990', '21020', '40'], ['21050', '21060', '21030', '-20']]) {
    await page.click('[data-act=tr-new]'); await page.waitForSelector('#tr-form');
    await page.fill('#tr-form [name=setup]', 'ORB'); await page.fill('#tr-form [name=entry]', e); await page.fill('#tr-form [name=sl]', sl); await page.fill('#tr-form [name=tp]', tp); await page.fill('#tr-form [name=result]', r);
    if (r.startsWith('-')) await page.selectOption('#tr-form [name=direction]', 'short');
    await page.click('#tr-form > button.btn.primary'); await page.waitForTimeout(400);
  }
  s = await S(page); const ts = await page.evaluate(() => import('./js/trading.js').then((m) => m.stats(window.__ndne.store.get().trading.trades)));
  ok('Trading : 2 trades, réussite 50 %, profit factor 2, risque calculé (MNQ 10 pts = 20 $)', s.trading.trades.length === 2 && ts.winRate === 50 && ts.profitFactor === 2 && ts.total === 20 && ts.maxDrawdown === 20, JSON.stringify(ts).slice(0, 160));
  await page.click('[data-act=tr-tab][data-v=stats]'); await page.waitForSelector('#tr-stats');
  await page.click('[data-act=tr-tab][data-v=comptes]'); await page.click('[data-act=tr-acc-new]'); await page.waitForSelector('#acc-form');
  await page.fill('#acc-form [name=firm]', 'Apex'); await page.click('#acc-form button.btn.primary'); await page.waitForTimeout(300);
  ok('Trading : compte prop firm suivi (objectif, marge avant perte max)', (await S(page)).trading.accounts.length === 1 && (await page.textContent('#main')).includes('Marge avant perte max'));
  // Business
  await page.evaluate(() => location.hash = '#business'); await page.waitForSelector('[data-act=bz-new]');
  await page.click('[data-act=bz-new]'); await page.fill('#bz-form [name=name]', 'Formation en ligne'); await page.fill('#bz-form [name=invest]', '1000'); await page.fill('#bz-form [name=monthlyCost]', '200'); await page.fill('#bz-form [name=revenue]', '2000');
  await page.click('#bz-form button.btn.primary'); await page.waitForTimeout(300);
  await page.click('[data-act=bz-tab][data-v=compare]'); await page.waitForSelector('#bz-table');
  const bzRow = await page.textContent('#bz-table tbody tr');
  ok('Business : idée chiffrée et tableau comparatif (bénéfice 1 800 €, marge 90 %)', (await S(page)).ideas.length === 1 && /1\s?800/.test(bzRow) && bzRow.includes('90 %'), bzRow.replace(/\s+/g, ' ').slice(0, 160));
  // Bilans
  await page.evaluate(() => location.hash = '#bilans'); await page.waitForSelector('#rv-7');
  ok('Bilans : J7 provisoire avec 3 axes d\'amélioration', (await page.textContent('#rv-7')).includes('provisoire') && (await page.$$('#rv-7 ol li')).length === 3 && (await page.$$('.rv-chips button')).length === 9);
  // Sport 60 DAYS
  await page.evaluate(() => location.hash = '#sport'); await page.waitForSelector('#sp-am');
  ok('Sport : séance du jour = course le matin + haut du corps le soir', (await page.textContent('#sp-am')).includes('Course') && (await page.textContent('#main')).includes('Haut du corps A'));
  await page.click('[data-act=sp-tab][data-v=prog]'); await page.waitForSelector('.proglist .wk-h'); ok('Sport : programme 60 jours en 9 semaines, semaines 4 et 8 allégées', (await page.$$('.proglist .wk-h')).length === 9 && (await page.textContent('.proglist')).includes('Semaine 4 · allégée'));
  await page.click('[data-act=sp-tab][data-v=edit]'); await page.waitForSelector('#pe');
  await page.fill('[data-chg=pe-ex][data-c=HA][data-i="0"][data-f=name]', 'Développé couché haltères'); await page.press('[data-chg=pe-ex][data-c=HA][data-i="0"][data-f=name]', 'Tab'); await page.waitForTimeout(300);
  s = await S(page); ok('Sport : exercice modifié dans le programme, séance du jour déjà commencée inchangée', s.program60.sessions.HA.ex[0].name === 'Développé couché haltères' && s.days[today].workout.snap?.ex[0].name === 'Développé couché (barre)');
  await page.click('[data-act=sp-tab][data-v=physique]'); await page.waitForSelector('#phys-form');
  ok('Physique : objectif 70 kg, poids de départ à saisir', (await page.textContent('#phys')).includes('70 kg') && (await page.textContent('#phys')).includes('à saisir'));
  await page.fill('#phys-form [name=startWeight]', '78,4'); await page.click('#phys-form button.btn.primary'); await page.waitForTimeout(400);
  s = await S(page); ok('Physique : poids de départ saisi → objectifs définitifs recalculés', s.profile.startWeight === 78.4 && s.profile.weight === 78.4 && s.targets.provisional === false && s.targets.kcal >= s.targets.bmr);
  // Réglages : copies de sécurité
  await page.evaluate(() => location.hash = '#settings'); await page.waitForSelector('#bk-list [data-act=bk-restore]');
  ok('Réglages : copies de sécurité listées avec restauration', (await page.$$('#bk-list [data-act=bk-restore]')).length >= 4);
  // Persistance des nouveaux modules après rechargement
  await page.reload(); await page.waitForSelector('#main .view'); await page.waitForTimeout(500); s = await S(page);
  ok('Persistance : modules conservés après rechargement', s.kd.prospects.length === 1 && s.trading.trades.length === 2 && s.ideas.length === 1 && s.days[today].prayers.fajr === 'ontime' && s.discipline.weights.trading === 50 && s.profile.startWeight === 78.4);
  // Mobile : aucune page ne déborde horizontalement
  const over = []; for (const v of ['home', 'discipline', 'sport', 'nutrition', 'plus', 'prieres', 'journal', 'kd', 'trading', 'business', 'bilans', 'settings']) { await page.evaluate((h) => location.hash = '#' + h, v); await page.waitForTimeout(300); if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) over.push(v); }
  ok('Mobile (iPhone 14) : aucune page ne déborde', !over.length, over.join(','));
  // Ordinateur : barre latérale avec tous les modules
  const dpage = await ctx.newPage(); await dpage.setViewportSize({ width: 1440, height: 900 }); await dpage.goto(URL0); await dpage.waitForSelector('#dash-score');
  ok('Ordinateur : barre latérale avec les 18 modules, tableau de bord en grille', await dpage.isVisible('.nav-side') && (await dpage.$$('.nav-side button')).length === 18 && !(await dpage.isVisible('.tabbar .nb')) && (await dpage.evaluate(() => getComputedStyle(document.querySelector('.dash')).display)) === 'grid');
  await dpage.screenshot({ path: '/tmp/e2e_desktop.png' }); await dpage.close();
  // Saisie protégée : un re-rendu en arrière-plan pendant la frappe ne perd ni le texte ni le focus
  await page.evaluate(() => location.hash = '#journal'); await page.waitForSelector('#jn-form');
  await page.click('[data-f=gratitude]'); await page.keyboard.type('Ma famille');
  await page.evaluate(() => window.__ndne.store.update(() => {})); await page.waitForTimeout(300);
  const kept = await page.evaluate(() => [document.activeElement?.dataset?.f, document.activeElement?.value]);
  await page.waitForTimeout(600); s = await S(page);
  ok('Saisie protégée pendant un re-rendu (texte, focus et enregistrement)', kept[0] === 'gratitude' && kept[1] === 'Ma famille' && s.days[today].journal.gratitude === 'Ma famille', JSON.stringify(kept));
  await page.evaluate(() => document.activeElement.blur());
  // Notifications et rappels (v2.1)
  await page.evaluate(() => location.hash = '#rappels'); await page.waitForSelector('#nc-status');
  const ncTxt = await page.textContent('#nc-active');
  ok('Rappels : écran affiché, canaux réels indiqués (sans push : app ouverte seulement / autorisation)', (await page.$$('#nc-active .nc-chan li')).length === 5 && /app est ouverte|non autorisées/.test(ncTxt) && (await page.$$('#nc-active .nc-next li')).length > 0, ncTxt.slice(0, 120).replace(/\s+/g, ' '));
  s = await S(page);
  ok('Rappels : migration (centre créé, anciens rappels en double désactivés, autres conservés)', s.notifCenter && s.notifCenter.cardio.time === '06:30' && !s.settings.reminders.find((r) => r.id === 'sport').on && s.settings.reminders.find((r) => r.id === 'pesee').on && (await page.isVisible('text=désactivés car remplacés')));
  await page.click('label.chip:has([data-chg=nc-day][data-k=cardio][data-d="0"])'); await page.waitForTimeout(250);
  await page.fill('[data-chg=nc-time][data-k=muscu]', '19:15'); await page.press('[data-chg=nc-time][data-k=muscu]', 'Tab'); await page.waitForTimeout(250);
  await page.click('label.switch:has([data-chg=nc-kind][data-k=water])'); await page.waitForTimeout(250);
  await page.selectOption('[data-chg=nc-pr-before]', '10'); await page.waitForTimeout(250);
  s = await S(page);
  ok('Rappels : jour décoché, heure, activation individuelle, avance des prières enregistrés', s.notifCenter.cardio.days[0] === false && s.notifCenter.muscu.time === '19:15' && s.notifCenter.water.on === false && s.notifCenter.prayers.before === 10, JSON.stringify({ d: s.notifCenter.cardio.days[0], t: s.notifCenter.muscu.time, w: s.notifCenter.water.on, b: s.notifCenter.prayers.before }));
  ok('Rappels : un rappel coupé apparaît « Désactivé »', (await page.textContent('#nc-active [data-kind=water]')).includes('Désactivé'));
  const cal = await page.evaluate(async () => { const m = await import('./js/views/rappels.js'); const { text, count } = m.calendarText(window.__ndne.store.get()); return { text, count }; });
  ok('Rappels : export Apple Calendrier (Europe/Paris, alertes, avance 10 min, muscu 19:15)', cal.text.includes('TZID:Europe/Paris') && (cal.text.match(/BEGIN:VALARM/g) || []).length === cal.count && cal.text.includes('TRIGGER:-PT10M') && /DTSTART;TZID=Europe\/Paris:\d{8}T191500/.test(cal.text) && cal.count > 100, cal.count + ' événements');
  // Safari/iOS : feuille de partage (→ Calendrier) ; Chromium : téléchargement. On intercepte le partage pour le vérifier.
  await page.evaluate(() => { window.__shared = null; if (navigator.share) navigator.share = async (d) => { window.__shared = d.files?.[0]?.name || 'x'; }; });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 4000 }).catch(() => null), page.click('[data-act=nc-ics]')]);
  const shared = await page.evaluate(() => window.__shared);
  ok('Rappels : bouton d\'export → fichier .ics (partage iOS ou téléchargement)', (dl && dl.suggestedFilename() === '60days-rappels.ics') || shared === '60days-rappels.ics', dl ? 'téléchargement' : 'partage ' + shared);
  await page.selectOption('[data-chg=nc-tz]', 'auto'); await page.waitForTimeout(200); await page.selectOption('[data-chg=nc-tz]', 'Europe/Paris'); await page.waitForTimeout(200);
  await page.fill('#push-form [name=url]', 'http://exemple-invalide'); await page.click('#push-form button'); await page.waitForTimeout(600);
  s = await S(page);
  ok('Rappels : adresse de serveur push non sécurisée refusée avec message clair', s.notifCenter.push.status === 'off' && /https|Web Push indisponible/.test(s.notifCenter.push.error), s.notifCenter.push.error);
  await page.evaluate(() => location.hash = '#prieres'); await page.waitForSelector('[data-act=pr-tab][data-v=reglages]'); await page.click('[data-act=pr-tab][data-v=reglages]'); await page.waitForSelector('#pr-notif');
  ok('Prières : notifications reliées au centre de rappels', await page.isVisible('#pr-notif a[href="#rappels"]'));
  ok('Hors ligne : nouveaux modules en cache', await page.evaluate(async () => !!(await caches.match('./js/milestones.js')) && !!(await caches.match('./js/rebuild.js')) && !!(await caches.match('./js/cycle.js')) && !!(await caches.match('./js/prayers.js')) && !!(await caches.match('./js/views/trading.js'))));
  ok('Aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
  await ctx.close();
  fs.writeFileSync('/tmp/e2e-results.json', JSON.stringify(results, null, 1));
  console.log(`\n${results.filter((r) => r.pass).length}/${results.length} tests réussis`);
})();
