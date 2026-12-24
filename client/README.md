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
- `cli/`: kleines Programm zum Ausprobieren ohne Oberfläche
Bauen und testen: `./bauen.sh test`
