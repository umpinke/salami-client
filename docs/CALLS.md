# Anrufe unter Freunden (Sprachanruf + „Kamera“)

Freunde können sich anrufen – im Spiel und im Launcher, in jeder Kombination (Spiel↔Spiel, Spiel↔Launcher,
Launcher↔Launcher). Die „Kamera“ überträgt kein echtes Bild: Sie „filmt“ die eigene Minecraft-Figur, d. h.
der Client schickt nur die Haltung (Kopf, Körper, Schlag, Schleichen, Sprechlautstärke), und der andere
zeichnet daraus die Figur mit dem Skin des Anrufers. Es gibt nie echte Webcam-Bilder.

Dieses Dokument ist der verbindliche Vertrag zwischen Server (`server/capes/calls.mjs`), Mod und Launcher.

## Grundsätze

- Nur 1:1, nur zwischen Freunden, nur nach Annehmen. Ein Spieler hat höchstens einen Anruf gleichzeitig.
- Der Server leitet Ton und Haltung nur durch. Er speichert und protokolliert keinen Inhalt.
- Jeder Client hat die Einstellung „Anrufe annehmen“ (Standard: an) sowie Stummschalten und Auflegen.
  Das Mikrofon ist nur während eines angenommenen Anrufs offen, nie beim Klingeln.
- Ton: Opus, 48 kHz, mono, 20-ms-Pakete, etwa 24 kbit/s. Mod: reine Java-Bibliothek (keine nativen Dateien),
  Launcher: im Webview (WebCodecs oder WASM). Beide müssen Standard-Opus-Pakete erzeugen und lesen.

## Fähigkeit anmelden

Die Live-Verbindung `GET /v1/friends/events` bekommt den zusätzlichen Parameter `calls=1`, wenn dieser Client
Anrufe annehmen kann und will (z. B. `?client=launcher&calls=1`). Nur an solche Verbindungen gehen
`call`-Ereignisse. `GET /v1/friends` liefert je Freund zusätzlich `"callable": true|false` (online und
mindestens eine Verbindung mit `calls=1`); `presence`-Ereignisse tragen dasselbe Feld.

## Ablauf

1. **Anrufer** öffnet den WebSocket `GET /v1/friends/call` (Upgrade) und schickt als erste Nachricht
   `{"type":"auth","token":"<Freunde-Token>"}` oder `{"type":"auth","ticket":"<Ticket>"}`. Kommt 5 s lang
   keine gültige Anmeldung, schließt der Server (Code 4401). Antwort: `{"type":"ready","uuid","name"}`.
   - Ticket: `POST /v1/friends/call/ticket` (Bearer-Token) → `{"ticket"}`, 30 s gültig, einmal benutzbar.
     Der Launcher holt es über Rust (`salami_friends_call_ticket`), weil das Token nie ins Webview soll.
2. Anrufer schickt `{"type":"call","to":"<uuid>"}`. Der Server antwortet
   `{"type":"state","state":"ringing","callId":"<16 Hex>","peer":{"uuid","name"}}` oder
   `{"type":"state","state":"ended","reason":"…"}` mit `reason` aus:
   `not_friends`, `offline`, `unavailable` (kein Client mit `calls=1`), `busy` (anderer telefoniert oder
   klingelt schon), `self`, `rate` (höchstens 6 Anrufe pro Minute und Spieler).
3. Der Server schickt an alle `calls=1`-Verbindungen des **Angerufenen** das SSE-Ereignis
   `{"type":"call","state":"ringing","callId","from":"<uuid>","name":"<Name>"}`.
4. **Annehmen:** Der Angerufene öffnet selbst den WebSocket, meldet sich an und schickt
   `{"type":"answer","callId"}`. Beide bekommen `{"type":"state","state":"connected","callId","peer":{…}}`.
   Seine anderen Geräte bekommen per SSE `{"type":"call","state":"ended","callId","reason":"answered"}`.
   **Ablehnen:** `POST /v1/friends/call/decline` mit `{"callId"}` → `{"ok":true}`; der Anrufer bekommt
   `state: ended, reason: declined`, alle Geräte des Angerufenen das SSE-`ended` (`reason: declined`).
5. **Ende:** `{"type":"hangup"}` oder Schließen des WebSockets. Der andere bekommt
   `{"type":"state","state":"ended","reason":"hangup"}`; danach schließt der Server beide Verbindungen.
   Weitere Gründe: `timeout` (30 s nicht angenommen; SSE-`ended` an den Angerufenen), `canceled` (Anrufer
   legt beim Klingeln auf), `peer_lost` (Verbindung des anderen weg), `removed` (Freundschaft beendet),
   `limit` (länger als 2 Stunden).

Unbekannte `type`-Werte ignorieren beide Seiten (Erweiterbarkeit).

## Während des Anrufs

- **Ton** (Binär-Frame): Byte 0 = `1`, Byte 1–2 = Sequenznummer (uint16, Big Endian, läuft über), Rest = ein
  Opus-Paket. Der Server reicht den Frame unverändert an den anderen weiter. Stumm = nichts senden.
  Grenzen: höchstens 1500 Byte pro Frame, höchstens 70 Binär-Frames pro Sekunde (Rest wird verworfen).
- **Kamera** (Text): `{"type":"cam","on":true|false}` schaltet die eigene Kamera; der andere zeigt dann die
  Figur oder nur das Kopf-Profilbild. Solange sie an ist, höchstens 15-mal pro Sekunde:
  `{"type":"pose","yaw":<Kopf links/rechts, Grad, relativ zum Körper, −90…90>,"pitch":<−90…90>,
  "body":<Körperdrehung 0…360>,"swing":<0…1 Schlagfortschritt>,"sneak":<bool>,"walk":<0…1>,
  "level":<0…1 Sprechlautstärke>,"emote":"<id>"|null}`. Alle Felder optional, fehlende = Ruhehaltung.
  Im Launcher (ohne Spiel) folgt der Kopf der Maus, `level` kommt vom Mikrofon.
- **Stumm** (Text): `{"type":"mute","on":true|false}` – nur Anzeige beim anderen.
- Text-Frames höchstens 512 Byte, höchstens 30 pro Sekunde. Der Server leitet nur `cam`, `pose`, `mute`
  weiter und prüft sie nicht inhaltlich; Empfänger müssen Werte selbst begrenzen (clamp) und dürfen bei
  kaputten Daten nie abstürzen.
- Der Server pingt alle 20 s (WebSocket-Ping); antwortet ein Client 45 s nicht, gilt er als weg.

## Handy-App

Die Salami-App (Android) telefoniert mit demselben Vertrag, aber nur mit Ton: Sie schickt nie `cam`/`pose` und zeigt
vom anderen das Kopfbild (dessen `pose` ignoriert sie). Sie meldet sich am WebSocket mit ihrem Freunde-Token an
(`{"type":"auth","token"}`) und nimmt Anrufe über `GET /v1/friends/events?client=app&calls=1` an – nur solange die App
offen ist. Dann ist der Spieler online mit `status: "app"` (Einzelheiten in `server/capes/README.md`, „Handy-App“).

## Datenschutz

Ton und Haltung laufen über den Salami-Server zum Freund und werden dort nicht gespeichert. Protokolliert
wird höchstens, dass ein Anruf stattfand (ohne Inhalt). Vor einem Release gehört ein Satz dazu in die
Datenschutzinfo der Website.
