// Einstellungen und gemeinsame Helfer für chrome.storage.local (alle Daten bleiben lokal).

export const DEFAULT_SETTINGS = {
  minSavings: 5,          // € – ab dieser Ersparnis wird ein Artikel hervorgehoben/gemeldet
  dailyCheck: false,      // tägliche automatische Prüfung (chrome.alarms)
  dailyCheckHour: 9,      // ungefähre Uhrzeit der täglichen Prüfung
  showUsedColumn: true,   // Spalte "Gebraucht / Warehouse" anzeigen
  lookbackDays: 60,       // Bestellungen der letzten X Tage (max. 90)
  delayMinMs: 3000,       // Pause zwischen Abrufen (min. 3 s)
  delayMaxMs: 5000,
  offersMaxPages: 1,      // Seiten "Weitere Angebote" je Artikel
  notifyOnManual: false,  // Benachrichtigung auch bei manueller Prüfung
};

const clamp = (n, lo, hi, def) => (Number.isFinite(Number(n)) ? Math.min(hi, Math.max(lo, Number(n))) : def);

export function sanitizeSettings(s = {}) {
  const d = DEFAULT_SETTINGS;
  const out = { ...d, ...s };
  out.minSavings = clamp(out.minSavings, 0, 100000, d.minSavings);
  out.lookbackDays = Math.round(clamp(out.lookbackDays, 1, 90, d.lookbackDays));
  out.delayMinMs = Math.round(clamp(out.delayMinMs, 3000, 60000, d.delayMinMs));
  out.delayMaxMs = Math.round(clamp(out.delayMaxMs, out.delayMinMs, 120000, Math.max(out.delayMinMs, d.delayMaxMs)));
  out.offersMaxPages = Math.round(clamp(out.offersMaxPages, 1, 5, d.offersMaxPages));
  out.dailyCheckHour = Math.round(clamp(out.dailyCheckHour, 0, 23, d.dailyCheckHour));
  out.dailyCheck = !!out.dailyCheck;
  out.showUsedColumn = !!out.showUsedColumn;
  out.notifyOnManual = !!out.notifyOnManual;
  return out;
}

export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return sanitizeSettings(settings);
}

export const itemKey = (item) => `${item.orderId}:${item.asin}`;
