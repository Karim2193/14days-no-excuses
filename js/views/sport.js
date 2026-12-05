// Sport : séance du jour (cases à cocher, charges, reps), cardio, programme 14 jours, historique.
import { dateKey, esc, r0, num, fmtDate, addDays } from '../util.js';
import { programDay, isTrainingType, TYPE_LABEL, CARDIO_TYPES, INTENSITIES, cardioKcal, sessionKcal } from '../training.js';
import { icon, sheet, closeSheet, toast, seg } from '../ui.js';
import * as store from '../store.js';
import { challengeIndex, keyForIndex, workoutProgress, workoutMinutes, challengeDays, programIndex } from '../score.js';
import { nowHHMM } from '../tracking.js';
import { EXCUSES, excuseReply, LINES } from '../coach.js';
import { pick } from '../util.js';
import { lineChart, barChart } from '../charts.js';
import { setProgram60, CARDIO_KINDS, CARDIO_LABEL, paceOf, fmtPace, cardioKcal60, kmOf, sessions60, DEFAULT_SESSIONS, estimateDuration60, fatigue, weekOf } from '../program60.js';
import { confirmSheet } from '../ui.js';
import { confirmProfile } from '../rebuild.js';
import { weightSeries } from '../score.js';
import { ACTIVITY } from '../nutrition.js';

export const state = { tab: 'jour', day: null, editCode: 'HA' };
// Séance figée au premier enregistrement : modifier le programme ne change pas les séances passées.
const withSnap = (prog, d) => (prog?.v60 && d?.workout?.snap?.code === prog.code ? { ...prog, ex: prog.ex.map((e, i) => ({ ...e, ...(d.workout.snap.ex[i] || {}) })).concat(d.workout.snap.ex.slice(prog.ex.length)) } : prog);
function snap(d, prog) { if (prog?.v60 && prog.type === 'muscu' && !d.workout.snap) d.workout.snap = { code: prog.code, ex: prog.ex.map(({ name, sets, reps, rest, load }) => ({ name, sets, reps, rest, load })) }; }
const v60 = (s) => s.profile?.program === 'v60';
const kgOf = (s) => s.profile.startWeight || [...weightSeries(s)].pop()?.w || null; // poids réel uniquement

function lastPerf(s, name, beforeKey) {
  const keys = Object.keys(s.days).filter((k) => k < beforeKey).sort().reverse();
  for (const k of keys) {
    const i = challengeIndex(s, k); if (i < 1) continue;
    const prog = programDay(s.profile, programIndex(s, i));
    const idx = prog.ex.findIndex((e) => e.name === name);
    const sets = s.days[k].workout?.ex?.[idx]?.sets?.filter((x) => x && (x.kg || x.reps));
    if (idx >= 0 && sets?.length) return { k, sets };
  }
  return null;
}

// Volume (kg × reps) d'une séance, et séance précédente du même type pour comparer.
export function sessionVolume(d, prog) {
  let v = 0;
  prog.ex.forEach((e, i) => { for (const st of d?.workout?.ex?.[i]?.sets || []) v += (num(st?.kg) || 0) * (num(st?.reps) || 0); });
  return Math.round(v);
}
function prevSameSession(s, prog, beforeKey) {
  const keys = Object.keys(s.days).filter((k) => k < beforeKey).sort().reverse();
  for (const k of keys) {
    const i = challengeIndex(s, k); if (i < 1) continue;
    const p = programDay(s.profile, programIndex(s, i));
    if (p.code === prog.code) { const v = sessionVolume(s.days[k], p); if (v > 0 || workoutProgress(s.days[k], p).done) return { k, v, min: Math.round(workoutMinutes(s.days[k], p)), rpe: s.days[k].workout?.rpe }; }
  }
  return null;
}
let restTimer = null;
function startRest(sec) {
  clearInterval(restTimer); if (!sec) return;
  let el = document.getElementById('rest-timer');
  if (!el) { el = document.createElement('button'); el.id = 'rest-timer'; el.className = 'rest-timer'; el.onclick = () => { clearInterval(restTimer); el.remove(); }; document.body.appendChild(el); }
  const end = Date.now() + sec * 1000;
  const tick = () => { const r = Math.max(0, Math.round((end - Date.now()) / 1000)); el.innerHTML = r > 0 ? `Repos <b>${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}</b><small>toucher pour arrêter</small>` : '<b>Série suivante !</b>'; if (r <= 0) { clearInterval(restTimer); setTimeout(() => el.remove(), 4000); } };
  tick(); restTimer = setInterval(tick, 500);
}

export function render() {
  const s = store.get();
  const ci = challengeIndex(s);
  if (!state.day) state.day = Math.min(challengeDays(s), Math.max(1, ci));
  const tabs = seg('sp-tab', v60(s) ? [['jour', 'Séance'], ['cardio', 'Cardio'], ['prog', 'Programme'], ['edit', 'Exercices'], ['physique', 'Physique'], ['hist', 'Historique']] : [['jour', 'Séance'], ['cardio', 'Cardio'], ['prog', 'Programme'], ['hist', 'Historique']], state.tab);
  let body = state.tab === 'jour' ? renderSession(s) : state.tab === 'cardio' ? (v60(s) ? renderCardio60(s) : renderCardio(s)) : state.tab === 'prog' ? renderProgram(s) : state.tab === 'edit' ? renderEdit(s) : state.tab === 'physique' ? renderPhysique(s) : renderHistory(s);
  return `<header class="topbar"><div class="title">Sport</div></header>${tabs}${body}`;
}

