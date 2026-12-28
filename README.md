# Salami Client

Minecraft-Client für **1.21.9 bis 26.4.1 (Fabric, Quilt)** mit eigenem Launcher, Modul-System und dem Salami-Look.

| Teil | Ordner | Technik |
|---|---|---|
| Launcher | [`client/`](client/) | Tauri 2, Rust, React; Bau und Release-Skripte in [`client/paket/`](client/paket/) und [`launcher/`](launcher/) |
| In-Game-Mod `salami-core` | [`mod/`](mod/) | Fabric, Java 21/25, Mojang-Mappings, [Stonecutter](https://stonecutter.kikugie.dev) (eine Jar pro Minecraft-Version) |
| Mitgelieferte Mods | [`client/core/pack/`](client/core/pack/) | JSON, im Launcher eingebettet |
| Online-Zähler | [`server/online-counter/`](server/online-counter/) | Node.js, ohne Abhängigkeiten, auf eigenem Server |
| Cape-Server + Prüf-Webseite | [`server/capes/`](server/capes/) | Node.js, ohne Abhängigkeiten, auf eigenem Server |
| Logo & Branding | [`branding/`](branding/) | `generate_logo.py` (Pillow) |
| Plan & Roadmap | [`docs/PLAN.md`](docs/PLAN.md) | |

## Schnellstart

### Mod bauen und testen

```bash
cd mod
./gradlew build                # alle Versionen, Jars nach mod/versions/<version>/build/libs/
./gradlew :1.21.11:runClient   # Minecraft 1.21.11 mit salami-core starten
./gradlew launcherBundle       # alle Jars nach mod/build/launcher/, wie sie im Launcher stecken
```

Ein Quellcode für alle Versionen: Unterschiede stehen als Stonecutter-Kommentare im Code
(`//? if >=26.1 { … }`) oder als Ersetzungen in `mod/stonecutter.gradle.kts`. Welche Jar welche
Minecraft-Versionen abdeckt, steht in `mod/stonecutter.properties.toml`:

| Jar | Minecraft |
|---|---|
| `salami-core-1.21.10.jar` | 1.21.9, 1.21.10 (ohne Speer-Module – Speere gibt es erst ab 1.21.11) |
| `salami-core-1.21.11.jar` | 1.21.11 |
| `salami-core-26.1.2.jar` | 26.1, 26.1.1, 26.1.2 |
| `salami-core-26.2.jar` | 26.2 |
| `salami-core-26.3.jar` | 26.3 |
| `salami-core-26.4.jar` | 26.4, 26.4.1 |

Der Code in `src/` steht immer für 1.21.11. Wer in der IDE auf eine andere Version umschaltet
(`./gradlew "Set active project to 26.3"`), stellt vor dem Commit zurück: `./gradlew "Reset active project"`.
Neue Minecraft-Version: Eintrag in `settings.gradle.kts` und `stonecutter.properties.toml`, dann
`client/werkzeug/pack_auswahl.json` ergänzen und `python3 client/werkzeug/pack_bauen.py client/werkzeug/pack_auswahl.json`
(schreibt `client/core/pack/salami.json` mit Adressen und Prüfsummen von Modrinth).

Gradle prüft jede heruntergeladene Datei (Bau-Plugins und Bibliotheken) gegen die SHA-256-Summen in
`mod/gradle/verification-metadata.xml` und bricht bei Abweichung ab. Nach jeder gewollten Änderung an
Plugins, Fabric API, Fabric Loader oder Minecraft-Versionen die Summen ergänzen und die neuen Zeilen vor
dem Commit durchsehen – geänderte Summen bei gleicher Version sind ein Warnzeichen:

```bash
cd mod
./gradlew --write-verification-metadata sha256 launcherBundle compileGametestJava
```

Ausgenommen sind nur, was Loom selbst erzeugt, die Pack-Mods von Modrinth (zum Kompilieren und Testen)
sowie Quelltext-Jars für die IDE; die Gründe stehen in der Datei.
Bei neuen Minecraft-Versionen auch prüfen, ob die LWJGL-Dateien (`natives-…`) für Windows und macOS alle
in der Datei stehen: Gradle trägt nur ein, was es auf dem eigenen System lädt.

Im Spiel:

- **Rechte Umschalttaste** öffnet das Salami-Menü (änderbar unter *Optionen → Steuerung → Salami Client*): Mods, Kacheln für HUD, Configs und Panels, darunter **Freunde** (Chat) und **Cosmetics** (Capes anlegen und hochladen).

### Launcher entwickeln

Braucht Node 24 und Rust. Aufbau und Regeln stehen in [`client/README.md`](client/README.md).

```bash
cd client/ui && npm ci && npm run build && cd ..
SALAMI_ORDNER=<leerer Ordner> SALAMI_BEILAGEN=<repo>/mod/build/launcher ./bauen.sh run -p salami-desktop
```

`SALAMI_ORDNER` ist Pflicht: Ein Entwicklungsbau fasst nie den echten Datenordner an.

### Performance

- **Pack-Mods**: Sodium, Lithium, ImmediatelyFast, EntityCulling, FerriteCore, More Culling, BadOptimizations, ScalableLux und Dynamic FPS (weniger FPS, solange das Fenster im Hintergrund ist). Sie ändern nichts am Aussehen. Eingetragen sind nur Release- oder Beta-Versionen; für 26.3 gibt es ScalableLux bisher nur als Alpha, dort fehlt es deshalb. Mods mit eigenen Abhängigkeiten (z. B. Particle Core mit Kotlin und Fzzy Config) gehören nur mit diesen Abhängigkeiten ins Pack – `-PpackMods` (siehe [Tests](#tests)) findet so etwas.
- **Java**: Ohne eigene GC-Einstellung startet der Launcher Minecraft mit G1 und zusätzlich `-XX:+DisableExplicitGC`, `-XX:+PerfDisableSharedMem`, `-XX:ReservedCodeCacheSize=400M` und `-XX:-DontCompileHugeMethods`, ab Java 25 (Minecraft 26.x) außerdem mit `-XX:+UseCompactObjectHeaders`.
- **salami-core**: Der Benchmark-Test (`-PsalamiTests=Benchmark`, siehe [Tests](#tests)) misst jedes Modul einzeln. So sieht man, welches Modul pro Frame am meisten kostet.

### Pakete bauen

```bash
cd launcher && npx yarn@1.22.22 install --frozen-lockfile && cd ..
node client/paket/bauen.mjs            # Pakete für dieses System
node client/paket/bauen.mjs --probe    # ohne Microsoft-Kennung: niemand kann sich anmelden, nie veröffentlichen
```

Das Skript baut `salami-core` für alle Versionen, die Oberfläche und das Programm. Die Pakete liegen danach unter
`launcher/src-tauri/target/release/bundle/`, wo sie der Ablauf auf GitHub erwartet. Paketangaben stehen in
`client/paket/paket.json`, die Kennung der eigenen Azure-Anwendung (kein Geheimnis) in `client/paket/angaben.json`.
Der Windows-Installer braucht keine Admin-Rechte und installiert nach `%LOCALAPPDATA%\Salami Client`.

Prüfbau auf GitHub: auf einem Zweig `launcher/probe.json` anlegen (Inhalt `{}`) und den Ablauf „Launcher-Builds“ für den Zweig
starten. Dann laufen dort auch `client/paket/probe.mjs` (Tests, Umstieg vom alten Launcher, Start); Bilder und Protokolle
liegen im Artefakt unter `probe/`. Die Datei nie auf `main`.

### macOS und Linux

Den Launcher gibt es auch für macOS (Apple Silicon und Intel, ab macOS 11) und Linux (AppImage und `.deb`). Gebaut werden diese Versionen auf GitHub Actions ([`.github/workflows/launcher-mac-linux.yml`](.github/workflows/launcher-mac-linux.yml)), weil ein Windows-Rechner keine Mac- und Linux-Pakete bauen kann. Ohne Release lässt sich der Workflow unter *Actions → Launcher-Builds → Run workflow* starten. Die Pakete liegen dann als Artefakte am Lauf.

| System | Datei im Release | Datenordner |
|---|---|---|
| macOS (Apple Silicon) | `Salami-Client_<version>_macOS-Apple-Silicon.dmg` | `~/Library/Application Support/dev.salamiclient.SalamiClient` |
| macOS (Intel) | `Salami-Client_<version>_macOS-Intel.dmg` | wie oben |
| Linux | `Salami-Client_<version>_Linux.AppImage` oder `_Linux.deb` | `~/.local/share/salamiclient` |

Die mitgelieferten `salami-core`-Jars liegen in den App-Ressourcen: auf dem Mac in `Salami Client.app/Contents/Resources/beilagen/`, unter Linux in `/usr/lib/Salami Client/beilagen/`. Clips lassen sich unter Windows und macOS aufnehmen; unter Linux gibt es keine Aufnahme.

Die Mac-App ist nur ad hoc signiert, nicht von Apple notarisiert (dafür bräuchte es ein Apple-Developer-Konto). Beim ersten Öffnen blockiert macOS sie deshalb. Spieler öffnen sie einmal über *Systemeinstellungen → Datenschutz & Sicherheit → Trotzdem öffnen*. Danach startet sie normal, und Auto-Updates laufen ohne Nachfrage.

### Updates veröffentlichen (Auto-Update)

Der Launcher prüft beim Start `latest.json` im neuesten Release von
[github.com/umpinke/salami-client](https://github.com/umpinke/salami-client/releases)
und installiert neuere Versionen selbst – samt mitgelieferter `salami-core`-Mod.

1. Version in `launcher/src-tauri/tauri.conf.json` erhöhen (die anderen Stellen trägt der Paketbau ein).
2. Release bauen und hochladen:

   ```bash
   cd launcher
   node scripts/release.mjs --notes "Was ist neu"
   ```

   Das Skript startet zuerst den macOS/Linux-Build auf GitHub. Danach baut es den
   Windows-Installer – ohne den Updater-Schlüssel – und wartet auf GitHub. Dann signiert es in
   einem eigenen Schritt (`scripts/release-signing.mjs`) die Windows-, Mac- und Linux-Updatedateien
   lokal mit `tauri signer sign` und prüft alle Signaturen gegen `plugins.updater.pubkey`. Nur
   dieser Schritt bekommt Schlüssel und Passwort. Hat der Schlüssel ein Passwort, fragt das Skript
   hier verdeckt danach (oder nimmt `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` aus der eigenen Shell).
   Zum Schluss schreibt es `latest.json` für alle Systeme und legt mit `gh` das GitHub-Release
   `v<version>` mit allen Installern an. Der Release-Commit muss dafür committet und gepusht sein.
   Mit `--windows-only` geht es wie früher nur um Windows.

   Auf einem Rechner ohne Windows (dem Linux-Server) baut GitHub Actions den Windows-Installer mit
   (Workflow-Eingabe `windows`), das Skript signiert danach alles dort, wo es läuft. Auf dem PC geht
   das mit `--windows-from-ci` genauso. Dafür braucht es nur Node, yarn (`yarn install` in `launcher/`),
   `gh` mit Schreibrechten auf das Repo und `~/.salami-client/updater.key` – kein Rust und keinen
   CurseForge-Key, die Builds auf GitHub nehmen das Secret. `--dry-run` baut und signiert zur Probe,
   ohne etwas zu veröffentlichen, und bricht dabei auch nicht ab, wenn die Version schon erschienen ist.

   Einmalig vorher: den CurseForge-Key als GitHub-Secret hinterlegen (`node scripts/release.mjs --setup-ci`).

Der Signaturschlüssel liegt in `%USERPROFILE%\.salami-client\updater.key` auf dem PC und in
`~/.salami-client/updater.key` auf dem Server (nicht im Repo, auch nicht bei GitHub – alle
Update-Dateien signiert `release.mjs` auf dem Rechner, auf dem es läuft).
**Sichern!** Ohne ihn können installierte Launcher keine Updates mehr annehmen. Der passende
öffentliche Schlüssel steht in `tauri.conf.json` unter `plugins.updater.pubkey`. Er sollte ein
Passwort haben; `release.mjs` fragt beim Signieren danach (ohne Passwort fragt es nicht).

### Mod-Updates ohne Launcher-Release

Ändert sich nur `salami-core` (`mod/`), reicht ein Mod-Update – kein Installer-Build für vier Systeme:

```bash
cd launcher
node scripts/release-mod.mjs --dry-run                 # bauen + signieren zur Probe (mod/build/mod-release/<version>/)
node scripts/release-mod.mjs --notes "Was ist neu"      # veröffentlichen
node scripts/release-mod.mjs --beta --notes "…"        # nur für Spieler mit Beta Updates
node scripts/release-mod.mjs --clear [--beta]          # zurücknehmen: alle spielen wieder die mitgelieferte Jar
```

Das Skript baut alle Jars mit der Version `<Launcher-Version>.<n>` (z. B. `2.0.6.1`, `n` zählt selbst hoch),
schreibt ein Manifest (je Jar Adresse, SHA-256, Größe, Mindest-Launcherversion, dazu Kanal und eine steigende
`sequence`) und signiert es mit Ed25519. Hochgeladen wird es als Release `mod-<version>` (Jars + Manifest) und
das Manifest zusätzlich in den festen Release `mod-latest` bzw. `mod-beta` – alle als Vorab-Version und nie
„latest“, damit der Launcher-Updater weiter das neueste Launcher-Release findet. Wie bei `release.mjs` muss der
Commit gepusht und `mod/` committet sein.

Der Launcher (`client/neues/`) fragt das Manifest beim Start und vor jedem
Spielstart ab (höchstens alle 10 Minuten, wartet dort höchstens 8 Sekunden). Er nimmt es nur mit gültiger
Signatur (öffentlicher Schlüssel `MOD_SCHLUESSEL` in `client/neues/src/lib.rs`), passendem Kanal und einer `sequence`,
die nicht kleiner ist als die zuletzt angenommene (Downgrade-Schutz). Die Jars landen nur mit passendem SHA-256 in
`<Datenordner>/mod_hotupdate/jars/`. Beim Spielstart ersetzt eine Jar die mitgelieferte nur, wenn sie den Hash
erneut besteht, der Launcher die Mindestversion hat und ihre Version neuer ist als die der mitgelieferten Jar –
mit dem nächsten Launcher-Release gilt also automatisch wieder dessen Jar. Spieler mit Beta Updates bekommen die
neueste Jar aus `mod-beta` und `mod-latest`. Offline oder bei jedem Fehler bleibt still die zuletzt geprüfte
bzw. die mitgelieferte Jar; der Start wartet nie darauf. Wer automatische Updates abschaltet, bekommt auch keine
neuen Mod-Updates. 

**Launcher-Release statt Mod-Update**, wenn sich `client/` ändert, eine neue Minecraft-Version
(neue Jar) dazukommt oder die Mod etwas braucht, das erst ein neuer Launcher kann (z. B. ein neues `-Dsalami.…`).
Im letzten Fall nach dem Launcher-Release mit `--min-launcher <diese Version>` veröffentlichen. Standard für die
Mindestversion ist die Version in `tauri.conf.json`; ist die noch nicht veröffentlicht, bricht das Skript ab.

Der Signierschlüssel liegt in `~/.salami-client/mod-manifest.key` (`node scripts/release-mod.mjs --setup` legt ihn
einmalig an und zeigt den öffentlichen Schlüssel; nicht im Repo). **Sichern** und für Mod-Updates vom PC dorthin
nach `%USERPROFILE%\.salami-client\mod-manifest.key` kopieren. Ohne ihn nehmen installierte Launcher keine
Mod-Updates mehr an (die mitgelieferte Jar läuft weiter); ein neuer Schlüssel gilt erst ab dem Launcher-Release,
das ihn in `client/neues/src/lib.rs` trägt.

### CurseForge-API-Key

CurseForge vergibt API-Keys pro Anwendung. Der eigene Key (kostenlos über die [CurseForge Console](https://console.curseforge.com)) kommt beim Bauen aus der Umgebungsvariable `SALAMI_CURSEFORGE_API_KEY`, auf GitHub aus dem Secret gleichen Namens. Er steht nicht im Repo. Ohne Key geht Modrinth normal, CurseForge ist dann aus.

## Architektur in Kürze

**Launcher**: siehe [`client/README.md`](client/README.md).

**Mod**

- Module (`module/Module`) haben typisierte Settings (`setting/*`) und werden als JSON gespeichert (`config/salami/config.json`, verzögert und atomar).
- Nur **aktive** Module bekommen Tick- und HUD-Aufrufe. Ein fehlerhaftes Modul wird abgeschaltet statt das Spiel abstürzen zu lassen.
- Module mit eigenem Menü (`Module#hasScreen`, z. B. Freunde, Capes, Hüte) bekommen in der Panel-Ansicht einen „Öffnen“-Knopf.
- **Freunde** (`friends/Friends`, `FriendsApi`, `FriendsCommand`): Anmeldung wie bei den Capes über Mojang (`hasJoined`), danach ein eigenes Sitzungs-Token; Live-Verbindung per Server-Sent Events für Nachrichten, Anfragen und Online-Status. Server: `server/capes/friends.mjs`.
- **Cosmetics** (`gui/CosmeticsScreen`, `capes/CapeLibrary`): liest und schreibt die Cape-Auswahl des Launchers (`capes.json` im Ordner aus `-Dsalami.capes.dir`), ohne Launcher `config/salami/cape.png`.
- **Salami-Modus**:
  - Theme-Schalter im Mod (`SalamiThemeModule`).

## Grafiken

Alle Grafiken erzeugen die Skripte unter `branding/` (`generate_logo.py`, `generate_mc_textures.py`).

## Tests

```bash
cd mod
./gradlew :1.21.11:runClientGameTest   # eine Version
./gradlew runClientGameTest             # alle Versionen nacheinander
./gradlew :26.3:runClientGameTest -PsalamiTests=Benchmark   # nur einzelne Tests (Teile des Klassennamens, kommagetrennt)
./gradlew :26.3:runClientGameTest -PpackMods                # mit allen Pack-Mods (Sodium, Lithium …) – Kompatibilitätstest
./gradlew :26.4:runClientGameTest -PpackMods -PsalamiMinecraft=26.4.1 -PsalamiFabricApi=0.170.1+26.4.1   # dieselbe Jar auf der Folgeversion
```

Der Benchmark schreibt die Zeit aller Module und die zehn teuersten einzeln ins Log (`[Benchmark]`).

`-PpackMods` lädt die Pack-Mods von Modrinth und legt sie unverändert in den `mods`-Ordner des Testlaufs, wie im Launcher und samt eingebetteter Bibliotheken. Bis 1.21.11 übersetzt Fabric Loader ihre Namen beim Start. Weggelassen werden nur Dynamic FPS (bremst das unfokussierte Testfenster) und Sodium auf 26.1.x: Der Test-Screenshot der Fabric-Gametest-API überspringt dort den Schritt, in dem Sodium das Gelände vorbereitet; im Spiel läuft es normal. Weitere Mods zum Eingrenzen: `-PpackModsSkip=badoptimizations,scalablelux`.

Der Test startet Minecraft mit einer Testwelt und prüft:

- Salami-Menü per Taste, Panel-Ansicht (ohne Kampf-Module, mit Social), Freunde- und Cosmetics-Menü,
- Klicks auf Module und Einstellungen,
- den Salami-Look,
- Live Tracker, Capes (auch Anlegen und Hochladen aus dem Spiel), Configs und Kits in echten Testszenen,
- Screenshots aller Visuals und des HUD-Editors.

Screenshots: `mod/build/run/clientGameTest/screenshots/`.

## Module (Stand)

| Kategorie | Modul | Kurz |
|---|---|---|
| Client | Salami-Modus | kompletter Salami-Look (Launcher-Schalter wird übernommen) |
| Visuals | Watermark · Info HUD · Armor HUD · Item Counter · Combo Counter · PvP-Logo | **Overlay-System**: alle frei verschiebbar im HUD-Editor (ClickGUI → „HUD bearbeiten“) |
| Visuals | Crosshair | eigenes Fadenkreuz: Kreuz, Punkt, Kreis, Salamischeibe; Farbe, Größe, Abstand, Dicke |
| Visuals | Block Outline | farbiger Umriss für den anvisierten Block |
| Visuals | Live Tracker | Rüstung (mit Haltbarkeit) und Hand-Items über dem Namen von Gegnern |
| Sonstiges | Kits | Inventar-Layouts für Crystal, Anchor, Mace, Spear, Sword, Axe, SMP, NethPot, UHC und 3 eigene; Taste K sortiert das Inventar |
| Sonstiges | Panic Disconnect | eigene Taste trennt sofort die Verbindung, ohne Menü und Rückfrage |
| HUD | Musik | zeigt den laufenden Titel mit Zurück / Pause / Nächster (bei offenem Chat anklickbar, eigene Tasten). Quellen: was auf dem PC läuft (Linux MPRIS über `dbus-send`, Windows Mediensitzung über einen PowerShell-Helfer, macOS `osascript`), importierte Playlists (Deezer über die öffentliche API mit 30-Sekunden-Vorschau; Spotify nur als Titelliste aus der Einbettungsseite) und eigene Dateien aus `config/salami/music/` (ogg, mp3, wav). Ganze Titel der Dienste werden nie geladen. Neuer Dienst: `PlaylistSource` umsetzen und in `MusicLinks.SOURCES` eintragen |
| Social | Freunde | Salami-Spieler per Minecraft-Name als Freunde hinzufügen, Anfragen annehmen, chatten (Salami-Menü → Freunde, eigene Taste oder `/salami friends`); Nachrichten und Online-Meldungen auch im Chat, Klick darauf schreibt `/salami msg <name>` vor |

**Cosmetics** (Salami-Menü → Cosmetics, im Launcher die Seite „Cosmetics“): vorerst der Reiter *Capes*. Klick auf ein Cape legt es an – mit dem Launcher dieselbe Auswahl wie dort –, „Hochladen“ übernimmt ein eigenes PNG (Breite = 2 × Höhe, 64–2048 px) und legt es gleich an. Eigene Capes erscheinen erst nach der Freigabe durch einen Admin.

Über *ClickGUI → Configs* lassen sich alle Einstellungen als JSON-Datei exportieren, importieren oder auf Standard zurücksetzen.

## Hinweis

Der Salami Client enthält keine Kampf-Automatisierung mehr (die frühere Kategorie *Utility* mit Crystal- und Anchor-Makros, Auto Totem usw. wurde entfernt) und **keine** Funktionen, um Anti-Cheat oder Server-Moderation zu umgehen oder zu täuschen.

## Lizenz

GPL-3.0, siehe [LICENSE](LICENSE).

Der Launcher in `client/` ist neu geschrieben. Die Versionen bis 2.1.6 und der alte Ordner `launcher/` in der Git-Geschichte
basieren auf dem [NoRisk Launcher](https://github.com/NoRiskClient/noriskclient-launcher) (GPL-3.0), der wiederum teilweise auf
[LiquidLauncher](https://github.com/CCBlueX/LiquidLauncher) beruht.

Der Salami Client nutzt keine Dienste, Server, Pakete oder Logos von NoRisk. „NoRisk“ und das NoRisk-Logo sind Marken ihrer Inhaber.
