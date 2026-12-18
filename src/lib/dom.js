// DOM-Helfer, die Selektoren über ihren Schlüssel aus selectors.js auflösen
// und fehlende Treffer ins Log schreiben.

import { SELECTORS, BASE } from './selectors.js';
import { clean, asinFromHref } from './parse-utils.js';

function resolve(key) {
  const list = key.split('.').reduce((o, k) => (o ? o[k] : undefined), SELECTORS);
  if (!Array.isArray(list)) throw new Error(`Unbekannter Selektor-Schlüssel: ${key}`);
  return list;
}

export function createDom(log) {
  const miss = (key, ctx) => log.warn(`Nicht gefunden: ${key}`, ctx);

  function one(root, key, ctx, { warn = true } = {}) {
    if (!root) return null;
    for (const sel of resolve(key)) {
      try {
        const el = root.querySelector(sel);
        if (el) return el;
      } catch (e) {
        log.error(`Ungültiger Selektor bei ${key}: ${sel} (${e.message})`);
      }
    }
    if (warn) miss(key, ctx);
    return null;
  }

  function all(root, key, ctx, { warn = true } = {}) {
    if (!root) return [];
    for (const sel of resolve(key)) {
      try {
        const els = root.querySelectorAll(sel);
        if (els.length) return [...els];
      } catch (e) {
        log.error(`Ungültiger Selektor bei ${key}: ${sel} (${e.message})`);
      }
    }
    if (warn) miss(key, ctx);
    return [];
  }

  function text(root, key, ctx, opts) {
    const el = one(root, key, ctx, opts);
    return el ? clean(el.textContent) : null;
  }

  function closest(el, key) {
    for (const sel of resolve(key)) {
      try {
        const c = el.closest(sel);
        if (c) return c;
      } catch { /* ignorieren */ }
    }
    return null;
  }

  const excludeSel = resolve('excludeAreas').join(',');

  /** Produktlinks (ohne Empfehlungsbereiche), jeweils mit ASIN. */
  function productLinks(root) {
    if (!root) return [];
    const out = [];
    for (const sel of resolve('productLink')) {
      for (const a of root.querySelectorAll(sel)) {
        let excluded = false;
        try { excluded = !!a.closest(excludeSel); } catch { /* ignorieren */ }
        if (excluded) continue;
        const asin = asinFromHref(a.getAttribute('href'));
        if (asin) out.push({ a, asin });
      }
    }
    return out;
  }

  return { one, all, text, closest, productLinks };
}

export function absUrl(href) {
  try { return new URL(href, BASE).href; } catch { return null; }
}

export { clean };
