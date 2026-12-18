// STUFE 2: Aktuellen Preis exakt derselben Variante ermitteln (Produktseite + "Weitere Angebote").

import { URLS, TEXT } from './selectors.js';
import { clean, parsePrice, parseShipping, asinFromHref, compareVariants, variantText, round2 } from './parse-utils.js';
import { isFatal } from './http.js';

function readAsin(doc, finalUrl, ctx, c) {
  const { dom, log } = ctx;
  const el = dom.one(doc, 'productPage.asin', c, { warn: false });
  let asin = el && (el.getAttribute('value') || el.getAttribute('data-asin'));
  if (asin) return { asin: asin.trim().toUpperCase(), source: 'Seitenelement' };
  const can = dom.one(doc, 'productPage.canonical', c, { warn: false });
  asin = asinFromHref(can?.getAttribute('href'));
  if (asin) return { asin, source: 'canonical' };
  asin = asinFromHref(finalUrl);
  log.warn('Nicht gefunden: productPage.asin – nutze ASIN aus der (ggf. weitergeleiteten) URL', { ...c, url: finalUrl });
  return { asin, source: 'URL' };
}

function readPageVariant(doc, ctx) {
  const { dom } = ctx;
  const out = [];
  const seen = new Set();
  for (const row of dom.all(doc, 'productPage.variantRow', null, { warn: false })) {
    let label = dom.text(row, 'productPage.variantLabel', null, { warn: false }) || '';
    let value = dom.text(row, 'productPage.variantValue', null, { warn: false }) || '';
    // Label kann "Farbe: Schwarz" enthalten
    const lm = label.match(TEXT.variantLine);
    if (lm) { label = lm[1]; if (!value) value = lm[2]; }
    label = label.replace(/:\s*$/, '').trim();
    if (!value) {
      const m = clean(row.textContent).match(TEXT.variantLine);
      if (m) { label = label || m[1]; value = m[2].split(/\s{2,}/)[0]; }
    }
    value = value.trim();
    if (!label || !value || TEXT.variantPlaceholder.test(value)) continue;
    if (seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    out.push({ label, value });
  }
  return out;
}

function parseProductPage(doc, finalUrl, ctx, c) {
  const { dom, log } = ctx;
  const { asin, source: asinSource } = readAsin(doc, finalUrl, ctx, c);
  const title = dom.text(doc, 'productPage.title', c);
  const price = parsePrice(dom.text(doc, 'productPage.price', c, { warn: false }));
  const availability = dom.text(doc, 'productPage.availability', c, { warn: false }) || '';
  const unavailable = TEXT.unavailable.test(availability);
  const seller = dom.text(doc, 'productPage.seller', c, { warn: false });
  const delEl = dom.one(doc, 'productPage.deliveryPrice', c, { warn: false });
  const shipping = parseShipping(delEl?.getAttribute('data-csa-c-delivery-price') || delEl?.textContent);
  const variant = readPageVariant(doc, ctx);
  if (price == null && !unavailable) log.warn('Nicht gefunden: productPage.price (Buybox-Preis)', c);
  return { asin, asinSource, title, price, shipping, seller, unavailable, availability, variant, variantText: variantText(variant) };
}

function parseOffers(doc, ctx, c) {
  const { dom, log } = ctx;
  const els = [
    ...dom.all(doc, 'offers.pinned', c, { warn: false }).map((el) => ({ el, pinned: true })),
    ...dom.all(doc, 'offers.offer', c, { warn: false }).map((el) => ({ el, pinned: false })),
  ];
  const offers = [];
  for (const { el, pinned } of els) {
    const price = parsePrice(dom.text(el, 'offers.price', c, { warn: false }));
    if (price == null) { log.debug('Angebot ohne Preis übersprungen', c); continue; }
    const condText = dom.text(el, 'offers.condition', c, { warn: false }) || '';
    let condition;
    if (condText) condition = TEXT.conditionNew.test(condText) ? 'new' : 'used';
    else { condition = 'new'; log.debug(`Zustand des ${pinned ? 'Haupt-' : ''}Angebots nicht gefunden – nehme "Neu" an`, c); }

    const seller = clean(dom.text(el, 'offers.seller', c, { warn: false }) || '').replace(/^Verkäufer:?\s*/i, '') || null;
    const warehouse = TEXT.warehouseSeller.test(seller || '') || TEXT.warehouseSeller.test(clean(el.textContent));

    const delEl = dom.one(el, 'offers.delivery', c, { warn: false });
    let shipping = parseShipping(delEl?.getAttribute('data-csa-c-delivery-price') || delEl?.textContent);
    const shippingKnown = shipping != null;
    if (!shippingKnown) { shipping = 0; log.debug('Versandkosten des Angebots nicht gefunden – mit 0 € gerechnet', { ...c, seller }); }

    offers.push({ price, shipping, shippingKnown, total: round2(price + shipping), seller, condition, conditionText: condText, warehouse, pinned });
  }
  return offers;
}

async function fetchOffers(asin, ctx) {
  const { http, dom, log, settings } = ctx;
  const c = { asin };
  for (let v = 0; v < URLS.offers.length; v++) {
    const all = [];
    for (let page = 1; page <= settings.offersMaxPages; page++) {
      let res;
      try {
        res = await http.get(URLS.offers[v](asin, page), { allow404: true, label: `Weitere Angebote S. ${page}` });
      } catch (e) {
        if (isFatal(e)) throw e;
        log.warn(`Angebote nicht abrufbar (Variante ${v + 1}): ${e.message}`, c);
        break;
      }
      if (res.status === 404) break;
      const offers = parseOffers(res.doc, ctx, c);
      all.push(...offers);
      const countText = dom.text(res.doc, 'offers.totalCount', c, { warn: false });
      const total = countText ? Number((countText.match(TEXT.offerCount) || [])[1]) : 0;
      if (!offers.length || !total || all.length >= total) break;
    }
    if (all.length) {
      // Doppelte (z. B. Buybox = erstes Angebot) entfernen
      const uniq = new Map();
      for (const o of all) uniq.set(`${o.seller}|${o.total}|${o.condition}`, o);
      const list = [...uniq.values()];
      log.info(`${list.length} Angebote gefunden`, c);
      return list;
    }
    log.warn(`Nicht gefunden: offers.offer (keine Angebote über Endpunkt ${v + 1})`, c);
  }
  return [];
}

const cheapest = (list) => list.reduce((best, o) => (!best || o.total < best.total ? o : best), null);

/**
 * Prüft einen Artikel. Ergebnisstatus:
 *  ok | variant_unavailable | unavailable | error
 */
export async function checkItem(item, ctx) {
  const { http, log } = ctx;
  const c = { asin: item.asin, orderId: item.orderId };
  const base = { ...item, checkedAt: Date.now() };

  const res = await http.get(URLS.product(item.asin), { allow404: true, label: 'Produktseite' });
  if (res.status === 404) return { ...base, status: 'unavailable', statusText: 'Produktseite nicht gefunden' };

  const page = parseProductPage(res.doc, res.url, ctx, c);
  const displayVariant = item.variantText || page.variantText;
  const withPage = { ...base, displayVariant, page: { asin: page.asin, title: page.title, variant: page.variant, variantText: page.variantText, price: page.price } };

  if (page.asin && page.asin !== item.asin) {
    log.warn(`Variante nicht verfügbar: Seite zeigt ${page.asin} statt ${item.asin}`, c);
    return { ...withPage, status: 'variant_unavailable', statusText: `Variante nicht verfügbar (Seite zeigt ${page.asin})` };
  }
  const vc = compareVariants(item.variant, page.variant);
  log.debug(vc.reason, c);
  if (!vc.ok) {
    log.warn(`Variante nicht verfügbar: ${vc.reason}`, c);
    return { ...withPage, status: 'variant_unavailable', statusText: `Variante nicht verfügbar (${vc.reason})` };
  }

  const offers = await fetchOffers(item.asin, ctx);
  const newOffers = offers.filter((o) => o.condition === 'new' && !o.warehouse);
  const usedOffers = offers.filter((o) => o.condition === 'used' || o.warehouse);

  if (!newOffers.length && page.price != null && !page.unavailable) {
    const shipping = page.shipping ?? 0;
    newOffers.push({ price: page.price, shipping, shippingKnown: page.shipping != null, total: round2(page.price + shipping), seller: page.seller, condition: 'new', source: 'buybox' });
    log.info('Nutze Buybox-Preis (keine Neu-Angebote in "Weitere Angebote")', c);
  }

  const cheapestUsed = cheapest(usedOffers);
  if (!newOffers.length) {
    return { ...withPage, cheapestUsed, offerCount: offers.length, status: 'unavailable', statusText: page.unavailable ? 'Derzeit nicht verfügbar' : 'Kein Neu-Angebot gefunden' };
  }

  const cheapestNew = cheapest(newOffers);
  const savings = item.paidPrice != null ? round2(item.paidPrice - cheapestNew.total) : null;
  if (savings == null) log.warn('Ersparnis nicht berechenbar: bezahlter Preis unbekannt', c);
  log.info(`Günstigster Neupreis ${cheapestNew.total.toFixed(2)} € (${cheapestNew.seller || 'Verkäufer ?'}), bezahlt ${item.paidPrice ?? '?'} €`, c);

  return {
    ...withPage,
    status: 'ok',
    statusText: savings == null ? 'Bezahlter Preis unbekannt' : '',
    cheapestNew,
    cheapestUsed,
    offerCount: offers.length,
    savings,
  };
}
