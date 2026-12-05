// « Plus » : accès à tous les modules (mobile).
import { esc } from '../util.js';
import { icon } from '../ui.js';
import { MODULES } from './dash.js';
export function render() {
  return `<header class="topbar"><div class="title">Modules</div></header>
  <section class="card"><div class="modgrid big">${MODULES.map(([id, l, ic]) => `<button data-act="nav" data-v="${id}">${icon(ic)}<span>${esc(l)}</span></button>`).join('')}</div></section>`;
}
export const actions = {};