function renderSession(s) {
  const dn = state.day; const k = keyForIndex(s, dn); const today = dateKey();
  const d = s.days[k] || store.emptyDay();
  const prog = withSnap(programDay(s.profile, dn), d);
  const wp = workoutProgress(d, prog);
  const editable = k <= today;
  const isTrain = isTrainingType(prog.type);
  const dayChips = Array.from({ length: challengeDays(s) }, (_, x) => { const p = programDay(s.profile, x + 1); return `<button class="${x + 1 === dn ? 'on' : ''} t-${p.type}" data-act="sp-day" data-v="${x + 1}">J${x + 1}</button>`; }).join('');
  const kcal = sessionKcal(prog.met, s.profile.weight, prog.duration);
  const express = d.workout?.express && prog.type === 'muscu';
  const exList = prog.ex.map((e, i) => {
    const log = d.workout?.ex?.[i] || {};
    const lp = e.load ? lastPerf(s, e.name, k) : null;
    const dim = express && i >= 3;
    return `<li class="ex ${log.done ? 'done' : ''} ${dim ? 'dim' : ''}">
      <div class="ex-h"><button class="check ${log.done ? 'on' : ''}" data-act="ex-done" data-i="${i}" ${editable ? '' : 'disabled'} aria-label="Exercice terminé">${icon('check')}</button>
        <div class="grow"><b>${esc(e.name)}</b><div class="small muted">${express && i < 3 ? 2 : e.sets} × ${esc(e.reps)}${e.rest ? ` · repos ${e.rest >= 60 ? Math.floor(e.rest / 60) + ' min' + (e.rest % 60 ? ' ' + (e.rest % 60) : '') : e.rest + ' s'}` : ''}</div></div></div>
      <details><summary>Consignes</summary><p class="small">${esc(e.cue)}</p>${e.note ? `<p class="small green">${esc(e.note)}</p>` : ''}</details>
      ${e.load ? `<div class="sets">${Array.from({ length: express && i < 3 ? 2 : e.sets }, (_, si) => { const st = log.sets?.[si] || {}; return `<div class="set ${st.ok ? 'ok' : ''}"><button class="scheck ${st.ok ? 'on' : ''}" data-act="set-ok" data-i="${i}" data-si="${si}" data-rest="${e.rest || 0}" ${editable ? '' : 'disabled'} aria-label="Série ${si + 1} faite">S${si + 1}</button>
        <input type="number" inputmode="decimal" step="0.5" placeholder="kg" value="${st.kg ?? ''}" data-chg="set-val" data-i="${i}" data-si="${si}" data-f="kg" ${editable ? '' : 'disabled'} aria-label="Charge série ${si + 1}">
        <input type="number" inputmode="numeric" placeholder="reps" value="${st.reps ?? ''}" data-chg="set-val" data-i="${i}" data-si="${si}" data-f="reps" ${editable ? '' : 'disabled'} aria-label="Répétitions série ${si + 1}"></div>`; }).join('')}</div>
        ${lp ? `<div class="small muted">Dernière fois (${fmtDate(lp.k, false)}) : ${lp.sets.map((x) => `${x.kg ?? '?'} kg × ${x.reps ?? '?'}`).join(' · ')}</div>` : ''}` : (express && i < 3 ? 2 : e.sets) > 1 ? `<div class="setchecks">${Array.from({ length: express && i < 3 ? 2 : e.sets }, (_, si) => { const st = log.sets?.[si] || {}; return `<button class="scheck ${st.ok ? 'on' : ''}" data-act="set-ok" data-i="${i}" data-si="${si}" data-rest="${e.rest || 0}" ${editable ? '' : 'disabled'} aria-label="Série ${si + 1} faite">S${si + 1}</button>`; }).join('')}</div>` : ''}
    </li>`;
  }).join('');
  return `<div class="hscroll days">${dayChips}</div>
  <section class="card session-head t-${prog.type}">
    <small class="muted">${TYPE_LABEL[prog.type]} · Jour ${dn} · ${fmtDate(k)} · semaine ${prog.week}</small>
    <h2>${esc(prog.title)}</h2>
    <div class="grid3 kpis"><div><span>Durée</span><b>~${prog.duration} min</b></div><div><span>Dépense</span><b>≈ ${kcal}</b><small>kcal (estimation)</small></div><div><span>Fait</span><b>${wp.done}/${wp.total}</b></div></div>
    ${isTrain ? `<div class="hero-bar"><div style="width:${wp.ratio * 100}%"></div></div>` : ''}
    ${d.workout?.converted ? `<p class="note">Séance convertie en récupération (${esc(d.workout.converted)}). Aucun point perdu.</p>` : ''}
    ${express ? '<p class="note">Version express : 3 exercices × 2 séries. Elle vaut 80 % des points. Mieux que rien, moins que tout.</p>' : ''}
    ${!isTrain ? '<p class="small muted">Jour planifié sans séance lourde : aucun point d\'entraînement perdu. Les pas comptent toujours.</p>' : ''}
  </section>
  ${isTrain ? (() => { const w = d.workout || {}; const min = Math.round(workoutMinutes(d, prog)); const measured = !!(w.startAt && w.endAt); const prev = prevSameSession(s, prog, k); const vol = sessionVolume(d, prog);
    return `<section class="card form" id="sp-timing"><div class="card-h"><h3>Chrono & ressenti</h3>${k === today && !w.startAt ? '<button class="btn primary sm" data-act="sp-start">Démarrer</button>' : k === today && w.startAt && !w.endAt ? '<button class="btn primary sm" data-act="sp-end">Terminer</button>' : ''}</div>
      <div class="grid2"><label>Début<input type="time" value="${w.startAt || ''}" data-chg="sp-time" data-f="startAt" ${editable ? '' : 'disabled'}></label><label>Fin<input type="time" value="${w.endAt || ''}" data-chg="sp-time" data-f="endAt" ${editable ? '' : 'disabled'}></label></div>
      <div class="grid3 kpis"><div><span>Durée</span><b>${min} min</b><small>${measured ? 'mesurée' : 'estimée'}</small></div><div><span>Dépense</span><b>≈ ${sessionKcal(prog.met, s.profile.weight, min)}</b><small>kcal (non rajoutées)</small></div><div><span>Volume</span><b>${vol.toLocaleString('fr-FR')}</b><small>kg × reps</small></div></div>
      <div class="sc10"><div class="row between"><span>Effort perçu (RPE)</span><b>${w.rpe != null ? w.rpe + '/10' : '—'}</b></div><div class="s10">${Array.from({ length: 10 }, (_, x) => x + 1).map((v) => `<button class="${w.rpe === v ? 'on' : ''} ${w.rpe != null && v <= w.rpe ? 'fill' : ''}" data-act="sp-rpe" data-v="${v}" ${editable ? '' : 'disabled'}>${v}</button>`).join('')}</div><small class="muted">1 = très facile · 7-8 = dur, 2-3 reps en réserve · 10 = maximal</small></div>
      ${prev ? `<p class="small">Séance précédente (${fmtDate(prev.k, false)}) : volume ${prev.v.toLocaleString('fr-FR')} kg, ${prev.min} min${prev.rpe ? ', RPE ' + prev.rpe : ''}.${vol > 0 ? ` <b class="${vol >= prev.v ? 'green' : 'red'}">${vol >= prev.v ? '+' : ''}${vol - prev.v} kg de volume</b>` : ''}</p>` : '<p class="fine">Note charges et répétitions : la comparaison avec ta séance précédente apparaîtra ici.</p>'}
    </section>`; })() : ''}
  ${prog.v60 ? amBlock(s, prog, d, k) : ''}
  <ul class="exlist">${exList}</ul>
  ${isTrain && editable && k === today && wp.ratio < 1 && !d.workout?.converted ? `<div class="row gap-s wrap"><button class="btn ghost grow" data-act="postpone">Reporter</button><button class="btn ghost grow" data-act="excuse">J'ai une excuse</button>${prog.type === 'muscu' && !express ? '<button class="btn ghost grow" data-act="express">Version express</button>' : ''}</div>` : ''}
  ${isTrain && wp.ratio >= 1 ? `<p class="good center">Séance terminée. ${esc(pick(LINES.sessionDone, dn))}</p>` : ''}
  <p class="fine">Calories du sport : estimations (MET × poids × durée), non ajoutées à ton budget alimentaire.</p>`;
}

function renderCardio(s) {
  const k = dateKey(); const d = s.days[k] || store.emptyDay();
  const total = (d.cardio || []).reduce((a, c) => a + (c.kcal || 0), 0);
  return `<section class="card"><h3>Ajouter du cardio</h3>
    <form id="cardio" class="form" data-submit="cardio-add">
      <div class="seg sm" data-radio="type">${CARDIO_TYPES.map(([id, l], x) => `<label><input type="radio" name="type" value="${id}" ${x === 0 ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <div class="grid2"><label>Durée (min)<input name="min" type="number" inputmode="numeric" min="1" max="300" value="30" required></label>
      <label>Intensité<select name="int">${INTENSITIES.map((l, x) => `<option value="${x}" ${x === 1 ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <p class="small muted">Repères : tapis incliné 8-12 % à 5 km/h = modérée · course facile = modérée · intervalles = élevée.</p>
      <button class="btn primary block">Ajouter</button></form></section>
  <section class="card"><div class="card-h"><h3>Aujourd'hui</h3><span class="small muted">≈ ${total} kcal (estim.)</span></div>
    ${(d.cardio || []).length ? `<ul class="foods">${d.cardio.map((c, x) => `<li><div class="food-main"><span class="fn">${esc(CARDIO_TYPES.find((t) => t[0] === c.type)?.[1] || c.type)} · ${c.min} min</span><span class="fq">Intensité ${INTENSITIES[c.int].toLowerCase()} · ≈ ${c.kcal} kcal</span></div><button class="iconbtn sm" data-act="cardio-del" data-i="${x}" aria-label="Supprimer">${icon('trash')}</button></li>`).join('')}</ul>` : '<p class="muted small">Aucun cardio noté aujourd\'hui.</p>'}
    <p class="fine">Ces calories ne s'ajoutent pas à ton objectif alimentaire.</p></section>
  <section class="card"><h3>Marche quotidienne</h3><p class="small">Objectif : ${(s.profile.stepsGoal || 10000).toLocaleString('fr-FR')} pas par jour, chaque jour, repos compris. C'est le levier le plus sûr pour la perte de graisse. Note tes pas et ta distance dans l'onglet Suivi (chiffres de l'app Santé).</p></section>`;
}

function renderProgram(s) {
  if (v60(s)) return renderProgram60(s);
  const ci = challengeIndex(s);
  const rows = Array.from({ length: challengeDays(s) }, (_, x) => {
    const p = programDay(s.profile, x + 1); const k = keyForIndex(s, x + 1); const d = s.days[k];
    const wp = workoutProgress(d, p); const isT = isTrainingType(p.type);
    const status = !isT ? 'planifié' : d?.workout?.converted ? 'converti' : wp.ratio >= 1 ? 'fait ✓' : x + 1 < ci ? (wp.ratio >= 0.5 ? 'partiel' : 'manqué') : x + 1 === ci ? 'aujourd\'hui' : 'à venir';
    return `<li class="t-${p.type} ${status === 'manqué' ? 'ko' : status.startsWith('fait') ? 'ok' : ''}"><button data-act="sp-open" data-v="${x + 1}"><span class="dn">J${x + 1}</span><span class="grow"><b>${esc(p.title)}</b><small>${fmtDate(k)} · ~${p.duration} min</small></span><span class="pill">${status}</span></button></li>`;
  });
  const remaining = Array.from({ length: challengeDays(s) }, (_, x) => programDay(s.profile, x + 1)).filter((p, x) => isTrainingType(p.type) && x + 1 >= Math.max(1, ci)).length;
  return `<section class="card"><div class="row between"><b>${remaining} séance(s) restante(s)</b><span class="small muted">progression semaine 2 : +charge ou +reps</span></div></section><ul class="proglist">${rows.join('')}</ul>`;
}

function renderHistory(s) {
  const perEx = {};
  for (const k of Object.keys(s.days).sort()) {
    const i = challengeIndex(s, k); if (i < 1) continue;
    const prog = programDay(s.profile, programIndex(s, i));
    prog.ex.forEach((e, idx) => {
      if (!e.load) return;
      const sets = s.days[k].workout?.ex?.[idx]?.sets?.filter((x) => x && num(x.kg) != null);
      if (!sets?.length) return;
      const top = Math.max(...sets.map((x) => num(x.kg)));
      const vol = sets.reduce((a, x) => a + (num(x.kg) || 0) * (num(x.reps) || 0), 0);
      (perEx[e.name] = perEx[e.name] || []).push({ k, i, top, vol, sets });
    });
  }
  const names = Object.keys(perEx);
  if (!names.length) return '<section class="card"><p class="muted">Aucune charge enregistrée. Note tes kilos et tes répétitions pendant la séance : ils apparaîtront ici avec ta progression.</p></section>';
  return names.map((n, x) => { const a = perEx[n]; const first = a[0], last = a[a.length - 1]; const diff = last.top - first.top;
    return `<section class="card"><div class="card-h"><h3>${esc(n)}</h3><span class="${diff > 0 ? 'green' : 'muted'} small">${diff > 0 ? '+' : ''}${diff} kg</span></div>
    ${a.length > 1 ? lineChart(a.map((r) => ({ x: r.i, y: r.top, label: `J${r.i} : ${r.top} kg (volume ${r0(r.vol)} kg)` })), { id: 'h' + x, unit: ' kg', height: 120, yPad: 2 }) : ''}
    <ul class="hist">${a.slice().reverse().map((r) => `<li><span>${fmtDate(r.k)}</span><span>${r.sets.map((z) => `${z.kg}×${z.reps ?? '?'}`).join(' · ')}</span></li>`).join('')}</ul></section>`; }).join('');
}


// ——— 60 DAYS : cardio du matin, programme modifiable, physique ———
function amBlock(s, prog, d, k) {
  const fat = fatigue(d);
  const am = prog.am; const done = (d.cardio || []).filter((c) => ['course', 'marche_rapide', 'marche'].includes(c.type));
  return `${fat.level !== 'ok' ? `<p class="note warn">${esc(fat.advice)} <small>(${esc(fat.reasons.join(', '))})</small></p>` : ''}
  <section class="card am-block" id="sp-am"><div class="card-h"><h3>${icon('sun')} Matin</h3>${am ? `<span class="small muted">~${am.min} min</span>` : ''}</div>
    ${am ? `<b>${esc(am.title)}</b><p class="small muted">${esc(am.desc)}</p>` : `<p class="small muted">${prog.rest ? 'Repos complet : pas de cardio, pas de muscu. Marche légère autorisée.' : prog.recovery ? 'Récupération active facultative : 30 min de marche tranquille ou mobilité.' : 'Pas de cardio prévu ce matin.'}</p>`}
    ${done.length ? `<ul class="foods">${done.map((c) => `<li><div class="food-main"><span class="fn">${esc(CARDIO_LABEL[c.type] || c.type)} · ${c.km ? String(c.km).replace('.', ',') + ' km · ' : ''}${c.min} min</span><span class="fq">${c.km ? fmtPace(paceOf(c.km, c.min)) : ''}</span></div></li>`).join('')}</ul>` : ''}
    ${k <= dateKey() ? `<button class="btn ${done.length ? 'ghost' : 'primary'} block sm" data-act="c60-open" data-k="${k}" data-kind="${am?.kind || 'marche'}" data-min="${am?.min || 30}">${done.length ? 'Ajouter une autre séance' : 'Enregistrer ma séance du matin'}</button>` : ''}</section>
  ${prog.pm ? `<h3 class="sec-title">${icon('moon')} Soir · ${esc(prog.pm.title)}</h3>` : ''}`;
}

function renderCardio60(s) {
  const all = []; for (const k of Object.keys(s.days)) (s.days[k].cardio || []).forEach((c, x) => all.push({ ...c, k, x }));
  all.sort((a, b) => (b.k + (b.t || 0)).localeCompare(a.k + (a.t || 0)));
  const kg = kgOf(s);
  const ci = challengeIndex(s); const N = challengeDays(s);
  const weeks = Array.from({ length: Math.ceil(N / 7) }, (_, w) => { let km = 0; for (let i = w * 7 + 1; i <= Math.min(N, w * 7 + 7); i++) km += kmOf(s.days[keyForIndex(s, i)]); return { x: 'S' + (w + 1), v: Math.round(km * 10) / 10, tip: `Semaine ${w + 1} : ${km.toFixed(1)} km`, cls: w + 1 === weekOf(Math.max(1, ci)) ? 'mid' : 'ok' }; });
  const runs = all.filter((c) => c.type === 'course' && c.km > 0 && c.min > 0).sort((a, b) => a.k.localeCompare(b.k));
  const tot = all.reduce((a, c) => a + (Number(c.km) || 0), 0);
  return `<section class="card form"><h3>Enregistrer une séance</h3>${cardioForm(dateKey(), 'course', 30)}</section>
  <section class="card"><div class="card-h"><h3>Kilomètres par semaine</h3><span class="small muted">${tot.toFixed(1).replace('.', ',')} km au total</span></div>${barChart(weeks, { id: 'kmw', slots: weeks.length, max: Math.max(10, ...weeks.map((w) => w.v)) })}
    <p class="small muted">Objectif hebdomadaire : 3 courses + 2 marches rapides. Progression d'environ 10 % par semaine, semaines 4 et 8 allégées.</p></section>
  ${runs.length > 1 ? `<section class="card"><h3>Allure en course</h3>${lineChart(runs.map((r, i) => ({ x: i + 1, y: Math.round(paceOf(r.km, r.min) * 100) / 100, label: `${fmtDate(r.k, false)} : ${fmtPace(paceOf(r.km, r.min))} (${r.km} km)` })), { id: 'pace', xMax: runs.length, unit: ' min/km', yPad: 0.3 }).replace(/>J(\d+)</g, '>#$1<')}<p class="fine">Plus bas = plus rapide.</p></section>` : ''}
  <section class="card"><h3>Historique</h3>${all.length ? `<ul class="cardio-hist" id="c60-hist">${all.map((c) => { const kc = c.kcal ?? (c.km || c.min ? cardioKcal60(c.type, Number(c.km) || 0, Number(c.min) || 0, kg) : null);
    return `<li><div class="grow"><b>${esc(CARDIO_LABEL[c.type] || (CARDIO_TYPES.find((t) => t[0] === c.type)?.[1]) || c.type)}${c.historic ? ' <span class="pill green">1re séance</span>' : ''}</b>
    <small class="muted">${fmtDate(c.k)} · ${c.km ? String(c.km).replace('.', ',') + ' km · ' : ''}${c.min} min${c.km ? ' · ' + fmtPace(paceOf(c.km, c.min)) : ''}${c.rpe ? ` · difficulté ${c.rpe}/10` : ''}${kc ? ` · ≈ ${kc} kcal` : ''}</small>
    ${c.comment ? `<small>${esc(c.comment)}</small>` : ''}</div><button class="iconbtn sm" data-act="c60-del" data-k="${c.k}" data-i="${c.x}" aria-label="Supprimer">${icon('trash')}</button></li>`; }).join('')}</ul>` : '<p class="small muted">Aucune séance enregistrée.</p>'}
    <p class="fine">Calories estimées (course ≈ 1 kcal/kg/km, marche rapide ≈ 0,55) ${kg ? `avec ${String(kg).replace('.', ',')} kg` : ': calculées dès que ton poids réel est saisi'}. Non ajoutées au budget alimentaire.</p></section>`;
}
function cardioForm(k, kind, min) {
  return `<form id="c60" data-submit="c60-add"><div class="seg sm" data-radio="type">${CARDIO_KINDS.map(([id, l]) => `<label><input type="radio" name="type" value="${id}" ${id === kind ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <div class="grid3"><label>Date<input name="date" type="date" value="${k}" max="${dateKey()}" required></label><label>Distance (km)<input name="km" inputmode="decimal" placeholder="5,71"></label><label>Durée (min)<input name="min" type="number" inputmode="numeric" min="1" max="400" value="${min}" required></label></div>
    <label>Difficulté perçue (1-10)<input name="rpe" type="range" min="1" max="10" value="5" oninput="this.nextElementSibling.textContent=this.value+'/10'"><b class="small">5/10</b></label>
    <label>Commentaire<input name="comment" maxlength="300" placeholder="Sensations, météo, douleur…"></label>
    <button class="btn primary block">Enregistrer</button></form>`;
}

function renderProgram60(s) {
  const ci = challengeIndex(s); const N = challengeDays(s);
  const rows = Array.from({ length: N }, (_, x) => { const i = x + 1; const p = programDay(s.profile, i); const k = keyForIndex(s, i); const d = s.days[k];
    const pmOk = p.pm && (d?.workout?.completedAt || d?.workout?.converted); const amOk = p.am && (d?.cardio || []).some((c) => ['course', 'marche_rapide'].includes(c.type));
    return `${x % 7 === 0 ? `<li class="wk-h">Semaine ${p.week}${p.deload ? ' · allégée' : ''} · phase ${p.phase}</li>` : ''}<li class="t-${p.type} ${i === ci ? 'today' : ''}"><button data-act="sp-open" data-v="${i}"><span class="dn">J${i}</span><span class="grow"><b>${p.am ? esc(p.am.title) + (amOk ? ' ✓' : '') : p.rest ? 'Repos complet' : p.recovery ? 'Récupération active' : '—'}</b><small>${fmtDate(k)}${p.pm ? ` · soir : ${esc(p.pm.title)}${pmOk ? ' ✓' : ''}` : ''}</small></span></button></li>`; });
  return `<section class="card"><p class="small">Semaine type : <b>3 courses + 2 marches rapides</b> le matin, <b>4 séances de musculation</b> le soir (haut / bas / haut / bas), <b>1 repos complet</b>, 1 jour de récupération active. Semaines 4 et 8 allégées.</p></section><ul class="proglist">${rows.join('')}</ul>`;
}

function renderEdit(s) {
  const S = sessions60(); const code = state.editCode in S ? state.editCode : 'HA'; const ses = S[code];
  return `<div class="hscroll chips">${Object.keys(DEFAULT_SESSIONS).map((c) => `<button class="chip-s ${c === code ? 'on' : ''}" data-act="pe-code" data-v="${c}">${esc(S[c].title.split(' — ')[0])}${c.endsWith('A') ? ' A' : ' B'}</button>`).join('')}</div>
  <section class="card form" id="pe"><label>Nom de la séance<input value="${esc(ses.title)}" data-chg="pe-title" data-c="${code}"></label>
    <ul class="pe-list">${ses.ex.map((e, i) => `<li><input value="${esc(e.name)}" data-chg="pe-ex" data-c="${code}" data-i="${i}" data-f="name" aria-label="Exercice">
      <div class="grid4"><label>Séries<input type="number" min="1" max="10" value="${e.sets}" data-chg="pe-ex" data-c="${code}" data-i="${i}" data-f="sets"></label><label>Reps<input value="${esc(e.reps)}" data-chg="pe-ex" data-c="${code}" data-i="${i}" data-f="reps"></label>
      <label>Repos (s)<input type="number" min="0" max="600" step="15" value="${e.rest}" data-chg="pe-ex" data-c="${code}" data-i="${i}" data-f="rest"></label><label>Charge<select data-chg="pe-ex" data-c="${code}" data-i="${i}" data-f="load"><option value="1" ${e.load ? 'selected' : ''}>oui</option><option value="0" ${e.load ? '' : 'selected'}>non</option></select></label></div>
      <div class="row gap-s"><button class="btn ghost sm" data-act="pe-move" data-c="${code}" data-i="${i}" data-v="-1" ${i ? '' : 'disabled'}>↑</button><button class="btn ghost sm" data-act="pe-move" data-c="${code}" data-i="${i}" data-v="1" ${i < ses.ex.length - 1 ? '' : 'disabled'}>↓</button><button class="btn ghost sm" data-act="pe-del" data-c="${code}" data-i="${i}">${icon('trash')} Retirer</button></div></li>`).join('')}</ul>
    <button class="btn ghost block sm" data-act="pe-add" data-c="${code}">${icon('plus')} Ajouter un exercice</button>
    <p class="small muted">Durée estimée : ~${estimateDuration60(ses.ex)} min. Les charges se notent pendant la séance ; l'historique des performances est dans l'onglet Historique.</p>
    <button class="btn ghost block sm" data-act="pe-reset" data-c="${code}">Rétablir la séance d'origine</button></section>
  <p class="fine">Les modifications s'appliquent aux prochaines séances. Les séances déjà commencées gardent leur version.</p>`;
}

function renderPhysique(s) {
  const p = s.profile; const ws = weightSeries(s).filter((x) => x.i >= 1);
  const pts = ws.map((x) => ({ x: x.i, y: x.w, label: `J${x.i} (${fmtDate(x.k, false)}) : ${x.w} kg` }));
  const last = ws[ws.length - 1]; const ref = p.startWeight || ws[0]?.w;
  const act = ACTIVITY ? (Array.isArray(ACTIVITY) ? ACTIVITY : Object.entries(ACTIVITY).map(([k, v]) => [k, v.label || v.l || k])) : [];
  return `<section class="card" id="phys"><div class="grid3 kpis"><div><span>Départ</span><b>${p.startWeight ? String(p.startWeight).replace('.', ',') + ' kg' : '—'}</b><small>${p.startWeight ? '' : 'à saisir'}</small></div><div><span>Actuel</span><b>${last ? String(last.w).replace('.', ',') + ' kg' : '—'}</b><small>${last ? fmtDate(last.k, false) : 'aucune pesée'}</small></div><div><span>Objectif</span><b>${p.goalWeight} kg</b><small>${last ? `${(last.w - p.goalWeight).toFixed(1).replace('.', ',')} kg restants` : ''}</small></div></div>
    ${lineChart(pts, { id: 'phw', target: p.goalWeight, unit: ' kg' })}
    ${ref && last ? `<p class="small muted">Variation depuis le départ : ${(last.w - ref).toFixed(1).replace('.', ',')} kg.</p>` : ''}
    <button class="btn ghost block sm" data-act="nav" data-v="body">Mensurations, tour de taille et photos avant / après</button></section>
  <section class="card form" id="phys-form"><h3>${p.confirmed60 ? 'Mon profil' : 'Confirme ton profil'}</h3>
    ${p.confirmed60 ? '' : '<p class="note">Tes objectifs caloriques sont <b>provisoires</b> : ils seront recalculés dès que tu auras saisi ton poids de départ réel, ta taille, ton âge et ton activité.</p>'}
    <form data-submit="phys-save"><div class="grid2"><label>Poids de départ réel (kg)<input name="startWeight" inputmode="decimal" value="${p.startWeight ?? ''}" placeholder="pesée à jeun" required></label><label>Taille (cm)<input name="height" type="number" min="120" max="230" value="${p.height ?? ''}" required></label></div>
      <div class="grid2"><label>Âge<input name="age" type="number" min="14" max="90" value="${p.age ?? ''}" required></label><label>Activité (hors sport)<select name="activity">${act.map(([k, l]) => `<option value="${k}" ${p.activity === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>
      <label>Poids objectif (kg)<input name="goalWeight" inputmode="decimal" value="${p.goalWeight ?? 70}"></label>
      <button class="btn primary block">Enregistrer et calculer mes objectifs</button></form>
    <p class="fine">Le déficit reste modéré (perte de gras en gardant le muscle) : jamais sous le métabolisme de base.</p></section>`;
}

export const actions60 = {
  'c60-open'(el) { sheet(`<h3>Séance du matin</h3>${cardioForm(el.dataset.k, el.dataset.kind, el.dataset.min)}`); return false; },
  'c60-add'(form) {
    const fd = new FormData(form); const km = num(fd.get('km')); const min = num(fd.get('min')); const date = fd.get('date') || dateKey();
    if (!min || min <= 0 || min > 400) { toast('Durée invalide', 'bad'); return false; }
    if (km != null && (km < 0 || km > 100)) { toast('Distance invalide', 'bad'); return false; }
    if (date > dateKey()) { toast('Date future impossible', 'bad'); return false; }
    const c = { id: 'c_' + Date.now(), type: fd.get('type'), km: km || null, min, rpe: Number(fd.get('rpe')) || null, comment: String(fd.get('comment') || '').trim(), kcal: null, t: Date.now() };
    store.update(() => { store.day(date).cardio.push(c); });
    if (form.closest('#sheet')) closeSheet();
    toast(`Séance enregistrée${km ? ` : ${fmtPace(paceOf(km, min))}` : ''}`, 'good');
  },
  async 'c60-del'(el) {
    if (!(await confirmSheet('Supprimer cette séance ?', 'Elle sera retirée de l\'historique et des statistiques.', 'Supprimer', true))) return false;
    await store.backupState('avant-suppression-cardio');
    store.update(() => { store.day(el.dataset.k).cardio.splice(Number(el.dataset.i), 1); });
  },
  'pe-code'(el) { state.editCode = el.dataset.v; },
  'pe-title'(el) { editSes(el.dataset.c, (x) => { x.title = el.value.trim() || x.title; }); return false; },
  'pe-ex'(el) { const f = el.dataset.f; let v = el.value; if (f === 'sets') v = Math.max(1, Math.min(10, Number(v) || 1)); if (f === 'rest') v = Math.max(0, Number(v) || 0); if (f === 'load') v = v === '1'; if (f === 'name' && !String(v).trim()) return false;
    editSes(el.dataset.c, (x) => { x.ex[el.dataset.i][f] = v; }); return f === 'load' || f === 'sets' ? undefined : false; },
  'pe-add'(el) { editSes(el.dataset.c, (x) => { x.ex.push({ id: 'x' + Date.now(), name: 'Nouvel exercice', sets: 3, reps: '10-12', rest: 90, cue: '', load: true }); }); },
  'pe-move'(el) { const i = Number(el.dataset.i); const j = i + Number(el.dataset.v); editSes(el.dataset.c, (x) => { [x.ex[i], x.ex[j]] = [x.ex[j], x.ex[i]]; }); },
  async 'pe-del'(el) { if (!(await confirmSheet('Retirer cet exercice ?', 'Il disparaît des prochaines séances. Les séances passées gardent leurs données.', 'Retirer', true))) return false; editSes(el.dataset.c, (x) => { x.ex.splice(Number(el.dataset.i), 1); }); },
  async 'pe-reset'(el) { if (!(await confirmSheet('Rétablir la séance d\'origine ?', 'Tes modifications de cette séance seront annulées.', 'Rétablir'))) return false; store.update((s) => { if (s.program60?.sessions) delete s.program60.sessions[el.dataset.c]; }); },
  'phys-save'(form) {
    const fd = new FormData(form); const sw = num(fd.get('startWeight')); const h = num(fd.get('height')); const a = num(fd.get('age')); const g = num(fd.get('goalWeight')) || 70;
    if (!sw || sw < 35 || sw > 250) { toast('Poids de départ invalide', 'bad'); return false; }
    if (!h || h < 120 || h > 230 || !a || a < 14 || a > 90) { toast('Taille ou âge invalide', 'bad'); return false; }
    store.update((s) => { confirmProfile(s, { startWeight: sw, height: h, age: a, activity: fd.get('activity') || s.profile.activity, goalWeight: g }); const d0 = s.days[s.profile.startDate]; if (d0 && d0.weight == null && dateKey() === s.profile.startDate) d0.weight = sw; });
    toast('Profil confirmé : objectifs recalculés', 'good');
  },
};
function editSes(code, fn) {
  store.update((s) => { s.program60 = s.program60 || { sessions: {} }; s.program60.sessions = s.program60.sessions || {};
    const cur = s.program60.sessions[code] || JSON.parse(JSON.stringify(DEFAULT_SESSIONS[code])); fn(cur); s.program60.sessions[code] = cur; setProgramNow(s); });
}
function setProgramNow(s) { setProgram60(s.program60); }

function wk() { const s = store.get(); return keyForIndex(s, state.day); }

export const actions = {
  'sp-tab'(el) { state.tab = el.dataset.v; },
  'sp-day'(el) { state.day = Number(el.dataset.v); },
  'sp-open'(el) { state.day = Number(el.dataset.v); state.tab = 'jour'; window.scrollTo(0, 0); },
  'ex-done'(el) {
    const i = el.dataset.i; const k = wk();
    store.update((s) => {
      const d = store.day(k); const prog = withSnap(programDay(s.profile, state.day), d); snap(d, prog); const e = (d.workout.ex[i] = d.workout.ex[i] || { sets: [] }); e.done = !e.done;
      if (workoutProgress(d, prog).ratio >= (d.workout.express ? 0.8 : 1) && !d.workout.completedAt) { d.workout.completedAt = Date.now(); setTimeout(() => toast('Séance terminée. Bien. Recommence demain.', 'good'), 50); }
    });
  },
  'set-ok'(el) {
    const { i, si } = el.dataset; const k = wk(); let on = false;
    store.update((s) => {
      const d = store.day(k); const prog = withSnap(programDay(s.profile, state.day), d); snap(d, prog); const e = (d.workout.ex[i] = d.workout.ex[i] || { sets: [] }); e.sets = e.sets || [];
      e.sets[si] = { ...(e.sets[si] || {}), ok: !e.sets[si]?.ok }; on = e.sets[si].ok;
      const ex = prog.ex[i];
      const n = d.workout.express && prog.type === 'muscu' && i < 3 ? 2 : ex.sets;
      const all = Array.from({ length: n }, (_, x) => e.sets[x]?.ok).every(Boolean);
      if (all && !e.done) e.done = true;
      if (!d.workout.startAt && k === dateKey()) d.workout.startAt = nowHHMM();
      if (workoutProgress(d, prog).ratio >= (d.workout.express ? 0.8 : 1) && !d.workout.completedAt) { d.workout.completedAt = Date.now(); if (!d.workout.endAt && k === dateKey()) d.workout.endAt = nowHHMM(); setTimeout(() => toast('Séance terminée. Bien. Note ton RPE.', 'good'), 50); }
    });
    if (on) startRest(Number(el.dataset.rest));
  },
  'sp-start'() { store.update(() => { store.day(wk()).workout.startAt = nowHHMM(); }); toast('Séance démarrée. Chrono lancé.'); },
  'sp-end'() { store.update(() => { store.day(wk()).workout.endAt = nowHHMM(); }); toast('Séance terminée. Note ton effort perçu.', 'good'); },
  'sp-time'(el) { store.update(() => { store.day(wk()).workout[el.dataset.f] = el.value || null; }); },
  'sp-rpe'(el) { store.update(() => { const w = store.day(wk()).workout; const v = Number(el.dataset.v); w.rpe = w.rpe === v ? null : v; }); },
  'set-val'(el) {
    const { i, si, f } = el.dataset; const v = num(el.value); const k = wk();
    store.update((s) => { const d = store.day(k); snap(d, withSnap(programDay(s.profile, state.day), d)); const e = (d.workout.ex[i] = d.workout.ex[i] || { sets: [] }); e.sets = e.sets || []; e.sets[si] = { ...(e.sets[si] || {}), [f]: v }; }, { silent: true });
    return false; // pas de re-rendu pendant la saisie : sinon le champ suivant (reps) perd sa valeur et le clavier iOS se ferme
  },
  postpone() {
    let n = 0;
    store.update(() => { const d = store.day(); d.workout.postponed = (d.workout.postponed || 0) + 1; n = d.workout.postponed; });
    const text = pick(LINES.postponed, n + new Date().getDate());
    const p = sheet(`<h3>Report n°${n}</h3><p class="coach-msg">${esc(text)}</p><form id="pp" class="form"><label>Nouvelle heure, précise<input type="time" name="t" value="${String(new Date().getHours() + 1).padStart(2, '0')}:00"></label><button class="btn primary block">Je m'engage sur cette heure</button></form>`);
    p.querySelector('#pp').addEventListener('submit', (e) => { e.preventDefault(); const t = new FormData(e.target).get('t');
      store.update((s) => { const r = s.settings.reminders.find((x) => x.id === 'seance_nv'); store.day().workout.newTime = t; s.settings.lastFired[`${dateKey()}:seance_nv`] = 0; if (r) r.todayAt = { k: dateKey(), t }; });
      closeSheet(); toast(`Engagement : ${t}. Je te le rappellerai.`); });
    return false;
  },
  excuse() {
    const p = sheet(`<h3>Vas-y, je t'écoute.</h3><div class="results-list">${EXCUSES.map(([id, l]) => `<button class="res" data-e="${id}"><span>${l}</span></button>`).join('')}</div>`);
    p.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-e]'); if (!b) return;
      const s = store.get(); const r = excuseReply(b.dataset.e, s);
      store.update(() => { store.day().excuses.push({ type: b.dataset.e, t: Date.now() }); });
      p.innerHTML = `<div class="sheet-grip"></div><h3>Le coach</h3><p class="coach-msg">${esc(r.text)}</p>
        ${r.action === 'convert' ? '<button class="btn primary block" data-x="convert">Convertir en récupération</button>' : ''}
        ${r.action === 'express' ? '<button class="btn primary block" data-x="express">Passer en version express</button>' : ''}
        <button class="btn ghost block" data-x="close">${r.action ? 'Non, je fais la séance complète' : 'Compris, j\'y vais'}</button>`;
      p.querySelector('[data-x="convert"]')?.addEventListener('click', () => { store.update(() => { store.day().workout.converted = b.dataset.e === 'malade' ? 'maladie' : 'douleur'; }); closeSheet(); });
      p.querySelector('[data-x="express"]')?.addEventListener('click', () => { store.update(() => { store.day().workout.express = true; }); closeSheet(); });
      p.querySelector('[data-x="close"]').addEventListener('click', closeSheet);
    });
    return false;
  },
  express() { store.update(() => { store.day().workout.express = true; }); toast('Version express activée : 3 exercices, 2 séries.'); },
  'cardio-add'(form) {
    const fd = new FormData(form); const min = num(fd.get('min'));
    if (!min || min <= 0 || min > 300) { toast('Durée invalide', 'bad'); return; }
    const s = store.get(); const c = { type: fd.get('type'), min, int: Number(fd.get('int')), kcal: cardioKcal(fd.get('type'), Number(fd.get('int')), min, s.profile.weight), t: Date.now() };
    store.update(() => { store.day().cardio.push(c); }); toast(`Cardio ajouté : ≈ ${c.kcal} kcal (estimation)`, 'good');
  },
  'cardio-del'(el) { store.update(() => { store.day().cardio.splice(Number(el.dataset.i), 1); }); },
};
Object.assign(actions, actions60);
