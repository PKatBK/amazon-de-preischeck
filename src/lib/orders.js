// STUFE 1: Bestellhistorie auslesen und Artikel mit laufender Rückgabefrist ermitteln.

import { URLS, TEXT } from './selectors.js';
import { absUrl } from './dom.js';
import { clean, parseGermanDate, parsePrice, todayISO, addDays, variantText } from './parse-utils.js';
import { isFatal } from './http.js';
import { itemKey } from './storage.js';

const MAX_PAGES = 12;
const RETURN_FALLBACK_DAYS = 30;

/** Liest Variantenzeilen wie "Farbe: Schwarz" oder "Größe: 32W x 30L" aus einem Artikel-Container. */
function extractVariant(container) {
  const out = [];
  const seen = new Set();
  for (const el of container.querySelectorAll('span, div, li, p')) {
    // Nur "innerste" Elemente nehmen, damit Zeilen nicht zusammengeklebt werden.
    if ([...el.children].some((c) => TEXT.variantLabel.test(clean(c.textContent)))) continue;
    const txt = clean(el.textContent);
    if (!txt || txt.length > 150) continue;
    for (const part of txt.split(/\s*[|·]\s*/)) {
      const m = part.match(TEXT.variantLine);
      if (!m) continue;
      const label = m[1];
      if (seen.has(label.toLowerCase())) continue;
      seen.add(label.toLowerCase());
      out.push({ label, value: m[2].trim() });
    }
  }
  return out;
}

/** Sucht den Container eines Artikels, der nur Links auf diese eine ASIN enthält. */
function findItemContainer(link, asin, dom) {
  const onlyThis = (el) => dom.productLinks(el).every((p) => p.asin === asin);
  const c = dom.closest(link, 'orderDetails.itemContainer');
  if (c && onlyThis(c)) return c;
  let el = link;
  for (let i = 0; i < 6 && el.parentElement; i++) {
    if (!onlyThis(el.parentElement)) break;
    el = el.parentElement;
  }
  return el;
}

function parseOrderCard(card, ctx) {
  const { dom, log } = ctx;
  const cardText = clean(card.textContent);
  const idText = dom.text(card, 'orderList.orderId', null, { warn: false }) || '';
  const idMatch = idText.match(TEXT.orderId) || cardText.match(TEXT.orderId);
  if (!idMatch) {
    log.warn('Bestellkarte ohne Bestellnummer übersprungen (digitale Bestellung?)', { ausschnitt: cardText.slice(0, 120) });
    return null;
  }
  const orderId = idMatch[0];

  const header = dom.one(card, 'orderList.header', { orderId }, { warn: false }) || card;
  const dm = clean(header.textContent).match(TEXT.orderPlaced) || cardText.match(TEXT.orderPlaced);
  const orderDate = dm ? parseGermanDate(dm[1]) : null;
  if (!orderDate) log.warn('Nicht gefunden: Bestelldatum in der Übersicht', { orderId });

  const link = dom.one(card, 'orderList.detailsLink', { orderId }, { warn: false });
  const detailsUrl = (link && absUrl(link.getAttribute('href'))) || URLS.orderDetails(orderId);

  // Artikel + Rückgabefristen je Lieferung
  const shipments = dom.all(card, 'orderList.shipment', { orderId }, { warn: false });
  const groups = shipments.length ? shipments : [card];
  const items = new Map();
  const deadlines = new Set();
  // Rückgabetext im nächstgelegenen umgebenden Block des Links suchen (max. bis zur Gruppe)
  const returnInfoFor = (a, g) => {
    for (let el = a.parentElement; el; el = el.parentElement) {
      const t = clean(el.textContent);
      const rm = t.match(TEXT.returnUntil);
      if (rm) return { returnDeadline: parseGermanDate(rm[1], { notBefore: orderDate }), returnExpired: false, returnText: rm[0] };
      if (TEXT.returnExpired.test(t)) return { returnDeadline: null, returnExpired: true, returnText: t.match(TEXT.returnExpired)[0] };
      if (el === g) break;
    }
    return { returnDeadline: null, returnExpired: false };
  };
  for (const g of groups) {
    for (const { a, asin } of dom.productLinks(g)) {
      const { returnDeadline, returnExpired, returnText } = returnInfoFor(a, g);
      if (returnDeadline) deadlines.add(returnDeadline);
      const name = clean(a.textContent) || a.querySelector('img')?.getAttribute('alt') || '';
      const prev = items.get(asin);
      if (prev) { if (!prev.name && name) prev.name = name; continue; }
      items.set(asin, { asin, name, returnDeadline, returnExpired, returnText });
    }
  }
  const cardItems = [...items.values()];
  if (!cardItems.length) log.warn('Nicht gefunden: Artikel-Links auf der Bestellkarte', { orderId });

  const today = todayISO();
  const allExpired = cardItems.length > 0 &&
    cardItems.every((c) => c.returnExpired || (c.returnDeadline && c.returnDeadline < today));

  return {
    orderId, orderDate, detailsUrl, cardItems, allExpired,
    // Eine einzige Frist auf der ganzen Karte gilt für alle Artikel
    cardReturnDeadline: deadlines.size === 1 ? [...deadlines][0] : null,
  };
}

