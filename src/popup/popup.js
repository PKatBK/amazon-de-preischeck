import { DEFAULT_SETTINGS, sanitizeSettings } from '../lib/storage.js';
import { todayISO, addDays } from '../lib/parse-utils.js';

const $ = (s) => document.querySelector(s);
const state = { settings: { ...DEFAULT_SETTINGS }, status: null, orders: null, results: [], log: [], lastFullRun: null };
let activeTab = 'results';
let lastSeenLog = 0;

if (new URLSearchParams(location.search).get('view') === 'tab') document.body.classList.add('tab');

// ---------- Formatierung ----------
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const fmtEur = (n) => (n == null ? '–' : eur.format(n));
const fmtDate = (iso) => (iso ? iso.split('-').reverse().join('.') : '–');
const fmtTime = (ts) => (ts ? new Date(ts).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '–');
const daysLeft = (iso) => Math.round((Date.parse(iso) - Date.parse(todayISO())) / 86400000);

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) e.append(c instanceof Node ? c : String(c));
  return e;
}

function deadlineCell(r) {
  const d = daysLeft(r.returnDeadline);
  return el('td', {},
    el('span', { class: d <= 3 ? 'soon' : null, text: fmtDate(r.returnDeadline) }),
    el('span', { class: 'sub', text: `${d === 0 ? 'heute' : d === 1 ? 'noch 1 Tag' : `noch ${d} Tage`}${r.returnSource === 'fallback' ? ' · geschätzt' : ''}` }),
  );
}

// ---------- Ergebnisse ----------
function renderResults() {
  const tbody = $('#results-table tbody');
  tbody.replaceChildren();
  const min = state.settings.minSavings;
  const showAll = $('#show-all').checked;
  document.body.classList.toggle('hide-used', !state.settings.showUsedColumn);

  const rows = [...(state.results || [])].sort((a, b) => {
    const sa = a.status === 'ok' && a.savings != null ? a.savings : -Infinity;
    const sb = b.status === 'ok' && b.savings != null ? b.savings : -Infinity;
    return sb - sa;
  });
  const hits = rows.filter((r) => r.status === 'ok' && r.savings != null && r.savings >= min);
  const visible = showAll ? rows : hits;

  for (const r of visible) {
    const hit = hits.includes(r);
    const tr = el('tr', { class: [hit ? 'hit' : 'dim', r.stale ? 'stale' : ''].join(' ').trim() });
    const name = el('td', { class: 'name' },
      el('a', { href: r.productUrl, target: '_blank', title: r.name, text: r.name }),
      el('span', { class: 'sub', text: `${r.asin} · bestellt ${fmtDate(r.orderDate)}${r.stale ? ' · nicht neu geprüft' : ''}` }),
    );
    let priceCell; let savingsCell;
    if (r.status === 'ok') {
      const cn = r.cheapestNew;
      priceCell = el('td', { class: 'num', title: cn.shippingKnown === false ? 'Versandkosten unbekannt (mit 0 € gerechnet)' : null },
        fmtEur(cn.total),
        el('span', { class: 'sub', text: `${cn.seller || 'Verkäufer ?'}${cn.shipping ? ` · inkl. ${fmtEur(cn.shipping)} Versand` : cn.shippingKnown === false ? ' · Versand ?' : ''}` }));
      savingsCell = el('td', { class: 'num savings' }, r.savings == null ? el('span', { class: 'status-pill', text: r.statusText }) : fmtEur(r.savings));
    } else {
      priceCell = el('td', { class: 'num', colspan: '2' }, el('span', { class: 'status-pill', text: r.statusText || r.status }));
    }
    const used = r.cheapestUsed;
    tr.append(...[
      name,
      el('td', { text: r.displayVariant || r.variantText || '–' }),
      el('td', { class: 'num', text: fmtEur(r.paidPrice) }),
      priceCell,
      savingsCell,
      el('td', { class: 'num col-used' }, used ? fmtEur(used.total) : '–', used ? el('span', { class: 'sub', text: used.warehouse ? 'Warehouse' : (used.conditionText || 'Gebraucht') }) : null),
      deadlineCell(r),
      el('td', { text: r.seller || '–' }),
      el('td', {}, el('a', { class: 'open', href: r.productUrl, target: '_blank', text: 'Öffnen ↗' })),
    ].filter(Boolean));
    tbody.append(tr);
  }

  const empty = $('#results-empty');
  empty.hidden = visible.length > 0;
  if (!state.results?.length) empty.textContent = 'Noch keine Preise geprüft. Klicke auf „Jetzt prüfen“.';
  else if (!visible.length) empty.textContent = `Kein Artikel erreicht die Mindestersparnis von ${fmtEur(min)}. (${state.results.length} geprüft)`;
  $('#results-table').hidden = !visible.length;

  const checked = state.results?.length || 0;
  $('#summary').textContent = state.lastFullRun || checked
    ? `${hits.length} von ${checked} Artikeln lohnen sich (ab ${fmtEur(min)} Ersparnis) · letzte Prüfung ${fmtTime(state.lastFullRun)}`
    : 'Noch keine Prüfung durchgeführt.';
}

