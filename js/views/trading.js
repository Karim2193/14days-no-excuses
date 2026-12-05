// Trading NQ / MNQ (prop firms) : journal des trades avec captures, statistiques, comptes d'évaluation.
// Aucune donnée fictive. Les alertes servent à protéger le compte, jamais à pousser au risque.
import * as store from '../store.js';
import { dateKey, esc, fmtDate } from '../util.js';
import { icon, seg, sheet, closeSheet, toast, confirmSheet } from '../ui.js';
import { SESSIONS, SESSION_LABEL, ACCOUNT_STATUS, ACCOUNT_LABEL, INSTRUMENTS, newTrade, newAccount, stats, byDay, byWeek, accountProgress, riskOf, rMultiple, plannedRR, RISK_NOTE, CSV_COLUMNS, freshTrading, num } from '../trading.js';
import { lineChart, barChart } from '../charts.js';
import { toCSV, downloadText } from '../csv.js';

export const state = { tab: 'journal', urls: [] };
const usd = (v) => (v == null ? '—' : `${v >= 0 ? '+' : ''}${(Math.round(v * 100) / 100).toLocaleString('fr-FR')} $`);

export function render() {
  const s = store.get(); const T = s.trading || freshTrading();
  const tabs = seg('tr-tab', [['journal', 'Journal'], ['stats', 'Statistiques'], ['comptes', 'Prop firms']], state.tab);
  return `<header class="topbar"><div class="title">Trading</div><button class="iconbtn" data-act="tr-new" aria-label="Nouveau trade">${icon('plus')}</button></header>${tabs}
  ${state.tab === 'stats' ? renderStats(T) : state.tab === 'comptes' ? renderAccounts(T) : renderJournal(T)}
  <p class="fine">${esc(RISK_NOTE)}</p>`;
}

function renderJournal(T) {
  const today = dateKey(); const list = [...T.trades].sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  const todayTrades = list.filter((t) => t.date === today);
  return `<section class="card"><div class="row between"><div><b>Aujourd'hui</b><div class="small muted">${todayTrades.length} trade(s) · ${usd(todayTrades.reduce((a, t) => a + (num(t.result) || 0), 0))}</div></div>
    <label class="row gap-s small"><span class="switch"><input type="checkbox" data-chg="tr-notrade" ${T.noTrade?.[today] ? 'checked' : ''}><span></span></span>Pas de trade aujourd'hui (journal fait)</label></div></section>
  ${list.length ? `<ul class="trades" id="tr-list">${list.map((t) => { const r = num(t.result); const R = rMultiple(t); return `<li class="${r > 0 ? 'win' : r < 0 ? 'loss' : ''}"><button data-act="tr-edit" data-id="${t.id}">
    <div class="row between"><b>${esc(t.instrument)} · ${t.direction === 'short' ? 'Vente' : 'Achat'} · ${esc(t.setup || 'sans setup')}</b><b class="${r > 0 ? 'green' : r < 0 ? 'red' : ''}">${usd(r)}</b></div>
    <small class="muted">${fmtDate(t.date, false)}${t.time ? ' ' + esc(t.time) : ''} · ${esc(SESSION_LABEL[t.session] || '')} · risque ${riskOf(t) ?? '—'} $${R != null ? ` · ${R} R` : ''}${t.followedPlan === false ? ' · <span class="red">plan non respecté</span>' : ''}${(t.shots || []).length ? ` · ${t.shots.length} capture(s)` : ''}</small></button></li>`; }).join('')}</ul>` : '<section class="card"><p class="muted">Aucun trade enregistré. Touche + après chaque trade (ou note « pas de trade »).</p></section>'}
  ${list.length ? '<button class="btn ghost block sm" data-act="tr-csv">Exporter le journal (CSV)</button>' : ''}`;
}

