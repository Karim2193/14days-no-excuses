// Calendrier iCalendar (RFC 5545) à partir des rappels générés par reminders.js.
// Module pur, partagé par l'app (export .ics) et par le serveur push (abonnement calendrier).
// - Fuseau Europe/Paris décrit dans le fichier (VTIMEZONE + règles été/hiver) : iOS place chaque événement à la bonne heure.
// - UID stable par rappel (date + type) : une nouvelle importation met à jour l'événement au lieu de le dupliquer
//   (avec un calendrier abonné : remplacement complet, aucun doublon possible).
const pad = (n) => String(n).padStart(2, '0');
export const PARIS_VTIMEZONE = ['BEGIN:VTIMEZONE', 'TZID:Europe/Paris',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
  'END:VTIMEZONE'];
export const icsText = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\;');
const utc = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`; };
const localStamp = (key, hhmm) => `${key.replace(/-/g, '')}T${hhmm.replace(':', '')}00`;

// Pliage des lignes à 75 octets (UTF-8), suite précédée d'une espace.
export function fold(line) {
  const bytes = new TextEncoder().encode(line); if (bytes.length <= 75) return line;
  const out = []; let cur = ''; let n = 0; const limit = () => (out.length ? 74 : 75);
  for (const ch of line) { const b = new TextEncoder().encode(ch).length; if (n + b > limit()) { out.push(cur); cur = ''; n = 0; } cur += ch; n += b; }
  out.push(cur); return out.map((l, i) => (i ? ' ' + l : l)).join('\r\n');
}

// items : [{ id, key, local, tz, start (ms), alarm (min avant), dur (min), title, body }]
export function buildCalendar(items, { name = '60 DAYS — Rappels', now = Date.now(), refreshHours = 0, domain = '60days-rebuild' } = {}) {
  const paris = items.some((it) => it.tz === 'Europe/Paris');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//60 DAYS REBUILD YOURSELF//Rappels//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${icsText(name)}`];
  if (paris) L.push('X-WR-TIMEZONE:Europe/Paris');
  if (refreshHours) L.push(`REFRESH-INTERVAL;VALUE=DURATION:PT${refreshHours}H`, `X-PUBLISHED-TTL:PT${refreshHours}H`);
  if (paris) L.push(...PARIS_VTIMEZONE);
  const seq = Math.floor(now / 60000) % 2147483647; // croissant : la dernière version importée l'emporte
  for (const it of items) {
    const dur = Math.max(5, Math.round(it.dur || 15));
    const when = it.tz === 'Europe/Paris'
      ? [`DTSTART;TZID=Europe/Paris:${localStamp(it.key, it.local)}`, `DURATION:PT${dur}M`]
      : [`DTSTART:${utc(it.start)}`, `DURATION:PT${dur}M`];
    L.push('BEGIN:VEVENT', `UID:${it.id}@${domain}`, `DTSTAMP:${utc(now)}`, `SEQUENCE:${seq}`, ...when,
      `SUMMARY:${icsText(it.title)}`, `DESCRIPTION:${icsText(it.body)}`, 'TRANSP:TRANSPARENT', `CATEGORIES:${icsText(it.kindLabel || '60 DAYS')}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(it.title)}`, `TRIGGER:${it.alarm ? `-PT${Math.round(it.alarm)}M` : 'PT0M'}`, 'END:VALARM', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