// ---------- Bestellungen (Stufe 1) ----------
function renderOrders() {
  const tbody = $('#orders-table tbody');
  tbody.replaceChildren();
  const items = state.orders?.items || [];
  for (const it of [...items].sort((a, b) => a.returnDeadline.localeCompare(b.returnDeadline))) {
    tbody.append(el('tr', {},
      el('td', { text: fmtDate(it.orderDate) }),
      el('td', { class: 'name' }, el('a', { href: it.productUrl, target: '_blank', title: it.name, text: it.name }),
        el('span', { class: 'sub' }, el('a', { href: it.detailsUrl, target: '_blank', text: it.orderId }))),
      el('td', { text: it.asin }),
      el('td', { text: it.variantText || '–' }),
      el('td', { class: 'num', text: fmtEur(it.paidPrice) }),
      el('td', { text: it.seller || '–' }),
      deadlineCell(it),
    ));
  }
  $('#orders-table').hidden = !items.length;
  const empty = $('#orders-empty');
  empty.hidden = !!items.length;
  const s = state.status;
  if (s?.running) {
    empty.textContent = `Lese Bestellungen … ${s.text || ''}`;
  } else if (s?.error && s.error.code !== 'aborted' && (!state.orders || s.finishedAt >= state.orders.collectedAt)) {
    empty.textContent = `Auslesen fehlgeschlagen: ${s.error.message}`;
  } else if (state.orders) {
    empty.textContent = `Bestellungen wurden am ${fmtTime(state.orders.collectedAt)} gelesen, aber kein Artikel mit laufender Rückgabefrist erkannt. `
      + 'Im Tab „Log“ steht, wie viele Bestellungen gefunden und warum Artikel aussortiert wurden (Eintrag „Ergebnis Stufe 1“ bzw. Warnungen „Nicht gefunden: …“).';
  } else {
    empty.textContent = 'Noch keine Bestellungen ausgelesen. Klicke auf „Nur Bestellungen lesen“.';
  }
  $('#orders-info').textContent = state.orders
    ? `${items.length} Artikel mit laufender Rückgabefrist (Bestellungen seit ${fmtDate(addDays(todayISO(), -state.settings.lookbackDays))}) · ausgelesen ${fmtTime(state.orders.collectedAt)}`
    : '';
}

// ---------- Log ----------
const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
function renderLog() {
  const min = { all: 0, info: 1, warn: 2 }[$('#log-filter').value];
  const list = $('#log-list');
  list.replaceChildren();
  const entries = (state.log || []).filter((e) => LEVELS[e.level] >= min).slice(-400).reverse();
  for (const e of entries) {
    list.append(el('li', { class: e.level },
      el('span', { class: 'ts', text: new Date(e.ts).toLocaleTimeString('de-DE') }),
      `${e.level.toUpperCase()} ${e.msg}${e.data ? ` ${JSON.stringify(e.data)}` : ''}`));
  }
  if (!entries.length) list.append(el('li', { class: 'debug', text: 'Keine Einträge.' }));
  const newWarnings = (state.log || []).filter((e) => e.ts > lastSeenLog && LEVELS[e.level] >= 2).length;
  const badge = $('#log-badge');
  badge.hidden = !newWarnings || activeTab === 'log';
  badge.textContent = newWarnings;
}

// ---------- Status ----------
function renderStatus() {
  const s = state.status;
  const running = !!s?.running;
  $('#btn-check').disabled = running;
  $('#btn-orders').disabled = running;
  $('#btn-cancel').hidden = !running;
  $('#status').hidden = !running;
  if (running) {
    $('#status-text').textContent = `${s.phase === 'prices' ? 'Preise' : 'Bestellungen'}: ${s.text || '…'}`;
    const pct = s.total ? Math.round((s.done / s.total) * 100) : 5;
    $("#status-bar").style.transform = `scaleX(${pct / 100})`;
  }
  const err = $('#error');
  err.hidden = running || !s?.error || s.error.code === 'aborted';
  if (!err.hidden) err.textContent = `${s.error.message} (${fmtTime(s.finishedAt)})`;
}

