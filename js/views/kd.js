// KD Studio : indicateurs commerciaux, entonnoir, CRM (ajout, modification, suppression confirmée), relances, export CSV.
import * as store from '../store.js';
import { dateKey, esc, fmtDate } from '../util.js';
import { icon, seg, sheet, closeSheet, toast, confirmSheet } from '../ui.js';
import { STATUSES, STATUS_LABEL, OFFERS, newProspect, setStatus, addFollowUp, metrics, revenueByMonth, CSV_COLUMNS, freshKD } from '../crm.js';
import { barChart } from '../charts.js';
import { toCSV, downloadText } from '../csv.js';

export const state = { tab: 'vue', filter: 'actifs', q: '' };
const euro = (v) => `${Math.round(Number(v) || 0).toLocaleString('fr-FR')} €`;

export function render() {
  const s = store.get(); const kd = s.kd || freshKD();
  const tabs = seg('kd-tab', [['vue', 'Vue d\'ensemble'], ['crm', 'Prospects'], ['offres', 'Offres']], state.tab);
  return `<header class="topbar"><div class="title">KD Studio</div><button class="iconbtn" data-act="kd-new" aria-label="Nouveau prospect">${icon('plus')}</button></header>${tabs}
  ${state.tab === 'crm' ? renderCRM(kd) : state.tab === 'offres' ? renderOffers(kd) : renderOverview(kd)}`;
}

function renderOverview(kd) {
  const m = metrics(kd); const months = revenueByMonth(kd, 6);
  const funnel = [['Contactés', m.contacted], ['Réponses', m.responses], ['Rendez-vous', m.rdv], ['Devis', m.quotes], ['Signés', m.signed]];
  const fmax = Math.max(1, ...funnel.map((f) => f[1]));
  return `<section class="card" id="kd-goal"><div class="row between"><div><small class="muted">Ce mois-ci</small><div class="big-score">${euro(m.monthTotal)}</div></div><div class="right small muted">objectif<br><b>${euro(m.goal)}</b> / mois</div></div>
    <div class="hero-bar"><div style="width:${m.goalPct}%"></div></div>
    <div class="grid3 kpis"><div><span>Ventes du mois</span><b>${euro(m.revenueMonth)}</b></div><div><span>Récurrent</span><b>${euro(m.mrr)}</b></div><div><span>En négociation</span><b>${euro(m.pipeline)}</b></div></div>
    ${m.goal > m.monthTotal ? `<p class="small muted">Il manque ${euro(m.goal - m.monthTotal)} ce mois-ci, soit environ ${Math.ceil((m.goal - m.monthTotal) / 900)} site(s) vitrine ou ${Math.ceil((m.goal - m.monthTotal) / 1800)} offre(s) supérieure(s).</p>` : '<p class="small good">Objectif mensuel atteint.</p>'}</section>
  <section class="card"><h3>Entonnoir commercial</h3><div class="funnel">${funnel.map(([l, v]) => `<div><span>${l}</span><div class="pbar-track"><div class="pbar-fill" style="width:${(v / fmax) * 100}%"></div></div><b>${v}</b></div>`).join('')}</div>
    <p class="small muted">Taux de réponse ${m.responseRate} % · taux de signature (sur devis) ${m.closeRate} % · ${m.lost} perdu(s) · ${m.total} prospect(s) au total</p></section>
  <section class="card"><h3>Chiffre d'affaires (6 mois)</h3>${barChart(months.map((x) => ({ x: x.m.slice(5) + '/' + x.m.slice(2, 4), v: x.total, tip: `${x.m} : ${euro(x.oneOff)} ventes + ${euro(x.rec)} récurrent`, cls: x.total >= m.goal ? 'ok' : 'mid' })), { id: 'kdm', slots: 6, max: Math.max(m.goal, ...months.map((x) => x.total)), threshold: m.goal })}</section>
  <section class="card"><h3>Relances et actions (7 jours)</h3>${m.due.length ? `<ul class="deadlines">${m.due.map((p) => `<li><button data-act="kd-edit" data-id="${p.id}"><span>${esc(p.company || p.contact || 'Prospect')} · ${esc(p.nextAction || 'action')}</span><b class="${p.nextDate < dateKey() ? 'red' : ''}">${fmtDate(p.nextDate, false)}</b></button></li>`).join('')}</ul>` : '<p class="small muted">Aucune action planifiée.</p>'}</section>`;
}

