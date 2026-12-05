// Discipline : tâches du jour par catégorie (cocher), personnalisation des tâches et de la pondération du score /100.
import * as store from '../store.js';
import { dateKey, addDays, esc, fmtDate } from '../util.js';
import { icon, toast, confirmSheet } from '../ui.js';
import { challengeIndex, challengeDays, keyForIndex, dayScore } from '../score.js';
import { CATS, CAT_LABEL, AUTO_HINT, DEFAULT_WEIGHTS, disc, normWeights, newTask, freshDiscipline } from '../discipline.js';
import { lineChart } from '../charts.js';

export const state = { date: null, edit: false };

export function render() {
  const s = store.get(); const today = dateKey();
  const k = state.date && state.date <= today ? state.date : today;
  const i = challengeIndex(s, k); const N = challengeDays(s);
  const sc = dayScore(s, k); const tasks = sc.tasks || [];
  const D = disc(s);
  const W = normWeights(D.weights, CATS.map(([c]) => c));
  const pts = []; for (let ii = 1; ii <= Math.min(N, challengeIndex(s, today)); ii++) { const kk = keyForIndex(s, ii); pts.push({ x: ii, y: dayScore(s, kk).total, label: `J${ii} (${fmtDate(kk, false)}) : ${dayScore(s, kk).total}/100` }); }
  const head = `<header class="topbar"><div class="title">Discipline</div><button class="iconbtn" data-act="dc-edit" aria-label="Personnaliser">${icon(state.edit ? 'check' : 'edit')}</button></header>`;
  if (state.edit) return head + renderEdit(s, D, W);
  return `${head}
  <div class="daynav row between"><button class="iconbtn sm" data-act="dc-day" data-v="-1" aria-label="Jour précédent">${icon('back')}</button>
    <div class="center"><b>${k === today ? 'Aujourd\'hui' : fmtDate(k)}</b><div class="small muted">${i >= 1 && i <= N ? `Jour ${i}/${N}` : ''}</div></div>
    <button class="iconbtn sm flip" data-act="dc-day" data-v="1" ${k >= today ? 'disabled' : ''} aria-label="Jour suivant">${icon('back')}</button></div>
  <section class="card dc-score" id="dc-score"><div class="row between"><div><small class="muted">Score du jour</small><div class="big-score">${sc.total}<small>/100</small></div></div>
    <div class="small muted right">${sc.done}/${sc.count} tâches</div></div>
    <div class="hero-bar"><div style="width:${sc.total}%"></div></div>
    <div class="catbars">${(sc.parts || []).map((p) => `<div><span>${esc(p.label)}</span><div class="pbar-track"><div class="pbar-fill" style="width:${p.max ? (p.pts / p.max) * 100 : 0}%"></div></div><b>${p.pts}/${p.max}</b></div>`).join('')}</div></section>
  ${CATS.map(([c, l]) => { const list = tasks.filter((t) => t.cat === c); if (!list.length) return '';
    return `<section class="card tasks" data-cat="${c}"><div class="card-h"><h3>${esc(l)}</h3><span class="small muted">${list.filter((t) => t.done).length}/${list.length} · ${W[c] ?? 0} pts</span></div>
    <ul class="tasklist">${list.map((t) => `<li class="${t.done ? 'done' : ''}"><button class="check ${t.done ? 'on' : ''}" data-act="dc-toggle" data-id="${esc(t.id)}" data-k="${k}" ${t.autoOk ? 'disabled' : ''} aria-label="${esc(t.label)}">${icon('check')}</button>
      <div class="grow"><b>${esc(t.label)}</b>${t.auto ? `<small class="muted">${t.autoOk ? 'validé automatiquement' : esc(AUTO_HINT[t.auto] || '')}${!t.autoOk ? ' · ou coche à la main' : ''}</small>` : ''}</div></li>`).join('')}</ul></section>`; }).join('')}
  <section class="card"><h3>${icon('chart')} Score sur ${N} jours</h3>${lineChart(pts, { id: 'dcs', target: 70, unit: '', yPad: 5 })}</section>
  <p class="fine">Tâches « auto » : cochées d'office quand les données le prouvent (séance notée, calories, sommeil…). Les prières ne comptent jamais dans ce score.</p>`;
}