/**
 * Fallback ohne Selektoren: sucht Bestellnummern im Text und nimmt jeweils den größten
 * umgebenden Block, der genau eine Bestellnummer enthält.
 */
function fallbackOrderCards(doc) {
  const idRe = new RegExp(TEXT.orderId.source, 'g');
  const idsIn = (el) => new Set(el.textContent.match(idRe) || []);
  const cards = new Set();
  for (const el of doc.body?.querySelectorAll('span, bdi, div') || []) {
    if (el.children.length || !TEXT.orderId.test(el.textContent)) continue;
    let card = el;
    while (card.parentElement && card.parentElement !== doc.body && idsIn(card.parentElement).size <= 1) card = card.parentElement;
    cards.add(card);
  }
  return [...cards];
}

async function collectOrderCards(ctx, cutoff) {
  const { http, dom, log, progress } = ctx;
  const orders = [];
  const seenIds = new Set();
  let variant = 0;
  let url = URLS.orderHistory[0](0);
  let startIndex = 0;

  for (let page = 0; page < MAX_PAGES; page++) {
    progress({ phase: 'orders', text: `Lese Bestellübersicht, Seite ${page + 1} …` });
    const { doc, url: finalUrl } = await http.get(url, { label: `Bestellübersicht S. ${page + 1}`, render: true });
    let cards = dom.all(doc, 'orderList.card', { url }, { warn: false });
    if (!cards.length) {
      cards = fallbackOrderCards(doc);
      if (cards.length) log.warn(`Nicht gefunden: orderList.card – ${cards.length} Bestellungen über Bestellnummern-Fallback erkannt`, { url: finalUrl });
    }

    if (!cards.length) {
      const bodyText = clean(doc.body?.textContent || '');
      log.warn('Bestellübersicht ohne erkennbare Bestellungen', {
        url: finalUrl, titel: doc.title, zeichen: bodyText.length,
        bestellnummernImText: (bodyText.match(new RegExp(TEXT.orderId.source, 'g')) || []).length,
        textanfang: bodyText.slice(0, 300),
      });
      if (page === 0 && variant + 1 < URLS.orderHistory.length) {
        variant += 1;
        log.warn(`Keine Bestellkarten unter URL-Variante ${variant} – versuche Variante ${variant + 1}`);
        url = URLS.orderHistory[variant](0);
        page -= 1;
        continue;
      }
      if (page === 0) log.warn('Nicht gefunden: orderList.card (keine Bestellungen oder Layout geändert)', { url });
      break;
    }
    log.info(`Übersicht Seite ${page + 1}: ${cards.length} Bestellkarten`);

    let reachedOld = false;
    let newOnPage = 0;
    for (const card of cards) {
      const o = parseOrderCard(card, ctx);
      if (!o || seenIds.has(o.orderId)) continue;
      seenIds.add(o.orderId);
      newOnPage += 1;
      if (o.orderDate && o.orderDate < cutoff) { reachedOld = true; continue; }
      orders.push(o);
    }
    if (reachedOld) { log.info(`Bestellungen älter als ${cutoff} erreicht – Paginierung beendet`); break; }
    if (!newOnPage) { log.warn('Seite enthielt nur bereits bekannte Bestellungen – Paginierung beendet'); break; }

    const next = dom.one(doc, 'orderList.nextPage', null, { warn: false });
    if (next && absUrl(next.getAttribute('href'))) {
      url = absUrl(next.getAttribute('href'));
    } else {
      if (cards.length < 10) break; // letzte Seite
      log.debug('Kein "Weiter"-Link gefunden – erhöhe startIndex');
      startIndex += 10;
      url = URLS.orderHistory[variant](startIndex);
    }
  }
  return orders;
}