function renderStats(T) {
  const st = stats(T.trades);
  if (!st.n) return '<section class="card"><p class="muted">Les statistiques apparaîtront après le premier trade enregistré avec un résultat.</p></section>';
  const days = Object.entries(byDay(T.trades)).sort().slice(-14); const weeks = Object.entries(byWeek(T.trades)).sort().slice(-8);
  const maxD = Math.max(1, ...days.map(([, v]) => Math.abs(v))); const maxW = Math.max(1, ...weeks.map(([, v]) => Math.abs(v)));
  return `<section class="card" id="tr-stats"><div class="grid3 kpis"><div><span>Trades</span><b>${st.n}</b><small>${st.wins} G · ${st.losses} P${st.be ? ` · ${st.be} BE` : ''}</small></div><div><span>Taux de réussite</span><b>${st.winRate ?? '—'} %</b></div><div><span>Profit factor</span><b>${st.profitFactor ?? '—'}</b></div></div>
    <div class="grid3 kpis"><div><span>Gain moyen</span><b class="green">${usd(st.avgWin)}</b></div><div><span>Perte moyenne</span><b class="red">${usd(st.avgLoss)}</b></div><div><span>Drawdown max</span><b>${usd(-st.maxDrawdown)}</b></div></div>
    <p class="small muted">Résultat total ${usd(st.total)} · R moyen ${st.avgR ?? '—'} · plan respecté ${st.planRate ?? '—'} %</p></section>
  <section class="card"><h3>Courbe des résultats</h3>${lineChart(st.curve.map((c, i) => ({ x: i + 1, y: c.eq, label: `Trade ${i + 1} (${fmtDate(c.date, false)}) : ${usd(c.eq)}` })), { id: 'treq', xMax: st.curve.length, unit: ' $', yPad: 10 }).replace(/>J(\d+)</g, '>#$1<')}</section>
  <section class="card"><h3>Résultat par jour</h3>${barChart(days.map(([k, v]) => ({ x: k.slice(8), v: Math.abs(v), cls: v >= 0 ? 'ok' : 'ko', tip: `${fmtDate(k, false)} : ${usd(v)}` })), { id: 'trd', max: maxD, slots: Math.max(7, days.length) })}</section>
  <section class="card"><h3>Résultat par semaine</h3>${barChart(weeks.map(([k, v]) => ({ x: k.slice(5).split('-').reverse().join('/'), v: Math.abs(v), cls: v >= 0 ? 'ok' : 'ko', tip: `Semaine du ${fmtDate(k, false)} : ${usd(v)}` })), { id: 'trw', max: maxW, slots: Math.max(4, weeks.length) })}
    <p class="fine">Barres vertes : gains · rouges : pertes (hauteur = montant).</p></section>`;
}

function renderAccounts(T) {
  return `${T.accounts.length ? T.accounts.map((a) => { const p = accountProgress(a, T.trades); return `<section class="card acct"><div class="card-h"><h3>${esc(a.firm || 'Prop firm')} · ${esc(a.name || '')}</h3><button class="link" data-act="tr-acc-edit" data-id="${a.id}">Modifier</button></div>
    <small class="muted">${esc(ACCOUNT_LABEL[a.status])} · ${Number(a.size).toLocaleString('fr-FR')} $ · depuis le ${fmtDate(a.startDate, false)}</small>
    <div class="grid3 kpis"><div><span>Résultat</span><b class="${p.pnl >= 0 ? 'green' : 'red'}">${usd(p.pnl)}</b></div><div><span>Reste à faire</span><b>${p.toTarget != null ? p.toTarget.toLocaleString('fr-FR') + ' $' : '—'}</b></div><div><span>Marge avant perte max</span><b>${p.ddLeft != null ? p.ddLeft.toLocaleString('fr-FR') + ' $' : '—'}</b></div></div>
    ${p.targetPct != null ? `<div class="hero-bar"><div style="width:${p.targetPct}%"></div></div><p class="small muted">${p.targetPct} % de l'objectif ${Number(a.target).toLocaleString('fr-FR')} $ · ${p.trades} trade(s) · aujourd'hui ${usd(p.dayPnl)}</p>` : ''}
    ${p.alerts.map((x) => `<p class="note warn">${esc(x)}</p>`).join('')}</section>`; }).join('') : '<section class="card"><p class="muted">Aucun compte. Ajoute ton évaluation en cours pour suivre l\'objectif et les limites de perte.</p></section>'}
  <button class="btn primary block" data-act="tr-acc-new">${icon('plus')} Ajouter un compte</button>`;
}

