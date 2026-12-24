# Salami Client, Neubau
Komplett neu geschrieben, nur nach eigenen Beschreibungen und öffentlichen Dokus. Den alten Ordner `launcher/`
(auch über git) und andere Launcher beim Schreiben nicht öffnen und nichts daraus übernehmen.
- `core/`: Versionen, Downloads, Java, Modlader (Fabric, Quilt, NeoForge, Forge), Spielstart, Protokoll
- `auth/`: Microsoft-Anmeldung und Konten
- `daten/`: Profile, Einstellungen, gemeinsame Ordner, Papierkorb, Sicherungen
- `inhalte/`: Modrinth, CurseForge, Mods und Pakete, Modpacks lesen und schreiben
- `welten/`: Welten, Server, Screenshots
- `umzug/`: Profile aus anderen Launchern übernehmen
- `app/`: verbindet alles für die Oberfläche; `examples/probe.rs` ist der echte Gesamtlauf
- `desktop/`: das Programm mit Fenster (Tauri): Befehle und Ereignisse der Oberfläche, native Rückfragen
- `ui/`: die Oberfläche; ihre Verbindung zum Programm steht in `ui/src/bruecke/`
- `cli/`: kleines Programm zum Ausprobieren ohne Oberfläche
Bauen und testen: `./bauen.sh test`
Entwicklungsbau starten: `SALAMI_ORDNER=<leerer Ordner> ./bauen.sh run -p salami-desktop`. Nie einen Ordner mit echten
Spielerdaten nehmen. Vorher in `ui/` bauen, sonst erscheint nur eine Ersatzseite. Neuer Befehl: `befehlsliste.rs`,
`permissions/befehle.toml` und `befehle.ts`.