// ---------- Einstellungen ----------
function fillSettings() {
  const f = $('#settings-form');
  const s = state.settings;
  f.minSavings.value = s.minSavings;
  f.lookbackDays.value = s.lookbackDays;
  f.delayMinS.value = s.delayMinMs / 1000;
  f.delayMaxS.value = s.delayMaxMs / 1000;
  f.offersMaxPages.value = s.offersMaxPages;
  f.dailyCheckHour.value = s.dailyCheckHour;
  f.showUsedColumn.checked = s.showUsedColumn;
  f.dailyCheck.checked = s.dailyCheck;
  f.notifyOnManual.checked = s.notifyOnManual;
}

$('#settings-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const settings = sanitizeSettings({
    minSavings: Number(f.minSavings.value),
    lookbackDays: Number(f.lookbackDays.value),
    delayMinMs: Number(f.delayMinS.value) * 1000,
    delayMaxMs: Number(f.delayMaxS.value) * 1000,
    offersMaxPages: Number(f.offersMaxPages.value),
    dailyCheckHour: Number(f.dailyCheckHour.value),
    showUsedColumn: f.showUsedColumn.checked,
    dailyCheck: f.dailyCheck.checked,
    notifyOnManual: f.notifyOnManual.checked,
  });
  await chrome.storage.local.set({ settings });
  state.settings = settings;
  fillSettings();
  const saved = $('#settings-saved');
  saved.hidden = false;
  setTimeout(() => { saved.hidden = true; }, 1500);
});

// ---------- Aktionen ----------
async function start(mode) {
  const r = await chrome.runtime.sendMessage({ type: 'startScan', mode });
  if (r && !r.ok) { const e = $('#error'); e.hidden = false; e.textContent = r.reason; }
}
$('#btn-check').addEventListener('click', () => start('full'));
$('#btn-orders').addEventListener('click', () => { start('orders'); switchTab('orders'); });
$('#btn-cancel').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'cancelScan' }));
$('#show-all').addEventListener('change', renderResults);
$('#log-filter').addEventListener('change', renderLog);
$('#btn-clear-log').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'clearLog' }));
$('#btn-copy-log').addEventListener('click', async () => {
  const txt = (state.log || []).map((e) => `${new Date(e.ts).toISOString()} ${e.level.toUpperCase()} ${e.msg}${e.data ? ` ${JSON.stringify(e.data)}` : ''}`).join('\n');
  await navigator.clipboard.writeText(txt);
  $('#btn-copy-log').textContent = 'Kopiert ✓';
  setTimeout(() => { $('#btn-copy-log').textContent = 'Kopieren'; }, 1500);
});
$('#btn-clear-data').addEventListener('click', async () => {
  if (!confirm('Gespeicherte Bestellungen und Ergebnisse wirklich löschen? Einstellungen bleiben erhalten.')) return;
  await chrome.runtime.sendMessage({ type: 'clearData' });
});

function switchTab(name) {
  activeTab = name;
  for (const b of document.querySelectorAll('.tabs button')) b.classList.toggle('active', b.dataset.tab === name);
  for (const p of document.querySelectorAll('[data-panel]')) p.hidden = p.dataset.panel !== name;
  if (name === 'log') { lastSeenLog = Date.now(); chrome.storage.local.set({ lastSeenLog }); }
  renderLog();
}
for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => switchTab(b.dataset.tab));

// ---------- Daten laden + live aktualisieren ----------
function renderAll() { renderStatus(); renderResults(); renderOrders(); renderLog(); }

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  for (const [k, { newValue }] of Object.entries(changes)) {
    if (k === 'settings') state.settings = sanitizeSettings(newValue);
    else if (k in state) state[k] = newValue;
  }
  renderAll();
});

(async () => {
  const data = await chrome.storage.local.get(['settings', 'status', 'orders', 'results', 'log', 'lastFullRun', 'lastSeenLog']);
  state.settings = sanitizeSettings(data.settings);
  state.status = data.status || null;
  state.orders = data.orders || null;
  state.results = data.results || [];
  state.log = data.log || [];
  state.lastFullRun = data.lastFullRun || null;
  lastSeenLog = data.lastSeenLog || 0;
  fillSettings();
  renderAll();
})();
