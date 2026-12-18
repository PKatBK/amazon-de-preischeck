/**
 * ZENTRALE SELEKTOR-DATEI
 * =======================
 * Alle DOM-Selektoren, URLs und Textmuster für amazon.de stehen hier.
 * Wenn Amazon das Layout ändert, muss (fast) nur diese Datei angepasst werden.
 *
 * Aufbau: Jeder Selektor-Eintrag ist eine LISTE von Alternativen.
 * Die erste Alternative, die etwas findet, wird verwendet. Neue Varianten
 * also einfach vorne einfügen, alte dürfen als Fallback stehen bleiben.
 *
 * Wird nichts gefunden, steht im Log (Popup → Tab "Log") ein Eintrag
 * "Nicht gefunden: <schlüssel>" – der Schlüssel entspricht dem Pfad hier,
 * z. B. "orderDetails.itemPrice".
 */

export const BASE = 'https://www.amazon.de';

export const URLS = {
  // Bestellübersicht – wird der Reihe nach probiert, falls eine Variante keine Bestellungen liefert.
  orderHistory: [
    (startIndex) => `${BASE}/your-orders/orders?timeFilter=months-3&startIndex=${startIndex}`,
    (startIndex) => `${BASE}/gp/css/order-history?orderFilter=months-3&startIndex=${startIndex}`,
  ],
  // Fallback, falls auf der Bestellkarte kein Link zur Detailseite gefunden wird.
  orderDetails: (orderId) => `${BASE}/gp/your-account/order-details?orderID=${encodeURIComponent(orderId)}`,
  // psc=1 / th=1 sorgen dafür, dass genau die Varianten-ASIN ausgewählt bleibt.
  product: (asin) => `${BASE}/dp/${asin}?th=1&psc=1`,
  // "Weitere Angebote" (All Offers Display, AOD). Wird der Reihe nach probiert.
  offers: [
    (asin, page) => `${BASE}/gp/product/ajax/aodAjaxMain/?asin=${asin}&pc=dp&experienceId=aodAjaxMain&pageno=${page}`,
    (asin, page) => `${BASE}/gp/aod/ajax/?asin=${asin}&pc=dp&pageno=${page}`,
  ],
};

export const SELECTORS = {
  // Bereiche, deren Produktlinks ignoriert werden (Empfehlungen, Navigation …)
  excludeAreas: [
    '#rhf', '#nav-main', '#navbar', '#navFooter', 'header', 'footer',
    '.a-carousel-container', '[data-component="recommendations"]', '[id*="recommendation"]',
    '[class*="buy-it-again"]', '[class*="buyAgain"]',
  ],

  // Alle Links, die auf eine Produktseite zeigen
  productLink: ['a[href*="/dp/"], a[href*="/gp/product/"], a[href*="/gp/aw/d/"]'],

  // Erkennungsmerkmale der Captcha-/Roboterseite
  captcha: ['form[action*="validateCaptcha"]', 'input#captchacharacters', 'form[action*="/errors/validateCaptcha"]'],

  // Platzhalter für Inhalte, die Amazon erst im Browser entschlüsselt.
  // Seiten damit (Bestellübersicht, Bestelldetails) werden im Hintergrund-Tab gerendert.
  encrypted: ['.csd-encrypted-sensitive'],

  // Anmeldeseite, die ohne Weiterleitung ausgeliefert wird
  loginForm: ['form[name="signIn"]', 'form[action*="/ap/signin"]', 'input#ap_email', 'input#ap_password', 'form[action*="/ax/claim"]'],

  orderList: {
    card: ['.order-card', '.js-order-card', '.a-box-group.order', 'div.order'],
    header: ['.order-header', '.a-box.order-info', '.a-box:first-child'],
    orderId: ['.yohtmlc-order-id span[dir="ltr"]', '.yohtmlc-order-id', '[data-component="orderId"]', 'bdi[dir="ltr"]'],
    detailsLink: ['a[href*="order-details"]'],
    // Lieferungen innerhalb einer Bestellung (enthalten jeweils "Rückgabe möglich bis …")
    shipment: ['.delivery-box', '.shipment', '.a-box.shipment', '[class*="shipment"]'],
    nextPage: ['ul.a-pagination li.a-last:not(.a-disabled) a', '.a-pagination .a-last a'],
  },

  orderDetails: {
    // Container eines einzelnen Artikels (wird per closest() vom Produktlink aus gesucht).
    // Findet keiner etwas Passendes, klettert der Code vom Link nach oben, bis ein anderer Artikel auftaucht.
    itemContainer: [
      '[data-component="purchasedItems"] .a-fixed-left-grid',
      '.yohtmlc-item',
      '.a-fixed-left-grid',
    ],
    itemTitle: [
      '[data-component="itemTitle"]',
      '.yohtmlc-product-title',
      'a.a-link-normal[href*="/gp/product/"]:not(:has(img))',
      'a.a-link-normal[href*="/dp/"]:not(:has(img))',
    ],
    itemPrice: [
      '[data-component="unitPrice"] .a-offscreen',
      '[data-component="unitPrice"]',
      '.a-color-price',
      '.a-price .a-offscreen',
    ],
    itemSeller: [
      '[data-component="orderedMerchant"]',
      '.yohtmlc-item .a-size-small:has(a[href*="seller"])',
    ],
    itemReturn: [
      '[data-component="itemReturnEligibility"]',
      '[data-component="returnEligibility"]',
    ],
  },

  productPage: {
    asin: ['input#ASIN', 'input[name="ASIN"]', 'input[name="ASIN.0"]', '#averageCustomerReviews[data-asin]', '#title_feature_div[data-asin]'],
    canonical: ['link[rel="canonical"]'],
    title: ['#productTitle', '#title'],
    price: [
      '#corePrice_feature_div .a-price:not(.a-text-price) .a-offscreen',
      '#corePriceDisplay_desktop_feature_div .a-price:not(.a-text-price) .a-offscreen',
      '#apex_desktop .a-price:not(.a-text-price) .a-offscreen',
      '#tp_price_block_total_price_ww .a-offscreen',
      '#price_inside_buybox',
      '#priceblock_ourprice',
      '#priceblock_dealprice',
    ],
    availability: ['#availability', '#outOfStock'],
    seller: [
      '#merchantInfoFeature_feature_div .offer-display-feature-text-message',
      '#sellerProfileTriggerId',
      '#merchant-info',
    ],
    deliveryPrice: [
      '#mir-layout-DELIVERY_BLOCK [data-csa-c-delivery-price]',
      '#deliveryBlockMessage [data-csa-c-delivery-price]',
      '[data-csa-c-delivery-price]',
    ],
    // Varianten-Auswahl ("Twister")
    variantRow: ['[id^="inline-twister-row-"]', '#twister [id^="variation_"]', '[id^="variation_"]', '#twister .a-row'],
    variantLabel: ['[id^="inline-twister-dim-title-"] .a-color-secondary', '[id^="inline-twister-dim-title-"]', '.a-form-label', 'label'],
    variantValue: ['[id^="inline-twister-expanded-dimension-text-"]', '.selection', '.a-dropdown-prompt'],
  },

  offers: {
    pinned: ['#aod-pinned-offer'],
    offer: ['[id="aod-offer"]', '.aod-offer', '#aod-offer-list > div'],
    price: ['.a-price .a-offscreen', '[id^="aod-price-"] .a-offscreen', '.a-price'],
    condition: ['#aod-offer-heading', '[id^="aod-offer-heading"]', '.aod-offer-heading'],
    seller: [
      '#aod-offer-soldBy a.a-link-normal',
      '#aod-offer-soldBy .a-size-small.a-color-base',
      '[id^="aod-offer-soldBy"] .a-col-right',
      '#aod-offer-soldBy',
    ],
    delivery: ['[data-csa-c-delivery-price]', '#mir-layout-DELIVERY_BLOCK', '[id^="aod-offer-delivery"]', '.aod-delivery-promise'],
    totalCount: ['#aod-filter-offer-count-string', '#aod-total-offer-count'],
  },
};