function tradeForm(t, accounts) {
  const v = (f) => esc(t?.[f] ?? '');
  return `<form class="form" id="tr-form">
    <div class="grid2"><label>Date<input name="date" type="date" value="${v('date') || dateKey()}" required></label><label>Heure<input name="time" type="time" value="${v('time')}"></label></div>
    <div class="grid2"><label>Session<select name="session">${SESSIONS.map(([s, l]) => `<option value="${s}" ${(t?.session || 'ny_am') === s ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Compte<select name="accountId"><option value="">—</option>${accounts.map((a) => `<option value="${a.id}" ${t?.accountId === a.id ? 'selected' : ''}>${esc(a.firm + ' ' + a.name)}</option>`).join('')}</select></label></div>
    <div class="grid3"><label>Instrument<select name="instrument">${Object.keys(INSTRUMENTS).map((i) => `<option ${(t?.instrument || 'MNQ') === i ? 'selected' : ''}>${i}</option>`).join('')}</select></label>
      <label>Direction<select name="direction"><option value="long" ${t?.direction !== 'short' ? 'selected' : ''}>Achat</option><option value="short" ${t?.direction === 'short' ? 'selected' : ''}>Vente</option></select></label>
      <label>Contrats<input name="contracts" type="number" min="1" step="1" value="${v('contracts') || 1}"></label></div>
    <label>Setup<input name="setup" value="${v('setup')}" placeholder="Nom de la configuration"></label>
    <div class="grid3"><label>Entrée<input name="entry" inputmode="decimal" value="${v('entry')}"></label><label>Stop loss<input name="sl" inputmode="decimal" value="${v('sl')}"></label><label>Take profit<input name="tp" inputmode="decimal" value="${v('tp')}"></label></div>
    <div class="grid2"><label>Risque ($)<input name="risk" inputmode="decimal" value="${v('risk')}" placeholder="calculé si entrée + SL"></label><label>Résultat ($)<input name="result" inputmode="decimal" value="${v('result')}" placeholder="-150 ou 300"></label></div>
    <p class="small muted" id="tr-calc"></p>
    <label class="row gap-s"><span class="switch"><input type="checkbox" name="followedPlan" ${t?.followedPlan === false ? '' : 'checked'}><span></span></span>Plan de trading respecté</label>
    <label>Émotions<textarea name="emotions" rows="2">${v('emotions')}</textarea></label>
    <label>Erreurs<textarea name="mistakes" rows="2">${v('mistakes')}</textarea></label>
    <label>Leçons<textarea name="lessons" rows="2">${v('lessons')}</textarea></label>
    <div class="shots" id="tr-shots"></div>
    <label class="btn ghost block filebtn">${icon('camera')} Ajouter une capture<input type="file" accept="image/*" id="tr-shot" hidden></label>
    <button class="btn primary block">${t ? 'Enregistrer' : 'Ajouter le trade'}</button></form>`;
}

async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => null); if (!img) return file;
  const sc = Math.min(1, 1600 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return new Promise((r) => c.toBlob((b) => r(b || file), 'image/jpeg', 0.85));
}
function openTrade(t) {
  const s = store.get(); const shots = [...(t?.shots || [])]; const added = [];
  const pnl = sheet(`<h3>${t ? 'Modifier le trade' : 'Nouveau trade'}</h3>${tradeForm(t, s.trading.accounts)}${t ? '<button class="btn danger block sm" data-x="del">Supprimer ce trade</button>' : ''}`);
  const f = pnl.querySelector('#tr-form');
  const calc = () => { const o = Object.fromEntries(new FormData(f)); const r = riskOf(o); const rr = plannedRR(o); pnl.querySelector('#tr-calc').textContent = [r != null ? `Risque : ${r} $` : '', rr != null ? `R:R prévu : 1:${rr}` : ''].filter(Boolean).join(' · '); };
  f.addEventListener('input', calc); calc();
  const drawShots = async () => {
    const all = await store.listPhotos().catch(() => []); const box = pnl.querySelector('#tr-shots');
    state.urls.forEach((u) => URL.revokeObjectURL(u)); state.urls = [];
    box.innerHTML = shots.map((id) => { const ph = all.find((x) => x.id === id); if (!ph) return ''; const u = URL.createObjectURL(ph.blob); state.urls.push(u); return `<figure><img src="${u}" alt="Capture du trade"><button type="button" class="iconbtn sm" data-rm="${id}" aria-label="Retirer">${icon('x')}</button></figure>`; }).join('');
  };
  drawShots();
  pnl.querySelector('#tr-shots').addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; shots.splice(shots.indexOf(b.dataset.rm), 1); drawShots(); });
  pnl.querySelector('#tr-shot').addEventListener('change', async (e) => { const file = e.target.files?.[0]; if (!file) return;
    try { const id = await store.addPhoto(f.date.value || dateKey(), await shrink(file), 'trade', 'trade'); shots.push(id); added.push(id); drawShots(); toast('Capture ajoutée', 'good'); } catch (err) { toast('Capture impossible : ' + err.message, 'bad'); } });
  f.addEventListener('submit', (e) => { e.preventDefault(); const o = Object.fromEntries(new FormData(f)); o.followedPlan = !!f.followedPlan.checked; o.contracts = Number(o.contracts) || 1; o.shots = shots;
    if (o.result !== '' && num(o.result) == null) return toast('Résultat invalide', 'bad');
    store.update((st) => { st.trading = st.trading || freshTrading(); if (t) Object.assign(st.trading.trades.find((x) => x.id === t.id), o, { updatedAt: Date.now() }); else st.trading.trades.push(newTrade(o)); });
    added.length = 0; closeSheet(); toast(t ? 'Trade mis à jour' : 'Trade ajouté', 'good'); });
  pnl.querySelector('[data-x=del]')?.addEventListener('click', async () => { closeSheet(); await new Promise((r) => setTimeout(r, 250));
    if (!(await confirmSheet('Supprimer ce trade ?', 'Le trade sera retiré du journal et des statistiques. Une copie reste dans les sauvegardes automatiques.', 'Supprimer', true))) return;
    await store.backupState('avant-suppression-trade'); store.update((st) => { st.trading.trades = st.trading.trades.filter((x) => x.id !== t.id); }); toast('Trade supprimé'); });
}
function accountForm(a) {
  const v = (f, d = '') => esc(a?.[f] ?? d);
  return `<form class="form" id="acc-form"><div class="grid2"><label>Prop firm<input name="firm" value="${v('firm')}" required></label><label>Nom du compte<input name="name" value="${v('name')}"></label></div>
    <div class="grid2"><label>Taille ($)<input name="size" type="number" min="0" value="${v('size', 50000)}"></label><label>Statut<select name="status">${ACCOUNT_STATUS.map(([s, l]) => `<option value="${s}" ${(a?.status || 'eval') === s ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="grid3"><label>Objectif ($)<input name="target" type="number" min="0" value="${v('target', 3000)}"></label><label>Perte max ($)<input name="maxLoss" type="number" min="0" value="${v('maxLoss', 2000)}"></label><label>Perte jour ($)<input name="dailyLoss" type="number" min="0" value="${v('dailyLoss', 1000)}"></label></div>
    <div class="grid2"><label>Début<input name="startDate" type="date" value="${v('startDate', dateKey())}"></label><label class="row gap-s"><span class="switch"><input type="checkbox" name="trailing" ${a?.trailing === false ? '' : 'checked'}><span></span></span>Drawdown suiveur</label></div>
    <p class="small muted">Saisis les règles exactes de ta prop firm : l'app ne les invente pas.</p><button class="btn primary block">Enregistrer</button></form>`;
}
function openAccount(a) {
  const pnl = sheet(`<h3>${a ? 'Modifier le compte' : 'Nouveau compte'}</h3>${accountForm(a)}${a ? '<button class="btn danger block sm" data-x="del">Supprimer ce compte</button>' : ''}`);
  const f = pnl.querySelector('#acc-form');
  f.addEventListener('submit', (e) => { e.preventDefault(); const o = Object.fromEntries(new FormData(f)); for (const k of ['size', 'target', 'maxLoss', 'dailyLoss']) o[k] = Number(o[k]) || 0; o.trailing = !!f.trailing.checked;
    store.update((st) => { if (a) Object.assign(st.trading.accounts.find((x) => x.id === a.id), o); else st.trading.accounts.push(newAccount(o)); }); closeSheet(); toast('Compte enregistré', 'good'); });
  pnl.querySelector('[data-x=del]')?.addEventListener('click', async () => { closeSheet(); await new Promise((r) => setTimeout(r, 250));
    if (!(await confirmSheet('Supprimer ce compte ?', 'Les trades restent dans le journal (sans compte associé).', 'Supprimer', true))) return;
    await store.backupState('avant-suppression-compte'); store.update((st) => { st.trading.accounts = st.trading.accounts.filter((x) => x.id !== a.id); }); });
}

export const actions = {
  'tr-tab'(el) { state.tab = el.dataset.v; },
  'tr-new'() { openTrade(null); return false; },
  'tr-edit'(el) { const t = store.get().trading.trades.find((x) => x.id === el.dataset.id); if (t) openTrade(t); return false; },
  'tr-acc-new'() { openAccount(null); return false; },
  'tr-acc-edit'(el) { openAccount(store.get().trading.accounts.find((x) => x.id === el.dataset.id)); return false; },
  'tr-notrade'(el) { store.update((s) => { s.trading.noTrade = s.trading.noTrade || {}; if (el.checked) s.trading.noTrade[dateKey()] = true; else delete s.trading.noTrade[dateKey()]; }); },
  async 'tr-csv'() { await downloadText(`trading-journal-${dateKey()}.csv`, toCSV(store.get().trading.trades, CSV_COLUMNS)); toast('Export CSV prêt', 'good'); return false; },
};