async function readOrderDetails(order, ctx) {
  const { http, dom, log } = ctx;
  const { doc } = await http.get(order.detailsUrl, { label: `Details ${order.orderId}`, render: true });
  const root = doc.body || doc;
  const pageText = clean(root.textContent);
  const c = { orderId: order.orderId };

  let orderDate = order.orderDate;
  if (!orderDate) {
    const m = pageText.match(TEXT.orderPlaced);
    orderDate = m ? parseGermanDate(m[1]) : null;
    if (!orderDate) log.warn('Nicht gefunden: Bestelldatum auf der Detailseite', c);
  }
  const pageDeadlines = [...pageText.matchAll(new RegExp(TEXT.returnUntil.source, 'gi'))]
    .map((m) => parseGermanDate(m[1], { notBefore: orderDate })).filter(Boolean);
  const pageDeadline = new Set(pageDeadlines).size === 1 ? pageDeadlines[0] : null;

  const links = dom.productLinks(root);
  if (!links.length) { log.warn('Nicht gefunden: Produktlinks auf der Detailseite', c); return { orderDate, items: [] }; }

  const items = [];
  const seen = new Set();
  for (const { a, asin } of links) {
    if (seen.has(asin)) continue;
    seen.add(asin);
    const ic = { ...c, asin };
    const container = findItemContainer(a, asin, dom);
    const cText = clean(container.textContent);

    // Name
    let name = dom.text(container, 'orderDetails.itemTitle', ic, { warn: false });
    if (!name) {
      name = dom.productLinks(container).map((p) => clean(p.a.textContent)).sort((x, y) => y.length - x.length)[0]
        || container.querySelector('img[alt]')?.getAttribute('alt') || '';
      if (!name) log.warn('Nicht gefunden: orderDetails.itemTitle (Artikelname)', ic);
    }

    // Bezahlter Preis
    let paidPrice = parsePrice(dom.text(container, 'orderDetails.itemPrice', ic, { warn: false }));
    if (paidPrice == null) {
      const pm = cText.match(TEXT.priceInText);
      paidPrice = pm ? parsePrice(pm[1] || pm[2]) : null;
      if (paidPrice == null) log.warn('Nicht gefunden: orderDetails.itemPrice (bezahlter Preis)', ic);
      else log.debug('Preis über Text-Fallback gefunden', { ...ic, paidPrice });
    }

    // Verkäufer
    let seller = dom.text(container, 'orderDetails.itemSeller', ic, { warn: false });
    if (seller) seller = seller.replace(/^.*?Verkauf durch:?\s*/i, '').trim();
    if (!seller) {
      const sm = cText.match(TEXT.soldBy);
      seller = sm ? clean(sm[1]) : null;
      if (!seller) log.warn('Nicht gefunden: orderDetails.itemSeller (Verkäufer)', ic);
    }

    // Variante
    const variant = extractVariant(container);
    if (!variant.length) log.debug('Keine Variantenangabe beim Artikel (wird über Produktseite ergänzt)', ic);

    // Rückgabefrist
    const rText = dom.text(container, 'orderDetails.itemReturn', ic, { warn: false }) || cText;
    const rm = rText.match(TEXT.returnUntil);
    const returnDeadline = rm ? parseGermanDate(rm[1], { notBefore: orderDate }) : null;
    const returnExpired = !rm && TEXT.returnExpired.test(rText);
    const returnText = rm ? rm[0] : returnExpired ? rText.match(TEXT.returnExpired)[0] : null;

    const qm = cText.match(/Menge:?\s*(\d+)/i);
    items.push({ asin, name, paidPrice, seller, variant, returnDeadline, returnExpired, returnText, quantity: qm ? Number(qm[1]) : 1 });
  }
  return { orderDate, items, pageDeadline };
}