function renderEdit(s, D, W) {
  return `<section class="card"><h3>Pondération du score</h3><p class="small muted">Poids relatifs par catégorie, ramenés automatiquement à 100 points.</p>
    <div class="weights">${CATS.map(([c, l]) => `<label><span>${esc(l)}</span><input type="range" min="0" max="50" step="5" value="${D.weights[c] ?? DEFAULT_WEIGHTS[c]}" data-chg="dc-weight" data-c="${c}"><b>${W[c]} pts</b></label>`).join('')}</div>
    <label class="form">Heure de réveil visée<input type="time" value="${esc(D.wakeTime || '06:30')}" data-chg="dc-wake"></label>
    <button class="btn ghost sm" data-act="dc-weights-reset">Pondération par défaut</button></section>
  ${CATS.map(([c, l]) => `<section class="card"><h3>${esc(l)}</h3><ul class="edit-tasks">${D.tasks.filter((t) => t.cat === c).map((t) => `<li class="${t.active ? '' : 'off'}">
      <label class="switch"><input type="checkbox" ${t.active ? 'checked' : ''} data-chg="dc-active" data-id="${esc(t.id)}"><span></span></label>
      <input type="text" value="${esc(t.label)}" data-chg="dc-label" data-id="${esc(t.id)}" aria-label="Nom de la tâche">
      ${t.builtin ? '' : `<button class="iconbtn sm" data-act="dc-del" data-id="${esc(t.id)}" aria-label="Supprimer">${icon('trash')}</button>`}</li>`).join('')}</ul>
    <form class="row gap-s" data-submit="dc-add" data-cat="${c}"><input name="label" placeholder="Nouvelle tâche" required maxlength="80"><button class="btn primary sm">${icon('plus')}</button></form></section>`).join('')}
  <p class="fine">Les tâches prédéfinies peuvent être renommées ou désactivées (jamais supprimées, pour garder l'historique lisible). Les tâches ajoutées peuvent être supprimées.</p>`;
}

export const actions = {
  'dc-edit'() { state.edit = !state.edit; },
  'dc-day'(el) { const t = dateKey(); const k = state.date || t; const n = addDays(k, Number(el.dataset.v)); state.date = n > t ? t : n; },
  'dc-toggle'(el) { store.update(() => { const d = store.day(el.dataset.k); d.tasks = d.tasks || {}; d.tasks[el.dataset.id] = !d.tasks[el.dataset.id]; }); },
  'dc-weight'(el) { store.update((s) => { s.discipline = s.discipline || freshDiscipline(); s.discipline.weights[el.dataset.c] = Number(el.value); }); },
  'dc-wake'(el) { if (!el.value) return false; store.update((s) => { s.discipline.wakeTime = el.value; }); },
  'dc-weights-reset'() { store.update((s) => { s.discipline.weights = { ...DEFAULT_WEIGHTS }; }); },
  'dc-active'(el) { store.update((s) => { const t = s.discipline.tasks.find((x) => x.id === el.dataset.id); if (t) t.active = el.checked; }); },
  'dc-label'(el) { const v = el.value.trim(); if (!v) { toast('Le nom ne peut pas être vide', 'bad'); return; } store.update((s) => { const t = s.discipline.tasks.find((x) => x.id === el.dataset.id); if (t) t.label = v; }, { silent: true }); return false; },
  'dc-add'(form) { const l = form.label.value.trim(); if (!l) return false; store.update((s) => { s.discipline.tasks.push(newTask(l, form.dataset.cat)); }); toast('Tâche ajoutée', 'good'); },
  async 'dc-del'(el) {
    if (!(await confirmSheet('Supprimer cette tâche ?', 'Elle disparaît de la liste et les scores des jours passés sont recalculés sans elle (les bilans déjà enregistrés ne changent pas). Pour garder l\'historique intact, désactive-la plutôt.', 'Supprimer', true))) return false;
    store.update((s) => { s.discipline.tasks = s.discipline.tasks.filter((x) => x.id !== el.dataset.id); });
  },
};
export { CAT_LABEL };
