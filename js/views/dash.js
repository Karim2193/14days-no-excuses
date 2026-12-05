// Tableau de bord 60 DAYS : vue d'ensemble de tous les modules (données réelles uniquement).
import * as store from '../store.js';
import { dateKey, addDays, esc, fmtDate } from '../util.js';
import { icon } from '../ui.js';
import { challengeIndex, challengeDays, keyForIndex, dayScore, weightSeries } from '../score.js';
import { barChart, ring } from '../charts.js';
import { milestones } from '../milestones.js';
import { programDay } from '../training.js';
import { cardioDone, kmOf, fmtPace } from '../program60.js';
import { metrics as kdMetrics } from '../crm.js';
import { stats as tStats } from '../trading.js';
import { dayPrayerStats, nextPrayer, prayerStreak, rangeStats } from '../prayers.js';
import { JOURNAL_QUESTIONS } from '../discipline.js';
import { nextReview, dueReviews } from '../reviews.js';
import { BRAND } from '../brand.js';

export const MODULES = [
  ['home', 'Tableau de bord', 'home'], ['discipline', 'Discipline', 'target'], ['sport', 'Sport', 'sport'], ['nutrition', 'Nutrition', 'food'],
  ['prieres', 'Prières', 'moon'], ['journal', 'Journal', 'book'], ['kd', 'KD Studio', 'briefcase'], ['trading', 'Trading', 'trend'],
  ['business', 'Business', 'bulb'], ['bilans', 'Bilans', 'star'], ['jour', 'Aujourd\'hui', 'sun'], ['suivi', 'Suivi quotidien', 'journal'],
  ['body', 'Corps & photos', 'body'], ['stats', 'Statistiques', 'chart'], ['report', 'Bilan de phase', 'report'], ['coach', 'Coach', 'coach'], ['rappels', 'Notifications et rappels', 'bell'], ['settings', 'Réglages & sauvegardes', 'settings'],
];
const euro = (v) => `${Math.round(Number(v) || 0).toLocaleString('fr-FR')} €`;
const usd = (v) => `${(Number(v) || 0) >= 0 ? '+' : ''}${Math.round(Number(v) || 0).toLocaleString('fr-FR')} $`;

