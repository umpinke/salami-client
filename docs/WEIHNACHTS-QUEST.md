# Weihnachts-Quest 2026

Special Quest: 10 Stunden spielen vom 1. bis 24. Dezember (Berliner Zeit). Belohnung: das
Emote „Merry Christmas“ (das Cape „Winter“ wurde am 23.12.2026 entfernt). Sichtbar in der Handy-App und im Launcher.

## Phasen

1. Entwürfe: Emote `merry_christmas`
   (`server/capes/emotes.json`, erzeugt von `scripts/make_merry_christmas_emote.py`). Shop-Vorschau
   rahmt hohe Requisiten mit `focus: "tall"`.
2. Server: Event-Quest im App-Server (Zeitraum, 600 Minuten, Belohnungen), Abfrage der freigeschalteten
   Belohnungen für den Cape-Server. Der Cape-Server lehnt `merry_christmas` ohne Freischaltung ab.
3. Handy-App: Special-Quest-Karte mit Fortschritt, Countdown bis 24.12. und Abholen.
4. Launcher und Mod: Quest-Karte im Launcher, Emote gesperrt bis zur Freischaltung.
   Spielzeit ohne gekoppeltes Handy: Der Launcher zählt lokal; beim Abholen wird die Dezember-Spielzeit
   nach Zustimmung hochgeladen.
5. Test und Release.
