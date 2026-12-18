# Installation unter Windows (10 / 11)

Voraussetzung: Google Chrome ab Version 116 (Menü ⋮ → **Hilfe** → **Über Google Chrome**).
Funktioniert genauso in Microsoft Edge (`edge://extensions`) oder Brave.

## 1. Dateien herunterladen

### Variante A: ZIP (ohne Kommandozeile)

1. <https://github.com/PKatBK/amazon-de-preischeck> öffnen.
2. Grüner Button **Code** → **Download ZIP**.
3. Im Explorer unter **Downloads** rechtsklicken auf `amazon-de-preischeck-main.zip` → **Alle extrahieren…**
   **Wichtig:** wirklich entpacken. Ein Doppelklick öffnet die ZIP nur zur Ansicht – daraus kann Chrome nicht laden.
4. Den entpackten Ordner an einen festen Ort verschieben, z. B. `C:\Users\<Name>\Erweiterungen\amazon-de-preischeck`.
   Chrome lädt die Erweiterung direkt aus diesem Ordner – nicht löschen oder verschieben.

Achtung: Beim Entpacken entsteht oft ein doppelter Ordner
(`amazon-de-preischeck-main\amazon-de-preischeck-main\…`). Du brauchst den inneren, in dem `manifest.json` liegt.

### Variante B: mit Git (einfacher zu aktualisieren)

PowerShell öffnen (Startmenü → „PowerShell“). Falls Git fehlt:

```powershell
winget install --id Git.Git -e
```

PowerShell danach neu öffnen, dann:

```powershell
git clone https://github.com/PKatBK/amazon-de-preischeck.git "$env:USERPROFILE\amazon-de-preischeck"
```

## 2. In Chrome laden

1. In die Adresszeile `chrome://extensions` eingeben und Enter drücken.
2. Oben rechts den Schalter **Entwicklermodus** einschalten.
3. Oben links **Entpackte Erweiterung laden** klicken.
4. Den Ordner auswählen, in dem `manifest.json` liegt (z. B. `C:\Users\<Name>\amazon-de-preischeck`) → **Ordner auswählen**.
5. Die Kachel „Preischeck für amazon.de“ erscheint.
6. Puzzle-Symbol in der Symbolleiste → Pin-Nadel bei **Preischeck**.

## 3. Benachrichtigungen erlauben (für die tägliche Prüfung)

Einstellungen → **System** → **Benachrichtigungen** → Benachrichtigungen einschalten und bei
**Google Chrome** aktivieren. „Nicht stören“/„Fokus“ unterdrückt sie ebenfalls.

Damit die tägliche Prüfung auch bei geschlossenem Fenster läuft: Chrome-Einstellungen → **System** →
„Apps im Hintergrund ausführen, wenn Google Chrome geschlossen ist“ einschalten.

## 4. Erster Test

1. In Chrome bei <https://www.amazon.de> einloggen.
2. Preischeck-Symbol → **Nur Bestellungen lesen**.
3. Tab **Bestellungen** und **Log** prüfen. Wenn alles passt: **Jetzt prüfen**.

## Aktualisieren

- ZIP: neue ZIP herunterladen und entpacken, Inhalt des alten Ordners ersetzen, in `chrome://extensions` bei Preischeck auf ↻ klicken.
- Git:

  ```powershell
  cd "$env:USERPROFILE\amazon-de-preischeck"; git pull
  ```

  danach in `chrome://extensions` auf ↻ klicken.

## Probleme

| Problem | Lösung |
|---|---|
| „Manifest-Datei fehlt oder ist nicht lesbar“ | Falscher Ordner (oft der äußere von zwei gleichnamigen). Den Ordner wählen, der `manifest.json` direkt enthält. |
| „Entpackte Erweiterung laden“ fehlt | Entwicklermodus ist aus – oder dein Firmen-PC verbietet das per Richtlinie (dann geht es nur mit Freigabe der IT). |
| Hinweis zu Entwicklermodus-Erweiterungen beim Start | Normal; schließen. |
| Keine Benachrichtigung | Windows-Benachrichtigungen für Chrome erlauben, „Nicht stören“ aus. |
