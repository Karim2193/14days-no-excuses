// Écran « Notifications et rappels » : activation, autorisation, Web Push, horaires, jours, fuseau, calendrier,
// et ce qui est RÉELLEMENT actif (par quel canal le rappel arrivera).
import * as store from '../store.js';
import { esc } from '../util.js';
import { icon, toast } from '../ui.js';
import * as notify from '../notify.js';
import * as push from '../push.js';
import { KINDS, DAY_LABELS, mergeNotifCenter, buildSchedule, calendarItems, upcoming, waterTimes, tzOfCenter } from '../reminders.js';
import { PRAYERS } from '../prayers.js';
import { buildCalendar } from '../ics.js';

export const state = { busy: '' };
const TZS = [['Europe/Paris', 'Europe/Paris (Dijon)'], ['auto', 'Fuseau de l\'appareil'], ['Europe/London', 'Europe/London'], ['Africa/Casablanca', 'Africa/Casablanca'], ['Africa/Algiers', 'Africa/Algiers'], ['Africa/Tunis', 'Africa/Tunis'], ['America/New_York', 'America/New_York']];
const nc = () => mergeNotifCenter(store.get().notifCenter);
const upd = (fn) => store.update((s) => { s.notifCenter = mergeNotifCenter(s.notifCenter); fn(s.notifCenter); });
const hm = (ms, tz) => new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(ms));
const ago = (ms) => { if (!ms) return 'jamais'; const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };

// Canal effectif d'un rappel : la réponse honnête à « est-ce que je le recevrai ? ».
export function channelOf(c, kind, perm, pushOn) {
  if (!c.enabled) return ['off', 'Désactivé (interrupteur général)'];
  if (!c[kind].on) return ['off', 'Désactivé'];
  if (!c[kind].days.some(Boolean)) return ['off', 'Aucun jour choisi'];
  if (perm !== 'granted') return ['warn', 'Bloqué : notifications non autorisées'];
  if (pushOn) return ['on', 'Push : reçu même app fermée'];
  return ['warn', 'Seulement quand l\'app est ouverte'];
}

