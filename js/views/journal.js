// Journal du soir : 7 questions + notes, réflexion, gratitude, victoire, leçon. Historique complet, recherche par date ou mot-clé.
import * as store from '../store.js';
import { dateKey, addDays, esc, fmtDate, norm } from '../util.js';
import { icon, seg, toast } from '../ui.js';
import { challengeIndex } from '../score.js';
import { JOURNAL_QUESTIONS, JOURNAL_EXTRAS, journalAnswers } from '../discipline.js';
import { toCSV, downloadText } from '../csv.js';

export const state = { tab: 'soir', date: null, q: '', from: '', to: '' };
const ALL = [...JOURNAL_QUESTIONS, ...JOURNAL_EXTRAS];
const hasEntry = (d) => ALL.some(([f]) => String(d?.journal?.[f] || '').trim());

export function render() {
  const tabs = seg('jn-tab', [['soir', 'Bilan du soir'], ['hist', 'Historique']], state.tab);
  return `<header class="topbar"><div class="title">Journal</div></header>${tabs}${state.tab === 'hist' ? renderHist() : renderDay()}`;
}

function renderDay() {
  const s = store.get(); const today = dateKey(); const k = state.date && state.date <= today ? state.date : today;
  const J = s.days[k]?.journal || {}; const i = challengeIndex(s, k);
  const field = ([f, q], big) => `<label>${esc(q)}<textarea rows="${big ? 3 : 2}" data-chg="jn-field" data-live data-k="${k}" data-f="${f}" maxlength="4000">${esc(J[f] || '')}</textarea></label>`;
  return `<div class="daynav row between"><button class="iconbtn sm" data-act="jn-day" data-v="-1" aria-label="Jour précédent">${icon('back')}</button>
    <div class="center"><b>${k === today ? 'Ce soir' : fmtDate(k)}</b><div class="small muted">${i >= 1 ? `Jour ${i} · ` : ''}${journalAnswers(s.days[k])}/7 réponses</div></div>
    <button class="iconbtn sm flip" data-act="jn-day" data-v="1" ${k >= today ? 'disabled' : ''} aria-label="Jour suivant">${icon('back')}</button></div>
  <section class="card form" id="jn-form"><h3>Les 7 questions</h3>${JOURNAL_QUESTIONS.map((x) => field(x, true)).join('')}</section>
  <section class="card form"><h3>Pour aller plus loin</h3>${JOURNAL_EXTRAS.map((x) => field(x, false)).join('')}</section>
  <p class="fine">Enregistré automatiquement à chaque modification. 3 réponses ou plus valident la tâche « Bilan quotidien ».</p>`;
}

function renderHist() {
  const s = store.get(); const q = norm(state.q || '');
  let keys = Object.keys(s.days).filter((k) => hasEntry(s.days[k])).sort().reverse();
  if (state.from) keys = keys.filter((k) => k >= state.from); if (state.to) keys = keys.filter((k) => k <= state.to);
  if (q) keys = keys.filter((k) => ALL.some(([f]) => norm(String(s.days[k].journal[f] || '')).includes(q)));
  const hl = (t) => { const e = esc(t); if (!q) return e; const i = norm(t).indexOf(q); return i < 0 ? e : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length)); };
  return `<section class="card form"><form class="row gap-s" data-submit="jn-search"><input name="q" type="search" placeholder="Mot-clé" value="${esc(state.q)}" aria-label="Rechercher"><button class="btn primary sm">${icon('search')}</button></form>
    <div class="grid2"><label>Du<input type="date" value="${esc(state.from)}" data-chg="jn-range" data-f="from"></label><label>Au<input type="date" value="${esc(state.to)}" data-chg="jn-range" data-f="to"></label></div>
    <div class="row between"><span class="small muted">${keys.length} entrée(s)</span><button class="link" data-act="jn-csv">Exporter (CSV)</button></div></section>
  ${keys.length ? keys.map((k) => `<section class="card jn-entry"><div class="card-h"><h3>${fmtDate(k)}</h3><button class="link" data-act="jn-open" data-k="${k}">Modifier</button></div>
    ${ALL.filter(([f]) => String(s.days[k].journal[f] || '').trim()).map(([f, l]) => `<div class="jn-qa"><small>${esc(l)}</small><p>${hl(String(s.days[k].journal[f]))}</p></div>`).join('')}</section>`).join('') : '<section class="card"><p class="muted">Aucune entrée trouvée.</p></section>'}`;
}

export const actions = {
  'jn-tab'(el) { state.tab = el.dataset.v; },
  'jn-day'(el) { const t = dateKey(); const n = addDays(state.date || t, Number(el.dataset.v)); state.date = n > t ? t : n; },
  'jn-open'(el) { state.date = el.dataset.k; state.tab = 'soir'; window.scrollTo(0, 0); },
  'jn-field'(el) { store.update(() => { const d = store.day(el.dataset.k); d.journal = d.journal || {}; d.journal[el.dataset.f] = el.value; }, { silent: true }); return false; },
  'jn-search'(form) { state.q = form.q.value.trim(); },
  'jn-range'(el) { state[el.dataset.f] = el.value; },
  async 'jn-csv'() {
    const s = store.get(); const rows = Object.keys(s.days).filter((k) => hasEntry(s.days[k])).sort().map((k) => ({ date: k, ...s.days[k].journal }));
    await downloadText(`60days-journal-${dateKey()}.csv`, toCSV(rows, [['date', 'Date'], ...ALL])); toast('Journal exporté', 'good'); return false;
  },
};
