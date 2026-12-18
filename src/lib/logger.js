// Einfacher Logger: schreibt in die Konsole und reicht jeden Eintrag an eine "Senke" weiter
// (im Offscreen-Dokument: Nachricht an den Service Worker, der ins Log in chrome.storage schreibt).

export function createLogger(sink = () => {}, prefix = '[Preischeck]') {
  const make = (level) => (msg, data) => {
    const entry = { ts: Date.now(), level, msg: String(msg) };
    if (data !== undefined) entry.data = data;
    const out = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
    out(prefix, level.toUpperCase(), entry.msg, data ?? '');
    try { sink(entry); } catch { /* Logging darf nie den Ablauf stören */ }
  };
  return { debug: make('debug'), info: make('info'), warn: make('warn'), error: make('error') };
}
