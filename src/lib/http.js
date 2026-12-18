// Abrufe von amazon.de mit Session-Cookies, Pausen zwischen den Abrufen und Captcha-Erkennung.

import { SELECTORS, TEXT } from './selectors.js';
import { randInt } from './parse-utils.js';

export class CaptchaError extends Error {
  constructor(url) { super('Amazon zeigt ein Captcha – Prüfung abgebrochen. Bitte später erneut versuchen.'); this.code = 'captcha'; this.url = url; }
}
export class LoginError extends Error {
  constructor(url) { super('Nicht bei amazon.de angemeldet – bitte im Browser einloggen und erneut prüfen.'); this.code = 'login'; this.url = url; }
}
export class BlockedError extends Error {
  constructor(url, status) { super(`Amazon blockiert die Anfrage (HTTP ${status}) – Prüfung abgebrochen.`); this.code = 'blocked'; this.url = url; }
}
export class ScanAbortedError extends Error {
  constructor() { super('Prüfung wurde abgebrochen.'); this.code = 'aborted'; }
}

/** Fehler, bei denen die gesamte Prüfung sofort beendet werden muss. */
export const isFatal = (e) => e instanceof CaptchaError || e instanceof LoginError || e instanceof BlockedError || e instanceof ScanAbortedError;

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ScanAbortedError());
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new ScanAbortedError()); }, { once: true });
  });
}

function looksLikeCaptcha(finalUrl, html, doc) {
  if (TEXT.captchaUrl.test(finalUrl)) return true;
  for (const sel of SELECTORS.captcha) {
    try { if (doc.querySelector(sel)) return true; } catch { /* ignorieren */ }
  }
  // Die Roboterseite ist sehr klein – nur dort nach Texten suchen (vermeidet Fehlalarme).
  return html.length < 20000 && TEXT.captchaText.some((re) => re.test(html));
}

export function createHttp({ settings, signal, log, renderer = null }) {
  let last = 0;
  let count = 0;

  /** Normaler Abruf per fetch (für Produktseiten und "Weitere Angebote"). */
  async function viaFetch(url) {
    let res;
    try {
      res = await fetch(url, {
        credentials: 'include',
        cache: 'no-store',
        redirect: 'follow',
        signal,
        headers: { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'de-DE,de;q=0.9' },
      });
    } catch (e) {
      if (signal?.aborted) throw new ScanAbortedError();
      throw new Error(`Netzwerkfehler bei ${url}: ${e.message}`);
    }
    return { status: res.status, finalUrl: res.url, html: await res.text() };
  }

  /**
   * Abruf über einen Hintergrund-Tab: Amazon liefert die Bestellseiten verschlüsselt aus
   * (.csd-encrypted-sensitive) und entschlüsselt sie erst per JavaScript im Browser.
   */
  async function viaTab(url) {
    if (!renderer) throw new Error('Kein Tab-Renderer verfügbar');
    const r = await renderer(url);
    if (signal?.aborted) throw new ScanAbortedError();
    if (r.encryptedLeft) log.warn(`Seite nach ${Math.round(r.waitedMs / 1000)} s noch nicht vollständig entschlüsselt (${r.encryptedLeft} Platzhalter)`, { url });
    else log.debug(`Seite im Hintergrund-Tab gerendert (${Math.round(r.waitedMs / 1000)} s)`);
    return { status: 200, finalUrl: r.url, html: r.html };
  }

  async function get(url, { allow404 = false, label = '', render = false } = {}) {
    if (last) {
      const wait = last + randInt(settings.delayMinMs, settings.delayMaxMs) - Date.now();
      if (wait > 0) await sleep(wait, signal);
    }
    if (signal?.aborted) throw new ScanAbortedError();
    count += 1;
    log.debug(`Abruf #${count}${label ? ` (${label})` : ''}${render ? ' im Hintergrund-Tab' : ''}: ${url}`);

    let status; let finalUrl; let html;
    try {
      ({ status, finalUrl, html } = render ? await viaTab(url) : await viaFetch(url));
    } finally {
      last = Date.now(); // Pause zählt ab Ende des Abrufs
    }

    const doc = new DOMParser().parseFromString(html, 'text/html');

    if (looksLikeCaptcha(finalUrl, html, doc)) {
      log.error('Captcha erkannt – breche ab', { url: finalUrl });
      throw new CaptchaError(finalUrl);
    }
    if (TEXT.loginUrl.test(finalUrl) || SELECTORS.loginForm.some((s) => { try { return !!doc.querySelector(s); } catch { return false; } })) {
      log.error('Amazon zeigt die Anmeldeseite – Cookies wurden nicht mitgeschickt oder du bist nicht eingeloggt', { url: finalUrl, titel: doc.title });
      throw new LoginError(finalUrl);
    }
    log.debug(`Antwort ${status}, ${html.length} Zeichen, Titel: "${doc.title}"`, finalUrl !== url ? { weitergeleitetNach: finalUrl } : undefined);
    if (status === 503 || status === 429) throw new BlockedError(finalUrl, status);
    if (status === 404 && allow404) {
      log.warn(`Seite nicht gefunden (404): ${url}`);
      return { status: 404, url: finalUrl, html, doc };
    }
    if (status < 200 || status >= 300) throw new Error(`HTTP ${status} bei ${url}`);

    if (!render && SELECTORS.encrypted.some((s) => doc.querySelector(s))) {
      log.debug('Seite enthält verschlüsselte Bereiche (werden per fetch nicht lesbar)', { url });
    }

    // Skripte/Styles entfernen, damit textContent nur sichtbaren Text liefert.
    doc.querySelectorAll('script, style, noscript, template').forEach((n) => n.remove());
    return { status, url: finalUrl, html, doc };
  }

  return { get, get count() { return count; } };
}
