# Preischeck für amazon.de – Zurückschicken & Neukaufen

Chrome-Erweiterung (Manifest V3), die deine eigenen amazon.de-Bestellungen der letzten ~60 Tage prüft
und anzeigt, wo sich **Zurückschicken und Neukaufen lohnt**, weil **exakt dieselbe Variante** inzwischen
günstiger angeboten wird.

> Inoffizielles Hobbyprojekt, nicht mit Amazon verbunden. Nutzung auf eigene Verantwortung (siehe [Hinweise](#hinweise--grenzen)).

## Funktionen

1. **Bestellungen auslesen** – Bestellhistorie inkl. Paginierung; pro Artikel Bestelldatum, Name,
   Varianten-ASIN, Variante (Farbe, Größe …), bezahlter Preis, ursprünglicher Verkäufer und Rückgabefrist
   („Rückgabe möglich bis …“, sonst Bestelldatum + 30 Tage). Nur Artikel mit laufender Frist bleiben.
2. **Aktuellen Preis ermitteln** – Produktseite `/dp/{ASIN}` mit deinen Session-Cookies; prüft, ob ASIN
   und Variante übereinstimmen (sonst „Variante nicht verfügbar“). Danach alle Angebote aus „Weitere
   Angebote“: günstigster **Neu**-Preis **inkl. Versand**, egal von welchem Verkäufer. Gebraucht und
   Amazon Warehouse werden ausgeschlossen und optional in einer eigenen Spalte gezeigt.
   3–5 s Pause zwischen allen Abrufen; bei Captcha wird sofort abgebrochen.
3. **Popup** – Tabelle sortiert nach Ersparnis, einstellbare Mindestersparnis, Button „Jetzt prüfen“.
4. **Automatik** – optional tägliche Prüfung (`chrome.alarms`) mit Benachrichtigung. Alle Daten nur lokal
   in `chrome.storage.local`, keine externen Server.
5. **Wartbarkeit** – alle Selektoren zentral in [`src/lib/selectors.js`](src/lib/selectors.js),
   ausführliches Log im Popup.

## Installation

Kurzfassung (alle Systeme):

1. Repository herunterladen: `git clone https://github.com/PKatBK/amazon-de-preischeck.git`
   oder auf GitHub **Code → Download ZIP** und entpacken.
2. In Chrome `chrome://extensions` öffnen.
3. Oben rechts **Entwicklermodus** einschalten.
4. **Entpackte Erweiterung laden** und den Ordner wählen, in dem die `manifest.json` liegt.
5. Optional: Puzzle-Symbol in der Symbolleiste → Preischeck anpinnen.

Ausführliche Anleitungen pro Betriebssystem:

- [macOS](docs/INSTALL-macOS.md)
- [Windows](docs/INSTALL-Windows.md)
- [Linux](docs/INSTALL-Linux.md)

Funktioniert auch in Chromium-basierten Browsern wie Edge (`edge://extensions`) oder Brave (`brave://extensions`).

## Schrittweise testen

Die Erweiterung ist in drei Stufen aufgebaut, die du einzeln prüfen kannst:

| Stufe | Was | So testest du es |
|---|---|---|
| 1 | Bestellungen auslesen | Bei amazon.de einloggen → Popup → **Nur Bestellungen lesen** → Tab **Bestellungen** und **Log** prüfen |
| 2 | Preisabruf | **Jetzt prüfen** → Tab **Ergebnisse** (Häkchen „Auch Artikel unter der Mindestersparnis …“ setzen, um alles zu sehen) |
| 3 | Automatik | Tab **Einstellungen** → „Täglich automatisch prüfen“ |

Stufe 1 ruft nur die Bestellübersicht und die Bestelldetails ab, keine Produktseiten. Wenn dort Werte
fehlen (z. B. Preis oder Verkäufer), stehen im Log Warnungen wie `Nicht gefunden: orderDetails.itemPrice`.

**Hintergrund-Tab:** Amazon liefert die Bestellübersicht und die Bestelldetails verschlüsselt aus und
entschlüsselt sie erst im Browser. Die Erweiterung öffnet diese Seiten deshalb nacheinander in einem
inaktiven, stummgeschalteten Tab, wartet auf die Entschlüsselung, liest die Seite aus und schließt den Tab
am Ende wieder. Bitte diesen Tab während der Prüfung nicht benutzen. Ist kein Browserfenster offen
(automatische Prüfung), wird dafür ein minimiertes Fenster geöffnet. Produktseiten und „Weitere Angebote“
werden weiterhin direkt per `fetch` abgerufen.

Eine Prüfung läuft im Hintergrund weiter, auch wenn du das Popup schließt. Bei z. B. 15 Artikeln dauert
sie wegen der Pausen einige Minuten (pro Bestellung 1 Abruf, pro Artikel 2 Abrufe, je 3–5 s Pause).

## Ergebnis-Tabelle

| Spalte | Bedeutung |
|---|---|
| Artikel | Name, ASIN und Bestelldatum, Link zur Produktseite |
| Variante | z. B. „Schwarz, 32/30“ (aus Bestellung, sonst von der Produktseite) |
| Bezahlt | Stückpreis laut Bestelldetails |
| Günstigst neu | billigstes Neu-Angebot inkl. Versand, mit Verkäufer |
| Ersparnis | Bezahlt − Günstigst neu |
| Gebraucht/WHD | billigstes Gebraucht- bzw. Warehouse-Angebot (optional) |
| Fristende | Ende der Rückgabefrist; „geschätzt“ = Fallback Bestelldatum + 30 Tage |
| Verkäufer (urspr.) | bei wem du gekauft hast (wichtig für die Rückgabebedingungen) |

Statusmeldungen statt Preis: **Variante nicht verfügbar** (Seite zeigt andere ASIN/Variante),
**Derzeit nicht verfügbar**, **Kein Neu-Angebot gefunden**, **Fehler: …**.

## Selektoren anpassen, wenn Amazon das Layout ändert

Alles, was vom HTML von amazon.de abhängt, steht in **[`src/lib/selectors.js`](src/lib/selectors.js)**:

- `URLS` – Adressen von Bestellübersicht, Details, Produktseite und „Weitere Angebote“
- `SELECTORS` – CSS-Selektoren, jeweils als Liste von Alternativen (die erste, die etwas findet, gewinnt)
- `TEXT` – Textmuster, z. B. für „Rückgabe möglich bis …“, „Verkauf durch …“, Captcha-Erkennung
- `VARIANT_LABELS` – Bezeichnungen wie Farbe, Größe, Stil …

Vorgehen:

1. Im Log nach `Nicht gefunden: <schlüssel>` suchen, z. B. `orderDetails.itemSeller`.
2. Die betreffende Seite auf amazon.de öffnen, Rechtsklick auf den Wert → **Untersuchen**.
3. Einen passenden Selektor vorne in die Liste in `selectors.js` einfügen.
4. In `chrome://extensions` bei Preischeck auf **Neu laden** (↻) klicken und erneut prüfen.

## Logging

- Popup → Tab **Log**: alle Schritte, Abrufe, Pausen und fehlenden Werte (Filter, Kopieren, Leeren).
- Zusätzlich in der Konsole: `chrome://extensions` → Preischeck → **Service Worker** bzw.
  **offscreen.html** (unter „Ansichten prüfen“, während eine Prüfung läuft).

## Datenschutz

- Die Erweiterung kontaktiert ausschließlich `https://www.amazon.de` mit deinen vorhandenen Cookies.
- Bestellungen, Ergebnisse, Einstellungen und Log liegen nur in `chrome.storage.local` auf deinem Rechner.
- Kein Tracking, keine Analyse, keine externen Server. Löschen: Einstellungen → „Gespeicherte Bestellungen
  und Ergebnisse löschen“ oder Erweiterung entfernen.

## Hinweise & Grenzen

- **Captcha**: Wird eine Roboter-Prüfung erkannt, bricht die Erweiterung ab und fragt nicht weiter an.
  Dann einfach später erneut versuchen. Die Pausen nicht unter 3 s setzen (die Einstellung erlaubt es nicht).
- **Amazon-Nutzungsbedingungen**: Automatisierte Abrufe sind dort nicht vorgesehen. Die Erweiterung
  ist bewusst zurückhaltend (nur eigene Bestellungen, lange Pausen, Abbruch bei Captcha), die Nutzung
  bleibt trotzdem deine Entscheidung.
- **Preise ändern sich schnell**: Vor dem Zurückschicken erst neu kaufen und den Preis im Warenkorb
  prüfen. Rückgabebedingungen von Drittanbietern (Marketplace) können abweichen.
- **Layout-Änderungen**: Amazon ändert das HTML regelmäßig. Siehe [Selektoren anpassen](#selektoren-anpassen-wenn-amazon-das-layout-ändert).
- Der bezahlte Preis ist der Stückpreis laut Bestelldetails; Versandkosten der ursprünglichen Bestellung
  und Gutscheine/Rabatte werden nicht berücksichtigt.
- Berücksichtigt werden Bestellungen der letzten max. 90 Tage (Filter „letzte 3 Monate“ von Amazon).

## Projektstruktur

```
manifest.json
src/
  background.js      Service Worker: Start/Abbruch, Speicherung, Alarm, Benachrichtigungen
  offscreen.html/.js Führt die Prüfung aus (fetch + DOMParser)
  lib/
    selectors.js     ← alle Selektoren, URLs und Textmuster
    orders.js        Stufe 1: Bestellungen auslesen
    prices.js        Stufe 2: Produktseite + Weitere Angebote
    http.js          Abrufe, Pausen, Captcha-/Login-Erkennung
    dom.js           Selektor-Helfer mit Logging
    parse-utils.js   Preis-/Datums-Parser, Variantenvergleich
    storage.js       Einstellungen
    logger.js
  popup/             Oberfläche
docs/                Installationsanleitungen
test/                Unit-Tests der Parser (node --test)
```

## Entwicklung

```bash
npm test
```

Die Tests prüfen die reinen Parser (Preise, Datumsangaben, Versand, Variantenvergleich). Das Auslesen
der Seiten selbst lässt sich nur im Browser mit eingeloggtem Konto testen.

## Lizenz

MIT
