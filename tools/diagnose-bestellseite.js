// Diagnose für Preischeck: in der DevTools-Konsole auf
// https://www.amazon.de/your-orders/orders ausführen (F12 bzw. ⌥⌘J → Konsole → einfügen → Enter).
// Gibt nur die STRUKTUR der Seite aus. Bestellnummern, ASINs und Artikelnamen werden maskiert.
// Das Ergebnis wird in die Zwischenablage kopiert.
(async () => {
  const mask = (s) => String(s || '')
    .replace(/\b\d{3}-\d{7}-\d{7}\b/g, 'BESTELLNR')
    .replace(/\b(B0|[0-9])[A-Z0-9]{8,9}\b/g, 'ASIN')
    .replace(/\s+/g, ' ').trim();
  const clean = (s) => String(s || '').replace(/[\s\u00a0\u200e\u200f]+/g, ' ').trim();
  const sels = ['.order-card', '.js-order-card', '.a-box-group.order', 'div.order', '.order-header', '.yohtmlc-order-id',
    '.delivery-box', '.shipment', '[class*="shipment"]', '.yohtmlc-item', '.yohtmlc-product-title', '.item-box',
    'a[href*="/dp/"]', 'a[href*="/gp/product/"]', 'a[href*="order-details"]', 'ul.a-pagination'];
  const retRe = /(R[üu]ck(gabe|sendung)[^.]{0,90}|Zur[üu]ck[^.]{0,90}|Erstattung[^.]{0,60})/gi;

  function analyse(doc) {
    doc.querySelectorAll('script, style, noscript').forEach((n) => n.remove());
    // Empfänger/Adresse nie ausgeben
    doc.querySelectorAll('.yohtmlc-recipient, [class*="recipient"], [class*="address"], .insert-encrypted-trigger-text').forEach((n) => { n.textContent = 'ADRESSE'; });
    const counts = Object.fromEntries(sels.map((s) => [s, doc.querySelectorAll(s).length]));
    const body = clean(doc.body?.textContent);
    const firstCard = doc.querySelector('.order-card, .js-order-card, .a-box-group.order, div.order');
    let card = null;
    if (firstCard) {
      const t = clean(firstCard.textContent);
      card = {
        klasse: firstCard.className,
        kopfText: mask(clean(firstCard.querySelector('.order-header, .a-box')?.textContent).slice(0, 250)),
        rueckgabeTexte: [...new Set((t.match(retRe) || []).map(mask))].slice(0, 6),
        produktLinks: [...firstCard.querySelectorAll('a[href*="/dp/"], a[href*="/gp/product/"]')].slice(0, 4)
          .map((a) => ({ href: mask(a.getAttribute('href')).slice(0, 80), klasse: a.className, eltern: a.parentElement?.className, hatText: !!clean(a.textContent) })),
        klassenImInneren: [...new Set([...firstCard.querySelectorAll('[class]')].flatMap((e) => [...e.classList]).filter((c) => !c.startsWith('a-')))].slice(0, 60),
      };
    }
    return {
      titel: doc.title, zeichen: body.length,
      bestellnummernImText: (body.match(/\b\d{3}-\d{7}-\d{7}\b/g) || []).length,
      datumsTexte: [...new Set((body.match(/(Bestellung aufgegeben|Bestellt am|Bestelldatum)\s*\S+\s*\S+\s*\S+/gi) || []))].slice(0, 3),
      rueckgabeTexteSeite: [...new Set((body.match(retRe) || []).map(mask))].slice(0, 8),
      selektorTreffer: counts, ersteKarte: card,
    };
  }

  const out = { url: location.href.replace(/\?.*/, ''), live: analyse(document.cloneNode(true)) };
  try {
    const url = 'https://www.amazon.de/your-orders/orders?timeFilter=months-3&startIndex=0';
    const res = await fetch(url, { credentials: 'include' });
    const html = await res.text();
    out.abgerufen = { status: res.status, endUrl: res.url.replace(/\?.*/, ''), laenge: html.length,
      ...analyse(new DOMParser().parseFromString(html, 'text/html')) };
  } catch (e) { out.abgerufen = { fehler: String(e) }; }

  const json = JSON.stringify(out, null, 1);
  try { copy(json); console.log('✅ Diagnose in die Zwischenablage kopiert.'); } catch { console.log(json); }
  return out;
})();
