// Bilans hebdomadaires automatiques (J7 … J56, J60) : générés à partir des données réelles et conservés.
import * as store from '../store.js';
import { dateKey, esc, fmtDate } from '../util.js';
import { icon, toast } from '../ui.js';
import { challengeIndex } from '../score.js';
import { REVIEW_DAYS, computeReview, dueReviews } from '../reviews.js';

export const state = { open: null };
const kg = (v) => (v == null ? '—' : String(v).replace('.', ',') + ' kg');

export function render() {
  const s = store.get(); const today = dateKey(); const ci = challengeIndex(s, today);
  const R = s.reviews || {};
  const items = REVIEW_DAYS.map((n) => { const saved = R[n]; const live = !saved && ci >= n - 6 && ci >= 1 ? computeReview(s, n) : null; return { n, saved, live, status: saved ? 'saved' : ci > n || (n === 60 && ci >= 60) ? 'due' : ci >= (REVIEW_DAYS[REVIEW_DAYS.indexOf(n) - 1] || 0) + 1 ? 'current' : 'future' }; });
  const cur = state.open != null ? items.find((x) => x.n === state.open) : items.find((x) => x.status === 'current') || [...items].reverse().find((x) => x.saved);
  return `<header class="topbar"><div class="title">Bilans</div></header>
  <div class="hscroll chips rv-chips">${items.map((x) => `<button class="chip-s ${cur?.n === x.n ? 'on' : ''} rv-${x.status}" data-act="rv-open" data-v="${x.n}">J${x.n}${x.saved ? ' ✓' : ''}</button>`).join('')}</div>
  ${cur ? reviewHTML(cur, ci) : '<section class="card"><p class="muted">Le premier bilan arrive à J7.</p></section>'}
  <p class="fine">Chaque bilan est enregistré automatiquement le lendemain du jour prévu et conservé tel quel. Un bilan en cours est provisoire et se met à jour avec tes données.</p>`;
}

function reviewHTML(x, ci) {
  const r = x.saved || x.live;
  if (!r) return `<section class="card"><h3>Bilan J${x.n}</h3><p class="muted">Disponible à partir de J${Math.max(1, x.n - 6)}.</p></section>`;
  return `<section class="card review" id="rv-${x.n}"><div class="card-h"><h3>Bilan J${x.n}</h3><span class="pill ${x.saved ? 'green' : ''}">${x.saved ? 'enregistré' : 'provisoire'}</span></div>
    <p class="small muted">Du ${fmtDate(r.from, false)} au ${fmtDate(r.to, false)} (${r.days} jours)${x.saved ? ` · enregistré le ${fmtDate(new Date(r.computedAt).toISOString().slice(0, 10), false)}` : ''}</p>
    <div class="grid3 kpis"><div><span>Discipline</span><b>${r.avg}/100</b><small>meilleur ${r.best}</small></div><div><span>Musculation</span><b>${r.sessions.strength}/${r.sessions.strengthPlanned}</b></div><div><span>Cardio</span><b>${r.sessions.cardio}/${r.sessions.cardioPlanned}</b><small>${String(r.km).replace('.', ',')} km</small></div></div>
    <ul class="mini-parts">${r.perCat.map((c) => `<li><span>${esc(c.l)}</span><b>${c.pct ?? '—'} %</b></li>`).join('')}</ul>
    <div class="grid3 kpis"><div><span>Poids</span><b>${kg(r.weight.end)}</b><small>début ${kg(r.weight.start)}</small></div><div><span>Tour de taille</span><b>${r.waist.end != null ? r.waist.end + ' cm' : '—'}</b></div><div><span>Prières</span><b>${r.prayers.pct} %</b><small>${r.prayers.ontimePct} % à l'heure</small></div></div>
    <div class="grid3 kpis"><div><span>Trading</span><b>${r.trading.n} trade(s)</b><small>${r.trading.n ? `${r.trading.total >= 0 ? '+' : ''}${Math.round(r.trading.total)} $ · ${r.trading.winRate ?? '—'} %` : ''}</small></div><div><span>KD contactés</span><b>${r.kd.contacted}</b></div><div><span>KD signés</span><b>${r.kd.signed}</b><small>${Math.round(r.kd.revenue).toLocaleString('fr-FR')} €</small></div></div>
    <h4>Réussites</h4>${r.wins.length ? `<ul class="small">${r.wins.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : '<p class="small muted">Pas encore de point fort mesurable sur la période.</p>'}
    <h4>Difficultés</h4>${r.hard.length ? `<ul class="small">${r.hard.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : '<p class="small muted">Aucune difficulté majeure dans les chiffres.</p>'}
    <h4>3 axes d'amélioration</h4><ol class="small">${r.axes.map((a) => `<li>${esc(a)}</li>`).join('')}</ol>
    ${x.saved ? `<label class="form">Mes notes<textarea rows="3" data-chg="rv-note" data-v="${x.n}">${esc(x.saved.note || '')}</textarea></label>` : x.status === 'due' ? `<button class="btn primary block" data-act="rv-save" data-v="${x.n}">Enregistrer ce bilan</button>` : ''}</section>`;
}

// Appelé au démarrage et à chaque rendu de l'accueil : enregistre les bilans échus.
export function autoSave(s, today = dateKey()) {
  const due = dueReviews(s, today); if (!due.length) return [];
  store.update((st) => { st.reviews = st.reviews || {}; for (const n of due) st.reviews[n] = computeReview(st, n); }, { silent: true });
  return due;
}
export const actions = {
  'rv-open'(el) { state.open = Number(el.dataset.v); },
  'rv-save'(el) { const n = Number(el.dataset.v); store.update((s) => { s.reviews = s.reviews || {}; s.reviews[n] = computeReview(s, n); }); toast(`Bilan J${n} enregistré`, 'good'); },
  'rv-note'(el) { store.update((s) => { if (s.reviews[el.dataset.v]) s.reviews[el.dataset.v].note = el.value; }, { silent: true }); return false; },
};
export { icon };
