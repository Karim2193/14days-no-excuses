// Export CSV (séparateur « ; » pour Excel / Numbers en français, BOM UTF-8 pour les accents).
const cell = (v) => {
  if (v == null) return '';
  const s = Array.isArray(v) ? v.join(' | ') : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCSV(rows, columns) {
  const head = columns.map(([, label]) => cell(label)).join(';');
  const body = rows.map((r) => columns.map(([key]) => cell(typeof key === 'function' ? key(r) : r[key])).join(';'));
  return '﻿' + [head, ...body].join('\r\n');
}
// Téléchargement / partage (navigateur uniquement).
export async function downloadText(name, text, type = 'text/csv') {
  const file = new File([text], name, { type });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return true; } } catch (e) { if (e.name === 'AbortError') return false; }
  const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}
