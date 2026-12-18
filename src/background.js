// Service Worker: steuert Prüfungen, speichert Ergebnisse lokal, verwaltet Alarm + Benachrichtigungen.

import { getSettings, itemKey } from './lib/storage.js';
import { todayISO } from './lib/parse-utils.js';
import { createLogger } from './lib/logger.js';
import { SELECTORS } from './lib/selectors.js';

const OFFSCREEN_PATH = 'src/offscreen.html';
const ALARM = 'daily-check';
const MAX_LOG = 1500;

// Alle Schreibzugriffe nacheinander ausführen (verhindert verlorene Updates).
let chain = Promise.resolve();
function serial(fn) {
  const p = chain.then(fn);
  chain = p.catch((e) => console.error('[Preischeck]', e));
  return p;
}
const get = (keys) => chrome.storage.local.get(keys);
const set = (obj) => chrome.storage.local.set(obj);

function appendLog(entries) {
  return serial(async () => {
    const { log = [] } = await get('log');
    log.push(...entries);
    if (log.length > MAX_LOG) log.splice(0, log.length - MAX_LOG);
    await set({ log });
  });
}
const log = createLogger((e) => appendLog([{ ...e, src: 'sw' }]), '[Preischeck/SW]');

// ---------- Offscreen-Dokument ----------
async function hasOffscreen() {
  const ctxs = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)],
  });
  return ctxs.length > 0;
}

let creating = null;
async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  if (!creating) {
    creating = chrome.offscreen.createDocument({
      url: OFFSCREEN_PATH,
      reasons: ['DOM_PARSER'],
      justification: 'HTML der eigenen amazon.de-Bestell- und Produktseiten lokal auswerten',
    }).finally(() => { creating = null; });
  }
  await creating;
}

async function closeOffscreen() {
  try { if (await hasOffscreen()) await chrome.offscreen.closeDocument(); } catch { /* schon zu */ }
}