function renderCRM(kd) {
  const q = (state.q || '').toLowerCase();
  let list = [...kd.prospects].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (state.filter === 'actifs') list = list.filter((p) => !['gagne', 'perdu'].includes(p.status)); else if (state.filter !== 'tous') list = list.filter((p) => p.status === state.filter);
  if (q) list = list.filter((p) => [p.company, p.contact, p.sector, p.email, p.notes].some((x) => String(x || '').toLowerCase().includes(q)));
  return `<section class="card form"><form class="row gap-s" data-submit="kd-search"><input name="q" type="search" placeholder="Rechercher" value="${esc(state.q)}"><button class="btn ghost sm">${icon('search')}</button></form>
    <div class="hscroll chips">${[['actifs', 'En cours'], ['tous', 'Tous'], ...STATUSES].map(([v, l]) => `<button class="chip-s ${state.filter === v ? 'on' : ''}" data-act="kd-filter" data-v="${v}">${esc(l)}</button>`).join('')}</div>
    <div class="row between"><span class="small muted">${list.length} prospect(s)</span><button class="link" data-act="kd-csv">Exporter (CSV)</button></div></section>
  ${list.length ? `<ul class="crm">${list.map((p) => `<li class="st-${p.status}"><button data-act="kd-edit" data-id="${p.id}"><div class="row between"><b>${esc(p.company || '(sans nom)')}</b><span class="pill">${esc(STATUS_LABEL[p.status])}</span></div>
    <small class="muted">${esc([p.contact, p.sector].filter(Boolean).join(' · '))}${p.amount ? ` · ${euro(p.amount)}` : ''}${p.monthly ? ` + ${euro(p.monthly)}/mois` : ''}</small>
    ${p.nextAction ? `<small>→ ${esc(p.nextAction)}${p.nextDate ? ` (${fmtDate(p.nextDate, false)})` : ''}</small>` : ''}</button></li>`).join('')}</ul>` : '<section class="card"><p class="muted">Aucun prospect ici. Touche + pour en ajouter un.</p></section>'}`;
}

function renderOffers(kd) {
  return `<section class="card"><h3>Offres KD Studio</h3><ul class="offers"><li><b>Site vitrine</b><span>900 €</span></li><li><b>Offre supérieure</b><span>1 800 €</span></li><li><b>Accompagnement</b><span>60 à 120 € / mois</span></li></ul>
    <p class="small muted">Exemple de combinaison pour 10 000 € / mois : 7 sites vitrine (6 300 €) + 2 offres supérieures (3 600 €) + accompagnements actifs. À ajuster selon ton rythme réel.</p></section>
  <section class="card form"><h3>Objectif mensuel</h3><form class="row gap-s" data-submit="kd-goal"><input name="g" type="number" min="0" step="100" value="${kd.goal}"><button class="btn primary sm">OK</button></form></section>`;
}

