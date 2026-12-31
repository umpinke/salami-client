# Salami Cape-Server

Sorgt dafür, dass alle mit dem Salami Client die Capes der anderen Salami-Spieler sehen. Eigene Capes müssen vorher von einem Admin auf der Prüf-Webseite freigegeben werden. Außerdem laufen hier [Freunde und Chat](#freunde-und-chat).

Adresse: **https://salami-client-zaehler.umpinke.de/capes** – derselbe nginx und dasselbe Zertifikat wie der Online-Zähler, nur unter dem Pfad `/capes/` (systemd-Dienst `salami-capes` auf `127.0.0.1:8788`). Die Prüf-Webseite liegt unter **https://salami-client-zaehler.umpinke.de/capes/admin/**.

## So funktioniert es

- **Mitgelieferte Capes** (Salami, Peperoni, Schneidebrett) sehen alle Salami-Spieler sofort.
- **Live**: Jedes laufende Spiel hält eine Verbindung zu `/v1/capes/events` (Server-Sent Events). Wechselt jemand sein Cape oder gibt ein Admin eines frei, sehen es alle Mitspieler sofort. Gesendet werden nur UUID und sichtbares Cape, alle 20 s kommt ein Lebenszeichen.
- **Emotes** (Winken, Tanzen …): Das Spiel meldet sich einmal an (`POST /v1/emotes/session`, wie beim Cape über Mojang) und schickt Emotes mit dem Token an `POST /v1/emotes`. Der Server gibt sie sofort über `/v1/capes/events` an alle weiter und speichert nichts. Das Token liegt nur im Speicher (12 h), nach einem Neustart meldet sich das Spiel neu an. Höchstens 20 Emotes pro Spieler und Minute (`EMOTES_PER_MINUTE`).
- **Neue Cosmetics ohne Update**: Welche Emotes, Hüte, Buddys, Gürtel, Flügel und offiziellen Capes es gibt, steht als Daten neben `server.mjs` – in [`emotes.json`](emotes.json), [`hats.json`](hats.json), [`buddies.json`](buddies.json), [`belts.json`](belts.json), [`wings.json`](wings.json), [`shields.json`](shields.json) (Bilder im Ordner `shields/`) und [`official-capes.json`](official-capes.json) (dazu die Cape-Bilder im Ordner `official-capes/`). Das Spiel holt die Listen beim Start (`GET /v1/emotes/catalog`, `/v1/hats/catalog`, `/v1/buddies/catalog`, `/v1/belts/catalog`, `/v1/wings/catalog`, `/v1/shields/catalog`, `/v1/capes/catalog`). Der Server sieht alle 30 s nach, ob sich eine Datei geändert hat, lädt sie dann neu und meldet es allen offenen Spielen – ein neues Emote, ein neuer Hut, ein neuer Buddy, ein neuer Gürtel, neue Flügel oder ein neues Cape ist nach spätestens einer halben Minute bei allen, ohne Neustart und ohne Launcher-Update. Auch der Launcher holt die Hut-, die Buddy- und die Emote-Liste: Sein Shop zeigt unter „Hüte“, „Buddys“ und „Emotes“ alles, was es gibt, an der eigenen Figur. Siehe [Emotes hinzufügen](#emotes-hinzufügen), [Hüte hinzufügen](#hüte-hinzufügen), [Buddys hinzufügen](#buddys-hinzufügen), [Gürtel hinzufügen](#gürtel-hinzufügen), [Flügel hinzufügen](#flügel-hinzufügen) und [Offizielle Capes hinzufügen](#offizielle-capes-hinzufügen).
- **Eigene Capes** reicht der Launcher (ab 1.3.4) gleich nach dem Hinzufügen ein (`/v1/capes/submit`), ohne das getragene Cape zu ändern. Ältere Versionen schicken sie erst beim Spielen mit dem Cape (salami-core). Sie landen in der Warteschlange. Bis ein Admin sie freigibt, sieht sie nur der Spieler selbst. Lehnt ein Admin ab, bekommt der Spieler den Grund im Spiel und im Launcher angezeigt.
- **Anmeldung** wie beim Betreten eines Minecraft-Servers: Das Spiel meldet eine zufällige `serverId` bei Mojang an, der Cape-Server fragt bei Mojang nach (`hasJoined`). Das Zugangstoken des Spielers sieht der Cape-Server nie. So kann niemand ein Cape für einen fremden Account setzen.
- **Bilder** werden vollständig dekodiert und als schlichtes PNG neu gespeichert (keine Metadaten, nichts Kaputtes). Die Cape-ID ist ein Hash über die Pixel: dasselbe Bild muss nur einmal geprüft werden, egal wer es hochlädt.
- **Freigegebene Capes kann jeder tragen**: Der Launcher zeigt sie in der „Galerie“ (`/v1/capes/gallery`, ohne Namen der Einreicher) – vorn die offiziellen Capes mit Namen, dahinter die der Spieler. Ein Klick holt das Bild zu den eigenen Capes und zieht es an. Weil die Cape-ID nur an den Pixeln hängt, ist es sofort für alle sichtbar, ohne neue Prüfung und ohne das Tageslimit. Wird ein Cape wieder gesperrt, verschwindet es aus der Galerie und ist bei allen, die es tragen, wieder unsichtbar.
- **Ungeprüfte Capes, die niemand mehr trägt**, verschwinden automatisch aus der Warteschlange – außer sie wurden im Launcher eingereicht (Prüfseite: „niemand (im Launcher eingereicht)“).
- Gespeichert wird pro Spieler: UUID, Name, gewähltes Cape. Mitspieler-Abfragen (welche UUIDs auf deinem Server sind) werden nicht protokolliert.
- **Melden**: Ein freigegebenes Cape, das gegen die Cape-Regeln verstößt, kann jeder Salami-Spieler im Launcher in der „Galerie“ melden (`/v1/capes/report`, angemeldet wie beim Einreichen, eine Meldung pro Spieler und Cape; offizielle Capes lassen sich nicht melden). Ab 3 Meldungen verschiedener Spieler ist das Cape sofort für alle versteckt und wartet wieder auf Prüfung. Auf der Prüf-Webseite steht es unter „Gemeldet“.
- Grenzen: 10 neue Capes pro Spieler und Tag, höchstens 500 Capes in der Warteschlange, Anfragen pro IP begrenzt (IPv6 pro /64-Netz), nach 10 falschen Admin-Schlüsseln ist die IP 10 Minuten gesperrt. Große Anfragen (Cape-Bilder) liest der Server erst nach der Anmeldung bzw. nur auf wenigen Plätzen und höchstens 30 s lang; der Dienst hat ein Speicherlimit (`MemoryMax` in `salami-capes.service`) und stürzt bei voller Platte nicht ab.

Benötigt **Node.js 18 oder neuer**. Es gibt keine Abhängigkeiten und kein `npm install`.

## Freunde und Chat

Salami-Spieler können sich gegenseitig als Freunde hinzufügen, sehen, wer von ihren Freunden gerade spielt, und sich kurze Nachrichten schreiben – im Spiel (salami-core) und im Launcher (Reiter „Freunde“, dort auch mit Bildern und Clips). Der Code steckt in `friends.mjs`, die Daten in `friends.json` im Datenordner.

- **Anmeldung** wie bei den Capes: Challenge holen, bei Mojang anmelden (`joinServer`), dann `POST /v1/friends/session`. Der Server gibt ein zufälliges Token zurück, 30 Tage gültig. Pro Spieler gelten höchstens 5 Tokens (Spiel, Launcher, zweiter PC …), beim sechsten fällt das älteste weg. Gespeichert wird nur der SHA-256 des Tokens: ein Neustart meldet niemanden ab, und wer `friends.json` liest, kann sich damit nicht anmelden. Alle anderen Anfragen schicken `Authorization: Bearer <token>`. Fehlt es oder ist es abgelaufen, kommt `401 {"error":"nicht angemeldet"}` und der Client meldet sich einfach neu an.
- **Freundesanfragen** gehen per Minecraft-Name (Groß-/Kleinschreibung egal), aber nur an Spieler, die sich schon einmal mit dem Salami Client angemeldet haben. Fragen sich zwei gegenseitig an, sind sie sofort befreundet. Ablehnen und Zurückziehen ist dieselbe Anfrage (`deny`). Offene Anfragen verfallen nach 30 Tagen. Jede neue Anfrage klingelt beim anderen, deshalb: denselben Spieler erst 10 Minuten nach der letzten neuen Anfrage wieder anfragen (sonst `429`), höchstens 30 neue Anfragen pro Stunde (`FRIENDS_REQUEST_COOLDOWN_MS`, `FRIENDS_REQUESTS_PER_HOUR`). Eine noch offene Anfrage zu wiederholen zählt nicht.
- **Online** ist, wer mindestens eine Live-Verbindung (`/v1/friends/events`) offen hat (Handy-App: nur mit `calls=1`, siehe unten). Der Launcher verbindet sich mit `?client=launcher`, das Spiel ohne Angabe. Freunde sehen dazu `status`: `"game"` (im Spiel, hat Vorrang) oder `"launcher"`, offline `null`. Ändert sich das (Spiel startet, während der Launcher offen ist), kommt ein weiteres `presence`-Ereignis. Bricht die letzte ab, wartet der Server 10 s, bevor die Freunde „offline“ sehen – kurzes Neuverbinden flackert also nicht.
- **Nachrichten** gibt es nur zwischen Freunden, 1–256 Zeichen. Steuerzeichen und `§` (Minecraft-Farbcodes) werden entfernt, Leerzeichen am Anfang und Ende abgeschnitten. Jede Nachricht kommt sofort beim Empfänger an und auch auf allen Verbindungen des Absenders (zweiter Client). Ungelesene zählt der Server pro Freund mit, Abrufen des Verlaufs oder `read` setzt den Zähler zurück.
- **Bilder und Clips** (`POST /v1/friends/media?to=<uuid>&name=<Dateiname>`, Körper = die Datei, `Content-Type` = ihr Typ): PNG, JPEG, WebP bis 10 MB, MP4 und WebM bis 50 MB, nur an Freunde. Der Server prüft Typ und die ersten Bytes, schreibt die Datei nach `friends-media/` im Datenordner und legt eine Nachricht mit `media: { id, kind: "image"|"clip", mime, size, name }` an. Ihr `text` ist `[Bild] <Name>` bzw. `[Clip] <Name>` – das zeigen Clients, die keine Anhänge kennen. Abholen mit `GET /v1/friends/media/<id>` (Token nötig): nur die beiden, zwischen denen die Datei verschickt wurde, alle anderen bekommen 404. Die Datei verschwindet zusammen mit ihrer Nachricht (30 Tage, mehr als 100 Nachrichten, Freundschaft beendet). Jeder Spieler hat 500 MB für seine verschickten Dateien; ist das voll, laufen seine ältesten ab – die Nachricht bleibt und trägt `media.expired: true`. Höchstens 10 Dateien in 10 Minuten pro Spieler, alle Dateien zusammen höchstens 20 GB (danach `507`). Einstellbar: `FRIENDS_IMAGE_MB`, `FRIENDS_CLIP_MB`, `FRIENDS_MEDIA_QUOTA_MB`, `FRIENDS_MEDIA_TOTAL_MB`.
- **Handy-App** (Salami-App, ab 21.12.2026): Das Handy hat kein Minecraft-Zugangstoken und kann sich nicht bei Mojang ausweisen. Für den gekoppelten Spieler bürgt deshalb der App-Server: `POST /v1/app/friends/session {"uuid","name"}` mit `Authorization: Bearer <APP_SUBMIT_TOKEN>` → `{"token","uuid","name"}` (ohne `APP_SUBMIT_TOKEN` gibt es den Endpunkt nicht). Mit `"deviceId"` gehört das Token zu einem Handy und gilt 24 Stunden (danach meldet sich die App selbst neu an). `POST /v1/app/friends/revoke {"uuid","deviceId"?}` beendet die Anmeldungen dieses Handys (ohne `deviceId` alle der App) samt offenen Verbindungen; der App-Server ruft es beim Entfernen eines Handys und beim Löschen des Kontos auf. Das Token gibt der App-Server ans Handy weiter, die App spricht danach direkt mit `/v1/friends…`. Solche Tokens zählen getrennt (höchstens 3 pro Spieler, zusätzlich zu den 5 vom PC) und können alles, auch anrufen (nur Ton, siehe `docs/CALLS.md`). Live-Verbindung ohne Anrufe: `GET /v1/friends/events?client=app`, höchstens 3 pro Spieler. Sie bekommt dieselben Ereignisse, macht den Spieler aber **nicht** online. Mit `?client=app&calls=1` nimmt das Handy Anrufe an und zählt wie jede andere Live-Verbindung: Der Spieler ist online und anrufbar, sein `status` ist `"app"` (am Handy; Spiel und Launcher haben Vorrang). Diesen Status bekommen nur Clients, die ihn kennen – die App selbst und alle, die `app=1` mitschicken (`/v1/friends/events?…&app=1`, `GET /v1/friends?app=1`); alle anderen (ältere Launcher) sehen dafür `"launcher"`.
- **Grenzen**: 100 Freunde pro Spieler, 50 eigene offene Anfragen, 100 offene Anfragen an denselben Spieler, 8 Nachrichten in 10 Sekunden, 5 Live-Verbindungen pro Spieler, 240 Anfragen pro IP und Minute. Die Anmeldung zählt wie die Cape-Anmeldung zu `RATE_PER_MINUTE`, die Live-Verbindungen zusätzlich zu `MAX_STREAMS` und `MAX_STREAMS_PER_IP`. Bilder und Clips: höchstens 2 Uploads gleichzeitig pro Spieler und 32 insgesamt (sonst `503`); kommt 30 s lang kein Byte, bricht der Server den Upload ab (`FRIENDS_MAX_UPLOADS_PER_PLAYER`, `FRIENDS_MAX_UPLOADS`, `FRIENDS_UPLOAD_IDLE_MS`).
- **Datenschutz**:
  - Nachrichten liegen **im Klartext** auf dem Server (`friends.json`), höchstens 30 Tage lang und höchstens die letzten 100 pro Gespräch. Beendet einer die Freundschaft, ist das Gespräch für beide weg.
  - Es gibt keine Admin-API und keine Webseite, um Nachrichten zu lesen, und sie landen nicht im Log. Wer Zugriff auf den Server selbst hat, könnte die Datei aber öffnen.
  - Wer online ist, sehen nur Freunde – auch nicht, wer einem nur eine Anfrage geschickt hat.
  - Gespeichert pro Spieler: UUID, letzter Name, letzte Anmeldung, Freundschaften (seit wann), offene Anfragen, Nachrichten, Ungelesen-Zähler und die Token-Hashes.
  - Bilder und Clips liegen wie die Nachrichten unverschlüsselt auf dem Server (`friends-media/`), höchstens 30 Tage. Abrufen können sie nur Absender und Empfänger. Geprüft oder freigegeben werden sie nicht – anders als Capes sieht sie nur der Freund, an den sie gehen.
- **nginx**: Der bestehende `location /capes/`-Block (ohne Puffern, 1 h Timeout) trägt auch `/capes/v1/friends/events`. Für Clips braucht er `client_max_body_size 55m;` (bisher 8m, sonst antwortet nginx bei größeren Clips mit 413) und am besten `proxy_request_buffering off;`, damit Uploads direkt durchgereicht werden.

Live-Ereignisse auf `/v1/friends/events` (Token in der `Authorization`-Kopfzeile), je eine Zeile `data: <json>`. Zeilen ohne `data: ` (`retry: 5000`, `: verbunden`, `: ping` alle 20 s) einfach überspringen.

| Ereignis | Wann |
|---|---|
| `{"type":"ready"}` | sofort nach dem Verbinden, immer das erste. Danach `GET /v1/friends` für den aktuellen Stand holen |
| `{"type":"presence","uuid","name","online":true\|false,"status":"game"\|"launcher"\|null}` | ein Freund kommt online, wechselt zwischen Launcher und Spiel oder geht offline (offline erst nach der Gnadenfrist) |
| `{"type":"message","message":{"id","from","to","text","at","media"?},"name":"<Absender>"}` | neue Nachricht – beim Empfänger und auf allen Verbindungen des Absenders, auch der, die sie geschickt hat (doppelte per `id` erkennen) |
| `{"type":"request","uuid","name"}` | neue Freundesanfrage an mich |
| `{"type":"friends","uuid","name","online","status"}` | Freundschaft beginnt – an beide, `uuid`/`name`/`online` sind jeweils der andere |
| `{"type":"removed","uuid"}` | der andere hat die Freundschaft beendet, meine Anfrage abgelehnt oder seine zurückgezogen |
| `{"type":"call","state":"ringing"\|"ended", …}` | nur auf Verbindungen mit `calls=1`, siehe [Anrufe unter Freunden](#anrufe-unter-freunden) |

## Anrufe unter Freunden

Freunde können sich anrufen – im Spiel und im Launcher. Die „Kamera“ überträgt kein Bild, sondern nur die Haltung der eigenen Minecraft-Figur. Der verbindliche Vertrag für Server, Mod und Launcher steht in [`docs/CALLS.md`](../../docs/CALLS.md); hier steht, was der Server daraus macht. Der Code steckt in `calls.mjs` (WebSocket nach RFC 6455 von Hand, ohne npm), eingebunden über `friends.mjs`.

- **Nur vermitteln**: Der Server prüft, wer wen anrufen darf (nur Freunde, nur 1:1, ein Anruf pro Spieler), lässt es klingeln und reicht danach Ton (Binär-Frames) und Haltung (`cam`, `pose`, `mute`) unverändert an den anderen weiter. Er speichert und protokolliert davon nichts – auch nicht, dass ein Anruf stattfand. Alles lebt nur im Speicher; ein Neustart beendet laufende Anrufe (Schluss-Code 1001).
- **Fähigkeit anmelden**: `GET /v1/friends/events?calls=1` (auch zusammen mit `client=launcher`). Nur solche Verbindungen bekommen `call`-Ereignisse. Das Feld `"callable"` steht in jedem `presence`-Ereignis, auf allen Live-Verbindungen (auch wer selbst keine Anrufe annimmt, darf anrufen). Ändert sich bei einem Freund nur `callable` (seine `calls=1`-Verbindung geht auf oder zu), kommt ebenfalls ein `presence`-Ereignis an alle; ältere Clients ignorieren es, weil sich `online` nicht ändert. `GET /v1/friends` trägt `callable` immer (online und mindestens eine Verbindung mit `calls=1`).
- **Ablauf**: WebSocket `GET /v1/friends/call` öffnen, als Erstes `{"type":"auth","token"}` oder `{"type":"auth","ticket"}` schicken → `{"type":"ready","uuid","name"}`. Das Ticket kommt von `POST /v1/friends/call/ticket` (30 s gültig, einmal benutzbar, höchstens 5 offene pro Spieler) – für den Launcher, dessen Token nicht ins Webview soll. Dann `{"type":"call","to":"<uuid>"}` (Anrufer) oder `{"type":"answer","callId"}` (Angerufener, nachdem es per SSE geklingelt hat). Ablehnen ohne WebSocket: `POST /v1/friends/call/decline`.
- **Nach jedem `ended` schließt der Server die Verbindung** (Code 1000) – auch wenn ein Anruf gar nicht erst klingelt (`busy`, `offline` …). Für einen neuen Versuch öffnet der Client einen neuen WebSocket. Wer selbst auflegt (`hangup` oder Close-Frame), bekommt kein `ended`, nur den Schluss. `ended` trägt `callId`, sobald es eine gibt.
- **SSE beim Angerufenen** (alle seine `calls=1`-Verbindungen): `ringing` beim Anruf, `ended` mit `answered` (auch an das Gerät, das angenommen hat – es ignoriert das), `declined`, `canceled`, `timeout` oder `removed`. Nach dem Annehmen kommt kein weiteres SSE-Ereignis. Verbindet sich ein Gerät mit `calls=1`, während es klingelt, bekommt es das `ringing` nachgereicht.
- **Gründe**: `self`, `not_friends` (auch bei ungültiger `to`), `offline`, `unavailable`, `busy`, `rate` – in dieser Reihenfolge geprüft; gezählt für `rate` wird nur, was wirklich klingelt. `timeout` nach 30 s Klingeln, `canceled` wenn der Anrufer beim Klingeln auflegt oder verschwindet, `declined`, `hangup` (Nachricht `hangup` oder Close-Frame), `peer_lost` (Verbindung abgerissen, Protokollfehler oder 45 s keine Antwort auf Pings), `removed` (einer beendet die Freundschaft), `limit` (2 Stunden). Ein `answer` mit unbekannter, fremder oder schon erledigter `callId` bekommt `ended` mit `canceled`.
- **Grenzen**: Text-Frames höchstens 512 Byte und 30 pro Sekunde, Binär-Frames höchstens 1500 Byte und 70 pro Sekunde, Pings vom Client werden höchstens 5-mal pro Sekunde beantwortet – zu viele fallen still weg (ab 2000 verworfenen in einer Sekunde: Schluss mit 1008), zu große beenden die Verbindung (1009). Staut es sich beim Empfänger (langsame Leitung), fallen Ton und Haltung für ihn weg statt sich im Speicher zu sammeln; liegt bei einer Verbindung mehr als 1 MB ungelesen im Sendepuffer, trennt der Server sie. Frames vom Client müssen maskiert sein (sonst 1002); zerteilte Nachrichten (FIN = 0 oder Fortsetzungs-Frames) werden abgelehnt (1003) – alle Nachrichten sind klein, kein Client muss sie zerteilen. Erweiterungen (`permessage-deflate`) bestätigt der Server nie. Höchstens 3 Anruf-Verbindungen pro Spieler (sonst 4429). Anruf-Verbindungen zählen zu `MAX_STREAMS` und `MAX_STREAMS_PER_IP` wie die Live-Verbindungen (voll: `503` statt Upgrade) und zu `FRIENDS_RATE_PER_MINUTE` (`429`).
- **Zeiten**: 5 s für die Anmeldung (sonst 4401; ein falsches Token oder Ticket schließt sofort mit 4401), danach 60 s für `call` oder `answer` (sonst 4408). Der Server pingt alle 20 s; kommt 45 s lang gar nichts vom Client (kein Pong, kein Frame), gilt er als weg.
- **Schluss-Codes**: 1000 normal, 1001 Server startet neu, 1002 Protokollfehler, 1003 zerteilte Nachricht, 1007 kein UTF-8, 1008 Flut, 1009 Frame zu groß, 4401 nicht angemeldet, 4408 kein Anruf begonnen, 4429 zu viele Verbindungen.
- **Datenschutz**: Ton und Haltung laufen über diesen Server zum Freund und werden nicht gespeichert; das Mikrofon öffnet der Client erst im angenommenen Anruf. Vor einem Release gehört ein Satz dazu in die Datenschutzinfo der Website (wie bei Freunde und Chat).
- **nginx**: WebSockets brauchen `proxy_http_version 1.1` und die Kopfzeilen `Upgrade`/`Connection`. Der bestehende `location /capes/`-Block setzt `Connection ""` (richtig für die Live-Verbindungen) und reicht deshalb kein Upgrade durch – für Anrufe kommt ein eigener Block dazu, siehe [Einrichten](#einrichten-linux-server-mit-systemd), Schritt 5. Ohne ihn antwortet der Server auf `/capes/v1/friends/call` mit 404 (normale Anfrage statt Upgrade) und Anrufe kommen nie zustande.

## Profile teilen

Spieler können ein Profil per Code weitergeben: ein Launcher-Profil (Minecraft-Version, Loader, Liste der Mods) oder ein Einstellungs-Profil aus dem Mod-Menü. Der Code steckt in `shares.mjs`. Angemeldet wird mit dem Token von „Freunde und Chat“ (`Authorization: Bearer …`), eingeschaltet haben muss man die Freunde dafür nicht.

| Anfrage | Was |
|---|---|
| `POST /v1/shares {"kind":"profile"\|"settings","name","access","people"?,"data":{…}}` | neuer Code → `{"code":"ABCD-EFGH","kind","name","access","people":[{"uuid","name"}],"at","expires","uses"}` |
| `GET /v1/shares` | eigene Codes: `{"shares":[…],"max"}` |
| `POST /v1/shares/update {"code","access","people"?}` | ändern, wer den Code benutzen darf |
| `POST /v1/shares/delete {"code"}` | Code samt Inhalt löschen |
| `POST /v1/shares/open {"code","kind"?}` | einlösen → `{"kind","name","from":{"uuid","name"},"data"}` |

- **Wer darf** (`access`): `everyone` – jeder, der den Code hat; `friends` – nur Freunde des Besitzers; `people` – nur bestimmte Spieler (`people`: bis zu 50 Minecraft-Namen, die den Salami Client schon benutzt haben). Geprüft wird beim Einlösen: Endet eine Freundschaft, geht der Code für den anderen nicht mehr. Wer nicht darf, bekommt `403`.
- **Codes** haben 8 Zeichen ohne verwechselbare Buchstaben; Groß-/Kleinschreibung, Leerzeichen und Bindestrich sind egal. Eingelöst wird per `POST`, damit Codes nicht in Zugriffs-Protokollen stehen. Nach 15 falschen Codes in 10 Minuten ist für den Spieler kurz Schluss (`SHARES_WRONG_CODES`).
- **Keine Dateien**: Es wird nur eine Beschreibung gespeichert (JSON, höchstens 512 KB). Mod-Dateien lädt der Launcher des anderen selbst von Modrinth oder CurseForge. So kann niemand über einen Code Schadprogramme verteilen.
- **Einstellungs-Profile** (`kind: "settings"`): AutoText, der Freunde-Bereich, die eigenen Chat-Wörter und der Streamer-Name gehen nicht mit; wer das Profil holt, behält seine eigenen (`SettingsProfiles.PRIVATE`). Es gilt erst, wenn man es im Menü „Profile“ lädt.
- **Grenzen**: 20 Codes pro Spieler, 20 neue pro Stunde, ein Code gilt 90 Tage (`SHARES_PER_PLAYER`, `SHARES_PER_HOUR`, `SHARES_DAYS`, `SHARES_MAX_KB`, `SHARES_TOTAL`, `SHARES_RATE_PER_MINUTE`).
- **Datenschutz**: Gespeichert werden Besitzer, Name und Inhalt des Profils, die Freigabe und wie oft der Code benutzt wurde – nicht, von wem.

## Einrichten (Linux-Server mit systemd)

1. **Dateien hochladen**. Auf deinem PC im Repo:

   ```bash
   scp -r server/capes DEIN_USER@DEIN_SERVER:/tmp/salami-capes
   ```

2. **Auf dem Server installieren** (den Benutzer `salami` gibt es schon vom Online-Zähler, sonst `sudo useradd --system --no-create-home --shell /usr/sbin/nologin salami`):

   ```bash
   sudo mkdir -p /opt/salami-capes
   sudo cp -r /tmp/salami-capes/*.mjs /tmp/salami-capes/emotes.json /tmp/salami-capes/hats.json /tmp/salami-capes/buddies.json /tmp/salami-capes/belts.json /tmp/salami-capes/wings.json /tmp/salami-capes/bundles.json /tmp/salami-capes/shop.json /tmp/salami-capes/shields.json /tmp/salami-capes/shields /tmp/salami-capes/official-capes.json /tmp/salami-capes/official-capes /tmp/salami-capes/admin /opt/salami-capes/
   sudo cp /tmp/salami-capes/salami-capes.service /etc/systemd/system/
   ```

3. **Admin-Schlüssel anlegen**. Pro Admin ein Name und ein langes Geheimnis (mindestens 16 Zeichen), z. B. erzeugt mit `openssl rand -base64 24`:

   ```bash
   echo "ADMIN_TOKENS=leo:$(openssl rand -base64 24)" | sudo tee /etc/salami-capes.env
   sudo chmod 600 /etc/salami-capes.env
   sudo cat /etc/salami-capes.env
   ```

   Weitere Admins mit Komma anhängen: `ADMIN_TOKENS=leo:geheimnis1,max:geheimnis2`. Der Name steht später bei „Geprüft von“. Nach Änderungen `sudo systemctl restart salami-capes`.

4. **Starten**:

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now salami-capes
   curl http://127.0.0.1:8788/health
   ```

5. **nginx**: im bestehenden `server`-Block von `salami-client-zaehler.umpinke.de` (der mit `listen 443 ssl` und dem Zertifikat) **zusätzlich** diesen `location`-Block eintragen. Der Schrägstrich am Ende von `proxy_pass` ist wichtig: er schneidet `/capes` ab.

   ```nginx
   location /capes/ {
       proxy_pass http://127.0.0.1:8788/;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       # nginx erlaubt sonst nur 1 MiB – Capes sind bis 4 MiB groß (Base64 ~5,4 MiB),
       # Clips im Freunde-Chat bis 50 MiB
       client_max_body_size 55m;
       # Uploads direkt durchreichen statt erst auf die Platte zu puffern
       proxy_request_buffering off;
       # hängende Uploads nicht ewig offen halten (Zeit zwischen zwei Paketen, nicht für die ganze Datei)
       client_body_timeout 30s;
       # Live-Verbindung (/v1/capes/events): nicht puffern, lange offen lassen
       proxy_buffering off;
       proxy_read_timeout 1h;
       proxy_http_version 1.1;
       proxy_set_header Connection "";
   }

   # Anrufe unter Freunden: WebSocket, braucht HTTP/1.1 und die Upgrade-Kopfzeilen.
   # Genauer Treffer, hat deshalb Vorrang vor „location /capes/“.
   location = /capes/v1/friends/call {
       proxy_pass http://127.0.0.1:8788/v1/friends/call;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_buffering off;
       # Der Server pingt alle 20 s, die Verbindung ist also nie so lange still
       proxy_read_timeout 120s;
       proxy_send_timeout 120s;
   }
   ```

   Dann `sudo nginx -t && sudo systemctl reload nginx` und prüfen: `curl https://salami-client-zaehler.umpinke.de/capes/health` muss `ok` liefern, `curl -N https://salami-client-zaehler.umpinke.de/capes/v1/capes/events` muss offen bleiben und `: verbunden` zeigen.

6. **Adresse in den Launcher eintragen**: `CAPE_SERVER_URL` in `launcher/src-tauri/src/branding.rs`. Der Launcher gibt sie beim Spielstart als `-Dsalami.capes.url` an salami-core weiter. Danach ein Update veröffentlichen.

Logs: `journalctl -u salami-capes -f`. Nach einem Update der Dateien: `sudo systemctl restart salami-capes`. Zum Dienst gehören alle `.mjs`-Dateien aus `server/capes` (`server.mjs`, `friends.mjs`, `calls.mjs`, `limits.mjs`, `png.mjs`, `catalog.mjs`, `emotes.mjs`, `hats.mjs`, `buddies.mjs`, `belts.mjs`, `bundles.mjs`, `official.mjs`, `shares.mjs`, `shields.mjs`, `shop.mjs`, `wings.mjs`) – fehlt eine, startet er nicht. Dazu kommen die Kataloge `emotes.json`, `hats.json`, `buddies.json`, `belts.json`, `wings.json`, `bundles.json`, `shop.json`, `shields.json` mit dem Ordner `shields/`, `official-capes.json` und der Ordner `official-capes/` (Schritt 2); ohne einen Katalog gibt es die Emotes, Hüte, Buddys, Gürtel, Flügel oder offiziellen Capes einfach nicht. Die Daten liegen in `/var/lib/salami-capes` (`capes.json`, `friends.json`, `shares.json`, `shares/` und `images/`) – diesen Ordner ins Backup aufnehmen.

## Capes prüfen

`https://salami-client-zaehler.umpinke.de/capes/admin/` öffnen und mit dem Admin-Schlüssel anmelden. Pro Cape siehst du die Vorder- und Innenseite, die Elytra und die ganze Textur, wer es eingereicht hat und wer es gerade trägt.

- **Freigeben**: ab sofort für alle sichtbar – Mitspieler bekommen es live, der Spieler selbst eine Chat-Meldung.
- **Ablehnen**: optional mit Grund. Der Spieler sieht den Grund im Spiel und im Launcher.
- Unter „Freigegeben“ lassen sich Capes wieder **sperren**, unter „Abgelehnt“ **doch freigeben**.
- Unter **„Gemeldet“** stehen alle Capes mit offenen Meldungen: Grund, wer gemeldet hat, Notiz und Datum. **Behalten** verwirft die Meldungen (ein verstecktes Cape ist danach wieder für alle sichtbar, an seinem alten Platz in der Galerie), **Sperren** nimmt das Cape zurück. Beides wird im Log festgehalten (`journalctl -u salami-capes`).

**Im Launcher prüfen**: Wer in `/var/lib/salami-capes/cape-reviewers.json` steht, sieht im Shop unter Capes den Reiter „Prüfen“ und kann wartende Capes annehmen oder ablehnen. Einen Admin-Schlüssel braucht man dafür nicht, der Launcher meldet sich über Mojang an. Änderungen gelten sofort:

```bash
sudo -u salami node /opt/salami-capes/cape-reviewers.mjs list
sudo -u salami node /opt/salami-capes/cape-reviewers.mjs add <uuid> <Name>
sudo -u salami node /opt/salami-capes/cape-reviewers.mjs remove <uuid|Name>
```

Die Seite lässt sich als App aufs Handy legen (PWA: `manifest.webmanifest`, Service Worker `sw.js`, der nur die Oberfläche zwischenspeichert, nie `/v1/`). Der Admin-Schlüssel bleibt im Browser gespeichert. Die Glocke abonniert Web-Push für neue Capes. Das Backend dafür ist **nicht** Teil dieses Servers, sondern der Host-Dienst `salami-cape-mail` (nginx `/capes/push/`). Er prüft Admin-Schlüssel über `/v1/admin/me` und liest die Log-Zeile „neues Cape … wartet auf Prüfung“, also diese Zeile in `server.mjs` nicht umformulieren.

## Emotes hinzufügen

1. In `emotes.json` einen Eintrag ergänzen (am einfachsten ein ähnliches Emote kopieren). Aufbau:

   ```json
   {
     "id": "salute",
     "names": { "en_us": "Salute", "de_de": "Salutieren" },
     "duration": 2.2,
     "tracks": {
       "right_arm": { "keys": [{ "t": 0, "rot": [-135, 0, 30] }] }
     }
   }
   ```

   - `id`: a–z, 0–9, `_`, höchstens 24 Zeichen. `names`: Anzeigename je Sprache, `en_us` ist Pflicht.
   - `duration` in Sekunden (0.2–15) oder `"loop": true` – dann läuft das Emote, bis sich der Spieler bewegt (höchstens 15 s).
   - `tracks`: je Körperteil (`head`, `right_arm`, `left_arm`, `right_leg`, `left_leg`) Schlüsselbilder mit Zeit `t` (Sekunden, aufsteigend) und Drehung `rot` = `[x, y, z]` in Grad. Dazwischen wird weich überblendet (`"ease": "linear"` für gleichmäßig).
   - `curve` an einem Schlüsselbild: der Weg von diesem Bild zum nächsten – `sine` (weich, Standard), `linear`, `in` (zieht an), `out` (bremst ab), `back` (schwingt über das Ziel hinaus), `bounce` (federt nach), `hold` (springt erst am Ende).
   - `cycle`: Die Schlüsselbilder wiederholen sich in diesem Takt (für Winken, Tanzen …). Ohne `cycle` laufen sie einmal und halten das letzte.
   - `base`: `none` (Winkel gelten direkt, Standard), `current` (zur normalen Haltung addiert – beim Kopf bleibt so die Blickrichtung) oder `head` (zur Blickrichtung addiert, z. B. der zeigende Arm).
   - `icon`: Zeitpunkt, dessen Haltung das Symbol im Menü zeigt. Das Symbol zeichnet das Spiel selbst, ein Bild ist nicht nötig.
   - Richtungen: x negativ = Arm nach vorn/oben, z positiv hebt den hängenden rechten Arm seitlich (links: negativ), y dreht den nach vorn gestreckten Arm zur Seite.
2. Datei auf den Server neben `server.mjs` legen. Der Server lädt sie von selbst (Log: `Emote-Katalog geladen: 15 Einträge`); fehlerhafte Einträge nennt er im Log und lässt sie weg, eine kaputte Datei ändert nichts.
3. Fertig – höchstens 128 Emotes (Launcher und Spiele bis 2.1.11 lesen nur die ersten 64, ebenso bei allen anderen Arten). Mit dem nächsten Launcher-Release steckt die Liste zusätzlich als Notfall-Kopie in der Mod und im Launcher (für Starts ohne Verbindung zum Server); nötig ist das Release dafür nicht.

Entfernen geht genauso: Eintrag löschen, Datei hochladen.

### Die ganze Figur bewegen

Ellbogen, Knie und Taille: `bend` in einem Schlüsselbild von Arm oder Bein beugt das Gelenk (0–130 Grad, oder `[Grad, Richtung]`: 0 = wie der Körper es kann, 90 = zur Körpermitte, −90 = nach außen), `waist` dreht Brust, Kopf und Arme gegen die Hüfte (`"waist": { "keys": [{ "t": 0, "rot": [30, 0, 0] }] }`, höchstens 100/45/60 Grad). Was an einem gebeugten Teil hängt, sitzt an Unterarm, Unterschenkel oder Brust; `"half": "upper"` bzw. `"lower"` an Requisiten und Partikeln wählt die andere Hälfte. Ältere Spiele überlesen das und zeigen gestreckte Glieder. Rechnung und Prüfwerte: `scripts/emotes/gelenk.mjs`.

`tracks` drehen nur Kopf, Arme und Beine. Mit `body` springt, liegt, schwebt oder überschlägt sich die ganze Figur samt allem, was an ihr hängt (Rüstung, Cape, Hut, Buddy):

```json
"body": { "pivot": 12, "keys": [
  { "t": 0, "pos": [0, 0, 0], "curve": "out" },
  { "t": 0.4, "pos": [0, -20, 0], "rot": [-180, 0, 0], "curve": "in" },
  { "t": 0.8, "rot": [-360, 0, 0] }
] }
```

- `pos` in Pixeln (−64 bis 64, **y nach unten**: −16 ist einen Block höher), `rot` in Grad (−1080 bis 1080), gedreht um den Punkt `[0, pivot, 0]` (−8 bis 24; 12 ist die Hüfte, 24 die Füße). Beides darf fehlen (0). `cycle` wie bei `tracks`.
- Nur Optik: Hitbox, Name und Kamera bleiben, wo sie sind. Ein Buddy, der hinterherläuft, macht nicht mit.
- Haltung und `body` blenden in 0,2 s ein und aus. Beim Ausblenden dreht sich die Figur auf dem kürzesten Weg zurück, ein ganzer Salto also gar nicht. Ein Emote darf deshalb ruhig bei `[-360, 0, 0]` enden.

### Requisiten, Wurf, Geräusche, Partikel und Verwandlung

Ein Emote kann mehr als eine Bewegung sein. Alles davon ist nur Optik, läuft bei jedem Spieler für sich und braucht ein Spiel ab 1.8.5 – ältere Versionen spielen nur die Bewegung.

```json
"props": [{ "on": "right_arm", "to": 0.58, "at": [-1, 11.5, 0], "parts": [ … ] }],
"throw": { "t": 0.58, "speed": 1.1, "up": 0.12, "scale": 1.3, "spin": 25, "impact": "snow", "parts": [ … ] },
"sounds": [{ "t": 0.58, "sound": "snowball" }],
"costume": { "hop": 1.2, "hop_cycle": 0.25, "tracks": { … }, "parts": [{ "follow": "head", "at": [0, 6, -7], … }] }
```

- `props`: Requisiten (höchstens 8), die an einem Körperteil hängen (`on`: `head`, `body`, `right_arm`, `left_arm`, `right_leg`, `left_leg`) und sich mit ihm bewegen – der Schneeball in der Hand, die Glocke, das Geschenk. `at` ist der Platz in Pixeln ab dem Gelenk (die rechte Hand liegt bei `[-1, 10, 0]`), `from`/`to` die Zeit, in der man sie sieht.
- `throw`: zum Zeitpunkt `t` fliegt das Modell in Blickrichtung los und zerplatzt am ersten Block (`impact`: `snow`, `poof` oder `none`). Es fliegt durch Spieler und Tiere hindurch und trifft niemanden; der Server erfährt davon nichts.
- `sounds`: Geräusche zu einem Zeitpunkt (`snowball`, `snow`, `bell`, `pop`, `whoosh`, `boom`, `portal`, `chime`, `step`, `eat`, `guitar`), höchstens 8. Im Spiel abschaltbar (Modul Emotes → Geräusche).
- `particles`: höchstens 6 Einträge wie `{ "kind": "portal", "from": 0.2, "to": 1, "on": "right_arm", "at": [-1, 10, 0], "rate": 12, "spread": 3 }`. `kind`: `portal`, `soul`, `enchant`, `flame`, `smoke`, `heart`, `note`, `snow` oder `spark`; `rate` je Sekunde (1–40, sonst 8), `spread` in Pixeln (0–32, sonst 4), `on` ohne Angabe `body`. Mit „Partikel: Minimal“ in Minecraft gibt es keine.
- `textures`: Pixelbilder am Emote, wie bei Hüten ([Texturen](#texturen)); die Würfel in `props`, `throw` und `costume` benutzen sie mit `texture`.
- `body`, `curve`, `textures` und `particles` überlesen ältere Spiele einfach. Mehr als 4 Requisiten oder ein Geräusch hinter `pop` kennen sie nicht: Dort fehlt dann das ganze Emote.
- `costume`: Solange das Emote läuft, steht eine Figur aus Würfeln anstelle des Spielers (das Rentier). Maße wie am Spielermodell: Nullpunkt mitten im Hals, der Boden liegt bei y 24. Ein Teil der obersten Ebene mit `follow` dreht sich um sein `at` wie dieses Körperteil; wie, steht in `costume.tracks` (Format wie `tracks`). `follow: "head"` schaut außerdem dorthin, wohin der Spieler schaut. `hop` lässt die Figur hüpfen.
- `reward`: Das Emote gibt es nur als Belohnung einer Special Quest (z. B. `"reward": "xmas2026"` für die Weihnachts-Quest). Alle sehen es im Katalog, abspielen kann es nur, wem der App-Server die Belohnung freigeschaltet hat (`POST /v1/app/rewards`), sonst antwortet `POST /v1/emotes` mit 403. Spiel und Launcher zeigen es bis dahin gesperrt.
- `parts` sind Würfel wie bei einem Hut (siehe [Hüte hinzufügen](#hüte-hinzufügen)). Am einfachsten baut man sie in Blender: Sammlungen `emote:<id>:prop0` … `prop3`, `emote:<id>:throw` und `emote:<id>:costume` in [`scripts/hats/hats.blend`](../../scripts/hats/hats.blend), `write_emote_models` aus [`blender_hats.py`](../../scripts/hats/blender_hats.py) trägt die Würfel ein. Alles andere schreibt man von Hand; das genaue Format steht oben in [`emotes.mjs`](emotes.mjs).

## Hüte hinzufügen

Ein Hut ist ein kleines Modell aus farbigen Würfeln. Bild und Symbol braucht er nicht – das Spiel zeichnet beides aus den Daten.

1. In `hats.json` einen Eintrag ergänzen (am einfachsten einen ähnlichen Hut kopieren). Aufbau:

   ```json
   {
     "id": "witch",
     "names": { "en_us": "Witch hat", "de_de": "Hexenhut" },
     "parts": [
       { "color": "#4b2a9e", "boxes": [[-6, -8.75, -6, 12, 0.75, 12]] },
       {
         "color": "#5a35b8",
         "at": [0, -8.75, 0],
         "rot": [-6, 0, 5],
         "boxes": [[-3.5, -4, -3.5, 7, 4, 7]]
       }
     ]
   }
   ```

   - `id` und `names` wie bei den Emotes (`none` ist vergeben).
   - `parts`: Teile des Hutes. Jedes Teil hat eine Farbe (`color`, `#rrggbb`) und Würfel (`boxes`): `[x, y, z, Breite, Höhe, Tiefe]`.
   - Maße in Pixeln des Spielermodells, Nullpunkt mitten im Hals: Der Kopf reicht von x −4 bis 4, von y −8 (Scheitel) bis 0 und von z −4 (Gesicht) bis 4. **Oben ist negativ** – ein Hut beginnt also bei y = −8 und geht zu kleineren Werten.
   - `at` und `rot`: Drehpunkt und Drehung eines Teils (Grad, um x, y, z). Die Würfel zählen dann ab dem Drehpunkt – so lassen sich schiefe Spitzen, Hörner oder Ohren bauen.
   - `parts` in einem Teil: Unterteile, die an diesem Teil hängen und sich mitdrehen (höchstens 3 Ebenen).
   - `anchor`: `head` (Standard, sitzt auf dem Kopf, rutscht über einen Helm) oder `shoulder` (schwebt über der Schulter wie die Weihnachtsmütze; y = 0 ist dann die Unterkante).
   - `slot`: der Platz – `head` (Mützen, Helme; Standard), `face` (Brillen, Visiere, Masken) oder `top` (Ringe, Ohren, Kopfhörer, Geweih). Man trägt je Platz einen Hut, verschiedene Plätze zugleich. Füllt ein Hut einen anderen Platz mit aus (Kapuze), nennt er ihn in `"covers": ["face"]`: Aufsetzen legt dann ab, was dort sitzt, und umgekehrt.
   - Optional: `scale` (Größe, 0.1–3), `glow` (`true` = leuchtet im Dunkeln), `bob` (schwebt so viele Pixel auf und ab), `sway` (pendelt so viele Grad).
   - `textures` und `texture`: Pixelbilder auf den Würfeln, siehe [Texturen](#texturen).
   - Grenzen: höchstens 128 Hüte, je Hut 64 Würfel und 32 Teile.

   Statt die Zahlen von Hand zu schreiben, kann man den Hut in Blender bauen: In [`scripts/hats/hats.blend`](../../scripts/hats/hats.blend) stehen alle Hüte als Würfel an einer Figur (1 Einheit = 1 Pixel). Jeder Hut ist eine Sammlung `hat:<id>`, die Farbe eines Würfels ist der Name seines Materials, ein Empty ist ein Drehpunkt. [`blender_hats.py`](../../scripts/hats/blender_hats.py) schreibt die Hüte der Szene in diese Datei (`write_hats_json`) – die Anleitung steht oben im Skript und in Blender im Text „Anleitung“.
2. Datei auf den Server neben `server.mjs` legen. Der Server lädt sie von selbst (Log: `Hut-Katalog geladen: 10 Einträge`); fehlerhafte Einträge nennt er im Log und lässt sie weg, eine kaputte Datei ändert nichts.
3. Fertig. Im Spiel steht der Hut unter Cosmetics → Hüte, andere Salami-Spieler sehen ihn, sobald ihn jemand trägt.

Entfernt man einen Hut aus der Datei, ist er bei allen weg, die ihn tragen.

### Texturen

Hüte, Buddys, Gürtel, Flügel und die Requisiten von Emotes können statt einer Farbe je Teil auch Pixelbilder zeigen. Die Bilder stehen als Text im Eintrag, `texture` am Teil sagt, wo sie hinkommen:

```json
{
  "id": "witch",
  "names": { "en_us": "Witch hat", "de_de": "Hexenhut" },
  "textures": {
    "stoff": { "palette": { "a": "#4b2a9e", "b": "#5a35b8" }, "rows": ["aab", "aba"], "texel": 0.5 }
  },
  "parts": [{ "color": "#4b2a9e", "texture": "stoff", "boxes": [[-6, -8.75, -6, 12, 0.75, 12]] }]
}
```

- `texture` ist ein Name für alle Flächen oder je Fläche einer: `{ "all": "stoff", "front": "gesicht" }` (`front`, `back`, `left`, `right`, `top`, `bottom`).
- `color` bleibt Pflicht und soll der mittlere Farbton sein: Ältere Spiele kennen Texturen nicht und zeigen nur diese Farbe.
- Ein Bild wird gekachelt (`texel` = Kantenlänge eines Bildpunkts) oder mit `"fit": true` einmal auf die Fläche gezogen; `.` ist durchsichtig.
- Grenzen: 16 Texturen je Eintrag, 24 Farben und 32 × 32 Zeichen je Textur, alle texturierten Flächen zusammen 6000 Bildpunkte.

Das genaue Format steht in [`scripts/cosmetics/FORMAT.md`](../../scripts/cosmetics/FORMAT.md), die Referenz dazu ist [`baker.py`](../../scripts/cosmetics/baker.py).

## Buddys hinzufügen

Buddys sind kleine Begleiter (Drohne, Dino, Drache …). Wie beim Mini Me wählt der Spieler den Platz: an der Hand, über der Schulter, auf dem Kopf, oder der Buddy läuft ihm hinterher (Cosmetics → Buddys). Bis zu drei Buddys gehen zugleich, jeder an einem anderen Platz. Sie stehen in [`buddies.json`](buddies.json).

1. Einen Eintrag ergänzen. Ein Buddy hat dasselbe Format wie ein Hut, nur ohne `anchor`:

   ```json
   {
     "id": "fir_buddy",
     "names": { "en_us": "Fir tree buddy", "de_de": "Tannen-Kumpel" },
     "bob": 0.5,
     "sway": 10,
     "parts": [{ "color": "#1f7a3a", "boxes": [[-2, -2.4, -2, 4, 1.4, 4]] }]
   }
   ```

   - Der Nullpunkt liegt unten in der Mitte des Buddys: x 0 ist die Mitte, y 0 der Boden unter ihm, oben ist negativ, vorn ist −z. Ein Buddy ist etwa 4 Pixel breit und 7 hoch; beim Hinterherlaufen zeigt ihn das Spiel 1,6-mal so groß.
   - `bob` und `sway` gelten über der Schulter (Schweben und Pendeln), `glow` und `scale` überall.
   - [Texturen](#texturen) und Grenzen wie bei Hüten: höchstens 128 Buddys, je Buddy 64 Würfel und 32 Teile.
2. Denselben Eintrag mit `"anchor": "shoulder"` auch in `hats.json` aufnehmen. Spiele vor 1.8.5 kennen Buddys nur als Schulter-Hut; neuere zeigen solche Hüte nur noch unter Buddys. Der Server-Test prüft, dass beide Einträge zusammenpassen.
3. Beide Dateien auf den Server legen. In Blender geht beides in einem Schritt: Ein Schulter-Hut mit der Eigenschaft `buddy` wird von `write_hats_json` und `write_buddies_json` geschrieben.

Entfernt man einen Buddy aus der Datei, ist er bei allen weg, die ihn haben.

## Gürtel hinzufügen

Gürtel sitzen am Oberkörper (z. B. ein Gürtel, an dem ein Schwert hängt) und haben einen eigenen Platz: Man trägt sie zusammen mit Hut und Buddy. Sie stehen in [`belts.json`](belts.json).

1. Einen Eintrag ergänzen. Ein Gürtel hat dasselbe Format wie ein Hut (auch mit [Texturen](#texturen)), nur ohne `anchor`, `bob` und `sway`:

   ```json
   {
     "id": "katana_belt",
     "names": { "en_us": "Katana belt", "de_de": "Katana-Gürtel" },
     "parts": [
       { "color": "#7a1420", "boxes": [[-4.3, 9, -2.3, 8.6, 1.6, 4.6]] },
       { "color": "#1c1c22", "at": [4.6, 10, 0], "rot": [35, 0, 0], "swing": [10, 0, 3], "boxes": [[0, -0.5, -4, 0.8, 1, 14]] }
     ]
   }
   ```

   - Der Nullpunkt liegt mitten im Hals: Der Körper reicht von x −4 bis 4 (x+ ist links vom Spieler), von y 0 (Schultern) bis 12 (Hüfte) und von z −2 (vorn) bis 2, die Beine darunter bis y 24.
   - `slot`: der Platz – `neck` (Schal, Kette), `back` (Rucksack), `hip` (Schwert, Tasche, Laterne; Standard) oder `tail` (Schwanz). Man trägt je Platz ein Teil, verschiedene Plätze zugleich.
   - `swing`: Das Teil schwingt beim Gehen um seinen Drehpunkt `at`, höchstens so viele Grad um x, y, z (je 0–45). Nur in der obersten Ebene und an höchstens 4 Teilen.
   - Grenzen wie bei Hüten: höchstens 128 Gürtel, je Gürtel 64 Würfel und 32 Teile.
2. Datei auf den Server legen, der Server lädt sie von selbst (Log: `Gürtel-Katalog geladen: 1 Einträge`).

Ältere Spiele kennen Gürtel nicht und zeigen sie einfach nicht. Entfernt man einen Gürtel aus der Datei, ist er bei allen weg, die ihn tragen. Wie man Texturen und Gürtel baut, steht in [`scripts/cosmetics`](../../scripts/cosmetics).

## Flügel hinzufügen

Flügel sitzen am Rücken und haben einen eigenen Platz: Man trägt sie zusammen mit Hut, Gürtel, Buddy und Cape. Sie stehen in [`wings.json`](wings.json).

1. Einen Eintrag ergänzen. Format, Maße und Grenzen sind dieselben wie bei [Gürteln](#gürtel-hinzufügen):

   ```json
   {
     "id": "paper_wings",
     "names": { "en_us": "Paper wings", "de_de": "Papierflügel" },
     "parts": [
       { "color": "#f4f0e6", "at": [1, 3, 2.6], "rot": [0, -25, 0], "swing": [0, 14, 4], "boxes": [[0, -3, 0, 11, 9, 0.5]] },
       { "color": "#f4f0e6", "at": [-1, 3, 2.6], "rot": [0, 25, 0], "swing": [0, -14, -4], "boxes": [[-11, -3, 0, 11, 9, 0.5]] }
     ]
   }
   ```

   - Die Rückseite des Körpers liegt bei z 2, mit zweiter Skin-Schicht bei 2,25. Die Flügel setzen zwischen den Schulterblättern an (y 2 bis 6) und gehen nach außen und hinten.
   - `swing` wie beim Gürtel, aber je Achse −45 bis 45: Der rechte Flügel bekommt die Werte des linken mit umgekehrtem Vorzeichen bei y und z.
2. Datei auf den Server legen, der Server lädt sie von selbst (Log: `Flügel-Katalog geladen: 1 Einträge`).

Wer eine echte Elytra trägt, bei dem zeigt das Spiel keine Flügel. Ältere Spiele kennen Flügel nicht und zeigen sie einfach nicht.

## Schilde hinzufügen

Ein Schild-Cosmetic ist ein Bild, das beim Träger statt des normalen Schildes in der Hand zu sehen ist (auch über einem Bannermuster). Die Liste steht in [`shields.json`](shields.json), die Bilder liegen im Ordner `shields/`.

1. Bild als `shields/<id>.png` ablegen: Layout wie Minecrafts Schild, quadratisch, 64–2048 Pixel breit (Vielfaches von 64), höchstens 4 MiB. In Einheiten von 64 × 64: Vorderseite 12 × 22 ab (1,1), Rückseite 12 × 22 ab (14,1), Kanten darum herum, Griff 16 × 12 ab (26,0).
2. Für eine Animation zusätzlich `shields/<id>.anim.png`: 2–64 Bilder untereinander, jedes zeigt nur die Platte (die linken oberen 26 × 23 Einheiten), höchstens 8 MiB.
3. Eintrag ergänzen: `{ "id", "names", "owners"?, "reward"?, "glow"?, "anim"? }`. `owners` macht es exklusiv wie bei Capes: Nur diese UUIDs dürfen es tragen, sehen können es alle. `glow` lässt es im Dunkeln leuchten. Genaues Format in [`shields.mjs`](shields.mjs).
4. Alles auf den Server legen, Bilder zuerst (Log: `Schild-Katalog geladen: 1 Einträge`).

Ältere Spiele und der Shop im Launcher kennen Schilde nicht. Gewählt werden sie im Spiel unter Cosmetics → Schilde.

## Bundles hinzufügen

Ein Bundle ist ein Set, das es nur eine Zeit lang zu verdienen gibt (oder mit `"always": true` immer). Es steht in [`bundles.json`](bundles.json) (Format in `bundles.mjs`): Zeitraum, Farben, ein Satz und die Etappen – nach so vielen Minuten Spielzeit im Zeitraum darf das jeweilige Teil abgeholt werden, danach gehört es dem Spieler für immer.

1. Jedes Teil bekommt in seinem Katalog eine eigene Belohnung, z. B. `"reward": "japan_kabuto"`. Damit ist es überall gesperrt, bis es jemand abholt. Buddys brauchen sie auch bei ihrem Schulter-Hut in `hats.json`, sonst kommt man in alten Spielversionen daran vorbei.
2. Das Bundle in `bundles.json` eintragen (`type` ist `hat`, `belt`, `wings`, `buddy`, `emote` oder `cape`, höchstens 12 Etappen; weitere kommen in `more`, siehe unten). Teile ohne `reward` lässt der Server weg. Ein `cape` ist ein offizielles Cape mit `"reward"` in `official-capes.json`: Katalog und Galerie zeigen es nur, wer die Belohnung hat, tragen darf es auch nur der (Spiele brauchen dafür kein Update; im Spiel taucht es nach dem Abholen beim nächsten Laden des Katalogs auf).
3. `node --test test.mjs` prüft, dass jedes gesperrte Teil in einem Bundle steckt und jede Belohnung nur einmal vorkommt.

Ein Bundle ohne Ende bekommt `"always": true`. `from` bleibt Pflicht (ab da zählt die Spielzeit), `to` und `claimUntil` lässt man weg: Der Server liefert sie als `2099-12-31` aus, damit ältere Clients und der App-Server es verstehen. Neuere zeigen „Immer verfügbar“ statt einer Restzeit.

**Mehr als 12 Teile** (oder mehr als 100 Stunden): Launcher bis 2.1.11 und ältere Spiele verwerfen ein Bundle mit mehr als 12 `items` ganz. Deshalb bleiben die ersten 12 in `items`, alles Weitere steht im selben Format in `more` (höchstens 52 Teile, bis 60000 Minuten, `minutes` in sich aufsteigend). Alte Launcher zeigen weiter die 12, neuere, das Spiel und die App reihen beide Listen nach Spielzeit ein. Einem Teil in `items` keine anderen `minutes` geben, solange es Spieler gibt, die danach zählen.

Die Spielzeit zählt der App-Server (Projekt salami-app): Er liest `/v1/bundles/catalog`, macht aus jeder Etappe eine Quest (`b-<bundle>-<teil>`) und meldet das Abholen per `POST /v1/app/rewards`. Soll ein Bundle zurückkommen, genügen neue Daten im selben Eintrag – wer ein Teil schon hat, behält es, die alte Spielzeit zählt nicht mit.

### Punkte-Shop

Exklusive Teile, die man mit Salami-Punkten (aus Quests und Erfolgen) kauft. Sie stehen in [`shop.json`](shop.json) (Format in `shop.mjs`): Art, id und Preis.

1. Das Cosmetic mit eigener `"reward": "shop_<id>"` in seinen Katalog eintragen (Buddys auch als Schulter-Hut in `hats.json`). **Ohne `reward` wäre es für alle gratis**; der Shop lässt es dann weg.
2. In `shop.json` eintragen. Beim Einspielen den Dienst zuerst stoppen, damit nichts kurz ohne Belohnung dasteht.

Guthaben und Käufe führt der App-Server (Projekt salami-app): `POST /v1/shop/<type>/<id>/buy` zieht die Punkte ab und schaltet die Belohnung per `POST /v1/app/rewards` frei. Preise dürfen sich ändern; Gekauftes bleibt.

## Offizielle Capes hinzufügen

Ein offizielles Cape ist ein Bild, das der Server selbst mitbringt. Es ist ohne Prüfung freigegeben, jeder kann es tragen.

1. Das Bild als `official-capes/<id>.png` neben `server.mjs` legen. Format wie bei eigenen Capes: PNG, Breite = 2 × Höhe, 64–2048 Pixel breit, höchstens 4 MiB. Die Vorlage dafür gibt es im Launcher (Capes → „Vorlage herunterladen“).
2. In `official-capes.json` den Eintrag ergänzen:

   ```json
   { "capes": [{ "id": "frost", "names": { "en_us": "Frost", "de_de": "Frost" } }] }
   ```

3. Fertig – höchstens 128. Der Server lädt beides von selbst (Log: `Cape-Katalog geladen: 1 Einträge`). Das Cape steht im Spiel unter Cosmetics → Capes mit dem Kennzeichen „Offiziell“ und im Launcher vorn in der Galerie. Ein Klick holt es zu den eigenen Capes und zieht es an; alle Salami-Spieler sehen es sofort.

Gut zu wissen:

- Ein neues Bild unter demselben Namen ersetzt das Cape im Menü. Wer das alte schon trägt, behält es (es bleibt freigegeben).
- Offizielle Capes lassen sich nicht melden und auf der Prüf-Webseite nicht sperren. Zum Entfernen den Eintrag aus `official-capes.json` nehmen: Das Cape verschwindet aus dem Menü, bleibt aber als gewöhnliches freigegebenes Cape bestehen, bis ein Admin es auf der Prüf-Webseite sperrt.
- Die mitgelieferten Salami-Capes (Salami, Aurora, Drache …) sind im Spiel gemalt und animiert; sie stehen fest in der Mod.
- **Animation**: Ein offizielles Cape kann eine Animation mitbringen – ohne Update. Dazu im Eintrag `"anim": { "frames": 24, "ms": 70 }` ergänzen und die Einzelbilder als Streifen `official-capes/<id>.anim.png` daneben legen: `frames` Bilder untereinander (2–64), jedes zeigt nur den Cape-Teil des Layouts, also die linken oberen 22 × 17 von 64 × 32 Einheiten (bei einem 1664 × 832 großen Cape-Bild 572 × 442 Pixel je Bild); `ms` ist die Dauer eines Bildes (20–2000), der Streifen darf höchstens 8 MiB groß sein. Das Cape-Bild selbst bleibt das Standbild – für ältere Spiele, Launcher, App und den Elytra-Teil. Passt der Streifen nicht (Größe, kein PNG, fehlt), gilt das Cape ohne Animation und der Server schreibt es ins Log. Ein neuer Streifen kommt wie alles andere nach spätestens einer halben Minute bei allen an. Die Animation hängt am Bild: Jeder, der dieses Bild trägt, hat sie, und alle Mitspieler sehen sie.

## Cape-Regeln

Diese Regeln zeigt der Launcher beim ersten eigenen Cape und auf der Cape-Seite. Daran richtet sich die Prüfung:

1. Nur Bilder, die du selbst gemacht hast oder benutzen darfst.
2. Keine fremden Logos, Marken oder Figuren (z. B. Firmen, Vereine, Anime, Filme, andere Creator).
3. Keine verbotenen Symbole (z. B. Hakenkreuz, SS-Runen) und nichts, was Hass gegen Menschen verbreitet.
4. Nichts Sexuelles und keine brutale Gewalt.
5. Keine echten Personen ohne deren Erlaubnis, keine Beleidigungen.
6. Keine Werbung, keine Server-Adressen oder Discord-Links.

Verstößt ein freigegebenes Cape doch dagegen und jemand meldet es: schnell prüfen und sperren. Wer als Rechteinhaber oder ohne Launcher etwas meldet (z. B. per Discord), das Cape unter „Freigegeben“ sperren.

## Einstellungen (Umgebungsvariablen)

| Variable | Standard | Bedeutung |
|---|---|---|
| `PORT` | `8788` | Port |
| `HOST` | `0.0.0.0` | Adresse, auf der gelauscht wird (`127.0.0.1` hinter einem Proxy) |
| `TRUST_PROXY` | `0` | `1`: echte IP aus `X-Forwarded-For` lesen (nur hinter einem Proxy!) |
| `DATA_DIR` | `./data` | Datenordner (`capes.json`, `images/`) |
| `ARENA_TOKEN` | leer | Schlüssel des Spielservers (mind. 24 Zeichen) für `POST /v1/arena/disguise {"uuid","seed"}`: Wer dort einen Decknamen trägt, zeigt anderen ausgeloste freie Cosmetics; `seed: null` legt sie ab, ohne Erneuern laufen sie nach `DISGUISE_MS` (5 Minuten) aus. Ohne Schlüssel gibt es die Route nicht |
| `ADMIN_TOKENS` | leer | `name:schlüssel,name2:schlüssel2` |
| `RATE_PER_MINUTE` | `30` | Anmeldungen/Cape-Änderungen pro IP und Minute |
| `LOOKUP_RATE_PER_MINUTE` | `120` | Mitspieler-Abfragen und Bilder pro IP und Minute |
| `UPLOADS_PER_DAY` | `10` | Neue eigene Capes pro Spieler und Tag |
| `MAX_PENDING` | `500` | Höchstens so viele Capes in der Warteschlange |
| `MAX_STREAMS` | `5000` | Höchstens so viele Live-Verbindungen insgesamt (Capes und Freunde zusammen) |
| `MAX_ANON_STREAMS` | 60 % von `MAX_STREAMS` | Davon höchstens so viele ohne Anmeldung (`/v1/capes/events`) – der Rest bleibt den Freunde-Verbindungen |
| `MAX_STREAMS_PER_IP` | `20` | Live-Verbindungen pro IP (Capes und Freunde zusammen, ein Spiel braucht meist zwei). Wie alle Grenzen „pro IP“ zählt IPv6 pro /64-Netz |
| `MAX_CHALLENGES` | `50000` | Höchstens so viele offene Anmelde-Challenges (60 s gültig) |
| `MAX_CHALLENGES_PER_IP` | `20` | Offene Challenges pro IP, danach `429` |
| `MAX_EMOTE_SESSIONS` | `20000` | Emote-Anmeldungen im Speicher; ist er voll, fällt die älteste weg |
| `MAX_EMOTE_SESSIONS_PER_PLAYER` | `5` | Emote-Anmeldungen pro Spieler, bei der nächsten fällt seine älteste weg |
| `MAX_BIG_BODIES` | `16` | Gleichzeitige große Anfragen (Cape-Bilder) mit Anmeldung per Kopfzeilen, eine je Spieler |
| `MAX_ANON_BIG_BODIES` | `4` | Gleichzeitige große Anfragen ohne Anmelde-Kopfzeilen (ältere Clients), danach `503` |
| `MAX_ANON_BIG_BODIES_PER_IP` | `1` | Davon pro IP |
| `BODY_TIMEOUT_MS` | `30000` | So lange darf der Körper einer Anfrage brauchen, danach wird die Verbindung getrennt |
| `SAVE_RETRY_MS` | `30000` | Schlägt das Speichern fehl (z. B. Platte voll), läuft der Server weiter und versucht es nach dieser Zeit nochmal |
| `REPORTS_TO_HIDE` | `3` | Ab so vielen Meldungen verschiedener Spieler ist ein Cape sofort versteckt |
| `REPORTS_PER_DAY` | `20` | Meldungen pro Spieler und Tag |
| `EMOTES_PER_MINUTE` | `20` | Emotes pro Spieler und Minute |
| `EMOTES_FILE` | `emotes.json` neben `server.mjs` | Emote-Katalog |
| `HATS_FILE` | `hats.json` neben `server.mjs` | Hut-Katalog |
| `BUDDIES_FILE` | `buddies.json` neben `server.mjs` | Buddy-Katalog |
| `BELTS_FILE` | `belts.json` neben `server.mjs` | Gürtel-Katalog |
| `WINGS_FILE` | `wings.json` neben `server.mjs` | Flügel-Katalog |
| `SHIELDS_FILE`, `SHIELDS_DIR` | `shields.json` neben `server.mjs`, Ordner `shields` daneben | Schild-Katalog und Bilder |
| `BUNDLES_FILE` | `bundles.json` neben `server.mjs` | Bundles (Sets auf Zeit) |
| `SHOP_FILE` | `shop.json` neben `server.mjs` | Punkte-Shop (Cosmetics für Salami-Punkte) |
| `OFFICIAL_CAPES_FILE` | `official-capes.json` neben `server.mjs` | Liste der offiziellen Capes |
| `OFFICIAL_CAPES_DIR` | `official-capes` neben der Liste | Ordner mit den Bildern (`<id>.png`) |
| `CATALOG_RELOAD_MS` | `30000` | So oft (ms) wird nachgesehen, ob sich ein Katalog geändert hat |
| `FRIENDS_RATE_PER_MINUTE` | `240` | Freunde- und Chat-Anfragen pro IP und Minute (die Anmeldung zählt zu `RATE_PER_MINUTE`) |
| `FRIENDS_OFFLINE_GRACE_MS` | `10000` | So lange (ms) nach der letzten Live-Verbindung gilt ein Spieler noch als online |
| `FRIENDS_REQUEST_COOLDOWN_MS` | `600000` | So lange (ms) nach einer neuen Freundesanfrage darf derselbe Spieler denselben nicht neu anfragen |
| `FRIENDS_REQUESTS_PER_HOUR` | `30` | Neue Freundesanfragen pro Spieler und Stunde |
| `FRIENDS_MAX_UPLOADS` | `32` | Gleichzeitige Uploads von Bildern und Clips insgesamt |
| `FRIENDS_MAX_UPLOADS_PER_PLAYER` | `2` | Davon pro Spieler |
| `FRIENDS_UPLOAD_IDLE_MS` | `30000` | Kommt so lange kein Byte eines Uploads, wird er abgebrochen |
| `FRIENDS_CALLS_PER_MINUTE` | `6` | Anrufe pro Spieler und Minute (gezählt wird, was klingelt), danach `rate` |
| `FRIENDS_CALL_RING_MS` | `30000` | So lange (ms) klingelt ein Anruf, danach `timeout` |
| `FRIENDS_CALL_MAX_MS` | `7200000` | Längster Anruf (ms), danach `limit` |
| `FRIENDS_CALL_AUTH_MS` | `5000` | So lange (ms) hat eine Anruf-Verbindung für die Anmeldung |
| `FRIENDS_CALL_IDLE_MS` | `60000` | So lange (ms) darf eine angemeldete Anruf-Verbindung ohne `call`/`answer` offen sein |
| `FRIENDS_CALL_PING_MS` | `20000` | Abstand (ms) der WebSocket-Pings |
| `FRIENDS_CALL_PONG_MS` | `45000` | Kommt so lange (ms) nichts vom Client, gilt er als weg |

## Testen

```bash
node --test server/capes/*test.mjs
```

Startet den Server mit einem nachgebauten Mojang-Dienst und prüft Anmeldung, Warteschlange, Freigabe, Galerie, Meldungen, PNG-Prüfung und Admin-Sperre (`test.mjs`) sowie Freunde, Nachrichten und Live-Ereignisse (`friends.test.mjs`). `calls.test.mjs` prüft die Anrufe mit einem eigenen kleinen WebSocket-Client: Handshake, Anmeldung mit Token und Ticket, den ganzen Ablauf, alle `ended`-Gründe, dass Ton Byte für Byte unverändert ankommt, kaputte Frames (unmaskiert, zerteilt, zu groß), Raten und Verbindungsgrenzen; für kurze Zeiten (Klingeln, 2-h-Limit, Ping) startet es eigene Server. `limits.test.mjs` startet für jeden Test einen eigenen Server mit kleinen Grenzen und prüft den Schutz gegen Überlastung: Challenges pro IP und /64, große Anfragen (Kopfzeilen-Anmeldung, Plätze, Zeitlimit), Emote-Anmeldungen pro Spieler, Platz für Freunde-Verbindungen, Sperrfrist für Freundesanfragen, hängende Uploads, Speichern bei voller Platte und den Online-Zähler. Einen Ordner (`node --test server/capes/`) nimmt Node 22+ nicht mehr an, daher das Muster.

## API

| Anfrage | Antwort |
|---|---|
| `POST /v1/auth/challenge` | `{"serverId":"salami-<32 Hex-Zeichen>"}`, 60 s gültig, nur einmal verwendbar, höchstens 20 offene pro IP (`429`). Das Präfix `salami-` hat kein echter Minecraft-Server-Hash: Launcher und Spiel melden nur solche serverIds bei Mojang an (`^salami-[0-9a-f]{32,64}$`), damit ein übernommener Server sie nie die Anmeldung für einen fremden Minecraft-Server unterschreiben lässt. Clients ab dieser Version lehnen andere serverIds ab |
| `PUT /v1/capes/me` mit `{"name","serverId","cape","hat"?,"belt"?,"wings"?,"shield"?,"minime"?,"buddy"?,"hats"?,"belts"?,"buddies"?}` | `{"status":"approved"\|"pending"\|"rejected","id"?,"reason"?}` – neuere Clients schicken `name` und `serverId` zusätzlich als Kopfzeilen `X-Salami-Name` und `X-Salami-Server-Id`: dann prüft der Server die Anmeldung, bevor er das Bild liest (ohne diese Kopfzeilen gibt es für große Anfragen nur wenige Plätze, sonst `503`; der Körper muss in 30 s da sein) – `cape`: `{"builtin":"neon"}`, `{"png":"<base64>"}` oder `null` – `hat`: ein Hut aus dem Katalog (`"beanie"`, `"snapback"` …, Cosmetics → Hüte) oder weglassen; unbekannte Hüte werden ignoriert – `belt`: ein Gürtel aus dem Katalog (Cosmetics → Gürtel), genau wie `hat` – `wings`: Flügel aus dem Katalog (Cosmetics → Flügel), genau wie `hat` – `shield`: ein Schild aus dem Katalog (Cosmetics → Schilde), genau wie `hat`; exklusive nur für ihre Besitzer – `minime`: `{"name":"<Minecraft-Name>","place":"hand"\|"shoulder"\|"head"\|"follow"}` (Cosmetics → Mini Me) oder weglassen; Ungültiges wird ignoriert – `buddy`: `{"id":"drone_buddy","place":"hand"\|"shoulder"\|"head"\|"follow"}` (Cosmetics → Buddys, ein Buddy aus dem Katalog) oder weglassen; Unbekanntes wird ignoriert – `hats` (höchstens 3 ids), `belts` (höchstens 4 ids) und `buddies` (höchstens 3 `{"id","place"}`): mehrere zugleich, je Platz eins. Mit Liste setzt der Server `hat`, `belt` und `buddy` selbst auf das erste Teil (bei Hüten bevorzugt das am Platz `head`), damit ältere Spiele etwas sehen. Unbekanntes, nicht Verdientes und Teile ohne freien Platz fallen still weg. Wer nur die einzelnen Felder schickt, löscht damit die Listen |
| `POST /v1/capes/lookup` mit `{"uuids":[…]}` (max. 200) | `{"capes":{"<uuid>":{"builtin":"neon"}\|{"id":"<capeId>"}}}` – nur sichtbare Capes. Trägt der Spieler einen Hut, steht zusätzlich `"hat":"beanie"` darin (auch ohne Cape: `{"hat":"beanie"}`), ebenso sein Gürtel als `"belt":"<id>"`, seine Flügel als `"wings":"<id>"`, sein Schild als `"shield":"<id>"`, sein Mini Me als `"minime":{"name","place"}` und sein Buddy als `"buddy":{"id","place"}`; hat er mehrere gemeldet, stehen `"hats"`, `"belts"` und `"buddies"` zusätzlich darin |
| `GET /v1/capes/img/<capeId>.png` | freigegebenes Cape-Bild |
| `GET /v1/capes/gallery` | `{"capes":[{"id","approvedAt","wearers","official"?,"names"?}]}` – alle freigegebenen Capes (höchstens 500): zuerst die offiziellen (`"official":true` und `names`), dann die eigenen der Spieler, neueste zuerst – für die Galerie im Launcher |
| `GET /v1/capes/catalog` | `{"version":"<16 Hex-Zeichen>","capes":[{"id","names","cape","width","height","anim"?}],"anims":{"<Bild-ID>":{"frames","ms","v"}}}` – die offiziellen Capes aus `official-capes.json`; `cape` ist die Bild-ID für `/v1/capes/img/<cape>.png`. `anims` nennt alle Bilder mit Animation (auch exklusive Capes, damit Mitspieler sie sehen); `v` ändert sich mit dem Streifen |
| `GET /v1/capes/anim/<Bild-ID>.png` | Streifen mit den Einzelbildern eines animierten Capes (PNG), `404` ohne Animation |
| `GET /v1/hats/catalog` | `{"version":"<16 Hex-Zeichen>","hats":[…]}` – alle Hüte aus `hats.json`, geprüft und bereinigt |
| `GET /v1/buddies/catalog` | `{"version":"<16 Hex-Zeichen>","buddies":[…]}` – alle Buddys aus `buddies.json`, geprüft und bereinigt |
| `GET /v1/belts/catalog` | `{"version":"<16 Hex-Zeichen>","belts":[…]}` – alle Gürtel aus `belts.json`, geprüft und bereinigt |
| `GET /v1/wings/catalog` | `{"version":"<16 Hex-Zeichen>","wings":[…]}` – alle Flügel aus `wings.json`, geprüft und bereinigt |
| `GET /v1/shields/catalog[?uuid=<uuid>]` | `{"version":"<16 Hex-Zeichen>","shields":[{"id","names","v","glow"?,"reward"?,"anim"?,"exclusive"?}]}` – alle Schilde mit dem Stand ihrer Bilder; `"exclusive":true` bei denen, die der Anfragende nicht tragen darf |
| `GET /v1/shields/img/<id>.png`, `/v1/shields/anim/<id>.png` | Bild und Animations-Streifen eines Schildes |
| `GET /v1/shop/catalog` | `{"version":"…","shop":[{"type","id","price","reward","names","cape"?}]}` – Punkte-Shop aus `shop.json`; `reward` und `names` stammen aus dem Katalog des Teils, `cape` ist bei Capes die Bild-ID |
| `GET /v1/bundles/catalog` | `{"version":"…","bundles":[{"id","names","texts","colors","from","to","claimUntil","always"?,"startsAt","endsAt","claimEndsAt","more"?,"items":[{"type","id","minutes","points","quest","reward","names"}]}]}` – alle Bundles aus `bundles.json`; `endsAt` und `claimEndsAt` sind der erste Augenblick danach, `reward` und `names` stammen aus dem Katalog des Teils |
| `GET /v1/capes/events` | Server-Sent Events: `data: {"uuid":"…","cape":{…}\|null}` bei jeder sichtbaren Änderung, `data: {"emote":{"uuid":"…","id":"wave"}}` bei jedem Emote (ohne `uuid` oben, damit ältere Spiele die Zeile überspringen), `: ping` alle 20 s |
| `POST /v1/emotes/session` mit `{"name","serverId"}` | `{"token","uuid","name"}` – Anmeldung wie bei `PUT /v1/capes/me`, Token 12 h gültig, nur im Speicher; höchstens 5 pro Spieler, bei der nächsten Anmeldung fällt seine älteste weg |
| `POST /v1/emotes` mit `{"emote":"wave"}` und `Authorization: Bearer <token>` | `{"ok":true}` – erlaubt sind die Emotes aus dem Katalog; unbekannte → 400, ohne gültiges Token → 401, mehr als 20 pro Minute → 429 |
| `GET /v1/emotes/catalog` | `{"version":"<16 Hex-Zeichen>","emotes":[…]}` – alle Emotes aus `emotes.json`, geprüft und bereinigt. Ändert sich einer der neun Kataloge, kommt auf `/v1/capes/events` zusätzlich `data: {"catalog":"<version>","kind":"emotes"\|"hats"\|"buddies"\|"belts"\|"wings"\|"shields"\|"bundles"\|"shop"\|"capes"}` |
| `POST /v1/capes/status` mit `{"ids":[…]}` (max. 100) | `{"status":{"<capeId>":{"status":"pending",…}}}` – für den Launcher |
| `POST /v1/capes/submit` mit `{"name","serverId","png"}` | `{"status":"approved"\|"pending"\|"rejected","id","reason"?}` – Launcher reicht ein eigenes Cape zur Prüfung ein, das getragene Cape bleibt. Anmeldung zusätzlich als Kopfzeilen wie bei `PUT /v1/capes/me` |
| `POST /v1/capes/report` mit `{"name","serverId","id","reason","note"?}` | `{"status":"reported"\|"already_reported"}` – freigegebenes Cape melden; `reason`: `logo`, `hate`, `sexual`, `person` oder `other`, `note` höchstens 200 Zeichen |
| `GET /admin/` | Prüf-Webseite |
| `GET /v1/admin/capes?status=pending` | Liste für Admins (`Authorization: Bearer <schlüssel>`), `status`: `pending`, `approved`, `rejected` oder `reported` |
| `POST /v1/admin/capes/<capeId>/approve` \| `/reject` mit `{"reason"}` | Freigeben / Ablehnen |
| `GET /health` | `ok` |

Freunde und Chat: alle Antworten JSON, Fehler als `{"error":"…"}` (für Spieler lesbar). Außer `session` brauchen alle `Authorization: Bearer <token>`, sonst `401 {"error":"nicht angemeldet"}`. UUIDs mit Bindestrichen, klein geschrieben; Zeiten (`since`, `at`) als ISO-Text. Bei 429 `{"error":"zu viele Anfragen"}` (pro IP) kurz warten.

| Anfrage | Antwort |
|---|---|
| `POST /v1/friends/session` mit `{"name","serverId"}` | `{"token","uuid","name"}` – Anmeldung wie bei `PUT /v1/capes/me` (400/401/503 wie dort), Token 30 Tage gültig |
| `GET /v1/friends` | `{"me":{"uuid","name"},"friends":[{"uuid","name","online","status","callable","since"}],"incoming":[{"uuid","name","at"}],"outgoing":[{"uuid","name","at"}],"unread":{"<uuid>":3}}` – Freunde online zuerst, dann nach Namen; Anfragen neueste zuerst; `unread` nur Freunde mit mindestens einer ungelesenen Nachricht |
| `POST /v1/friends/request` mit `{"name"}` | `{"status":"requested","uuid","name"}`, oder `{"status":"friends","uuid","name"}`, wenn der andere mich schon angefragt hatte. Nochmal anfragen: wieder `requested`. 400 Name ungültig oder man selbst, 404 `"<name> nutzt den Salami Client nicht oder war noch nie online"`, 409 schon befreundet oder Freundesliste voll, 429 zu viele offene Anfragen, denselben Spieler vor weniger als 10 Minuten neu angefragt oder mehr als 30 neue Anfragen in einer Stunde |
| `POST /v1/friends/accept` mit `{"uuid"}` | `{"status":"friends","uuid","name"}` – 404 ohne offene Anfrage von `uuid` (schon befreundet: auch 200), 409 Freundesliste voll |
| `POST /v1/friends/deny` mit `{"uuid"}` | `{"status":"none"}` – Anfrage von `uuid` ablehnen oder eigene an `uuid` zurückziehen, auch wenn es keine (mehr) gibt. Sind beide schon befreundet, ändert `deny` nichts und antwortet `{"status":"friends","uuid","name"}` – beenden geht nur mit `remove` |
| `POST /v1/friends/remove` mit `{"uuid"}` | `{"status":"none"}` – Freundschaft beenden, Gespräch und Ungelesen-Zähler für beide weg (auch offene Anfragen) |
| `GET /v1/friends/messages?with=<uuid>` | `{"messages":[{"id","from","to","text","at"}]}` – die letzten 100, älteste zuerst; setzt meine Ungelesenen von `uuid` zurück. 403 `"ihr seid keine Freunde"` |
| `POST /v1/friends/messages` mit `{"to","text"}` | `{"message":{"id","from","to","text","at"}}` – `id`: 12 Hex-Zeichen, eindeutig und aufsteigend. 400 leer oder zu lang, 403 keine Freunde, 429 `"zu schnell, kurz warten"` |
| `POST /v1/friends/read` mit `{"with"}` | `{"ok":true}` – meine Ungelesenen von `with` auf 0 |
| `GET /v1/friends/events` | Server-Sent Events, siehe [Freunde und Chat](#freunde-und-chat). 503 `"zu viele Verbindungen"` ab der sechsten pro Spieler oder über `MAX_STREAMS`/`MAX_STREAMS_PER_IP` |
| `GET /v1/friends/events?calls=1` | wie oben, zusätzlich `call`-Ereignisse – siehe [Anrufe unter Freunden](#anrufe-unter-freunden) |
| `GET /v1/friends/call` mit `Upgrade: websocket` | WebSocket für einen Anruf (Anmeldung als erste Nachricht, nicht per Kopfzeile). `400` kein gültiger Handshake, `426` nicht Version 13, `429` zu viele Anfragen, `503` `"zu viele Verbindungen"`; ohne Upgrade `404` |
| `POST /v1/friends/call/ticket` | `{"ticket"}` – einmal benutzbar, 30 s gültig, für `{"type":"auth","ticket"}` am WebSocket |
| `POST /v1/friends/call/decline` mit `{"callId"}` | `{"ok":true}` – klingelnden Anruf an mich ablehnen; auch `ok`, wenn es ihn nicht (mehr) gibt. 400 `callId` fehlt oder ist keine 16 Hex-Zeichen |