async function sendToOffscreen(msg) {
  for (let i = 0; i < 10; i++) {
    try {
      const r = await chrome.runtime.sendMessage({ target: 'offscreen', ...msg });
      if (r) return r;
    } catch { /* noch nicht bereit */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Offscreen-Dokument antwortet nicht');
}

// ---------- Prüf-Fenster zum Rendern der Bestellseiten ----------
// Amazon liefert Bestellübersicht/-details verschlüsselt aus und entschlüsselt sie erst im Browser.
// Diese Seiten werden deshalb in einem inaktiven Tab geladen und danach als fertiges HTML ausgelesen.
const RENDER_TIMEOUT_MS = 30000; // Laden + Entschlüsseln; Offscreen wartet max. 60 s auf das Ergebnis
let renderTabId = null;
let renderWindowId = null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const saveRenderIds = () => chrome.storage.session.set({ renderTabId, renderWindowId }).catch(() => {});

async function getRenderTab() {
  if (renderTabId == null) {
    const s = await chrome.storage.session.get(['renderTabId', 'renderWindowId']).catch(() => ({}));
    renderTabId = s.renderTabId ?? null;
    renderWindowId = s.renderWindowId ?? null;
  }
  if (renderTabId != null) {
    try { await chrome.tabs.get(renderTabId); return renderTabId; } catch { renderTabId = null; }
  }
  // Eigenes, sichtbares Prüf-Fenster (wie Selenium): sichtbare Tabs werden von Chrome weder
  // gedrosselt noch eingefroren. Es bekommt keinen Fokus, damit es dich nicht stört.
  const w = await chrome.windows.create({
    url: chrome.runtime.getURL('src/scan-window.html'), type: 'normal', focused: false,
    width: 1100, height: 800, left: 40, top: 40,
  });
  renderWindowId = w.id;
  renderTabId = w.tabs[0].id;
  log.info('Prüf-Fenster geöffnet – bitte während der Prüfung nicht benutzen, es schließt sich am Ende selbst');
  saveRenderIds();
  try { await chrome.tabs.update(renderTabId, { muted: true, autoDiscardable: false }); } catch { /* egal */ }
  return renderTabId;
}

async function closeRenderTab() {
  if (renderTabId == null) {
    const s = await chrome.storage.session.get(['renderTabId', 'renderWindowId']).catch(() => ({}));
    renderTabId = s.renderTabId ?? null;
    renderWindowId = s.renderWindowId ?? null;
  }
  const tabId = renderTabId; const winId = renderWindowId;
  renderTabId = null; renderWindowId = null;
  saveRenderIds();
  try { if (winId != null) await chrome.windows.remove(winId); else if (tabId != null) await chrome.tabs.remove(tabId); } catch { /* schon zu */ }
}

function withTimeout(promise, ms, what) {
  let t;
  return Promise.race([
    promise.finally(() => clearTimeout(t)),
    new Promise((_, reject) => { t = setTimeout(() => reject(new Error(`Zeitüberschreitung (${ms / 1000} s) bei: ${what}`)), ms); }),
  ]);
}

async function renderPage(url) {
  const start = Date.now();
  const secs = () => `${((Date.now() - start) / 1000).toFixed(1)} s`;
  const tabId = await withTimeout(getRenderTab(), 10000, 'Tab öffnen');
  log.debug(`Prüf-Fenster ${tabId}: navigiere`, { url });
  await withTimeout(chrome.tabs.update(tabId, { url }), 10000, 'Navigation starten');
  await wait(500);

  // 1) Warten, bis die Seite geladen ist
  let loaded = false;
  let tabInfo = null;
  while (Date.now() - start < RENDER_TIMEOUT_MS) {
    tabInfo = await withTimeout(chrome.tabs.get(tabId), 5000, 'Tab-Status lesen');
    if (tabInfo.status === 'complete' && !tabInfo.pendingUrl) { loaded = true; break; }
    await wait(300);
  }
  log.debug(`Prüf-Fenster: ${loaded ? 'geladen' : 'nicht fertig geladen'} nach ${secs()}`, { status: tabInfo?.status, frozen: tabInfo?.frozen, discarded: tabInfo?.discarded });

  // 2) Warten, bis Amazon die verschlüsselten Bereiche ersetzt hat
  const probe = (sels) => ({ ready: document.readyState, enc: document.querySelectorAll(sels.join(',')).length });
  let state = null;
  let probeErrors = 0;
  let lastProbeError = '';
  while (Date.now() - start < RENDER_TIMEOUT_MS) {
    try {
      const [res] = await withTimeout(
        chrome.scripting.executeScript({ target: { tabId }, func: probe, args: [SELECTORS.encrypted] }),
        5000, 'Seite prüfen');
      state = res.result;
      if (state.ready === 'complete' && state.enc === 0) break;
    } catch (e) {
      probeErrors += 1;
      lastProbeError = e.message;
    }
    await wait(500);
  }
  log.debug(`Prüf-Fenster: Prüfung beendet nach ${secs()}`, { zustand: state, fehlversuche: probeErrors, letzterFehler: lastProbeError || undefined });
  if (!state) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    throw new Error(`Seite im Prüf-Fenster reagiert nicht (${lastProbeError || 'kein Skriptzugriff'}`
      + `${t?.frozen ? '; Tab wurde von Chrome eingefroren – ggf. Energiesparmodus deaktivieren' : ''})`);
  }

  // 3) HTML auslesen
  await wait(700);
  const [res] = await withTimeout(chrome.scripting.executeScript({
    target: { tabId },
    func: (sels) => ({ html: document.documentElement.outerHTML, url: location.href, enc: document.querySelectorAll(sels.join(',')).length }),
    args: [SELECTORS.encrypted],
  }), 15000, 'HTML auslesen');
  return { html: res.result.html, url: res.result.url, encryptedLeft: res.result.enc, waitedMs: Date.now() - start };
}

// ---------- Prüfung starten / abbrechen ----------
async function startScan(mode = 'full', { fromAlarm = false } = {}) {
  const { status } = await get('status');
  if (status?.running && (await hasOffscreen())) {
    log.warn('Es läuft bereits eine Prüfung');
    return { ok: false, reason: 'Es läuft bereits eine Prüfung.' };
  }
  const settings = await getSettings();
  await serial(() => set({
    status: { running: true, mode, fromAlarm, startedAt: Date.now(), phase: 'start', text: 'Starte …', done: 0, total: 0 },
    scanResults: [],
  }));
  log.info(`Starte Prüfung (${mode}${fromAlarm ? ', automatisch' : ''})`);
  try {
    await ensureOffscreen();
    const r = await sendToOffscreen({ type: 'start', mode, settings });
    if (!r.ok) throw new Error(r.reason || 'Start abgelehnt');
    return { ok: true };
  } catch (e) {
    log.error(`Start fehlgeschlagen: ${e.message}`);
    await serial(async () => {
      const { status: s = {} } = await get('status');
      await set({ status: { ...s, running: false, finishedAt: Date.now(), error: { code: 'error', message: e.message } } });
    });
    await closeOffscreen();
    return { ok: false, reason: e.message };
  }
}

async function cancelScan() {
  if (await hasOffscreen()) {
    try { await sendToOffscreen({ type: 'cancel' }); return { ok: true }; } catch { /* weiter unten */ }
  }
  await serial(async () => {
    const { status: s = {} } = await get('status');
    await set({ status: { ...s, running: false, finishedAt: Date.now(), error: { code: 'aborted', message: 'Abgebrochen' } } });
  });
  return { ok: true };
}

// ---------- Nachrichten vom Offscreen-Dokument ----------
async function finishScan(msg) {
  const { status = {}, scanResults = [], results = [], orders, notified = {} } =
    await get(['status', 'scanResults', 'results', 'orders', 'notified']);
  const settings = await getSettings();
  const today = todayISO();

  // Neue Ergebnisse übernehmen, alte (nicht neu geprüfte) als "veraltet" markieren,
  // abgelaufene bzw. nicht mehr rückgabefähige entfernen.
  const map = new Map(results.map((r) => [r.key, { ...r, stale: true }]));
  for (const r of scanResults) map.set(r.key, { ...r, stale: false });
  const valid = orders?.items ? new Set(orders.items.map(itemKey)) : null;
  const merged = [...map.values()].filter((r) => r.returnDeadline >= today && (!valid || valid.has(r.key)));

  const newStatus = {
    ...status, running: false, finishedAt: Date.now(), error: msg.error || null, counts: msg.counts,
    phase: 'done', text: msg.error ? msg.error.message : 'Fertig',
  };
  const update = { status: newStatus, results: merged, scanResults: [] };
  if (msg.mode === 'full' && !msg.error) update.lastFullRun = Date.now();

  // Benachrichtigungen
  const shouldNotify = status.fromAlarm || settings.notifyOnManual;
  if (shouldNotify && msg.mode === 'full') {
    const hits = merged.filter((r) => !r.stale && r.status === 'ok' && r.savings != null && r.savings >= settings.minSavings);
    const fresh = hits.filter((r) => notified[r.key] !== r.cheapestNew.total);
    if (fresh.length === 1) {
      const r = fresh[0];
      chrome.notifications.create(`hit:${r.key}`, {
        type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'),
        title: `Neukauf lohnt sich: ${r.savings.toFixed(2).replace('.', ',')} € sparen`,
        message: `${r.name.slice(0, 90)} – jetzt ${r.cheapestNew.total.toFixed(2).replace('.', ',')} €. Rückgabe bis ${r.returnDeadline.split('-').reverse().join('.')}.`,
        priority: 1,
      });
    } else if (fresh.length > 1) {
      const sum = fresh.reduce((s, r) => s + r.savings, 0);
      chrome.notifications.create(`hits:${Date.now()}`, {
        type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'),
        title: `${fresh.length} Artikel sind günstiger geworden`,
        message: `Zusammen ca. ${sum.toFixed(2).replace('.', ',')} € Ersparnis. Klicken für Details.`,
        priority: 1,
      });
    }
    const nextNotified = {};
    for (const r of hits) nextNotified[r.key] = r.cheapestNew.total;
    update.notified = nextNotified;
  }
  if (status.fromAlarm && msg.error && msg.error.code !== 'aborted') {
    chrome.notifications.create(`err:${Date.now()}`, {
      type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: 'Preischeck: automatische Prüfung abgebrochen', message: msg.error.message,
    });
  }
  await set(update);
}

function handleOffscreen(msg) {
  switch (msg.type) {
    case 'log':
      appendLog([msg.entry]);
      break;
    case 'progress':
      serial(async () => {
        const { status = {} } = await get('status');
        const { type, source, ...p } = msg;
        await set({ status: { ...status, ...p, running: true } });
      });
      break;
    case 'orders':
      serial(() => set({ orders: { items: msg.items, collectedAt: Date.now() } }));
      break;
    case 'result':
      serial(async () => {
        const { scanResults = [] } = await get('scanResults');
        scanResults.push(msg.result);
        await set({ scanResults });
      });
      break;
    case 'done':
      serial(() => finishScan(msg)).finally(() => { closeOffscreen(); closeRenderTab(); });
      break;
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.source === 'offscreen' && msg.type === 'renderPage') {
    sendResponse({ accepted: true });
    const { url, requestId } = msg;
    log.debug('Prüf-Fenster: lade Seite', { url });
    renderPage(url).then(
      (r) => {
        log.debug(`Prüf-Fenster: fertig nach ${Math.round(r.waitedMs / 1000)} s, ${r.html.length} Zeichen`, { endUrl: r.url, verschlüsseltÜbrig: r.encryptedLeft });
        return sendToOffscreen({ type: 'renderResult', requestId, ok: true, ...r });
      },
      (e) => {
        log.error(`Prüf-Fenster fehlgeschlagen: ${e.message}`, { url });
        return sendToOffscreen({ type: 'renderResult', requestId, ok: false, error: e.message });
      },
    ).catch((e) => log.error(`Ergebnis des Prüf-Fensters nicht zustellbar: ${e.message}`));
    return false;
  }
  if (msg?.source === 'offscreen') { handleOffscreen(msg); return false; }
  if (msg?.target === 'offscreen') return false;
  switch (msg?.type) {
    case 'startScan':
      startScan(msg.mode || 'full').then(sendResponse, (e) => sendResponse({ ok: false, reason: e.message }));
      return true;
    case 'cancelScan':
      cancelScan().then(sendResponse);
      return true;
    case 'clearLog':
      serial(() => set({ log: [] })).then(() => sendResponse({ ok: true }));
      return true;
    case 'clearData':
      serial(() => set({ orders: null, results: [], scanResults: [], notified: {} })).then(() => sendResponse({ ok: true }));
      return true;
    default:
      return false;
  }
});

