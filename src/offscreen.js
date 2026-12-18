// Offscreen-Dokument: führt die eigentliche Prüfung aus (fetch + DOMParser, im Service Worker nicht verfügbar).
// Kommuniziert ausschließlich per chrome.runtime-Nachrichten mit dem Service Worker.

import { createLogger } from './lib/logger.js';
import { createDom } from './lib/dom.js';
import { createHttp, isFatal } from './lib/http.js';
import { collectReturnableItems } from './lib/orders.js';
import { checkItem } from './lib/prices.js';

let controller = null;

const send = (msg) => chrome.runtime.sendMessage({ source: 'offscreen', ...msg }).catch(() => {});
const log = createLogger((entry) => send({ type: 'log', entry }));

// Render-Anfragen: Ergebnis kommt als eigene Nachricht (renderResult) zurück. So hängt nichts an einem
// offenen Antwortkanal, der beim Neustart des Service Workers verloren ginge.
const RENDER_WAIT_MS = 60000;
const pendingRenders = new Map();
let renderSeq = 0;

function requestRender(url) {
  const requestId = `r${Date.now()}-${++renderSeq}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingRenders.delete(requestId);
      reject(new Error(`keine Antwort nach ${RENDER_WAIT_MS / 1000} s`));
    }, RENDER_WAIT_MS);
    pendingRenders.set(requestId, { resolve, reject, timer });
    chrome.runtime.sendMessage({ source: 'offscreen', type: 'renderPage', url, requestId }).then((ack) => {
      if (!ack?.accepted) log.debug('Render-Anfrage ohne Bestätigung gesendet (Service Worker startet ggf. neu)', { requestId });
    }).catch((e) => log.debug(`Render-Anfrage: ${e.message}`, { requestId }));
  });
}

function settleRender(msg) {
  const p = pendingRenders.get(msg.requestId);
  if (!p) return;
  clearTimeout(p.timer);
  pendingRenders.delete(msg.requestId);
  if (msg.ok) p.resolve(msg);
  else p.reject(new Error(msg.error || 'unbekannter Fehler'));
}

async function runScan(mode, settings) {
  controller = new AbortController();
  const signal = controller.signal;
  // Bestellseiten werden vom Service Worker in einem Hintergrund-Tab gerendert (verschlüsselte Inhalte).
  const renderer = async (url) => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await requestRender(url);
      } catch (e) {
        if (signal.aborted || attempt === 2) throw e;
        log.warn(`Hintergrund-Tab: ${e.message} – neuer Versuch`, { url });
      }
    }
  };
  const http = createHttp({ settings, signal, log, renderer });
  const dom = createDom(log);
  const progress = (p) => send({ type: 'progress', ...p });
  const ctx = { http, dom, log, settings, signal, progress };

  let error = null;
  let items = [];
  let checked = 0;
  try {
    log.info(`Prüfung gestartet (Modus: ${mode === 'orders' ? 'nur Bestellungen' : 'vollständig'})`);
    items = await collectReturnableItems(ctx);
    await send({ type: 'orders', items });

    if (mode === 'full') {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        progress({ phase: 'prices', done: i, total: items.length, text: `Preis ${i + 1}/${items.length}: ${item.name.slice(0, 60)}` });
        let result;
        try {
          result = await checkItem(item, ctx);
        } catch (e) {
          if (isFatal(e)) throw e;
          log.error(`Preisprüfung fehlgeschlagen: ${e.message}`, { asin: item.asin });
          result = { ...item, checkedAt: Date.now(), status: 'error', statusText: `Fehler: ${e.message}` };
        }
        checked += 1;
        await send({ type: 'result', result });
      }
    }
  } catch (e) {
    error = { code: e.code || 'error', message: e.message };
    (e.code === 'aborted' ? log.warn : log.error)(`Prüfung beendet: ${e.message}`);
  } finally {
    log.info(`Fertig: ${items.length} rückgabefähige Artikel, ${checked} Preise geprüft, ${http.count} Abrufe`);
    await send({ type: 'done', mode, error, counts: { items: items.length, checked, requests: http.count } });
    controller = null;
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return false;
  if (msg.type === 'renderResult') {
    settleRender(msg);
    sendResponse({ ok: true });
  } else if (msg.type === 'start') {
    if (controller) { sendResponse({ ok: false, reason: 'running' }); return false; }
    runScan(msg.mode, msg.settings);
    sendResponse({ ok: true });
  } else if (msg.type === 'cancel') {
    controller?.abort();
    sendResponse({ ok: true });
  } else if (msg.type === 'ping') {
    sendResponse({ ok: true, running: !!controller });
  }
  return false;
});
