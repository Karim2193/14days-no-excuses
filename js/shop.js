// Liste de courses hebdomadaire (60 DAYS) : générée depuis le plan repas de la semaine, puis entièrement modifiable
// (cocher, changer une quantité, ajouter / retirer un produit). Chaque semaine est conservée dans l'historique.
// Les prix sont des estimations (grande surface, France) — à remplacer par les vrais prix si besoin.
import { shoppingList } from './meals.js';
import { uid, addDays } from './util.js';

export const SHOP_CATS = [['prot', 'Viandes et protéines'], ['carb', 'Féculents'], ['fruit', 'Fruits'], ['veg', 'Légumes'], ['dairy', 'Produits laitiers'], ['other', 'Autres produits']];
export const SHOP_CAT_LABEL = Object.fromEntries(SHOP_CATS);
const catOf = (f) => (f?.cat === 'dairy' ? 'dairy' : ['prot', 'carb', 'fruit', 'veg'].includes(f?.cat) ? f.cat : 'other');

// Quantité d'achat lisible : pièces pour les aliments vendus à l'unité, sinon grammes arrondis (kg au-delà de 1 000 g).
export function fmtQty(it) {
  if (it.unit && it.unit !== 'g') return `${it.qty} ${it.unit}`;
  return it.qty >= 1000 ? `${(Math.round(it.qty / 50) * 50 / 1000).toLocaleString('fr-FR')} kg` : `${it.qty} g`;
}

// weekIndex : 1..9 (semaine 9 = J57-J60). startKey : date de J1.
export function buildWeekList(plan, weekIndex, nDays, startKey, budget = null) {
  const from = (weekIndex - 1) * 7 + 1; const to = Math.min(nDays, from + 6);
  const { rows } = shoppingList(plan, from, to);
  const items = rows.filter((r) => r.f).map((r) => {
    const u = r.f.unit && ['oeuf'].includes(r.f.id) ? r.f.unit : null;
    const halal = r.f.cat === 'prot' && (r.f.tags || []).includes('meat');
    return {
      id: 'si_' + uid(), food: r.id, name: r.f.n + (halal ? ' (halal)' : '') + (r.f.state === 'cru' ? ', poids cru' : ''), cat: catOf(r.f),
      qty: u ? Math.ceil(r.g / u.g) : Math.ceil(r.g / 10) * 10, unit: u ? u.label + '(s)' : 'g', price: Math.round(r.cost * 100) / 100, checked: false, custom: false,
    };
  });
  return { id: 'sl_' + uid(), week: weekIndex, from: addDays(startKey, from - 1), to: addDays(startKey, to - 1), days: to - from + 1, createdAt: Date.now(), budget, items };
}
export const listTotal = (l) => Math.round(l.items.reduce((a, i) => a + (Number(i.price) || 0), 0) * 100) / 100;
// Quantité modifiée : le prix estimé suit proportionnellement.
export function setQty(item, qty) { const q = Math.max(0, Number(qty) || 0); if (item.qty > 0 && item.price) item.price = Math.round((item.price * q / item.qty) * 100) / 100; item.qty = q; return item; }
export const newItem = (name, cat, qty, unit, price) => ({ id: 'si_' + uid(), food: null, name: String(name).trim(), cat, qty: Number(qty) || 1, unit: unit || 'pièce(s)', price: Number(price) || 0, checked: false, custom: true });
export const currentList = (s, week) => [...(s.shopLists || [])].filter((l) => l.week === week && !l.archived).sort((a, b) => b.createdAt - a.createdAt)[0] || null;