export function render() {
  const s = store.get(); const k = dateKey(); const N = challengeDays(s);
  if (!s.targets) return '<section class="card"><p class="muted">Calcul de tes objectifs…</p></section>';
  const i = challengeIndex(s, k); const iC = Math.max(0, Math.min(N, i));
  const left = Math.max(0, N - Math.max(i, 0)); const pct = Math.round((Math.max(0, Math.min(N, i - (i > N ? 0 : 1))) / N) * 100);
  const sc = dayScore(s, k); const prog = i >= 1 && i <= N ? programDay(s.profile, i) : null;
  const tasks = sc.tasks || [];
  // Semaine en cours (7 derniers jours du cycle jusqu'à aujourd'hui)
  const week = Array.from({ length: 7 }, (_, x) => { const ii = Math.max(1, iC) - 6 + x; if (ii < 1) return null; const kk = keyForIndex(s, ii); const v = kk <= k ? dayScore(s, kk).total : 0; return { x: 'J' + ii, v, tip: `J${ii} (${fmtDate(kk, false)}) : ${kk <= k ? v + '/100' : 'à venir'}`, cls: v >= 70 ? 'ok' : v >= 50 ? 'mid' : 'ko' }; }).filter(Boolean);
  // Sport
  let sDone = 0, sPlan = 0, cDone = 0, cPlan = 0; const wFrom = Math.max(1, iC - ((iC - 1) % 7));
  for (let ii = wFrom; ii <= Math.min(N, wFrom + 6); ii++) { const p = programDay(s.profile, ii); const d = s.days[keyForIndex(s, ii)]; if (p.pm) { sPlan++; if (d?.workout?.completedAt || d?.workout?.converted) sDone++; } if (p.am) { cPlan++; if (cardioDone(d, p.am)) cDone++; } }
  let km = 0; for (let ii = 1; ii <= iC; ii++) km += kmOf(s.days[keyForIndex(s, ii)]);
  const ws = weightSeries(s).filter((x) => x.i >= 1 && x.i <= N); const wLast = ws[ws.length - 1]; const wFirst = ws[0];
  const start = s.profile.startWeight;
  // KD / Trading
  const kd = kdMetrics(s.kd, k); const ts = tStats(s.trading?.trades || []);
  // Prières (indépendant du score)
  const pt = dayPrayerStats(s.days[k]); const pw = rangeStats(s, addDays(k, -6), k); const np = (() => { try { return nextPrayer(s.prayerSettings); } catch { return null; } })();
  // Échéances
  const ms = milestones(s, k).find((m) => m.status === 'today' || m.status === 'next');
  const nr = nextReview(s, k); const due = dueReviews(s, k);
  const deadlines = [
    ...(due.length ? [[`Bilan J${due[0]} prêt`, 'à consulter', 'bilans']] : []),
    ...(nr ? [[`Bilan J${nr}`, nr === i ? 'ce soir' : `dans ${nr - i} j`, 'bilans']] : []),
    ...(ms ? [[`Jalon J${ms.day} · ${ms.name}`, ms.status === 'today' ? 'aujourd\'hui' : `dans ${ms.daysLeft} j`, 'report']] : []),
    ...kd.due.slice(0, 4).map((p) => [`${p.company || 'Prospect'} : ${p.nextAction || 'action à prévoir'}`, p.nextDate < k ? 'en retard' : p.nextDate === k ? 'aujourd\'hui' : fmtDate(p.nextDate, false), 'kd']),
  ];
  // Dernier bilan quotidien (journal)
  const lastJ = Object.keys(s.days).filter((kk) => kk <= k && JOURNAL_QUESTIONS.some(([f]) => String(s.days[kk]?.journal?.[f] || '').trim())).sort().pop();
  const J = lastJ ? s.days[lastJ].journal : null;
  const notDone = tasks.filter((t) => !t.done);
  const verdict = sc.total >= 70 ? 'good' : sc.total >= 50 ? 'mid' : 'bad';

  return `<header class="topbar dash-top"><div><div class="brand">${BRAND.html}</div><div class="small muted">${fmtDate(k)}</div></div>
    <button class="iconbtn" data-act="nav" data-v="settings" aria-label="Réglages">${icon('settings')}</button></header>
  <div class="dash">
  <section class="card dash-hero">
    <div class="row between"><div><small class="muted">${i < 1 ? 'Le challenge commence le ' + fmtDate(s.profile.startDate) : i > N ? 'Challenge terminé' : 'Jour'}</small>
      <div class="hero-day">${i >= 1 ? `<b>${Math.min(i, N)}</b><span>/${N}</span>` : `<b>J-${1 - i}</b>`}</div></div>
      <div class="hero-side"><div><b>${left}</b><small>jours restants</small></div><div><b>${pct} %</b><small>du parcours</small></div></div></div>
    <div class="hero-bar"><div style="width:${pct}%"></div></div>
    <div class="small muted">Du ${fmtDate(s.profile.startDate, false)} au ${fmtDate(addDays(s.profile.startDate, N - 1), false)} · phases J15 · J30 · J45 · J60</div>
  </section>

  <section class="card dash-score ${verdict}" id="dash-score"><div class="row gap">
    ${ring(sc.total / 100, { size: 108, stroke: 9, label: `${sc.total}`, sub: '/100' })}
    <div class="grow"><h3>Score de discipline</h3><p class="small muted">${sc.done ?? 0} tâche(s) faite(s) · ${notDone.length} restante(s)</p>
      <ul class="mini-parts">${(sc.parts || []).map((p) => `<li><span>${esc(p.label)}</span><b>${p.pts}/${p.max}</b></li>`).join('')}</ul></div></div>
    ${notDone.length ? `<p class="small">À faire : ${notDone.slice(0, 6).map((t) => esc(t.label)).join(' · ')}${notDone.length > 6 ? '…' : ''}</p>` : '<p class="small good">Toutes les tâches du jour sont faites.</p>'}
    <button class="btn primary block sm" data-act="nav" data-v="discipline">Cocher mes tâches</button>
    <p class="fine">Les prières sont suivies à part et n'entrent jamais dans ce score.</p></section>

  <section class="card"><div class="card-h"><h3>${icon('chart')} Progression de la semaine</h3><span class="small muted">seuil 70</span></div>
    ${week.length ? barChart(week, { id: 'dw', threshold: 70, slots: 7 }) : '<p class="muted small">Le graphique démarre à J1.</p>'}</section>

  <section class="card"><div class="card-h"><h3>${icon('sport')} Sport</h3><button class="link" data-act="nav" data-v="sport">Ouvrir</button></div>
    <div class="grid3 kpis"><div><span>Muscu (sem.)</span><b>${sDone}/${sPlan}</b></div><div><span>Cardio (sem.)</span><b>${cDone}/${cPlan}</b></div><div><span>Km cumulés</span><b>${km.toFixed(1).replace('.', ',')}</b></div></div>
    <p class="small">${prog ? `Aujourd'hui : ${prog.am ? `matin <b>${esc(prog.am.title)}</b>` : 'pas de cardio le matin'}${prog.pm ? ` · soir <b>${esc(prog.pm.title)}</b>` : prog.rest ? ' · <b>repos complet</b>' : ''}` : ''}</p>
    <p class="small muted">Poids : ${wLast ? `${String(wLast.w).replace('.', ',')} kg (${fmtDate(wLast.k, false)})` : 'aucune pesée'} · départ ${start ? String(start).replace('.', ',') + ' kg' : '<b>à saisir</b>'} · objectif ${s.profile.goalWeight} kg${wFirst && wLast && wFirst !== wLast ? ` · ${(wLast.w - wFirst.w).toFixed(1).replace('.', ',')} kg depuis la 1re pesée` : ''}</p></section>

  <section class="card"><div class="card-h"><h3>${icon('briefcase')} KD Studio</h3><button class="link" data-act="nav" data-v="kd">Ouvrir</button></div>
    <div class="grid3 kpis"><div><span>CA du mois</span><b>${euro(kd.monthTotal)}</b></div><div><span>Récurrent</span><b>${euro(kd.mrr)}</b><small>/ mois</small></div><div><span>Signés</span><b>${kd.signed}</b></div></div>
    <div class="hero-bar"><div style="width:${kd.goalPct}%"></div></div><p class="small muted">${kd.goalPct} % de l'objectif ${euro(kd.goal)} / mois · ${kd.contacted} contacté(s) · ${kd.quotes} devis</p></section>

  <section class="card"><div class="card-h"><h3>${icon('trend')} Trading NQ / MNQ</h3><button class="link" data-act="nav" data-v="trading">Ouvrir</button></div>
    ${ts.n ? `<div class="grid3 kpis"><div><span>Trades</span><b>${ts.n}</b></div><div><span>Réussite</span><b>${ts.winRate ?? '—'} %</b></div><div><span>Résultat</span><b class="${ts.total >= 0 ? 'green' : 'red'}">${usd(ts.total)}</b></div></div>
    <p class="small muted">Profit factor ${ts.profitFactor ?? '—'} · drawdown max ${Math.round(ts.maxDrawdown)} $ · plan respecté ${ts.planRate ?? '—'} %</p>` : '<p class="small muted">Aucun trade enregistré.</p>'}</section>

  <section class="card spirit"><div class="card-h"><h3>${icon('moon')} Prières <small class="muted">(suivi indépendant)</small></h3><button class="link" data-act="nav" data-v="prieres">Ouvrir</button></div>
    <div class="grid3 kpis"><div><span>Aujourd'hui</span><b>${pt.done}/5</b></div><div><span>7 jours</span><b>${pw.pct} %</b></div><div><span>Série</span><b>${prayerStreak(s, k)} j</b></div></div>
    ${np ? `<p class="small">Prochaine : <b>${esc(np.label)}</b> à ${esc(np.time)}${np.key !== k ? ' (demain)' : ''} · ${esc(s.prayerSettings.city || '')}</p>` : ''}</section>

  <section class="card"><h3>Échéances à venir</h3>
    ${deadlines.length ? `<ul class="deadlines">${deadlines.map(([a, b, v]) => `<li><button data-act="nav" data-v="${v}"><span>${esc(a)}</span><b class="${b === 'en retard' ? 'red' : ''}">${esc(b)}</b></button></li>`).join('')}</ul>` : '<p class="small muted">Rien à l\'horizon.</p>'}</section>

  <section class="card"><div class="card-h"><h3>${icon('book')} Dernier bilan du soir</h3><button class="link" data-act="nav" data-v="journal">Journal</button></div>
    ${J ? `<p class="small muted">${fmtDate(lastJ)}</p><ul class="jsum">${JOURNAL_QUESTIONS.filter(([f]) => String(J[f] || '').trim()).slice(0, 4).map(([f, q]) => `<li><small>${esc(q)}</small><span>${esc(J[f])}</span></li>`).join('')}</ul>` : '<p class="small muted">Aucun bilan pour l\'instant. Ce soir, 7 questions, 5 minutes.</p>'}</section>
  </div>
  <section class="card"><h3>Modules</h3><div class="modgrid">${MODULES.filter(([id]) => id !== 'home').map(([id, l, ic]) => `<button data-act="nav" data-v="${id}">${icon(ic)}<span>${esc(l)}</span></button>`).join('')}</div></section>`;
}
export const actions = {};
export { fmtPace };