function form(p) {
  const v = (f) => esc(p?.[f] ?? '');
  return `<form class="form" id="kd-form"><div class="grid2"><label>Entreprise<input name="company" value="${v('company')}" required maxlength="120"></label><label>Contact<input name="contact" value="${v('contact')}" maxlength="120"></label></div>
    <div class="grid2"><label>Téléphone<input name="phone" type="tel" value="${v('phone')}"></label><label>Email<input name="email" type="email" value="${v('email')}"></label></div>
    <div class="grid2"><label>Secteur<input name="sector" value="${v('sector')}"></label><label>Date de prospection<input name="date" type="date" value="${v('date') || dateKey()}"></label></div>
    <div class="grid2"><label>Statut<select name="status">${STATUSES.map(([s, l]) => `<option value="${s}" ${(p?.status || 'nouveau') === s ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Offre<select name="offer">${OFFERS.map((o) => `<option value="${o.id}" data-price="${o.price}" ${(p?.offer || 'vitrine') === o.id ? 'selected' : ''}>${o.label}${o.price ? ` (${o.price} €)` : ''}</option>`).join('')}</select></label></div>
    <div class="grid2"><label>Montant potentiel (€)<input name="amount" type="number" min="0" step="10" value="${p ? v('amount') : 900}"></label><label>Mensuel (€ / mois)<input name="monthly" type="number" min="0" step="10" value="${v('monthly') || 0}"></label></div>
    <div class="grid2"><label>Prochaine action<input name="nextAction" value="${v('nextAction')}" placeholder="Relancer, envoyer devis…"></label><label>Date<input name="nextDate" type="date" value="${v('nextDate')}"></label></div>
    <label>Notes<textarea name="notes" rows="3">${v('notes')}</textarea></label>
    <button class="btn primary block">${p ? 'Enregistrer' : 'Ajouter le prospect'}</button></form>`;
}
const read = (f) => { const o = Object.fromEntries(new FormData(f)); o.amount = Number(o.amount) || 0; o.monthly = Number(o.monthly) || 0; for (const k of Object.keys(o)) if (typeof o[k] === 'string') o[k] = o[k].trim(); return o; };

export const actions = {
  'kd-tab'(el) { state.tab = el.dataset.v; },
  'kd-filter'(el) { state.filter = el.dataset.v; },
  'kd-search'(f) { state.q = f.q.value.trim(); },
  'kd-goal'(f) { const g = Number(f.g.value); if (!(g > 0)) { toast('Objectif invalide', 'bad'); return false; } store.update((s) => { s.kd.goal = g; }); toast('Objectif enregistré', 'good'); },
  'kd-new'() {
    const pnl = sheet(`<h3>Nouveau prospect</h3>${form(null)}`);
    const f = pnl.querySelector('#kd-form');
    f.offer.addEventListener('change', () => { const o = OFFERS.find((x) => x.id === f.offer.value); if (o?.price) f.amount.value = o.price; if (o?.monthly) f.monthly.value = o.monthly; });
    f.addEventListener('submit', (e) => { e.preventDefault(); const o = read(f); if (!o.company) return toast('Nom de l\'entreprise requis', 'bad');
      store.update((s) => { s.kd = s.kd || freshKD(); s.kd.prospects.push(newProspect(o, dateKey())); }); closeSheet(); toast('Prospect ajouté', 'good'); });
    return false;
  },
  'kd-edit'(el) {
    const p = store.get().kd.prospects.find((x) => x.id === el.dataset.id); if (!p) return false;
    const pnl = sheet(`<h3>${esc(p.company || 'Prospect')}</h3>${form(p)}
      <div class="row gap-s"><button class="btn ghost grow" data-x="relance">Relance faite aujourd'hui</button><button class="btn danger grow" data-x="del">Supprimer</button></div>
      ${(p.history || []).length ? `<details><summary>Historique</summary><ul class="small">${p.history.slice().reverse().map((h) => `<li>${fmtDate(h.at, false)} · ${h.type === 'relance' ? 'Relance' : esc(STATUS_LABEL[h.status] || h.status)}</li>`).join('')}</ul></details>` : ''}`);
    const f = pnl.querySelector('#kd-form');
    f.addEventListener('submit', (e) => { e.preventDefault(); const o = read(f); if (!o.company) return toast('Nom de l\'entreprise requis', 'bad');
      store.update((s) => { const x = s.kd.prospects.find((y) => y.id === p.id); const st = o.status; delete o.status; Object.assign(x, o, { updatedAt: Date.now() }); setStatus(x, st, dateKey()); }); closeSheet(); toast('Prospect mis à jour', 'good'); });
    pnl.querySelector('[data-x=relance]').addEventListener('click', () => { store.update((s) => { addFollowUp(s.kd.prospects.find((y) => y.id === p.id), '', dateKey()); }); closeSheet(); toast('Relance notée', 'good'); });
    pnl.querySelector('[data-x=del]').addEventListener('click', async () => {
      closeSheet(); await new Promise((r) => setTimeout(r, 250));
      if (await confirmSheet('Supprimer ce prospect ?', `${p.company || 'Ce prospect'} et son historique seront supprimés. Une copie reste dans les sauvegardes automatiques.`, 'Supprimer', true)) {
        await store.backupState('avant-suppression-prospect');
        store.update((s) => { s.kd.prospects = s.kd.prospects.filter((y) => y.id !== p.id); }); toast('Prospect supprimé');
      }
    });
    return false;
  },
  async 'kd-csv'() { await downloadText(`kd-studio-prospects-${dateKey()}.csv`, toCSV(store.get().kd.prospects, CSV_COLUMNS)); toast('Export CSV prêt', 'good'); return false; },
};
