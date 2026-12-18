# Installation unter Linux

Voraussetzung: Google Chrome oder Chromium ab Version 116 (`google-chrome --version` bzw. `chromium --version`).
Funktioniert auch mit Brave, Vivaldi und Edge für Linux.

## 1. Dateien herunterladen

### Variante A: mit Git (empfohlen)

Git installieren, falls nötig:

```bash
sudo apt install git        # Debian, Ubuntu, Mint
```

```bash
sudo dnf install git        # Fedora
```

```bash
sudo pacman -S git          # Arch, Manjaro
```

Dann:

```bash
git clone https://github.com/PKatBK/amazon-de-preischeck.git ~/amazon-de-preischeck
```

### Variante B: ZIP

```bash
cd ~ && curl -L -o preischeck.zip https://github.com/PKatBK/amazon-de-preischeck/archive/refs/heads/main.zip && unzip preischeck.zip && mv amazon-de-preischeck-main amazon-de-preischeck && rm preischeck.zip
```

Oder auf GitHub **Code → Download ZIP** und im Dateimanager entpacken.
Der Ordner muss dauerhaft liegen bleiben – Chrome lädt die Erweiterung direkt daraus.

## 2. In Chrome/Chromium laden

1. `chrome://extensions` öffnen.
2. Oben rechts **Entwicklermodus** einschalten.
3. **Entpackte Erweiterung laden** → den Ordner `~/amazon-de-preischeck` wählen (der `manifest.json` enthält).
   Versteckte Ordner zeigt der GTK-Dateidialog mit `Strg + H`.
4. Puzzle-Symbol → Pin-Nadel bei **Preischeck**.

### Snap- oder Flatpak-Browser

Browser aus Snap (Ubuntu-Standard für Chromium) oder Flatpak dürfen nicht überall auf deine Dateien zugreifen:

- **Snap**: Ordner in deinem Home-Verzeichnis ablegen, aber **nicht** versteckt (also `~/amazon-de-preischeck`, nicht `~/.irgendwas`).
- **Flatpak**: Zugriff freigeben, z. B. für Chromium:

  ```bash
  flatpak override --user --filesystem=~/amazon-de-preischeck org.chromium.Chromium
  ```

  (bei Google Chrome: `com.google.Chrome`, bei Brave: `com.brave.Browser`), danach den Browser neu starten.

## 3. Benachrichtigungen

Chrome nutzt die Desktop-Benachrichtigungen (GNOME, KDE usw.). Falls nichts erscheint: in den
Systemeinstellungen unter **Benachrichtigungen** Chrome/Chromium erlauben und „Nicht stören“ ausschalten.
Für die tägliche Prüfung muss der Browser laufen.

## 4. Erster Test

1. Im Browser bei <https://www.amazon.de> einloggen.
2. Preischeck-Symbol → **Nur Bestellungen lesen**.
3. Tab **Bestellungen** und **Log** prüfen. Wenn alles passt: **Jetzt prüfen**.

## Aktualisieren

```bash
cd ~/amazon-de-preischeck && git pull
```

Danach in `chrome://extensions` bei Preischeck auf ↻ klicken.

## Probleme

| Problem | Lösung |
|---|---|
| „Manifest-Datei fehlt oder ist nicht lesbar“ | Falscher Ordner gewählt, oder ein Snap/Flatpak-Browser darf den Ordner nicht lesen (siehe oben). |
| Keine Benachrichtigung | Benachrichtigungsdienst der Desktop-Umgebung prüfen (`notify-send test` sollte etwas anzeigen). |
| Tägliche Prüfung läuft nicht | Browser muss zur geplanten Zeit laufen; verpasste Läufe werden beim nächsten Start nachgeholt. |