export function render() {
  const s = store.get(); const c = nc(); const perm = notify.permission(); const ios = notify.isIOS(); const standalone = notify.isStandalone();
  const P = c.push; const pushOn = push.pushActive(); const tz = tzOfCenter(c); const supported = push.pushSupported();
  const next = upcoming(s, new Date(), 8);
  const permTxt = { granted: ['on', 'Autorisées'], denied: ['bad', 'Refusées'], default: ['warn', 'Pas encore demandées'], unsupported: ['bad', 'Non disponibles sur ce navigateur'] }[perm] || ['warn', perm];
  const pushTxt = pushOn ? (P.error ? ['warn', `Connecté, dernière synchronisation en échec : ${P.error}`] : ['on', `Connecté (${P.host.includes('apple') ? 'Apple' : P.host.includes('google') ? 'Google' : P.host || 'service push'}) · synchronisé ${ago(P.lastSync)}${P.items != null ? ` · ${P.items} rappels programmés` : ''}`])
    : P.status === 'error' ? ['bad', P.error || 'Erreur : reconnecte'] : P.status === 'denied' ? ['bad', 'Autorisation refusée'] : ['warn', 'Non connecté : rappels seulement app ouverte'];
  return `<header class="topbar"><div class="title">Notifications et rappels</div></header>
  <section class="card" id="nc-status"><div class="card-h"><h3>${icon('bell')} État</h3>
    <label class="switch"><input type="checkbox" data-chg="nc-enabled" ${c.enabled ? 'checked' : ''} aria-label="Activation générale"><span></span></label></div>
    <ul class="kv">
      <li><span>Activation générale</span><b class="pill ${c.enabled ? 'green' : ''}">${c.enabled ? 'Activés' : 'Désactivés'}</b></li>
      <li><span>Autorisation iPhone</span><b class="pill tone-${permTxt[0]}" id="nc-perm">${permTxt[1]}</b></li>
      <li><span>Connexion Push</span><b class="pill tone-${pushTxt[0]}" id="nc-push-state">${esc(pushTxt[1])}</b></li>
    </ul>
    ${ios && !standalone ? '<p class="note">Sur iPhone, les notifications ne fonctionnent que si l\'app est <b>ajoutée à l\'écran d\'accueil</b> (Safari → Partager → « Sur l\'écran d\'accueil ») et ouverte depuis son icône. iOS 16.4 minimum.</p>' : ''}
    ${perm === 'denied' ? '<p class="note">Notifications refusées. Pour réactiver : Réglages de l\'iPhone → Notifications → 60 DAYS → Autoriser les notifications.</p>' : ''}
    <div class="row gap-s wrap">${perm === 'default' ? '<button class="btn primary sm" data-act="nc-perm">Autoriser les notifications</button>' : ''}
      <button class="btn ghost sm" data-act="nc-test" id="nc-test">Envoyer une notification test</button>
      ${pushOn ? '<button class="btn ghost sm" data-act="nc-sync">Synchroniser maintenant</button>' : ''}</div>
    <p class="fine">${pushOn ? 'Le test passe par le serveur push et le service d\'Apple : c\'est le même chemin que tes rappels app fermée.' : 'Sans serveur push, le test est une notification locale (app ouverte).'}</p></section>

  <section class="card" id="nc-active"><h3>Rappels réellement actifs</h3>
    <ul class="nc-chan">${KINDS.map(([k, l]) => { const [tone, txt] = channelOf(c, k, perm, pushOn); return `<li><span>${esc(l)}</span><b class="pill tone-${tone}" data-kind="${k}">${esc(txt)}</b></li>`; }).join('')}</ul>
    <h4>Prochains rappels</h4>
    ${next.length ? `<ul class="nc-next">${next.map((it) => `<li><span>${esc(hm(it.at, it.tz))}</span><b>${esc(it.title)}</b></li>`).join('')}</ul>` : '<p class="small muted">Aucun rappel à venir avec ces réglages.</p>'}
    <p class="fine">Les rappels sportifs suivent ton programme : 3 courses, 2 marches rapides et 4 séances de musculation par semaine, rien les jours de repos et de récupération.</p></section>

  <section class="card form" id="nc-push"><h3>${icon('bell')} Notifications app fermée (Web Push)</h3>
    ${!supported ? '<p class="note">Ce navigateur ne gère pas le Web Push. Sur iPhone : iOS 16.4+ et app ouverte depuis l\'écran d\'accueil.</p>' : ''}
    ${pushOn ? `<p class="small">Appareil connecté au serveur <b>${esc(P.url)}</b>.</p><div class="row gap-s wrap"><button class="btn ghost sm" data-act="nc-status-srv">Vérifier côté serveur</button><button class="btn danger sm" data-act="nc-disconnect">Déconnecter cet appareil</button></div>`
    : `<p class="small muted">GitHub Pages ne peut pas envoyer de notifications : il faut ton propre petit serveur gratuit (Cloudflare Workers, voir <b>push-server/README.md</b>). Une fois en ligne, colle son adresse ici.</p>
      <form id="push-form" data-submit="nc-connect"><label>Adresse du serveur push<input name="url" type="url" inputmode="url" autocomplete="off" placeholder="https://sixty-days-push.xxx.workers.dev" value="${esc(P.url)}"></label>
      <label>Code d'enregistrement<input name="code" type="password" autocomplete="off" value="${esc(P.code || '')}"></label>
      <button class="btn primary block" ${state.busy ? 'disabled' : ''}>${state.busy === 'connect' ? 'Connexion…' : 'Connecter les notifications push'}</button></form>`}
    ${P.error && !pushOn ? `<p class="note bad" id="nc-push-error">${esc(P.error)}</p>` : ''}</section>

  <section class="card form" id="nc-settings"><h3>Horaires et jours</h3>
    <label>Fuseau horaire (sport, eau, bilan)<select data-chg="nc-tz">${TZS.map(([v, l]) => `<option value="${v}" ${c.tz === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    <p class="fine">Heures appliquées dans ce fuseau, changements d'heure été/hiver compris. Les prières utilisent le lieu et le fuseau du module Prières (${esc(s.prayerSettings?.city || 'Dijon')}).</p>
    ${KINDS.map(([k, l, d]) => kindBlock(k, l, d, c, s)).join('')}</section>

  <section class="card" id="nc-cal"><h3>Apple Calendrier (solution de secours)</h3>
    <p class="small">Courses, marches, musculation, prières et bilan, avec alerte, dans le fuseau Europe/Paris. iOS les déclenche même téléphone verrouillé, sans serveur.</p>
    <label class="row gap-s"><span class="switch"><input type="checkbox" data-chg="nc-calwater" ${c.calWater ? 'checked' : ''}><span></span></span><span>Inclure aussi les rappels d'hydratation</span></label>
    <button class="btn primary block" data-act="nc-ics">Exporter vers Apple Calendrier (.ics)</button>
    <p class="fine">Chaque rappel a un identifiant fixe : réimporter le fichier après un changement de planning met à jour les événements au lieu de les dupliquer. Conseil : importe-les dans un calendrier dédié « 60 DAYS ».</p>
    ${push.calendarUrl() ? `<h4>Abonnement automatique (recommandé, aucun doublon)</h4><p class="small">Le calendrier se met à jour seul quand ton planning change.</p>
      <div class="row gap-s wrap"><a class="btn ghost sm" id="nc-webcal" href="${esc(push.calendarUrl().replace(/^https?:/, 'webcal:'))}">S'abonner dans Calendrier</a><button class="btn ghost sm" data-act="nc-cal-copy">Copier l'adresse</button></div>` : ''}</section>
  ${legacyNote(s, c)}`;
}

function days(k, c) { return `<div class="nc-days" role="group" aria-label="Jours">${DAY_LABELS.map((d, i) => `<label class="chip"><input type="checkbox" data-chg="nc-day" data-k="${k}" data-d="${i}" ${c[k].days[i] ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div>`; }
function kindBlock(k, l, d, c, s) {
  const o = c[k]; let fields = '';
  if (k === 'water') fields = `<div class="grid3"><label>De<input type="time" value="${o.from}" data-chg="nc-water" data-f="from"></label><label>À<input type="time" value="${o.to}" data-chg="nc-water" data-f="to"></label>
      <label>Toutes les<select data-chg="nc-water" data-f="every">${[60, 90, 120, 150, 180].map((m) => `<option value="${m}" ${Number(o.every) === m ? 'selected' : ''}>${m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`}</option>`).join('')}</select></label></div>
      <p class="fine">${waterTimes(o).length} rappels : ${waterTimes(o).join(', ')}</p>`;
  else if (k === 'prayers') fields = `<div class="nc-days">${PRAYERS.map(([id, pl]) => `<label class="chip"><input type="checkbox" data-chg="nc-pr" data-p="${id}" ${o.which[id] ? 'checked' : ''}><span>${esc(pl)}</span></label>`).join('')}</div>
      <label>Prévenir<select data-chg="nc-pr-before">${[0, 5, 10, 15, 20, 30].map((m) => `<option value="${m}" ${Number(o.before) === m ? 'selected' : ''}>${m ? `${m} min avant` : 'à l\'heure exacte'}</option>`).join('')}</select></label>`;
  else fields = `<label>Heure<input type="time" value="${o.time}" data-chg="nc-time" data-k="${k}"></label>`;
  return `<div class="nc-kind ${o.on ? '' : 'is-off'}" id="nc-k-${k}"><div class="row between"><div><b>${esc(l)}</b><small class="muted block">${esc(d)}</small></div>
    <label class="switch"><input type="checkbox" data-chg="nc-kind" data-k="${k}" ${o.on ? 'checked' : ''} aria-label="${esc(l)}"><span></span></label></div>${fields}${days(k, c)}</div>`;
}
function legacyNote(s, c) {
  const rep = c.legacyReplaced || []; if (!rep.length) return '';
  const names = (s.settings.reminders || []).filter((r) => rep.includes(r.id)).map((r) => r.label);
  return `<p class="fine">Rappels de l'ancienne version désactivés car remplacés ici (pas de doublon) : ${esc(names.join(', '))}. Tu peux les réactiver dans Réglages → Rappels.</p>`;
}

// Export / partage d'un fichier .ics (feuille de partage iOS → « Calendrier »).
export async function shareICS(name, text) {
  const file = new File([text], name, { type: 'text/calendar' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: '60 DAYS — Rappels' }); return 'share'; } }
  catch (e) { if (e.name === 'AbortError') return 'abort'; }
  const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'download';
}
export function calendarText(s, kinds = null) {
  const items = calendarItems(s).filter((it) => !kinds || kinds.includes(it.kind));
  return { text: buildCalendar(items), count: items.length };
}