/**
 * Hauptfunktion Stufe 1.
 * Ergebnis: Liste von Artikeln mit laufender Rückgabefrist.
 */
export async function collectReturnableItems(ctx) {
  const { log, settings, progress } = ctx;
  const today = todayISO();
  const cutoff = addDays(today, -settings.lookbackDays);
  log.info(`Lese Bestellungen ab ${cutoff} (heute: ${today})`);

  const orders = await collectOrderCards(ctx, cutoff);
  log.info(`${orders.length} Bestellungen im Zeitraum gefunden`);

  const result = [];
  const stats = { artikelGesamt: 0, fristAbgelaufen: 0, ohneDatumUndFrist: 0, bestellungenUebersprungen: 0 };
  for (let i = 0; i < orders.length; i++) {
    const o = orders[i];
    progress({ phase: 'orders', done: i, total: orders.length, text: `Bestellung ${i + 1}/${orders.length} (${o.orderId})` });
    if (o.allExpired) { stats.bestellungenUebersprungen += 1; log.info(`Bestellung ${o.orderId}: Rückgabefrist laut Übersicht abgelaufen – übersprungen`); continue; }

    let details = { orderDate: o.orderDate, items: [], pageDeadline: null };
    try {
      details = await readOrderDetails(o, ctx);
    } catch (e) {
      if (isFatal(e)) throw e;
      log.error(`Detailseite von ${o.orderId} nicht lesbar: ${e.message}`);
    }
    let items = details.items;
    if (!items.length && o.cardItems.length) {
      log.warn(`Bestellung ${o.orderId}: nutze Daten der Übersicht (ohne Preis/Verkäufer)`);
      items = o.cardItems.map((ci) => ({ ...ci, paidPrice: null, seller: null, variant: [], quantity: 1 }));
    }
    const orderDate = details.orderDate || o.orderDate;

    for (const it of items) {
      stats.artikelGesamt += 1;
      const card = o.cardItems.find((ci) => ci.asin === it.asin) || {};
      let returnDeadline = it.returnDeadline || card.returnDeadline || o.cardReturnDeadline || details.pageDeadline || null;
      let returnSource = 'text';
      const expired = it.returnExpired || card.returnExpired;
      const name = it.name || card.name || it.asin;

      if (!returnDeadline && !expired) {
        if (!orderDate) { stats.ohneDatumUndFrist += 1; log.warn(`${name}: weder Rückgabefrist noch Bestelldatum gefunden – übersprungen`, { orderId: o.orderId }); continue; }
        returnDeadline = addDays(orderDate, RETURN_FALLBACK_DAYS);
        returnSource = 'fallback';
        log.info(`${name}: kein "Rückgabe möglich bis" gefunden – Fallback Bestelldatum + ${RETURN_FALLBACK_DAYS} Tage = ${returnDeadline}`);
      }
      if (expired || returnDeadline < today) { stats.fristAbgelaufen += 1; log.info(`Aussortiert: ${name} – Rückgabefrist abgelaufen`, { orderId: o.orderId, bestelldatum: orderDate, frist: returnDeadline, quelle: returnSource, erkannterText: it.returnText || card.returnText || null, alsAbgelaufenMarkiert: !!expired }); continue; }

      const item = {
        orderId: o.orderId,
        orderDate,
        asin: it.asin,
        name,
        variant: it.variant || [],
        variantText: variantText(it.variant),
        paidPrice: it.paidPrice,
        quantity: it.quantity || 1,
        seller: it.seller,
        returnDeadline,
        returnSource,
        detailsUrl: o.detailsUrl,
        productUrl: URLS.product(it.asin),
      };
      item.key = itemKey(item);
      result.push(item);
      log.info(`Rückgabefähig: ${name} (${it.asin}) bis ${returnDeadline}`, {
        preis: it.paidPrice, verkäufer: it.seller, variante: item.variantText || '–',
      });
    }
  }
  log.info(`Ergebnis Stufe 1: ${result.length} Artikel mit laufender Rückgabefrist`, { bestellungen: orders.length, ...stats });
  progress({ phase: 'orders', done: orders.length, total: orders.length, text: `${result.length} Artikel mit laufender Rückgabefrist` });
  return result;
}
