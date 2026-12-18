# Installation unter macOS

Voraussetzung: Google Chrome ab Version 116 (Chrome-Menü → **Über Google Chrome**).
Funktioniert genauso in Edge, Brave oder Arc.

## 1. Dateien herunterladen

### Variante A: ZIP (ohne Terminal)

1. <https://github.com/PKatBK/amazon-de-preischeck> öffnen.
2. Grüner Button **Code** → **Download ZIP**.
3. Im Finder unter **Downloads** auf `amazon-de-preischeck-main.zip` doppelklicken – macOS entpackt sie automatisch.
4. Den Ordner `amazon-de-preischeck-main` an einen festen Ort verschieben, z. B. in deinen
   Benutzerordner (Finder → Gehe zu → Benutzerordner) und in `amazon-de-preischeck` umbenennen.
   **Wichtig:** Chrome lädt die Erweiterung direkt aus diesem Ordner. Nicht löschen oder verschieben,
   sonst ist die Erweiterung weg.

### Variante B: mit Git (einfacher zu aktualisieren)

Terminal öffnen (Spotlight `⌘ + Leertaste` → „Terminal“):

```bash
xcode-select --install
```

(nur falls Git noch fehlt; der Befehl `git --version` zeigt es dir), dann:

```bash
git clone https://github.com/PKatBK/amazon-de-preischeck.git ~/amazon-de-preischeck
```

## 2. In Chrome laden

1. In die Adresszeile `chrome://extensions` eingeben und Enter drücken.
2. Oben rechts den Schalter **Entwicklermodus** einschalten.
3. Oben links **Entpackte Erweiterung laden** klicken.
4. Im Dateidialog den Ordner auswählen, in dem die Datei `manifest.json` liegt
   (z. B. `~/amazon-de-preischeck`) → **Auswählen**.
   Tipp: Versteckte Ordner wie `~/Library` siehst du im Dialog mit `⌘ + ⇧ + .`.
5. Die Kachel „Preischeck für amazon.de“ erscheint.
6. Puzzle-Symbol in der Chrome-Symbolleiste → Pin-Nadel bei **Preischeck** → das grüne Pfeil-Symbol ist jetzt sichtbar.

## 3. Benachrichtigungen erlauben (für die tägliche Prüfung)

Systemeinstellungen → **Mitteilungen** → **Google Chrome** → „Mitteilungen erlauben“ einschalten
(Stil „Hinweise“ oder „Banner“).

## 4. Erster Test

1. In Chrome bei <https://www.amazon.de> einloggen.
2. Auf das Preischeck-Symbol klicken → **Nur Bestellungen lesen**.
3. Tab **Bestellungen** und **Log** ansehen. Wenn alles passt: **Jetzt prüfen**.

## Aktualisieren

- ZIP: neue ZIP herunterladen, den alten Ordnerinhalt ersetzen, in `chrome://extensions` bei Preischeck auf ↻ klicken.
- Git:

  ```bash
  cd ~/amazon-de-preischeck && git pull
  ```

  danach in `chrome://extensions` auf ↻ klicken.

Einstellungen und gespeicherte Ergebnisse bleiben beim Neuladen erhalten.

## Probleme

| Problem | Lösung |
|---|---|
| „Manifest-Datei fehlt oder ist nicht lesbar“ | Du hast den falschen Ordner gewählt – es muss der sein, der `manifest.json` direkt enthält (nicht der Ordner darüber). |
| Hinweis „Erweiterungen im Entwicklermodus deaktivieren“ beim Chrome-Start | Normal bei entpackten Erweiterungen; einfach schließen. |
| Keine Benachrichtigung | Mitteilungen für Chrome in den Systemeinstellungen erlauben; Chrome muss laufen. |
| Tägliche Prüfung läuft nicht | Chrome muss zur geplanten Zeit geöffnet sein (Fenster darf minimiert sein). Verpasste Läufe holt Chrome beim nächsten Start nach. |