// Bezeichnungen von Varianten-Attributen auf Bestell- und Produktseiten
export const VARIANT_LABELS = [
  'Farbe', 'Farbname', 'Größe', 'Größenname', 'Stil', 'Stilname', 'Muster', 'Mustername',
  'Ausführung', 'Kapazität', 'Material', 'Anzahl', 'Packungsgröße', 'Modell', 'Länge',
  'Breite', 'Konfiguration', 'Edition', 'Plattform', 'Geschmack', 'Duft', 'Set',
];

const DATE = String.raw`\d{1,2}\.\s*[A-Za-zÄÖÜäöüß]+\.?(?:\s*\d{4})?|\d{1,2}\.\d{1,2}\.\d{2,4}`;
const labels = VARIANT_LABELS.join('|');

// Textmuster (reguläre Ausdrücke). Die erste Klammergruppe ist jeweils der gesuchte Wert.
export const TEXT = {
  orderId: /\b\d{3}-\d{7}-\d{7}\b/,
  orderPlaced: new RegExp(String.raw`(?:Bestellung aufgegeben|Bestellt am|Bestelldatum)\s*(?:am\s*)?:?\s*(${DATE})`, 'i'),
  // z. B. "Rückgabe möglich bis 31. Jan. 2027", "Rückgabe oder Widerruf: Berechtigt bis zum 15. Januar 2027",
  //      "Rückgabe oder Ersatz: Berechtigt bis zum 31. Januar 2027"
  returnUntil: new RegExp(String.raw`R(?:ü|ue)ckgabe(?:\s+oder\s+(?:Ersatz|Widerruf|Umtausch))?\s*:?\s*(?:(?:möglich|berechtigt)\s+)?bis\s*(?:zum\s*)?(${DATE})`, 'i'),
  returnExpired: /(?:Rückgabe|Rückgabefrist|Rückgabezeitraum|Rückgabefenster).{0,50}?(?:abgelaufen|nicht mehr möglich|nicht mehr berechtigt|endete|geschlossen)/i,
  soldBy: /Verkauf durch:?\s*(.+?)(?=\s*(?:Rückgabe|Zustand|Menge|Lieferung|Versand|Erneut kaufen|Artikel ansehen|\d+,\d{2}\s*€|$))/i,
  variantLabel: new RegExp(String.raw`^(${labels})\s*:`, 'i'),
  variantLine: new RegExp(String.raw`^(${labels})\s*:\s*(.+)$`, 'i'),
  priceInText: /(\d{1,3}(?:\.\d{3})*,\d{2})\s*€|€\s*(\d{1,3}(?:\.\d{3})*,\d{2})/,
  captchaUrl: /\/errors\/validateCaptcha/i,
  captchaText: [/Geben Sie die Zeichen unten ein/i, /Enter the characters you see below/i, /api-services-support@amazon\.com/i, /kein Roboter sind/i],
  loginUrl: /\/ap\/signin/i,
  shippingFree: /kostenlos|gratis|versandkostenfrei/i,
  conditionNew: /^\s*Neu\b/i,
  warehouseSeller: /Amazon Warehouse|Amazon Resale|Warehouse Deals/i,
  unavailable: /Derzeit nicht verfügbar|nicht auf Lager|Currently unavailable/i,
  offerCount: /(\d+)/,
  variantPlaceholder: /^(Auswählen|Bitte wählen|Select)$/i,
};
