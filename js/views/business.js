// Nouveaux business : fiches d'idées, statut, tableau comparatif.
import * as store from '../store.js';
import { esc } from '../util.js';
import { icon, seg, sheet, closeSheet, toast, confirmSheet } from '../ui.js';
import { IDEA_STATUS, IDEA_LABEL, COMPETITION, newIdea, evaluate, compare, SORTS } from '../ideas.js';

export const state = { tab: 'liste', sort: 'score', filter: 'tous' };
const euro = (v) => `${Math.round(Number(v) || 0).toLocaleString('fr-FR')} €`;

export function render() {
  const s = store.get(); const ideas = s.ideas || [];
  const tabs = seg('bz-tab', [['liste', 'Idées'], ['compare', 'Comparatif']], state.tab);
  return `<header class="topbar"><div class="title">Business</div><button class="iconbtn" data-act="bz-new" aria-label="Nouvelle idée">${icon('plus')}</button></header>${tabs}
  ${!ideas.length ? '<section class="card"><p class="muted">Aucune idée enregistrée. Touche + pour en ajouter une.</p></section>' : state.tab === 'compare' ? renderCompare(ideas) : renderList(ideas)}
  <p class="fine">Montants = tes estimations. Le score /100 est indicatif (rentabilité, marge, difficulté, concurrence, délai) : il aide à comparer, il ne décide pas.</p>`;
}
function renderList(ideas) {
  const list = state.filter === 'tous' ? ideas : ideas.filter((i) => i.status === state.filter);
  return `<div class="hscroll chips">${[['tous', 'Toutes'], ...IDEA_STATUS].map(([v, l]) => `<button class="chip-s ${state.filter === v ? 'on' : ''}" data-act="bz-filter" data-v="${v}">${esc(l)}</button>`).join('')}</div>
  <ul class="ideas">${list.map((i) => { const e = evaluate(i); return `<li><button data-act="bz-edit" data-id="${i.id}"><div class="row between"><b>${esc(i.name || '(sans nom)')}</b><span class="pill st-${i.status}">${esc(IDEA_LABEL[i.status])}</span></div>
    <small class="muted">${esc(i.desc || '').slice(0, 120)}</small><small>Bénéfice estimé ${euro(e.profit)}/mois · marge ${e.margin ?? '—'} % · score ${e.score}/100</small></button></li>`; }).join('')}</ul>`;
}
function renderCompare(ideas) {
  const rows = compare(ideas, state.sort);
  return `<div class="hscroll chips">${SORTS.map(([v, l]) => `<button class="chip-s ${state.sort === v ? 'on' : ''}" data-act="bz-sort" data-v="${v}">Trier : ${esc(l)}</button>`).join('')}</div>
  <section class="card tablewrap"><table class="cmp-table" id="bz-table"><thead><tr><th>Idée</th><th>Statut</th><th>Invest.</th><th>Coûts/mois</th><th>CA/mois</th><th>Bénéfice</th><th>Marge</th><th>Rembours.</th><th>Difficulté</th><th>Lancement</th><th>Concurrence</th><th>Score</th></tr></thead>
    <tbody>${rows.map((r) => `<tr><td><b>${esc(r.name)}</b></td><td>${esc(IDEA_LABEL[r.status])}</td><td>${euro(r.invest)}</td><td>${euro(r.monthlyCost)}</td><td>${euro(r.revenue)}</td><td class="${r.ev.profit >= 0 ? 'green' : 'red'}">${euro(r.ev.profit)}</td><td>${r.ev.margin ?? '—'} %</td><td>${r.ev.payback != null ? r.ev.payback + ' mois' : '—'}</td><td>${r.difficulty}/5</td><td>${r.launchWeeks} sem.</td><td>${esc((COMPETITION.find((c) => c[0] === r.competition) || [])[1] || '')}</td><td><b>${r.ev.score}</b></td></tr>`).join('')}</tbody></table></section>`;
}
function form(i) {
  const v = (f, d = '') => esc(i?.[f] ?? d);
  return `<form class="form" id="bz-form"><label>Nom<input name="name" value="${v('name')}" required maxlength="120"></label>
    <label>Description<textarea name="desc" rows="2">${v('desc')}</textarea></label>
    <div class="grid3"><label>Investissement (€)<input name="invest" type="number" min="0" value="${v('invest', 0)}"></label><label>Coûts / mois (€)<input name="monthlyCost" type="number" min="0" value="${v('monthlyCost', 0)}"></label><label>Revenu potentiel / mois (€)<input name="revenue" type="number" min="0" value="${v('revenue', 0)}"></label></div>
    <div class="grid3"><label>Difficulté (1-5)<input name="difficulty" type="number" min="1" max="5" value="${v('difficulty', 3)}"></label><label>Lancement (semaines)<input name="launchWeeks" type="number" min="0" value="${v('launchWeeks', 4)}"></label>
      <label>Concurrence<select name="competition">${COMPETITION.map(([c, l]) => `<option value="${c}" ${(i?.competition || 'moyenne') === c ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="grid2"><label>Avantages<textarea name="pros" rows="2">${v('pros')}</textarea></label><label>Inconvénients<textarea name="cons" rows="2">${v('cons')}</textarea></label></div>
    <div class="grid2"><label>Statut<select name="status">${IDEA_STATUS.map(([s, l]) => `<option value="${s}" ${(i?.status || 'etudier') === s ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label>Décision<input name="decision" value="${v('decision')}"></label></div>
    <button class="btn primary block">${i ? 'Enregistrer' : 'Ajouter l\'idée'}</button></form>`;
}
function open(i) {
  const pnl = sheet(`<h3>${i ? esc(i.name) : 'Nouvelle idée'}</h3>${form(i)}${i ? '<button class="btn danger block sm" data-x="del">Supprimer</button>' : ''}`);
  const f = pnl.querySelector('#bz-form');
  f.addEventListener('submit', (e) => { e.preventDefault(); const o = Object.fromEntries(new FormData(f)); for (const k of ['invest', 'monthlyCost', 'revenue', 'difficulty', 'launchWeeks']) o[k] = Number(o[k]) || 0; o.difficulty = Math.max(1, Math.min(5, o.difficulty || 3));
    if (!o.name.trim()) return toast('Nom requis', 'bad');
    store.update((s) => { s.ideas = s.ideas || []; if (i) Object.assign(s.ideas.find((x) => x.id === i.id), o, { updatedAt: Date.now() }); else s.ideas.push(newIdea(o)); }); closeSheet(); toast('Idée enregistrée', 'good'); });
  pnl.querySelector('[data-x=del]')?.addEventListener('click', async () => { closeSheet(); await new Promise((r) => setTimeout(r, 250));
    if (!(await confirmSheet('Supprimer cette idée ?', 'Astuce : le statut « Abandonné » la garde en mémoire sans la supprimer.', 'Supprimer', true))) return;
    await store.backupState('avant-suppression-idee'); store.update((s) => { s.ideas = s.ideas.filter((x) => x.id !== i.id); }); });
}
export const actions = {
  'bz-tab'(el) { state.tab = el.dataset.v; },
  'bz-sort'(el) { state.sort = el.dataset.v; },
  'bz-filter'(el) { state.filter = el.dataset.v; },
  'bz-new'() { open(null); return false; },
  'bz-edit'(el) { open(store.get().ideas.find((x) => x.id === el.dataset.id)); return false; },
};