async function doTest() {
  if (push.pushActive()) {
    try { const r = await push.test(); toast(r.ok ? 'Push envoyé : il doit arriver dans quelques secondes' : `Refusé par le service push (${r.status})`, r.ok ? 'good' : 'bad'); }
    catch (e) { toast(e.message, 'bad'); }
    return;
  }
  let perm = notify.permission();
  if (perm === 'default') perm = await notify.requestPermission();
  if (perm !== 'granted') { toast(perm === 'unsupported' ? 'Notifications indisponibles ici (sur iPhone : app ouverte depuis l\'écran d\'accueil)' : 'Notifications non autorisées', 'bad'); return; }
  const ok = await notify.show('60 DAYS — Test', 'Notification locale reçue. Pour les rappels app fermée, connecte le serveur push.', 'ndne-test');
  toast(ok ? 'Notification locale envoyée' : 'Échec de l\'affichage de la notification', ok ? 'good' : 'bad');
}

export const actions = {
  'nc-enabled'(el) { upd((c) => { c.enabled = el.checked; }); },
  async 'nc-perm'() { const r = await notify.requestPermission(); toast(r === 'granted' ? 'Notifications autorisées' : 'Notifications non autorisées', r === 'granted' ? 'good' : 'bad'); store.update(() => {}); },
  async 'nc-test'() { await doTest(); store.update(() => {}); return false; },
  async 'nc-sync'() { const r = await push.sync(true); toast(r ? `Synchronisé : ${r.items} rappels programmés` : 'Échec de la synchronisation', r ? 'good' : 'bad'); store.update(() => {}); },
  async 'nc-status-srv'() { try { const r = await push.serverStatus(); toast(`Serveur : ${r.items} rappels, ${r.sent} envoyés${r.next ? ', prochain ' + hm(r.next, tzOfCenter(nc())) : ''}`, 'good'); } catch (e) { toast(e.message, 'bad'); } return false; },
  async 'nc-connect'(form) {
    const f = Object.fromEntries(new FormData(form)); state.busy = 'connect'; store.update(() => {});
    try { const r = await push.connect(f.url, f.code); toast(`Notifications push connectées : ${r.items} rappels programmés`, 'good'); }
    catch (e) { store.update((s) => { s.notifCenter = mergeNotifCenter(s.notifCenter); s.notifCenter.push.error = e.message; }, { silent: true }); toast(e.message, 'bad'); }
    finally { state.busy = ''; store.update(() => {}); }
  },
  async 'nc-disconnect'() { await push.disconnect(); toast('Appareil déconnecté du serveur push', 'good'); store.update(() => {}); },
  'nc-kind'(el) { upd((c) => { c[el.dataset.k].on = el.checked; }); },
  'nc-day'(el) { upd((c) => { c[el.dataset.k].days[Number(el.dataset.d)] = el.checked; }); },
  'nc-time'(el) { if (!/^\d{2}:\d{2}$/.test(el.value)) return false; upd((c) => { c[el.dataset.k].time = el.value; }); },
  'nc-water'(el) { if (el.dataset.f !== 'every' && !/^\d{2}:\d{2}$/.test(el.value)) return false; upd((c) => { c.water[el.dataset.f] = el.dataset.f === 'every' ? Number(el.value) : el.value; }); },
  'nc-pr'(el) { upd((c) => { c.prayers.which[el.dataset.p] = el.checked; }); },
  'nc-pr-before'(el) { upd((c) => { c.prayers.before = Number(el.value) || 0; }); },
  'nc-tz'(el) { upd((c) => { c.tz = el.value; }); },
  'nc-calwater'(el) { upd((c) => { c.calWater = el.checked; }); },
  async 'nc-ics'() { const { text, count } = calendarText(store.get()); const r = await shareICS('60days-rappels.ics', text); if (r !== 'abort') toast(`${count} événements exportés`, 'good'); return false; },
  async 'nc-cal-copy'() { try { await navigator.clipboard.writeText(push.calendarUrl()); toast('Adresse copiée', 'good'); } catch { toast('Copie impossible', 'bad'); } return false; },
};
export { buildSchedule };