// ---------- Tägliche Prüfung ----------
function nextRunAt(hour) {
  const d = new Date();
  d.setHours(hour, Math.floor(Math.random() * 30), 0, 0);
  if (d.getTime() <= Date.now() + 60_000) d.setDate(d.getDate() + 1);
  return d.getTime();
}

async function syncAlarm() {
  const s = await getSettings();
  const existing = await chrome.alarms.get(ALARM);
  if (s.dailyCheck) {
    const wantHour = s.dailyCheckHour;
    if (!existing || new Date(existing.scheduledTime).getHours() !== wantHour) {
      await chrome.alarms.create(ALARM, { when: nextRunAt(wantHour), periodInMinutes: 24 * 60 });
      log.info(`Tägliche Prüfung geplant (ca. ${wantHour}:00 Uhr)`);
    }
  } else if (existing) {
    await chrome.alarms.clear(ALARM);
    log.info('Tägliche Prüfung deaktiviert');
  }
}

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === ALARM) startScan('full', { fromAlarm: true });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) syncAlarm();
});

chrome.notifications.onClicked.addListener((id) => {
  chrome.tabs.create({ url: chrome.runtime.getURL('src/popup/popup.html?view=tab') });
  chrome.notifications.clear(id);
});

chrome.runtime.onInstalled.addListener(async () => {
  const { settings } = await get('settings');
  if (!settings) await set({ settings: await getSettings() });
  syncAlarm();
});
chrome.runtime.onStartup.addListener(syncAlarm);

// Hängengebliebenen Status nach Browser-Neustart o. Ä. bereinigen
(async () => {
  const { status } = await get('status');
  if (status?.running && !(await hasOffscreen())) {
    await serial(() => set({ status: { ...status, running: false, finishedAt: Date.now(), error: { code: 'error', message: 'Prüfung wurde unterbrochen' } } }));
  }
})();
