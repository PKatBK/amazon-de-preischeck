// Reine Hilfsfunktionen ohne DOM/Chrome-Abhängigkeit (in Node testbar).

const MONTHS = {
  jan: 1, januar: 1, jänner: 1, feb: 2, februar: 2, mär: 3, märz: 3, maerz: 3, mrz: 3,
  apr: 4, april: 4, mai: 5, jun: 6, juni: 6, jul: 7, juli: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, okt: 10, oktober: 10, nov: 11, november: 11, dez: 12, dezember: 12,
};

export const clean = (s) => String(s ?? '').replace(/[\s\u00a0\u200b\u200e\u200f]+/g, ' ').trim();

export function toISO(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function todayISO(now = new Date()) {
  return toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return toISO(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function validDate(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * "3. Dezember 2025", "15. Jan. 2026", "15.01.2026", "15. Januar" → "YYYY-MM-DD".
 * Ohne Jahr: Jahr so wählen, dass das Datum nicht vor `notBefore` liegt (ISO) bzw. nahe heute.
 */
export function parseGermanDate(text, { notBefore = null, now = new Date() } = {}) {
  if (!text) return null;
  const t = clean(text);
  let day, month, year;
  let m = t.match(/(\d{1,2})\.\s*([A-Za-zÄÖÜäöüß]+)\.?(?:\s*(\d{4}))?/);
  if (m) {
    const name = m[2].toLowerCase();
    month = MONTHS[name] ?? MONTHS[name.slice(0, 3)];
    day = Number(m[1]);
    year = m[3] ? Number(m[3]) : null;
  }
  if (!month) {
    m = t.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
    if (!m) return null;
    day = Number(m[1]);
    month = Number(m[2]);
    year = Number(m[3]);
    if (year < 100) year += 2000;
  }
  if (!year) {
    const ref = notBefore || todayISO(now);
    year = Number(ref.slice(0, 4));
    if (toISO(year, month, day) < (notBefore || addDays(ref, -60))) year += 1;
  }
  if (!validDate(year, month, day)) return null;
  return toISO(year, month, day);
}

/** "1.234,56 €", "EUR 12,99", "12,99" → Zahl; sonst null. */
export function parsePrice(text) {
  if (text == null) return null;
  const t = clean(text);
  let m = t.match(/\d{1,3}(?:\.\d{3})+,\d{1,2}|\d+,\d{1,2}/); // deutsch: 1.234,56 / 12,99
  let s;
  if (m) s = m[0].replace(/\./g, '').replace(',', '.');
  else if ((m = t.match(/\d+\.\d{2}(?!\d)/))) s = m[0]; // 12.99
  else if ((m = t.match(/\d{1,3}(?:\.\d{3})+|\d+/))) s = m[0].replace(/\./g, ''); // 1.234 / 12
  else return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Versandkosten aus Text/Attribut: "KOSTENLOS" → 0, "3,99 €" → 3.99, unbekannt → null. */
export function parseShipping(text, freeRe = /kostenlos|gratis|versandkostenfrei/i) {
  if (!text) return null;
  const t = clean(text);
  const m = t.match(/(\d{1,3}(?:\.\d{3})*,\d{2})\s*€|€\s*(\d{1,3}(?:\.\d{3})*,\d{2})/);
  if (freeRe.test(t) && !/(?:für|kosten)\s*\d/i.test(t)) return 0;
  if (m) return parsePrice(m[1] || m[2]);
  if (freeRe.test(t)) return 0;
  return null;
}

export function asinFromHref(href) {
  if (!href) return null;
  const m = String(href).match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?#&]|$)/i);
  return m ? m[1].toUpperCase() : null;
}

export const round2 = (n) => Math.round(n * 100) / 100;

const norm = (s) => clean(s).toLowerCase().replace(/[^\p{L}\p{N}/.]+/gu, '');

const LABEL_SYNONYMS = { farbname: 'farbe', größenname: 'größe', stilname: 'stil', mustername: 'muster' };
const normLabel = (l) => { const n = norm(l).replace(/:$/, ''); return LABEL_SYNONYMS[n] || n; };

export function variantText(variant) {
  return (variant || []).map((v) => v.value).join(', ');
}

/**
 * Vergleicht die Variante der Bestellung mit der auf der Produktseite gewählten.
 * Gibt { ok, reason } zurück.
 */
export function compareVariants(orderVariant = [], pageVariant = []) {
  if (!orderVariant.length) return { ok: true, reason: 'Keine Variante in der Bestellung – Prüfung nur über ASIN' };
  if (!pageVariant.length) return { ok: true, reason: 'Keine Variantenauswahl auf der Produktseite – Prüfung nur über ASIN' };
  for (const ov of orderVariant) {
    const pv = pageVariant.find((p) => normLabel(p.label) === normLabel(ov.label));
    if (!pv) continue;
    const a = norm(ov.value);
    const b = norm(pv.value);
    if (!(a === b || a.includes(b) || b.includes(a))) {
      return { ok: false, reason: `Variante weicht ab: ${ov.label} "${ov.value}" ≠ "${pv.value}"` };
    }
  }
  return { ok: true, reason: 'Variante stimmt überein' };
}

export function randInt(min, max) {
  return Math.floor(min + Math.random() * (max - min + 1));
}
