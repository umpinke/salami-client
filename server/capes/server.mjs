#!/usr/bin/env node
/**
 * Salami Cape-Server: welches Cape jeder Salami-Spieler trägt – damit alle mit dem
 * Client die Capes der anderen sehen – und die Prüfung eigener Capes durch Admins.
 *
 * Mitgelieferte Capes (salami, aurora, magma … board) sind sofort für alle sichtbar. Eigene
 * Bilder landen erst in der Warteschlange und sind für andere unsichtbar, bis ein Admin
 * sie auf der Prüf-Webseite (/admin) freigibt.
 *
 * Spiel (salami-core):
 *   POST /v1/auth/challenge                         → {"serverId":"salami-<32 Hex>"}
 *        Das Präfix „salami-“ hat kein echter Minecraft-Server-Hash: die Clients melden nur solche
 *        serverIds bei Mojang an, ein übernommener Server kann sie also keine fremde Anmeldung unterschreiben lassen.
 *   PUT  /v1/capes/me  {"name","serverId","cape","hat"?,"belt"?,"wings"?,"shield"?,"minime"?,"buddy"?,
 *                      "hats"?,"belts"?,"buddies"?} → {"status":"approved"|"pending"|"rejected", …}
 *        (wie POST /v1/capes/submit) name und serverId zusätzlich als Kopfzeilen X-Salami-Name und
 *        X-Salami-Server-Id: dann prüft der Server die Anmeldung, bevor er das (große) Bild liest.
 *        cape: {"builtin":"neon"} | {"png":"<base64>"} | null (kein Cape)
 *        hat: "beanie", "snapback" … (Cosmetics → Hüte, ein Hut aus dem Katalog hats.json) oder fehlt/null;
 *        unbekannte Hüte werden ignoriert
 *        belt: "<id>" (Cosmetics → Gürtel, ein Gürtel aus dem Katalog belts.json), genau wie hat
 *        wings: "<id>" (Cosmetics → Flügel, Flügel aus dem Katalog wings.json), genau wie hat
 *        shield: "<id>" (Cosmetics → Schilde, ein Schild aus dem Katalog shields.json), genau wie hat; exklusive
 *        Schilde ("owners") nur für ihre Besitzer
 *        minime: {"name":"<Minecraft-Name>","place":"hand"|"shoulder"|"head"|"follow"}
 *        (Cosmetics → Mini Me) oder fehlt/null; Ungültiges wird ebenso ignoriert
 *        buddy: {"id":"drone_buddy","place":"hand"|"shoulder"|"head"|"follow"} (Cosmetics → Buddys, ein Buddy
 *        aus dem Katalog buddies.json) oder fehlt/null; Unbekanntes wird ebenso ignoriert
 *        hats: ["…"] (höchstens 3), belts: ["…"] (höchstens 4), buddies: [{"id","place"}] (höchstens 3): mehrere
 *        zugleich, je Platz eins ("slot" im Katalog, bei Buddys "place"). Mit Liste zählt das einzelne Feld nicht mehr,
 *        der Server setzt es selbst auf das erste Teil (bei Hüten bevorzugt den am Platz head) – für ältere Spiele.
 *        Was es nicht gibt, nicht verdient ist oder keinen freien Platz mehr hat, fällt still weg
 *        Anmeldung wie beim Betreten eines Minecraft-Servers: das Spiel meldet die
 *        serverId bei Mojang an (joinServer), dieser Server fragt Mojang (hasJoined).
 *        Das Zugangstoken des Spielers bekommt der Cape-Server nie zu sehen.
 *   POST /v1/salami/users {"uuids":[…]}             → {"users":["<uuid>", …]}
 *        wer davon in den letzten 60 Tagen mit dem Salami Client gespielt hat (Live-Verbindung der Freunde aus dem
 *        Spiel) – die Tab-Liste zeigt bei ihnen das Salami-Logo. Kein Online-Stand, höchstens 200 UUIDs; Offline-UUIDs
 *        von Cracked-Servern kommen so zurück, wie sie gefragt wurden.
 *   POST /v1/capes/lookup {"uuids":[…]}             → {"capes":{"<uuid>":{"builtin":"neon"}|{"id":"<capeId>"}}}
 *        nur sichtbare Capes: mitgelieferte und freigegebene; trägt der Spieler einen Hut,
 *        steht zusätzlich "hat":"beanie" darin (auch ohne Cape: {"hat":"beanie"}), ebenso sein Gürtel als "belt":"<id>",
 *        seine Flügel als "wings":"<id>", sein Schild als "shield":"<id>",
 *        sein Mini Me als "minime":{"name","place"} und sein Buddy als "buddy":{"id","place"}; hat er sie als Listen
 *        gemeldet, stehen "hats", "belts" und "buddies" zusätzlich darin
 *   GET  /v1/capes/img/<capeId>.png                 → freigegebenes Cape-Bild
 *   GET  /v1/capes/gallery[?uuid=<uuid>]            → {"capes":[{"id","approvedAt","wearers","official"?,"names"?}]}
 *        alle freigegebenen Capes: zuerst die offiziellen (mit "official":true und "names"), dann die
 *        eigenen der Spieler, neueste zuerst – der Launcher zeigt sie in der „Galerie“,
 *        jeder kann sie selbst tragen. Ohne Namen der Einreicher.
 *   GET  /v1/capes/catalog[?uuid=<uuid>]            → {"version":"…","capes":[{"id","names","cape","width","height"}]}
 *        die offiziellen Capes (official-capes.json, Bilder im Ordner official-capes): "cape" ist die
 *        Bild-ID für /v1/capes/img/<cape>.png. Das Spiel zeigt sie unter Cosmetics → Capes.
 *        Exklusive offizielle Capes ("owners" in official-capes.json) fehlen in beiden Listen; mit ?uuid=
 *        kommen die dazu, deren Besitzer diese UUID ist (nur Anzeige – getragen werden dürfen sie nur von
 *        den Besitzern, das prüft der Server beim Anziehen und Einreichen). "version" ist für alle gleich
 *        und ändert sich auch, wenn sich Besitzer ändern. Die Besitzerlisten selbst stehen nie darin.
 *        Hat ein Cape eine Animation (official.mjs, "anim"), steht sie als "anim":{"frames","ms","v"} im
 *        Eintrag und zusätzlich für alle – auch bei exklusiven Capes – unter "anims":{"<Bild-ID>":{…}}.
 *   GET  /v1/capes/anim/<capeId>.png                → Streifen mit den Einzelbildern der Animation (PNG)
 *        Anziehen/Einreichen eines exklusiven Capes (gleiches Bild = gleiche ID) durch andere Spieler:
 *        403 {"error":"Dieses Cape gehört anderen Spielern"} (bei PUT /v1/capes/me bleibt alles, wie es war).
 *        Trägt es jemand ohne Besitzer zu sein, sehen die anderen ihn ohne Cape (lookup/events).
 *   GET  /v1/hats/catalog                           → {"version":"…","hats":[…]}
 *        alle Hüte als Daten (hats.json, Format in hats.mjs).
 *   GET  /v1/buddies/catalog                        → {"version":"…","buddies":[…]}
 *        alle Buddys als Daten (buddies.json, Format in buddies.mjs).
 *   GET  /v1/belts/catalog                          → {"version":"…","belts":[…]}
 *        alle Gürtel als Daten (belts.json, Format in belts.mjs).
 *   GET  /v1/wings/catalog                          → {"version":"…","wings":[…]}
 *        alle Flügel als Daten (wings.json, Format in wings.mjs).
 *   GET  /v1/shields/catalog[?uuid=<uuid>]          → {"version":"…","shields":[…]}
 *        alle Schilde (shields.json, Format in shields.mjs) mit dem Stand ihrer Bilder ("v"). Exklusive stehen für
 *        alle drin, damit Mitspieler sie am Besitzer sehen; wer sie nicht tragen darf, bekommt "exclusive":true.
 *   GET  /v1/shields/img/<id>.png, /v1/shields/anim/<id>.png → Bild und Animations-Streifen
 *   GET  /v1/shop/catalog                           → {"version":"…","shop":[{"type","id","price","reward","names","cape"?}]}
 *        Cosmetics für Salami-Punkte (shop.json, Format in shop.mjs); verkauft werden sie vom App-Server.
 *   GET  /v1/bundles/catalog                        → {"version":"…","bundles":[…]}
 *        Sets, die es eine Zeit lang zu verdienen gibt (bundles.json, Format in bundles.mjs), mit Zeitpunkten
 *        und der Belohnung je Teil; "always":true heißt ohne Ende. Hüte, Gürtel, Flügel, Buddys und Emotes mit
 *        "reward" im Katalog trägt nur, wer sie hat: PUT /v1/capes/me lässt nicht verdiente Hüte, Gürtel, Flügel
 *        und Buddys still weg.
 *   GET  /v1/capes/events                           → Server-Sent Events, eine Zeile pro Änderung:
 *        data: {"uuid":"…","cape":{"builtin":"neon"}|{"id":"…"}|null}
 *        (Cape gewechselt oder von einem Admin freigegeben/gesperrt) – so sehen alle
 *        Mitspieler einen Wechsel sofort. Emotes kommen auf derselben Verbindung als
 *        data: {"emote":{"uuid":"…","id":"wave"}} (ohne "uuid" oben, ältere Spiele überspringen sie).
 *   POST /v1/emotes/session {"name","serverId"}      → {"token","uuid","name"}
 *        Anmeldung wie bei PUT /v1/capes/me; das Token gilt 12 h und liegt nur im Speicher
 *        (nach einem Neustart meldet sich das Spiel einfach neu an).
 *   POST /v1/emotes {"emote":"wave"}                 → {"ok":true}  (Authorization: Bearer <token>)
 *        spielt ein Emote aus dem Katalog für alle Mitspieler ab; nichts davon wird gespeichert.
 *   GET  /v1/emotes/catalog                          → {"version":"…","emotes":[…]}
 *        alle Emotes als Daten (emotes.json, Format in emotes.mjs). Das Spiel lädt sie beim Start.
 *        Ändert sich einer der acht Kataloge (Emotes, Hüte, Buddys, Gürtel, Flügel, Schilde, Bundles, offizielle Capes),
 *        lädt der Server ihn von selbst neu und meldet es auf /v1/capes/events als
 *        data: {"catalog":"<version>","kind":"emotes"|"hats"|"buddies"|"belts"|"wings"|"shields"|"bundles"|"shop"|"capes"} – Neues braucht kein Update.
 * Launcher:
 *   POST /v1/capes/status {"ids":[…]}               → {"status":{"<capeId>":{"status":"pending"|…,"reason"?}}}
 *   POST /v1/capes/submit {"name","serverId","png"} → {"status":"approved"|"pending"|"rejected","id","reason"?}
 *        eigenes Cape gleich nach dem Hinzufügen zur Prüfung einreichen, ohne das getragene
 *        Cape zu ändern. Anmeldung wie bei PUT /v1/capes/me. Solche Capes bleiben in der
 *        Warteschlange, auch wenn sie (noch) keiner trägt.
 *   POST /v1/capes/report {"name","serverId","id","reason","note"?} → {"status":"reported"|"already_reported"}
 *        freigegebenes Cape melden, das gegen die Cape-Regeln verstößt (reason: REPORT_REASONS).
 *        Eine Meldung pro Spieler und Cape. Ab REPORTS_TO_HIDE Meldungen ist es sofort für alle
 *        unsichtbar, bis ein Admin es behält oder sperrt.
 * Belohnungen (Special Quests der Salami-App):
 *   GET  /v1/rewards?uuid=<uuid>                    → {"rewards":["xmas2026"],"capes":{}}
 *        was der Spieler freigeschaltet hat; capes = mitgelieferte Capes, die eine Belohnung brauchen.
 *        Emotes mit Belohnung haben "reward" im Katalog. Ohne Belohnung: PUT /v1/capes/me mit so einem
 *        Cape und POST /v1/emotes mit so einem Emote → 403.
 *   POST /v1/app/rewards {"uuid","reward"}           → {"rewards":[…]}  (Authorization: Bearer <APP_SUBMIT_TOKEN>)
 *        der App-Server schaltet frei, wenn die Quest abgeholt wurde
 *
 * Salami-App (Handy, über den App-Server):
 *   POST /v1/app/capes/submit {"uuid","name","png"} → wie POST /v1/capes/submit
 *        (Authorization: Bearer <APP_SUBMIT_TOKEN>) – das Handy hat kein Minecraft-Zugangstoken, deshalb
 *        meldet nicht Mojang den Spieler an, sondern der App-Server bürgt für uuid und name (das Gerät ist
 *        mit dem Launcher gekoppelt, die Kopplung wurde dort per Mojang geprüft). Gleiche Prüfung, Grenzen
 *        und Warteschlange wie beim Launcher, das getragene Cape bleibt. Ohne APP_SUBMIT_TOKEN gibt es den
 *        Endpunkt nicht (404), falsches Token → 401 (nach 10 Fehlversuchen 10 Minuten 429).
 * Freunde und Chat (friends.mjs, Antworten und Ereignisse genau in README.md):
 *   POST /v1/friends/session {"name","serverId"}    → {"token","uuid","name"}
 *        Anmeldung wie bei PUT /v1/capes/me, Token 30 Tage gültig. Alle weiteren Anfragen mit
 *        Authorization: Bearer <token>, sonst 401 {"error":"nicht angemeldet"}.
 *   GET  /v1/friends                                → {"me","friends","incoming","outgoing","unread"}
 *   POST /v1/friends/request {"name"}               → {"status":"requested"|"friends","uuid","name"}
 *   POST /v1/friends/accept {"uuid"}                → {"status":"friends","uuid","name"}
 *   POST /v1/friends/deny {"uuid"}                  → {"status":"none"}   ablehnen oder zurückziehen
 *   POST /v1/friends/remove {"uuid"}                → {"status":"none"}   löscht auch das Gespräch
 *   GET  /v1/friends/messages?with=<uuid>           → {"messages":[{"id","from","to","text","at"}]}
 *   POST /v1/friends/messages {"to","text"}         → {"message":{"id","from","to","text","at"}}
 *   POST /v1/friends/read {"with"}                  → {"ok":true}
 *   GET  /v1/friends/events                         → Server-Sent Events, eine Zeile pro Ereignis:
 *        data: {"type":"ready"|"presence"|"message"|"request"|"friends"|"removed", …}
 * Anrufe unter Freunden (calls.mjs, Vertrag in docs/CALLS.md):
 *   GET  /v1/friends/call (Upgrade: websocket)      → WebSocket: auth, call/answer, Ton und Haltung durchreichen
 *   POST /v1/friends/call/ticket                    → {"ticket"}   30 s, einmal benutzbar, statt des Tokens
 *   POST /v1/friends/call/decline {"callId"}        → {"ok":true}
 *   GET  /v1/friends/events?calls=1                 → zusätzlich {"type":"call", …} und "callable" in presence
 *   GET  /v1/friends/events?client=app              → Handy-App: liest mit, gilt aber nicht als online
 *   POST /v1/app/friends/session {"uuid","name","deviceId"?} → {"token","uuid","name"}   nur der App-Server (APP_SUBMIT_TOKEN)
 *   POST /v1/app/friends/revoke {"uuid","deviceId"?} → {"revoked":n}   nur der App-Server: Handy entfernt oder Konto gelöscht
 * Admins (Authorization: Bearer <token>, siehe ADMIN_TOKENS):
 *   GET  /admin/                                    → Prüf-Webseite
 *   GET  /v1/admin/me                               → {"name":"…"}
 *   GET  /v1/admin/capes?status=pending             → {"capes":[…],"counts":{…}}
 *        status: pending | approved | rejected | reported (alle mit offenen Meldungen)
 *   GET  /v1/admin/img/<capeId>.png                 → Bild, egal welcher Status
 *   POST /v1/admin/capes/<capeId>/approve
 *   POST /v1/admin/capes/<capeId>/reject {"reason":"…"}
 *        beide mit ?if=pending: 409, wenn inzwischen jemand anders entschieden hat
 *   POST /v1/review/session {"name","serverId"}     → {"token","uuid","name"}
 *        Prüfen im Launcher: Anmeldung wie bei PUT /v1/capes/me, nur für Konten aus cape-reviewers.json (sonst 403).
 *        Das Token gilt für /v1/admin/capes und die Bilder, 12 h und nur im Speicher; wer von der Liste fällt, ist
 *        sofort draußen. GET /v1/beta/<uuid> nennt Prüfern zusätzlich "reviewer": true.
 *   GET  /health                                    → ok
 *
 * Node 18+, keine Abhängigkeiten. Einstellungen per Umgebungsvariable (siehe README.md).
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { pipeline } from "node:stream";
import { createReadStream, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beltsClash, parseBeltCatalog } from "./belts.mjs";
import { parseBundleCatalog, publishBundles } from "./bundles.mjs";
import { parseShopCatalog, publishShop } from "./shop.mjs";
import { BUDDY_PLACES, parseBuddyCatalog } from "./buddies.mjs";
import { parseCatalog } from "./emotes.mjs";
import { refuseUpgrade } from "./calls.mjs";
import { createFriends } from "./friends.mjs";
import { hatSlot, hatsClash, parseHatCatalog } from "./hats.mjs";
import { BodyBuffer, Slots, ipBucket, pushLine } from "./limits.mjs";
import { ANIM_UNITS_H, ANIM_UNITS_W, parseOfficialCatalog } from "./official.mjs";
import { capeId, decodeCape, encodeRgba, PngError } from "./png.mjs";
import { createShares } from "./shares.mjs";
import { parseShieldCatalog } from "./shields.mjs";
import { parseWingsCatalog } from "./wings.mjs";

const env = (name, fallback) => {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
};

const PORT = env("PORT", 8788);
const HOST = process.env.HOST || "0.0.0.0";
/** 1 = hinter Caddy/nginx: echte IP aus X-Forwarded-For (letzter Eintrag, den der Proxy anhängt). */
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const DATA_DIR = process.env.DATA_DIR || join(process.cwd(), "data");
const IMAGE_DIR = join(DATA_DIR, "images");
const DB_FILE = join(DATA_DIR, "capes.json");
/** Nur zum Testen ändern. */
const MOJANG_SESSION_URL = (process.env.MOJANG_SESSION_URL || "https://sessionserver.mojang.com").replace(/\/$/, "");
/** Anfragen pro IP und Minute (ohne Lookups), danach 429. */
const RATE_PER_MINUTE = env("RATE_PER_MINUTE", 30);
/** Lookups (Capes der Mitspieler) pro IP und Minute. */
const LOOKUP_RATE_PER_MINUTE = env("LOOKUP_RATE_PER_MINUTE", 120);
/** Neue eigene Capes pro Spieler und Tag. */
const UPLOADS_PER_DAY = env("UPLOADS_PER_DAY", 10);
/** Höchstens so viele Capes warten gleichzeitig auf Prüfung. */
const MAX_PENDING = env("MAX_PENDING", 500);
/** Gleichzeitig offene Live-Verbindungen (Capes und Freunde zusammen, pro laufendem Spiel meist zwei). */
const MAX_STREAMS = env("MAX_STREAMS", 5_000);
/**
 * Davon höchstens so viele ohne Anmeldung (/v1/capes/events). Der Rest bleibt den angemeldeten
 * Freunde-Verbindungen vorbehalten, damit anonyme Verbindungen sie nicht verdrängen.
 */
const MAX_ANON_STREAMS = Math.min(env("MAX_ANON_STREAMS", Math.floor(MAX_STREAMS * 0.6)), MAX_STREAMS);
/** Pro IP (IPv6: pro /64-Netz), Capes und Freunde zusammen. */
const MAX_STREAMS_PER_IP = env("MAX_STREAMS_PER_IP", 20);
/** Lebenszeichen auf offenen Live-Verbindungen, damit Proxy und Spiel tote Verbindungen erkennen. */
const HEARTBEAT_MS = 20_000;
/** Ab so vielen Meldungen verschiedener Spieler ist ein freigegebenes Cape sofort versteckt. */
const REPORTS_TO_HIDE = env("REPORTS_TO_HIDE", 3);
/** Meldungen pro Spieler und Tag. */
const REPORTS_PER_DAY = env("REPORTS_PER_DAY", 20);

/** Emote-Katalog (Format: emotes.mjs). Neue Emotes dort eintragen – der Server lädt die Datei von selbst neu. */
const EMOTES_FILE = process.env.EMOTES_FILE || fileURLToPath(new URL("./emotes.json", import.meta.url));
/** Hut-Katalog (Format: hats.mjs): welche Hüte es gibt und wie sie aussehen. */
const HATS_FILE = process.env.HATS_FILE || fileURLToPath(new URL("./hats.json", import.meta.url));
/** Buddy-Katalog (Format: buddies.mjs): welche Buddys es gibt und wie sie aussehen. */
const BUDDIES_FILE = process.env.BUDDIES_FILE || fileURLToPath(new URL("./buddies.json", import.meta.url));
/** Gürtel-Katalog (Format: belts.mjs): welche Gürtel es gibt und wie sie aussehen. */
const BELTS_FILE = process.env.BELTS_FILE || fileURLToPath(new URL("./belts.json", import.meta.url));
/** Flügel-Katalog (Format: wings.mjs): welche Flügel es gibt und wie sie aussehen. */
const WINGS_FILE = process.env.WINGS_FILE || fileURLToPath(new URL("./wings.json", import.meta.url));
/** Schilde (Format: shields.mjs): die Liste, die Bilder liegen als <id>.png im Ordner daneben. */
const SHIELDS_FILE = process.env.SHIELDS_FILE || fileURLToPath(new URL("./shields.json", import.meta.url));
const SHIELDS_DIR = process.env.SHIELDS_DIR || join(dirname(SHIELDS_FILE), "shields");
/** Bundles (Format: bundles.mjs): welche Sets es wann zu verdienen gibt. */
const BUNDLES_FILE = process.env.BUNDLES_FILE || fileURLToPath(new URL("./bundles.json", import.meta.url));
/** Punkte-Shop (Format: shop.mjs): was es für Salami-Punkte gibt. */
const SHOP_FILE = process.env.SHOP_FILE || fileURLToPath(new URL("./shop.json", import.meta.url));
/** Offizielle Capes (Format: official.mjs): die Liste, die Bilder liegen als <id>.png im Ordner daneben. */
const OFFICIAL_CAPES_FILE =
  process.env.OFFICIAL_CAPES_FILE || fileURLToPath(new URL("./official-capes.json", import.meta.url));
const OFFICIAL_CAPES_DIR = process.env.OFFICIAL_CAPES_DIR || join(dirname(OFFICIAL_CAPES_FILE), "official-capes");
/** So oft wird nachgesehen, ob sich ein Katalog geändert hat. */
const CATALOG_RELOAD_MS = env("CATALOG_RELOAD_MS", 30_000);
/** Emotes pro Spieler und Minute. */
const EMOTES_PER_MINUTE = env("EMOTES_PER_MINUTE", 20);
/** So lange gilt eine Emote-Anmeldung. */
const EMOTE_SESSION_MS = 12 * 3_600_000;
const MAX_EMOTE_SESSIONS = env("MAX_EMOTE_SESSIONS", 20_000);
/** Emote-Anmeldungen pro Spieler (Spiel, zweiter PC …) – bei der nächsten fällt die älteste weg. */
const MAX_EMOTE_SESSIONS_PER_PLAYER = env("MAX_EMOTE_SESSIONS_PER_PLAYER", 5);
/** Plätze des Mini Me in salami-core (dort `MiniMeModule.Place`, ohne `none`). */
const MINIME_PLACES = new Set(["hand", "shoulder", "head", "follow"]);
/** Gültiger Minecraft-Name – nur dessen Skin zeigt das Mini Me. */
const MC_NAME = /^[A-Za-z0-9_]{1,16}$/;
/** Mitgelieferte Capes von salami-core (dort `CapesModule.Cape`); neue Namen hier nachtragen. */
const BUILTIN = new Set(["neon", "prism"]);
/**
 * Mitgelieferte Capes, die es nicht mehr gibt (entfernt am 23.12.2026). Ältere Clients schicken sie noch
 * und in den Spielerdaten stehen sie auch noch: Angenommen werden sie weiter, getragen wird das Ersatz-Cape.
 */
const RETIRED = new Set(["salami", "aurora", "magma", "galaxy", "sakura", "storm", "dragon", "pepperoni", "board", "winter"]);
const RETIRED_TO = "neon";
const currentBuiltin = (name) => (RETIRED.has(name) ? RETIRED_TO : name);
/**
 * Mitgelieferte Capes, die erst eine Belohnung freischaltet (Special Quest der Salami-App, POST /v1/app/rewards).
 * Emotes, Hüte, Gürtel und Buddys mit Belohnung stehen in ihren Katalogen ("reward").
 */
const BUILTIN_REWARDS = {};
const REWARD_ID = /^[a-z0-9_]{1,24}$/;
const STATUSES = ["pending", "approved", "rejected"];
/** Reiter der Prüf-Webseite: die drei Status und alle Capes mit offenen Meldungen. */
const ADMIN_TABS = [...STATUSES, "reported"];
/**
 * Gründe für Meldungen (Texte im Launcher und auf der Prüf-Webseite): fremdes Logo/Marke/Figur,
 * verbotene Symbole/Hass, Sexuelles/brutale Gewalt, echte Person/Beleidigung, anderes.
 */
const REPORT_REASONS = ["logo", "hate", "sexual", "person", "other"];
const MAX_REPORT_NOTE = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CAPE_ID = /^[0-9a-f]{64}$/;
const PLAYER_NAME = /^[A-Za-z0-9_]{1,16}$/;
const MAX_PNG_BYTES = 4 * 1024 * 1024;
const MAX_UPLOAD_BODY = Math.ceil((MAX_PNG_BYTES * 4) / 3) + 4096;
const MAX_SMALL_BODY = 16 * 1024;
/**
 * Große Anfragen (eigene Cape-Bilder, bis ~5,6 MB) liegen beim Lesen im Speicher. Deshalb gibt es dafür
 * nur wenige Plätze: angemeldete Spieler (Anmeldung per Kopfzeilen X-Salami-Name/X-Salami-Server-Id,
 * vor dem Lesen geprüft) einen je Spieler, ältere Clients ohne diese Kopfzeilen einen kleinen Rest je IP.
 */
const MAX_BIG_BODIES = env("MAX_BIG_BODIES", 16);
const MAX_ANON_BIG_BODIES = env("MAX_ANON_BIG_BODIES", 4);
const MAX_ANON_BIG_BODIES_PER_IP = env("MAX_ANON_BIG_BODIES_PER_IP", 1);
/** So lange darf der Körper einer Anfrage brauchen, danach wird die Verbindung getrennt. */
const BODY_TIMEOUT_MS = env("BODY_TIMEOUT_MS", 30_000);
/** Speichern fehlgeschlagen (z. B. Platte voll): so lange bis zum nächsten Versuch. */
const SAVE_RETRY_MS = env("SAVE_RETRY_MS", 30_000);
/**
 * Anmelde-Challenges: `salami-` + 32 Hex-Zeichen. Ein echter Minecraft-Server-Hash sieht nie so aus –
 * deshalb unterschreiben die Clients nur solche serverIds und nie die Anmeldung für einen fremden Server.
 */
const CHALLENGE_PREFIX = "salami-";
const CHALLENGE_TTL_MS = env("CHALLENGE_TTL_MS", 60_000);
const MAX_CHALLENGES = env("MAX_CHALLENGES", 50_000);
/** Offene Challenges pro IP (IPv6: pro /64-Netz). */
const MAX_CHALLENGES_PER_IP = env("MAX_CHALLENGES_PER_IP", 20);
const MAX_LOOKUP = 200;
const MAX_REASON = 200;
/** Höchstens so viele Capes liefert die Galerie (neueste zuerst). */
const MAX_GALLERY = 500;

/**
 * Schlüssel des App-Servers für POST /v1/app/capes/submit (leer = Endpunkt aus). Wer ihn hat, kann für
 * jede UUID einreichen – deshalb nur dem App-Server geben und lang wählen (openssl rand -base64 32).
 */
const APP_SUBMIT_TOKEN = (process.env.APP_SUBMIT_TOKEN || "").trim();
/** Schlüssel des Spielservers für Verkleidungen; ohne ihn gibt es die Route nicht. */
const ARENA_TOKEN = (process.env.ARENA_TOKEN || "").trim();
const ARENA_DIGEST = ARENA_TOKEN.length >= 24 ? createHash("sha256").update(ARENA_TOKEN).digest() : null;
const APP_SUBMIT_DIGEST = APP_SUBMIT_TOKEN ? createHash("sha256").update(APP_SUBMIT_TOKEN).digest() : null;
/** Einreichungen aus der App pro Minute (alle kommen vom App-Server, also von einer IP). */
const APP_RATE_PER_MINUTE = env("APP_RATE_PER_MINUTE", 60);
/** Gleichzeitige große Anfragen aus der App (Cape-Bilder im Speicher). */
const MAX_APP_BIG_BODIES = env("MAX_APP_BIG_BODIES", 4);
/** Sperre nach 10 falschen Admin- oder App-Schlüsseln. */
const ADMIN_LOCK_MS = 600_000;

/** ADMIN_TOKENS="leo:langes-geheimnis,max:anderes-geheimnis" – Name nur fürs Protokoll. */
const ADMINS = (process.env.ADMIN_TOKENS || "")
  .split(",")
  .map((entry) => entry.trim())
  .filter(Boolean)
  .map((entry) => {
    const at = entry.indexOf(":");
    const name = at > 0 ? entry.slice(0, at).trim() : "admin";
    const token = at > 0 ? entry.slice(at + 1).trim() : entry;
    return { name, digest: createHash("sha256").update(token).digest(), weak: token.length < 16 };
  });

// ------------------------------------------------------------------ Speicher

/**
 * players: uuid → { name, cape: {builtin} | {id}, updatedAt }
 * capes:   capeId → { status, width, height, submittedAt, submittedBy, submittedName,
 *                     viaLauncher?, viaApp?, reviewedAt?, reviewedBy?, reason?, approvedAt?,
 *                     reports?, hiddenByReports?, official? }
 *          viaLauncher: im Launcher (oder in der App) eingereicht – bleibt in der Warteschlange, auch ungetragen
 *          viaApp: in der Salami-App (Handy) eingereicht
 *          approvedAt: Freigabe (Reihenfolge der Galerie), bleibt beim Behalten nach Meldungen
 *          reports: offene Meldungen [{ by, name, reason, note?, at }], bis ein Admin entscheidet
 *          hiddenByReports: Zeitpunkt, an dem Meldungen das Cape versteckt haben (Status pending)
 *          official: Name im Katalog der offiziellen Capes (official-capes.json) – immer freigegeben
 *          exclusive: offizielles Cape mit Besitzerliste ("owners") – merkt sich das über Neustarts hinweg
 *          formerExclusive: war exklusiv und ist aus der Liste gefallen (oder der Eintrag ist kaputt) –
 *                    deshalb versteckt (pending), bis es zurückkommt oder ein Admin entscheidet
 */
let db = { players: {}, capes: {}, rewards: {} };

/** Hat dieser Spieler die Belohnung (oder braucht es keine)? */
function hasReward(uuid, reward) {
  return !reward || Boolean(db.rewards[uuid]?.includes(reward));
}

function loadDb() {
  mkdirSync(IMAGE_DIR, { recursive: true });
  if (!existsSync(DB_FILE)) return;
  const parsed = JSON.parse(readFileSync(DB_FILE, "utf-8"));
  db = { players: parsed.players ?? {}, capes: parsed.capes ?? {}, rewards: parsed.rewards ?? {} };
}

let saveTimer = null;
function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  const tmp = `${DB_FILE}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(db));
    renameSync(tmp, DB_FILE);
  } catch (e) {
    // z. B. Platte voll: nicht abstürzen (sonst startet systemd den Dienst immer wieder neu und
    // verliert jedes Mal die Änderungen) – die Daten bleiben im Speicher, später nochmal versuchen.
    console.error(`[salami-capes] capes.json nicht gespeichert (${e.code ?? e.message}), neuer Versuch in ${SAVE_RETRY_MS / 1000} s`);
    try {
      unlinkSync(tmp);
    } catch {}
    saveTimer = setTimeout(saveNow, SAVE_RETRY_MS);
  }
}
function scheduleSave() {
  if (!saveTimer) saveTimer = setTimeout(saveNow, 500);
}

const imagePath = (id) => join(IMAGE_DIR, `${id}.png`);

/**
 * Warteschlange sauber halten: ungeprüfte Capes, die niemand mehr trägt, verschwinden –
 * außer sie wurden ausdrücklich im Launcher eingereicht oder warten wegen Meldungen.
 */
function dropIfOrphanedPending(id) {
  const cape = db.capes[id];
  if (!cape || cape.status !== "pending" || cape.viaLauncher || cape.reports?.length || cape.formerExclusive) return;
  if (Object.values(db.players).some((p) => p.cape?.id === id)) return;
  delete db.capes[id];
  try {
    unlinkSync(imagePath(id));
  } catch {}
}

/**
 * Bild-ID → Set der Besitzer-UUIDs: exklusive offizielle Capes (official-capes.json mit "owners").
 * Wird bei jedem Laden des Cape-Katalogs neu gebaut (applyOfficialCapes).
 */
let exclusiveOwners = new Map();
/** Bild-ID → Belohnung: offizielle Capes mit "reward" (aus einem Bundle). Wie exklusive nur für, wer sie hat. */
let rewardCapes = new Map();

/**
 * Bild-ID → { frames, ms, v, file }: Animationen offizieller Capes (official.mjs, "anim"). `file` ist der
 * Streifen official-capes/<id>.anim.png, `v` sein Stand (Hash) – ändert sich der Streifen, laden die
 * Spiele ihn neu. Wird bei jedem Laden des Cape-Katalogs neu gebaut (applyOfficialCapes).
 */
let capeAnims = new Map();
/** Ein Streifen darf größer sein als ein Cape-Bild (viele Bilder untereinander). */
const MAX_ANIM_BYTES = 8 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Prüft den Streifen einer Animation gegen das Cape-Bild; Rückgabe: sein Stand (Hash). */
function checkAnimStrip(file, anim, width, height) {
  let png;
  try {
    png = readFileSync(file);
  } catch {
    throw new PngError("Animation: Streifen fehlt");
  }
  if (png.length < 33 || png.length > MAX_ANIM_BYTES) throw new PngError("Animation: Streifen leer oder größer als 8 MiB");
  if (!png.subarray(0, 8).equals(PNG_SIGNATURE) || png.toString("latin1", 12, 16) !== "IHDR") {
    throw new PngError("Animation: Streifen ist kein PNG");
  }
  const wantWidth = (width / 64) * ANIM_UNITS_W;
  const wantHeight = (height / 32) * ANIM_UNITS_H * anim.frames;
  if (png.readUInt32BE(16) !== wantWidth || png.readUInt32BE(20) !== wantHeight) {
    throw new PngError(`Animation: Streifen muss ${wantWidth} × ${wantHeight} Pixel haben`);
  }
  return createHash("sha256").update(png).digest("hex").slice(0, 16);
}

/** Darf dieser Spieler dieses Cape (Bild-ID) tragen? Nein nur bei exklusiven Capes ohne ihn als Besitzer. */
function mayWear(uuid, id) {
  const reward = rewardCapes.get(id);
  if (reward) return hasReward(uuid, reward) && (!exclusiveOwners.has(id) || exclusiveOwners.get(id).has(uuid));
  const owners = exclusiveOwners.get(id);
  // Als exklusiv gemerkt, aber die Besitzerliste ist (noch) nicht lesbar: lieber niemand als alle
  if (!owners) return !db.capes[id]?.exclusive;
  return owners.has(uuid);
}

/** Darf dieser Spieler dieses Schild tragen? Nein, wenn es das nicht gibt, es anderen gehört oder noch verdient werden muss. */
function mayCarry(uuid, id) {
  const shield = shieldCatalog.byId.get(id);
  return !!shield && (!shield.owners || shield.owners.includes(uuid)) && hasReward(uuid, shield.reward);
}

/**
 * Verkleidungen: Wer auf dem Salami-Server einen Decknamen trägt, zeigt allen anderen zufällige frei verfügbare
 * Cosmetics statt der eigenen, sonst verrieten die ihn. UUID → { look, seed, until }. Nur im Speicher; der
 * Spielserver erneuert sie laufend, bleibt er weg, laufen sie ab. Gespeicherte Cosmetics ändern sich dabei nie.
 */
const disguises = new Map();
const DISGUISE_MS = env("DISGUISE_MS", 5 * 60_000);
const MAX_DISGUISES = 500;

/** Würfelt aus dem seed (gleicher seed = gleiches Aussehen) Teile, die jeder tragen darf und die der Spieler gerade nicht trägt. */
function drawDisguise(uuid, seed) {
  const own = JSON.stringify(db.players[uuid] ?? {});
  const bytes = createHash("sha256").update(`${uuid}:${seed}`).digest();
  let at = 0;
  const pick = (list) => (list.length ? list[bytes.readUInt16BE((at++ * 2) % 30) % list.length] : undefined);
  const free = (catalog) => catalog.items.filter((item) => !item.reward && !item.owners && !own.includes(`"${item.id}"`)).map((item) => item.id);
  const capes = [
    ...[...BUILTIN].filter((id) => !BUILTIN_REWARDS[id] && db.players[uuid]?.cape?.builtin !== id).map((builtin) => ({ builtin })),
    ...officialCatalog.items.filter((item) => !item.reward && !item.owners && mayWear(null, item.cape) && db.capes[item.cape]?.status === "approved" && db.players[uuid]?.cape?.id !== item.cape).map((item) => ({ id: item.cape })),
  ];
  const hat = pick(free(hatCatalog).filter((id) => !buddyCatalog.ids.has(id)));
  const belt = pick(free(beltCatalog));
  const wings = pick(free(wingsCatalog));
  const buddy = pick(free(buddyCatalog));
  const cape = pick(capes);
  const dice = bytes[31];
  return {
    ...cape,
    ...(hat ? { hat, hats: [hat] } : {}),
    ...(belt && dice & 1 ? { belt, belts: [belt] } : {}),
    ...(wings && dice & 2 ? { wings } : {}),
    ...(buddy && dice & 4 ? { buddy: { id: buddy, place: "shoulder" }, buddies: [{ id: buddy, place: "shoulder" }] } : {}),
  };
}

function dropDisguise(uuid) {
  if (disguises.delete(uuid)) broadcast(uuid, visibleCape(db.players[uuid], uuid));
}

setInterval(() => {
  const now = Date.now();
  for (const [uuid, { until }] of disguises) if (until < now) dropDisguise(uuid);
}, Math.min(DISGUISE_MS, 10_000)).unref();

/** POST /v1/arena/disguise {"uuid","seed"}: verkleiden oder verlängern, seed null = ablegen. Nur der Spielserver (ARENA_TOKEN). */
function hasArenaKey(req) {
  const header = req.headers.authorization ?? "";
  const digest = createHash("sha256").update(header.startsWith("Bearer ") ? header.slice(7).trim() : "").digest();
  return Boolean(ARENA_DIGEST && timingSafeEqual(digest, ARENA_DIGEST));
}

async function handleDisguise(req, res) {
  if (!hasArenaKey(req)) {
    req.resume();
    throw new HttpError(401, "falscher Schlüssel");
  }
  const body = await readJson(req, MAX_SMALL_BODY);
  const uuid = typeof body.uuid === "string" ? body.uuid.toLowerCase() : "";
  if (!UUID.test(uuid)) throw new HttpError(400, "uuid fehlt oder ist ungültig");
  if (body.seed === null) {
    dropDisguise(uuid);
    return send(res, 200, { look: null });
  }
  if (typeof body.seed !== "string" || !body.seed || body.seed.length > 64) throw new HttpError(400, "seed fehlt oder ist ungültig");
  const old = disguises.get(uuid);
  if (!old && disguises.size >= MAX_DISGUISES) throw new HttpError(503, "zu viele Verkleidungen");
  const look = old?.seed === body.seed ? old.look : drawDisguise(uuid, body.seed);
  disguises.set(uuid, { look, seed: body.seed, until: Date.now() + DISGUISE_MS });
  if (old?.look !== look) broadcast(uuid, look);
  send(res, 200, { look });
}

/** Was andere Spieler von diesem Spieler (uuid) sehen (oder null). */
function visibleCape(player, uuid) {
  const disguise = disguises.get(uuid);
  if (disguise) return disguise.look;
  if (!player) return null;
  let cape = null;
  if (player.cape?.builtin) cape = { builtin: currentBuiltin(player.cape.builtin) };
  else if (player.cape?.id && db.capes[player.cape.id]?.status === "approved" && mayWear(uuid, player.cape.id)) {
    // Exklusives Cape ohne Besitzer zu sein: unsichtbar, die Daten des Spielers bleiben aber stehen
    cape = { id: player.cape.id };
  }
  // Hut, Gürtel, Flügel, Schild, Mini Me und Buddy (Cosmetics) reisen im selben Objekt mit; ältere Clients lesen nur, was sie kennen
  const extras = {
    ...(player.hat ? { hat: player.hat } : {}),
    ...(player.belt ? { belt: player.belt } : {}),
    ...(player.wings ? { wings: player.wings } : {}),
    ...(player.shield && mayCarry(uuid, player.shield) ? { shield: player.shield } : {}),
    ...(player.minime ? { minime: { name: player.minime.name, place: player.minime.place } } : {}),
    ...(player.buddy ? { buddy: { id: player.buddy.id, place: player.buddy.place } } : {}),
    ...(player.hats ? { hats: player.hats } : {}),
    ...(player.belts ? { belts: player.belts } : {}),
    ...(player.buddies ? { buddies: player.buddies.map(({ id, place }) => ({ id, place })) } : {}),
  };
  return Object.keys(extras).length ? { ...cape, ...extras } : cape;
}

/** Mini Me aus der Anfrage: {name, place} oder null (fehlt oder ungültig). */
function parseMiniMe(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { name, place } = value;
  if (typeof name !== "string" || !MC_NAME.test(name)) return null;
  if (typeof place !== "string" || !MINIME_PLACES.has(place)) return null;
  return { name, place };
}

/** Buddy aus der Anfrage: {id, place} oder null (fehlt, unbekannt oder ungültig). */
function parseBuddyWish(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { id, place } = value;
  if (typeof id !== "string" || !buddyCatalog.ids.has(id)) return null;
  if (typeof place !== "string" || !BUDDY_PLACES.has(place)) return null;
  return { id, place };
}

/** So viele Einträge einer Liste werden höchstens angesehen (auch ungültige). */
const MAX_WORN_READ = 16;
const MAX_WORN = { hats: 3, belts: 4, buddies: 3 };

/**
 * Mehrere Cosmetics zugleich: geht die Liste der Reihe nach durch und nimmt, was `read` anerkennt (sonst null) und
 * sich mit dem schon Genommenen verträgt. Alles andere fällt still weg. → null, wenn es keine Liste ist.
 */
function parseWorn(list, max, read, clash) {
  if (!Array.isArray(list)) return null;
  const worn = [];
  for (const raw of list.slice(0, MAX_WORN_READ)) {
    if (worn.length >= max) break;
    const item = read(raw);
    if (item && !worn.some((other) => other.id === item.id || clash(other, item))) worn.push(item);
  }
  return worn;
}

// ------------------------------------------------------------------ Hilfen

function clientIp(req) {
  if (TRUST_PROXY) {
    const xff = req.headers["x-forwarded-for"];
    if (typeof xff === "string" && xff.length > 0) {
      const parts = xff.split(",");
      return parts[parts.length - 1].trim();
    }
  }
  return req.socket.remoteAddress ?? "unknown";
}

/** So oft darf ein Spieler pro Minute ein Cape-Bild auspacken lassen. */
const DECODES_PER_MINUTE = env("DECODES_PER_MINUTE", 20);
/** Nimmt ein Empfänger so lange kein Byte ab, wird die Bild-Übertragung beendet. */
const IMAGE_STALL_MS = env("IMAGE_STALL_MS", 30_000);

/** bucket:ip → { windowStart, count } */
const rate = new Map();
function rateLimited(bucket, ip, limit, windowMs = 60_000, now = Date.now()) {
  const key = `${bucket}:${ip}`;
  const r = rate.get(key);
  if (!r || now - r.windowStart > windowMs) {
    rate.set(key, { windowStart: now, count: 1, windowMs });
    return false;
  }
  r.count += 1;
  return r.count > limit;
}

/** Hält in `log` (uuid → Zeitpunkte) nur die letzten 24 h; true, solange `limit` nicht erreicht ist. */
function underDailyLimit(log, uuid, limit, now = Date.now()) {
  const recent = (log.get(uuid) ?? []).filter((t) => now - t < 86_400_000);
  log.set(uuid, recent);
  return recent.length < limit;
}

/** uuid → Zeitpunkte neuer Einreichungen (letzte 24 h) */
const uploads = new Map();
const uploadAllowed = (uuid) => underDailyLimit(uploads, uuid, UPLOADS_PER_DAY);
/** uuid → Zeitpunkte eigener Meldungen (letzte 24 h) */
const reportLog = new Map();

/** serverId → { expires, ip } in der Reihenfolge der Ausgabe (gleiche Laufzeit: die ältesten vorn) */
const challenges = new Map();
/** IP (IPv6: /64) → Zahl offener Challenges */
const challengesPerIp = new Map();

/** Nimmt eine Challenge aus der Tabelle. → ihr Eintrag oder undefined */
function takeChallenge(serverId) {
  const entry = challenges.get(serverId);
  if (!entry) return undefined;
  challenges.delete(serverId);
  const left = (challengesPerIp.get(entry.ip) ?? 1) - 1;
  if (left > 0) challengesPerIp.set(entry.ip, left);
  else challengesPerIp.delete(entry.ip);
  return entry;
}

/** Abgelaufene Challenges weg – nur vorn, wo die ältesten stehen, deshalb auch bei vielen schnell. */
function sweepChallenges(now = Date.now()) {
  for (const [id, entry] of challenges) {
    if (entry.expires >= now) break;
    takeChallenge(id);
  }
}

function sweep(now = Date.now()) {
  sweepChallenges(now);
  for (const [key, r] of rate) if (now - r.windowStart > r.windowMs) rate.delete(key);
  for (const log of [uploads, reportLog]) {
    for (const [uuid, list] of log) if (!list.some((t) => now - t < 86_400_000)) log.delete(uuid);
  }
  for (const [ip, f] of adminFailures) if (now - f.since >= ADMIN_LOCK_MS) adminFailures.delete(ip);
  for (const [ip, f] of appFailures) if (now - f.since >= ADMIN_LOCK_MS) appFailures.delete(ip);
  sweepEmoteSessions(now);
  friends.sweep(now);
  shares.sweep(now);
}

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
};

// ------------------------------------------------------------------ Beta-Tester
// Wer Beta-Updates des Launchers bekommen darf: DATA_DIR/beta-testers.json,
// {"testers": {"<uuid>": "Name"}, "owners": {"<uuid>": "Name"}}. Owner bekommen jeden Build sofort
// (Kanal `owner`), Tester einmal pro Stunde (Kanal `beta`); Owner sind immer auch Tester.
// Die Datei pflegt der Betreiber (scripts/beta-testers.mjs); sie wird bei Änderung neu gelesen.
// Der Launcher fragt nur „darf diese UUID?“ – die Liste selbst gibt der Server nicht heraus.
const BETA_FILE = join(DATA_DIR, "beta-testers.json");
let betaTesters = { mtime: -1, uuids: new Set(), owners: new Set() };
function betaAccess(uuid) {
  let mtime = 0;
  try {
    mtime = statSync(BETA_FILE).mtimeMs;
  } catch {
    return { beta: false, owner: false }; // keine Datei = niemand
  }
  if (mtime !== betaTesters.mtime) {
    const uuids = new Set();
    const owners = new Set();
    try {
      const file = JSON.parse(readFileSync(BETA_FILE, "utf8"));
      for (const [list, into] of [[file.testers, uuids], [file.owners, owners]]) {
        for (const key of Object.keys(list && typeof list === "object" ? list : {})) {
          const id = key.toLowerCase();
          if (UUID.test(id)) into.add(id);
        }
      }
    } catch (e) {
      console.error(`[salami-capes] beta-testers.json unlesbar: ${e.message}`);
    }
    betaTesters = { mtime, uuids, owners };
  }
  const owner = betaTesters.owners.has(uuid);
  return { beta: owner || betaTesters.uuids.has(uuid), owner };
}

// ------------------------------------------------------------------ Prüfer
// Wer Capes im Launcher prüfen darf: DATA_DIR/cape-reviewers.json, {"reviewers": {"<uuid>": "Name"}}. Die Datei
// pflegt der Betreiber (cape-reviewers.mjs); sie wird bei Änderung neu gelesen.
const REVIEWER_FILE = join(DATA_DIR, "cape-reviewers.json");
const REVIEW_SESSION_MS = 12 * 3_600_000;
const MAX_REVIEW_SESSIONS_PER_PLAYER = 5;
let reviewers = { mtime: -1, names: new Map() };
function reviewerName(uuid) {
  const mtime = statSync(REVIEWER_FILE, { throwIfNoEntry: false })?.mtimeMs;
  if (mtime === undefined) return null; // keine Datei = niemand
  if (mtime !== reviewers.mtime) {
    const names = new Map();
    try {
      const list = JSON.parse(readFileSync(REVIEWER_FILE, "utf8")).reviewers;
      for (const [key, name] of Object.entries(list && typeof list === "object" ? list : {})) {
        if (UUID.test(key.toLowerCase())) names.set(key.toLowerCase(), String(name).slice(0, 40));
      }
    } catch (e) {
      console.error(`[salami-capes] cape-reviewers.json unlesbar: ${e.message}`);
    }
    reviewers = { mtime, names };
  }
  return reviewers.names.get(uuid) ?? null;
}

/** Vorsatz der Prüfer-Token: Ein abgelaufenes zählt damit nicht als Rateversuch am Admin-Schlüssel. */
const REVIEW_TOKEN = "review-";
/** Hash des Tokens → { uuid, expires }, älteste zuerst */
const reviewSessions = new Map();

async function handleReviewSession(req, res) {
  const body = await readJson(req, MAX_SMALL_BODY);
  const { uuid, name } = await verifyPlayer(body.name, body.serverId);
  if (reviewerName(uuid) === null) throw new HttpError(403, "Dieses Konto prüft keine Capes");
  const mine = [];
  for (const [hash, session] of reviewSessions) {
    if (session.expires < Date.now()) reviewSessions.delete(hash);
    else if (session.uuid === uuid) mine.push(hash);
  }
  for (const hash of mine.slice(0, Math.max(0, mine.length - MAX_REVIEW_SESSIONS_PER_PLAYER + 1))) reviewSessions.delete(hash);
  const token = REVIEW_TOKEN + randomBytes(24).toString("base64url");
  reviewSessions.set(tokenHash(token), { uuid, expires: Date.now() + REVIEW_SESSION_MS });
  send(res, 200, { token, uuid, name });
}

/** Name des Prüfers zu einem Token aus dem Launcher oder null */
function sessionReviewer(token) {
  const session = reviewSessions.get(tokenHash(token));
  if (!session || session.expires < Date.now()) return null;
  const name = reviewerName(session.uuid);
  return name === null ? null : `${name} (Launcher)`;
}

function send(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(json),
  });
  res.end(json);
}

function sendFile(res, data, type, cache) {
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    "Content-Type": type,
    "Cache-Control": cache,
    "Content-Length": data.length,
  });
  res.end(data);
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Liest den Körper (höchstens `limit` Bytes, höchstens BODY_TIMEOUT_MS lang) in den Speicher. */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers["content-length"]);
    if (Number.isFinite(declared) && declared > limit) {
      reject(new HttpError(413, "Anfrage zu groß"));
      req.resume();
      return;
    }
    let body = new BodyBuffer();
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        body = null;
        reject(error);
      } else {
        resolve(value);
      }
    };
    // Wer den Körper absichtlich langsam (oder gar nicht) schickt, hält sonst Speicher und Verbindung fest.
    const timer = setTimeout(() => {
      finish(new HttpError(408, "Anfrage kam zu langsam an"));
      req.destroy();
    }, BODY_TIMEOUT_MS);
    req.on("data", (chunk) => {
      if (settled) return;
      if (body.size + chunk.length > limit) {
        finish(new HttpError(413, "Anfrage zu groß"));
        req.destroy();
        return;
      }
      body.push(chunk);
    });
    req.on("end", () => finish(null, body?.done()));
    req.on("error", () => finish(new HttpError(400, "Anfrage abgebrochen")));
    req.on("close", () => {
      if (!req.complete) finish(new HttpError(400, "Anfrage abgebrochen"));
    });
  });
}

async function readJson(req, limit) {
  const body = await readBody(req, limit);
  try {
    const value = JSON.parse(body.toString("utf-8"));
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch {}
  throw new HttpError(400, "ungültiges JSON");
}

/** Plätze für große Anfragen: nach der Anmeldung je Spieler einer, ohne Anmeldung wenige je IP (MAX_BIG_BODIES). */
const bigBodies = new Slots(MAX_BIG_BODIES, 1);
const anonBigBodies = new Slots(MAX_ANON_BIG_BODIES, MAX_ANON_BIG_BODIES_PER_IP);

/**
 * Liest eine Anfrage, die ein Cape-Bild enthalten kann. Neuere Clients schicken die Anmeldung zusätzlich als
 * Kopfzeilen (X-Salami-Name, X-Salami-Server-Id): dann fragt der Server Mojang, bevor er den Körper liest.
 * Ältere Clients haben sie nur im Körper – für sie gibt es nur wenige Plätze je IP.
 * → { body, player } – player ist null, wenn die Anmeldung noch aus dem Körper geprüft werden muss
 */
async function readUpload(req, ip) {
  const name = req.headers["x-salami-name"];
  const serverId = req.headers["x-salami-server-id"];
  let player = null;
  if (name !== undefined || serverId !== undefined) {
    try {
      player = await verifyPlayer(name, serverId);
    } catch (e) {
      req.resume();
      throw e;
    }
  }
  const declared = Number(req.headers["content-length"]);
  if (Number.isFinite(declared) && declared <= MAX_SMALL_BODY) return { body: await readJson(req, MAX_SMALL_BODY), player };
  const release = player ? bigBodies.acquire(player.uuid) : anonBigBodies.acquire(ip);
  if (!release) {
    req.resume();
    throw new HttpError(503, "gerade zu viele Uploads, bitte gleich nochmal versuchen");
  }
  try {
    return { body: await readJson(req, MAX_UPLOAD_BODY), player };
  } finally {
    release();
  }
}

const dashed = (hex) =>
  `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`.toLowerCase();

// ------------------------------------------------------------------ Anmeldung (Mojang)

/** Neue Challenge für diese IP (schon als ipBucket). → serverId `salami-` + 32 Hex-Zeichen */
function newChallenge(ip, now = Date.now()) {
  if ((challengesPerIp.get(ip) ?? 0) >= MAX_CHALLENGES_PER_IP || challenges.size >= MAX_CHALLENGES) sweepChallenges(now);
  if ((challengesPerIp.get(ip) ?? 0) >= MAX_CHALLENGES_PER_IP) throw new HttpError(429, "zu viele Anmeldungen, kurz warten");
  if (challenges.size >= MAX_CHALLENGES) throw new HttpError(503, "gerade zu viele Anmeldungen");
  const serverId = `${CHALLENGE_PREFIX}${randomBytes(16).toString("hex")}`;
  challenges.set(serverId, { expires: now + CHALLENGE_TTL_MS, ip });
  challengesPerIp.set(ip, (challengesPerIp.get(ip) ?? 0) + 1);
  return serverId;
}

/** Prüft bei Mojang, ob dieser Spieler die serverId gerade angemeldet hat. → { uuid, name } */
async function verifyPlayer(name, serverId) {
  if (typeof name !== "string" || !PLAYER_NAME.test(name) || typeof serverId !== "string") {
    throw new HttpError(400, "name oder serverId fehlt");
  }
  const entry = takeChallenge(serverId); // nur einmal verwendbar
  if (!entry || entry.expires < Date.now()) throw new HttpError(401, "Anmeldung abgelaufen, bitte neu versuchen");

  const url = `${MOJANG_SESSION_URL}/session/minecraft/hasJoined?username=${encodeURIComponent(name)}&serverId=${encodeURIComponent(serverId)}`;
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  } catch {
    throw new HttpError(503, "Mojang ist gerade nicht erreichbar");
  }
  if (response.status === 204 || response.status === 403) throw new HttpError(401, "Anmeldung bei Mojang fehlgeschlagen");
  if (!response.ok) throw new HttpError(503, "Mojang ist gerade nicht erreichbar");
  const profile = await response.json().catch(() => null);
  if (!profile || typeof profile.id !== "string" || !/^[0-9a-fA-F]{32}$/.test(profile.id)) {
    throw new HttpError(401, "Anmeldung bei Mojang fehlgeschlagen");
  }
  return { uuid: dashed(profile.id), name: typeof profile.name === "string" ? profile.name : name };
}

// ------------------------------------------------------------------ Spieler-API

/** Prüft ein eingereichtes Bild (Base64-PNG) und legt es bei Bedarf neu in die Warteschlange. → capeId */
function storeCape(pngBase64, uuid, name, now) {
  const png = Buffer.from(pngBase64, "base64");
  if (png.length === 0 || png.length > MAX_PNG_BYTES) throw new HttpError(413, "Bild größer als 4 MiB");
  // Auspacken kostet Rechenzeit, auch bei schon bekannten Bildern
  if (rateLimited("decode", uuid, DECODES_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen, bitte kurz warten");
  let decoded;
  try {
    decoded = decodeCape(png);
  } catch (e) {
    throw new HttpError(422, e instanceof PngError ? e.message : "Bild konnte nicht gelesen werden");
  }
  const id = capeId(decoded.width, decoded.height, decoded.rgba);
  // Exklusives offizielles Cape: dasselbe Bild hat dieselbe ID, also darf es auch hochgeladen nur der Besitzer
  if (!mayWear(uuid, id)) throw new HttpError(403, rewardCapes.has(id) ? "Dieses Cape gibt es nur als Belohnung aus einem Bundle oder im Punkte-Shop" : "Dieses Cape gehört anderen Spielern");
  if (!db.capes[id]) {
    if (!uploadAllowed(uuid)) throw new HttpError(429, "heute schon zu viele neue Capes eingereicht");
    const pending = Object.values(db.capes).filter((c) => c.status === "pending").length;
    if (pending >= MAX_PENDING) throw new HttpError(503, "Prüf-Warteschlange ist voll, bitte später nochmal");
    writeFileSync(imagePath(id), encodeRgba(decoded.width, decoded.height, decoded.rgba));
    db.capes[id] = {
      status: "pending",
      width: decoded.width,
      height: decoded.height,
      submittedAt: now,
      submittedBy: uuid,
      submittedName: name,
    };
    uploads.get(uuid).push(Date.now());
    console.log(`[salami-capes] neues Cape ${id.slice(0, 12)} von ${name} wartet auf Prüfung`);
  }
  return id;
}

/** Antwort mit dem Prüfstatus eines Capes. */
function capeResult(id) {
  const entry = db.capes[id];
  return { status: entry.status, id, ...(entry.status === "rejected" && entry.reason ? { reason: entry.reason } : {}) };
}

async function handleSetCape(req, res, ip) {
  const { body, player } = await readUpload(req, ip);
  const { uuid, name } = player ?? (await verifyPlayer(body.name, body.serverId));
  const previous = db.players[uuid]?.cape?.id;
  const visibleBefore = JSON.stringify(visibleCape(db.players[uuid], uuid));
  const cape = body.cape ?? null;
  // Hut, Gürtel, Flügel, Schild, Mini Me und Buddy: Unbekanntes (neuere Clients) einfach ignorieren statt die Anfrage abzulehnen
  // Ebenso, was der Spieler noch nicht verdient hat: ältere Clients kennen "reward" nicht und fragen trotzdem danach
  const earned = (catalog, id) => typeof id === "string" && catalog.ids.has(id) && hasReward(uuid, catalog.byId.get(id).reward);
  const entry = (catalog) => (id) => (earned(catalog, id) ? catalog.byId.get(id) : null);
  // Listen (mehrere Teile zugleich) gehen vor; ohne sie gilt das einzelne Feld, und eine alte Liste ist damit weg
  const hats = parseWorn(body.hats, MAX_WORN.hats, entry(hatCatalog), hatsClash);
  const belts = parseWorn(body.belts, MAX_WORN.belts, entry(beltCatalog), beltsClash);
  const oneHat = earned(hatCatalog, body.hat) ? body.hat : null;
  // ohne echten Hut darf das einzelne Feld einen Buddy als Schulter-Hut nennen: so sehen ihn ältere Spiele
  const shoulderHat = oneHat && hatSlot(hatCatalog.byId.get(oneHat)) === "shoulder" ? oneHat : null;
  const hat = hats ? ((hats.find((item) => hatSlot(item) === "head") ?? hats[0])?.id ?? shoulderHat) : oneHat;
  const belt = belts ? (belts[0]?.id ?? null) : earned(beltCatalog, body.belt) ? body.belt : null;
  const wings = earned(wingsCatalog, body.wings) ? body.wings : null;
  const shield = typeof body.shield === "string" && mayCarry(uuid, body.shield) ? body.shield : null;
  const minime = parseMiniMe(body.minime);
  const readBuddy = (raw) => {
    const wish = parseBuddyWish(raw);
    return wish && earned(buddyCatalog, wish.id) ? wish : null;
  };
  const buddies = parseWorn(body.buddies, MAX_WORN.buddies, readBuddy, (a, b) => a.place === b.place);
  const buddy = buddies ? (buddies[0] ?? null) : readBuddy(body.buddy);
  const withHat = (player) => ({
    ...player,
    ...(hat ? { hat } : {}),
    ...(belt ? { belt } : {}),
    ...(wings ? { wings } : {}),
    ...(shield ? { shield } : {}),
    ...(minime ? { minime } : {}),
    ...(buddy ? { buddy } : {}),
    ...(hats?.length ? { hats: hats.map((item) => item.id) } : {}),
    ...(belts?.length ? { belts: belts.map((item) => item.id) } : {}),
    ...(buddies?.length ? { buddies } : {}),
  });
  const now = new Date().toISOString();
  let result;

  if (cape === null) {
    if (hat || belt || wings || shield || minime || buddy) db.players[uuid] = withHat({ name, updatedAt: now });
    else delete db.players[uuid];
    result = { status: "none" };
  } else if (typeof cape.builtin === "string") {
    const builtin = currentBuiltin(cape.builtin);
    if (!BUILTIN.has(builtin)) throw new HttpError(400, "unbekanntes Cape");
    if (!hasReward(uuid, BUILTIN_REWARDS[builtin])) throw new HttpError(403, "Dieses Cape gibt es nur als Belohnung einer Special Quest");
    db.players[uuid] = withHat({ name, cape: { builtin }, updatedAt: now });
    result = { status: "approved", builtin };
  } else if (typeof cape.png === "string") {
    const id = storeCape(cape.png, uuid, name, now);
    db.players[uuid] = withHat({ name, cape: { id }, updatedAt: now });
    result = capeResult(id);
  } else {
    throw new HttpError(400, "cape muss null, {builtin} oder {png} sein");
  }

  if (previous && previous !== result.id) dropIfOrphanedPending(previous);
  scheduleSave();
  const visibleAfter = visibleCape(db.players[uuid], uuid);
  if (JSON.stringify(visibleAfter) !== visibleBefore) broadcast(uuid, visibleAfter);
  send(res, 200, result);
}

/**
 * Eigenes Cape zur Prüfung einreichen, ohne das getragene Cape zu ändern (Launcher und App).
 * via: "app" merkt sich zusätzlich, dass es aus der Handy-App kam (Anzeige auf der Prüf-Webseite).
 */
function submitCape(res, png, uuid, name, via) {
  if (typeof png !== "string") throw new HttpError(400, "png fehlt");
  const id = storeCape(png, uuid, name, new Date().toISOString());
  const cape = db.capes[id];
  if (cape.status === "pending") {
    cape.viaLauncher = true; // bleibt in der Warteschlange, auch ungetragen
    if (via === "app") cape.viaApp = true;
  }
  scheduleSave();
  send(res, 200, capeResult(id));
}

/** Launcher: eigenes Cape gleich nach dem Hinzufügen einreichen – das getragene Cape bleibt. */
async function handleSubmit(req, res, ip) {
  const { body, player } = await readUpload(req, ip);
  if (typeof body.png !== "string") throw new HttpError(400, "png fehlt");
  const { uuid, name } = player ?? (await verifyPlayer(body.name, body.serverId));
  submitCape(res, body.png, uuid, name, "launcher");
}

/** ip → { since, count }: falsche App-Schlüssel, nach 10 ist die IP 10 Minuten gesperrt. */
const appFailures = new Map();
const appBigBodies = new Slots(MAX_APP_BIG_BODIES, MAX_APP_BIG_BODIES);

/** true, wenn die Anfrage den richtigen Schlüssel des App-Servers trägt (zeitkonstant über SHA-256-Hashes). */
function hasAppKey(req) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const digest = createHash("sha256").update(token).digest();
  return Boolean(token && APP_SUBMIT_DIGEST && timingSafeEqual(digest, APP_SUBMIT_DIGEST));
}

/**
 * Drossel der App-Schnittstelle. Aufrufe mit richtigem Schlüssel zählen getrennt von allen anderen: Der App-Server
 * ruft von 127.0.0.1 auf und teilte sich das Kontingent sonst mit jedem Programm auf diesem Rechner – 60 Aufrufe
 * ohne Schlüssel hätten die App für alle ausgesperrt.
 */
function appRateLimited(bucket, req, ip) {
  return rateLimited(hasAppKey(req) ? `${bucket}:ok` : bucket, ip, APP_RATE_PER_MINUTE);
}

/** Prüft den Schlüssel des App-Servers. */
function authenticateApp(req, ip, now = Date.now()) {
  const failures = appFailures.get(ip);
  const locked = failures && now - failures.since < ADMIN_LOCK_MS && failures.count >= 10;
  const richtig = hasAppKey(req);
  // Wie bei authenticateAdmin: Ein richtiger, langer Schlüssel gilt auch während einer Sperre. Der App-Server
  // ruft von 127.0.0.1 auf und teilt sich den Zähler mit jedem Programm auf diesem Rechner; ohne diese Ausnahme
  // könnten zehn falsche Versuche von dort die App für alle aussperren. Erraten lässt sich ein solcher Schlüssel nicht.
  if (richtig && (!locked || APP_SUBMIT_TOKEN.length >= 24)) return;
  if (locked) throw new HttpError(429, "zu viele Fehlversuche, bitte 10 Minuten warten");
  if (!failures || now - failures.since >= ADMIN_LOCK_MS) appFailures.set(ip, { since: now, count: 1 });
  else failures.count += 1;
  throw new HttpError(401, "falscher App-Schlüssel");
}

/** Salami-App: der App-Server schaltet eine Belohnung frei (Special Quest abgeholt). */
async function handleAppReward(req, res, ip) {
  try {
    authenticateApp(req, ip);
  } catch (e) {
    req.resume();
    throw e;
  }
  const body = await readJson(req, MAX_SMALL_BODY);
  const uuid = typeof body.uuid === "string" ? body.uuid.toLowerCase() : "";
  if (!UUID.test(uuid)) throw new HttpError(400, "uuid fehlt oder ist ungültig");
  if (typeof body.reward !== "string" || !REWARD_ID.test(body.reward)) throw new HttpError(400, "reward fehlt oder ist ungültig");
  const list = (db.rewards[uuid] ??= []);
  if (!list.includes(body.reward)) {
    list.push(body.reward);
    scheduleSave();
    console.log(`[salami-capes] Belohnung ${body.reward} für ${uuid} freigeschaltet`);
    // Trägt er schon ein Cape, das erst diese Belohnung freischaltet, sehen die anderen es jetzt
    const player = db.players[uuid];
    if (player?.cape?.id && rewardCapes.get(player.cape.id) === body.reward) broadcast(uuid, visibleCape(player, uuid));
  }
  send(res, 200, { rewards: list });
}

/** Salami-App: der App-Server meldet einen gekoppelten Spieler bei Freunde und Chat an (uuid/name verbürgt er). */
async function handleAppFriendsSession(req, res, ip) {
  try {
    authenticateApp(req, ip);
  } catch (e) {
    req.resume();
    throw e;
  }
  const body = await readJson(req, MAX_SMALL_BODY);
  const uuid = typeof body.uuid === "string" ? body.uuid.toLowerCase() : "";
  if (!UUID.test(uuid)) throw new HttpError(400, "uuid fehlt oder ist ungültig");
  if (typeof body.name !== "string" || !PLAYER_NAME.test(body.name)) throw new HttpError(400, "name fehlt oder ist ungültig");
  send(res, 200, friends.appSession(uuid, body.name, appDevice(body)));
}

/** Gerätekennung vom App-Server (darf fehlen, z. B. solange er noch die alte Fassung ist). */
function appDevice(body) {
  if (body.deviceId === undefined) return undefined;
  if (typeof body.deviceId !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(body.deviceId)) throw new HttpError(400, "deviceId ist ungültig");
  return body.deviceId;
}

/** Salami-App: Handy entfernt oder Konto gelöscht – die Freunde-Anmeldungen enden sofort. */
async function handleAppFriendsRevoke(req, res, ip) {
  try {
    authenticateApp(req, ip);
  } catch (e) {
    req.resume();
    throw e;
  }
  const body = await readJson(req, MAX_SMALL_BODY);
  const uuid = typeof body.uuid === "string" ? body.uuid.toLowerCase() : "";
  if (!UUID.test(uuid)) throw new HttpError(400, "uuid fehlt oder ist ungültig");
  send(res, 200, { revoked: friends.revokeApp(uuid, appDevice(body)) });
}

/** Salami-App: der App-Server reicht ein Cape für einen gekoppelten Spieler ein (uuid/name verbürgt er). */
async function handleAppSubmit(req, res, ip) {
  try {
    authenticateApp(req, ip);
  } catch (e) {
    req.resume();
    throw e;
  }
  const release = appBigBodies.acquire("app");
  if (!release) {
    req.resume();
    throw new HttpError(503, "gerade zu viele Uploads, bitte gleich nochmal versuchen");
  }
  let body;
  try {
    body = await readJson(req, MAX_UPLOAD_BODY);
  } finally {
    release();
  }
  const uuid = typeof body.uuid === "string" ? body.uuid.toLowerCase() : "";
  if (!UUID.test(uuid)) throw new HttpError(400, "uuid fehlt oder ist ungültig");
  if (typeof body.name !== "string" || !PLAYER_NAME.test(body.name)) throw new HttpError(400, "name fehlt oder ist ungültig");
  submitCape(res, body.png, uuid, body.name, "app");
}

/** Schickt allen Live-Verbindungen, was Mitspieler jetzt von den Trägern dieses Capes sehen. */
function broadcastWearers(id) {
  for (const [uuid, player] of Object.entries(db.players)) {
    if (player.cape?.id === id) broadcast(uuid, visibleCape(player, uuid));
  }
}

/**
 * Launcher: ein freigegebenes Cape melden, das gegen die Cape-Regeln verstößt. Angemeldet wird
 * wie beim Einreichen, damit jede Meldung zu einem echten Account gehört und niemand mit
 * vielen Anfragen Capes verstecken kann. Ab REPORTS_TO_HIDE Meldungen verschiedener Spieler
 * geht das Cape zurück in die Warteschlange (für alle unsichtbar, nicht in der Galerie), bis
 * ein Admin es behält oder sperrt.
 */
async function handleReport(req, res) {
  const body = await readJson(req, MAX_SMALL_BODY);
  const id = typeof body.id === "string" ? body.id : "";
  if (!CAPE_ID.test(id)) throw new HttpError(400, "id fehlt");
  if (!REPORT_REASONS.includes(body.reason)) throw new HttpError(400, "unbekannter Grund");
  const note = typeof body.note === "string" ? body.note.trim().slice(0, MAX_REPORT_NOTE) : "";
  const { uuid, name } = await verifyPlayer(body.name, body.serverId);

  const cape = db.capes[id];
  if (!cape || (cape.status !== "approved" && !cape.hiddenByReports)) {
    throw new HttpError(404, "das Cape ist nicht (mehr) freigegeben");
  }
  if (cape.official) throw new HttpError(409, "offizielle Capes können nicht gemeldet werden");
  cape.reports ??= [];
  if (cape.reports.some((report) => report.by === uuid)) return send(res, 200, { status: "already_reported" });
  if (!underDailyLimit(reportLog, uuid, REPORTS_PER_DAY)) throw new HttpError(429, "heute schon zu viele Capes gemeldet");
  reportLog.get(uuid).push(Date.now());

  const now = new Date().toISOString();
  cape.reports.push({ by: uuid, name, reason: body.reason, ...(note ? { note } : {}), at: now });
  console.log(`[salami-capes] Cape ${id.slice(0, 12)} gemeldet von ${name} (${body.reason}), ${cape.reports.length} offen`);
  // Wer schon einmal gemeldet hat, bevor ein Admin „Behalten“ wählte, landet wieder unter „Gemeldet“, versteckt
  // das Cape aber nicht noch einmal – sonst hielten drei Accounts ein erlaubtes Cape dauerhaft unsichtbar.
  const fresh = cape.reports.filter((report) => !cape.dismissedReporters?.includes(report.by)).length;
  if (cape.status === "approved" && fresh >= REPORTS_TO_HIDE) {
    cape.approvedAt ??= cape.reviewedAt ?? cape.submittedAt;
    cape.status = "pending";
    cape.hiddenByReports = now;
    broadcastWearers(id);
    console.log(`[salami-capes] Cape ${id.slice(0, 12)} nach ${cape.reports.length} Meldungen versteckt, wartet auf Prüfung`);
  }
  scheduleSave();
  send(res, 200, { status: "reported" });
}

async function handleLookup(req, res) {
  const body = await readJson(req, MAX_SMALL_BODY);
  if (!Array.isArray(body.uuids) || body.uuids.length > MAX_LOOKUP) throw new HttpError(400, "uuids fehlt oder zu lang");
  const capes = {};
  for (const raw of body.uuids) {
    if (typeof raw !== "string") continue;
    const uuid = raw.toLowerCase();
    if (!UUID.test(uuid)) continue;
    // Cracked-Server (Offline-Modus): dort trägt jeder die aus dem Namen berechnete UUID
    const real = db.players[uuid] ? uuid : offlineIndex().get(uuid);
    const cape = real || disguises.has(uuid) ? visibleCape(db.players[real], real ?? uuid) : undefined;
    if (cape) capes[uuid] = cape;
  }
  send(res, 200, { capes });
}

let salamiOfflineCache = { at: 0, map: new Map() };
/** Wie offlineIndex, aber für alle, die sich je beim Freunde-Server angemeldet haben. */
function salamiOfflineIndex() {
  const now = Date.now();
  if (now - salamiOfflineCache.at > 30_000) {
    const map = new Map();
    for (const [uuid, name] of friends.userNames()) if (typeof name === "string" && name) map.set(offlineUuid(name), uuid);
    salamiOfflineCache = { at: now, map };
  }
  return salamiOfflineCache.map;
}

async function handleSalamiUsers(req, res) {
  const body = await readJson(req, MAX_SMALL_BODY);
  if (!Array.isArray(body.uuids) || body.uuids.length > MAX_LOOKUP) throw new HttpError(400, "uuids fehlt oder zu lang");
  const now = Date.now(), users = [];
  for (const raw of body.uuids) {
    if (typeof raw !== "string") continue;
    const uuid = raw.toLowerCase();
    if (!UUID.test(uuid)) continue;
    const real = friends.isSalamiPlayer(uuid, now) ? uuid : salamiOfflineIndex().get(uuid);
    if (real && friends.isSalamiPlayer(real, now)) users.push(uuid);
  }
  send(res, 200, { users });
}

/** UUID, die ein Offline-Server für diesen Namen vergibt (wie Java UUID.nameUUIDFromBytes). */
function offlineUuid(name) {
  const b = createHash("md5").update("OfflinePlayer:" + name, "utf8").digest();
  b[6] = (b[6] & 0x0f) | 0x30;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

let offlineCache = { at: 0, map: new Map() };
/** Offline-UUID → echte UUID aller bekannten Spieler, höchstens alle 30 s neu berechnet. */
function offlineIndex() {
  const now = Date.now();
  if (now - offlineCache.at > 30_000) {
    const map = new Map();
    for (const [uuid, player] of Object.entries(db.players)) {
      if (typeof player?.name === "string" && player.name) map.set(offlineUuid(player.name), uuid);
    }
    offlineCache = { at: now, map };
  }
  return offlineCache.map;
}

async function handleStatus(req, res) {
  const body = await readJson(req, MAX_SMALL_BODY);
  if (!Array.isArray(body.ids) || body.ids.length > 100) throw new HttpError(400, "ids fehlt oder zu lang");
  const status = {};
  for (const id of body.ids) {
    const cape = typeof id === "string" && CAPE_ID.test(id) ? db.capes[id] : undefined;
    if (cape) status[id] = { status: cape.status, ...(cape.status === "rejected" && cape.reason ? { reason: cape.reason } : {}) };
  }
  send(res, 200, { status });
}

/**
 * Galerie für den Launcher: freigegebene Capes, die jeder selbst tragen kann – zuerst die
 * offiziellen (in der Reihenfolge von official-capes.json, mit Namen), dann die eigenen der Spieler.
 * Trägt man eins davon, ist es sofort für alle sichtbar – die ID hängt nur an den Pixeln,
 * das Bild ist also schon geprüft. Namen der Einreicher stehen absichtlich nicht drin.
 * Exklusive Capes nur für ihre Besitzer (viewer = ?uuid=, ungeprüft – nur Anzeige).
 */
function handleGallery(res, viewer) {
  const wearers = new Map();
  for (const player of Object.values(db.players)) {
    const id = player.cape?.id;
    if (id) wearers.set(id, (wearers.get(id) ?? 0) + 1);
  }
  const entry = (id, cape) => ({
    id,
    approvedAt: cape.approvedAt ?? cape.reviewedAt ?? cape.submittedAt,
    wearers: wearers.get(id) ?? 0,
  });
  const official = officialCatalog.items
    .filter((item) => db.capes[item.cape]?.status === "approved" && mayWear(viewer, item.cape))
    .map((item) => ({ ...entry(item.cape, db.capes[item.cape]), official: true, names: item.names }));
  const shown = new Set(official.map((cape) => cape.id));
  const capes = Object.entries(db.capes)
    .filter(([id, cape]) => cape.status === "approved" && !shown.has(id) && !exclusiveOwners.has(id) && !cape.exclusive)
    .map(([id, cape]) => entry(id, cape))
    .sort((a, b) => b.approvedAt.localeCompare(a.approvedAt));
  send(res, 200, { capes: [...official, ...capes].slice(0, MAX_GALLERY) });
}

/** Streifen der Animation eines freigegebenen Capes (official.mjs). */
function handleAnim(res, id) {
  const anim = capeAnims.get(id);
  if (!anim || db.capes[id]?.status !== "approved") return send(res, 404, { error: "nicht gefunden" });
  sendPngFile(res, anim.file);
}

/** Bild oder Streifen eines Schildes (shields.mjs). */
function handleShieldImage(res, kind, id) {
  const shield = shieldCatalog.byId.get(id);
  if (!shield || (kind === "anim" && !shield.anim)) return send(res, 404, { error: "nicht gefunden" });
  sendPngFile(res, shieldFile(id, kind === "anim"));
}

/**
 * PNG aus einem Katalog-Ordner. Es kann sich ändern (anders als ein Cape-Bild unter seiner Bild-ID): nicht
 * zwischenspeichern, die Spiele laden es nur bei neuem Stand ("v" im Katalog).
 */
function sendPngFile(res, file) {
  const size = statSync(file, { throwIfNoEntry: false })?.size;
  if (size === undefined) return send(res, 404, { error: "nicht gefunden" });
  res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "image/png", "Cache-Control": "no-cache", "Content-Length": size });
  res.setTimeout(IMAGE_STALL_MS, () => res.destroy());
  pipeline(createReadStream(file), res, () => {});
}

function handleImage(res, id, admin) {
  const cape = db.capes[id];
  if (!cape || (!admin && cape.status !== "approved")) return send(res, 404, { error: "nicht gefunden" });
  const file = imagePath(id);
  if (admin) {
    try {
      return sendFile(res, reviewImage(readFileSync(file)), "image/png", "private, no-store");
    } catch {
      return send(res, 404, { error: "nicht gefunden" });
    }
  }
  const size = statSync(file, { throwIfNoEntry: false })?.size;
  if (size === undefined) return send(res, 404, { error: "nicht gefunden" });
  // Freigegebene Bilder ändern sich nie (ID = Inhalt); Admin-Bilder nicht zwischenspeichern.
  // Von der Platte statt aus dem Speicher: wer langsam liest, hält so kein ganzes Bild im RAM fest.
  res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", "Content-Length": size });
  res.setTimeout(IMAGE_STALL_MS, () => res.destroy());
  pipeline(createReadStream(file), res, () => {});
}

/**
 * Bild für die Prüfung: Minecraft zeichnet Capes ohne Durchsichtigkeit, unter „durchsichtigen“ Pixeln kann also
 * ein zweites Bild stecken. Steht dort mehr als eine Farbe, sieht der Prüfer alles deckend.
 */
function reviewImage(png) {
  const { width, height, rgba } = decodeCape(png);
  const hidden = new Set();
  for (let o = 0; o < rgba.length && hidden.size <= 1; o += 4) if (rgba[o + 3] < 255) hidden.add(rgba.readUIntBE(o, 3));
  if (hidden.size <= 1) return png;
  const opaque = Buffer.from(rgba);
  for (let o = 3; o < opaque.length; o += 4) opaque[o] = 255;
  return encodeRgba(width, height, opaque);
}

// ------------------------------------------------------------------ Admin-API

/**
 * ip → { since, count }: nach 10 falschen Schlüsseln ist die IP 10 Minuten gesperrt. Ein richtiger, langer Schlüssel
 * gilt trotzdem: App-Server und Push-Dienst fragen von 127.0.0.1, fremde Fehlversuche dürfen sie nicht aussperren.
 */
const adminFailures = new Map();

function authenticateAdmin(req, ip, now = Date.now()) {
  const failures = adminFailures.get(ip);
  const locked = failures && now - failures.since < ADMIN_LOCK_MS && failures.count >= 10;
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new HttpError(401, "nicht angemeldet");
  if (token.startsWith(REVIEW_TOKEN)) {
    const reviewer = sessionReviewer(token);
    if (reviewer) return reviewer;
    throw new HttpError(401, "nicht angemeldet");
  }
  if (ADMINS.length === 0) throw new HttpError(401, "nicht angemeldet");
  const digest = createHash("sha256").update(token).digest();
  const admin = ADMINS.find((a) => timingSafeEqual(a.digest, digest));
  if (locked && (!admin || admin.weak)) throw new HttpError(429, "zu viele Fehlversuche, bitte 10 Minuten warten");
  if (!admin) {
    if (!failures || now - failures.since >= ADMIN_LOCK_MS) adminFailures.set(ip, { since: now, count: 1 });
    else failures.count += 1;
    throw new HttpError(401, "falscher Admin-Schlüssel");
  }
  return admin.name;
}

function adminList(status) {
  const users = new Map();
  for (const [uuid, player] of Object.entries(db.players)) {
    if (!player.cape?.id) continue;
    if (!users.has(player.cape.id)) users.set(player.cape.id, []);
    users.get(player.cape.id).push({ uuid, name: player.name });
  }
  const counts = Object.fromEntries(ADMIN_TABS.map((s) => [s, 0]));
  const list = [];
  for (const [id, cape] of Object.entries(db.capes)) {
    counts[cape.status] = (counts[cape.status] ?? 0) + 1;
    const reported = (cape.reports?.length ?? 0) > 0;
    if (reported) counts.reported += 1;
    if (status === "reported" ? reported : cape.status === status) list.push({ id, ...cape, users: users.get(id) ?? [] });
  }
  const lastReport = (cape) => cape.reports.at(-1).at;
  list.sort((a, b) =>
    status === "reported"
      ? b.reports.length - a.reports.length || lastReport(b).localeCompare(lastReport(a))
      : status === "pending"
        ? a.submittedAt.localeCompare(b.submittedAt)
        : (b.reviewedAt ?? b.submittedAt).localeCompare(a.reviewedAt ?? a.submittedAt),
  );
  return { capes: list.slice(0, 200), counts };
}

async function handleReview(req, res, admin, id, action) {
  const cape = db.capes[id];
  if (!cape) return send(res, 404, { error: "Cape nicht gefunden" });
  // Offizielle Capes gehören zur Liste auf dem Server: sperren heißt, sie dort herauszunehmen
  if (cape.official && action === "reject") {
    throw new HttpError(409, "offizielles Cape – zum Entfernen aus official-capes.json nehmen");
  }
  const body = action === "reject" ? await readJson(req, MAX_SMALL_BODY).catch(() => ({})) : {};
  const wearers = Object.entries(db.players).filter(([, player]) => player.cape?.id === id);
  const visibleBefore = new Map(wearers.map(([uuid, player]) => [uuid, JSON.stringify(visibleCape(player, uuid))]));
  const now = new Date().toISOString();
  const reports = cape.reports?.length ?? 0;
  if (action === "approve") {
    // Behalten nach Meldungen: das Cape bleibt an seinem Platz in der Galerie
    if (cape.status === "approved" || cape.hiddenByReports) cape.approvedAt ??= cape.reviewedAt ?? cape.submittedAt;
    else cape.approvedAt = now;
  } else {
    delete cape.approvedAt;
  }
  cape.status = action === "approve" ? "approved" : "rejected";
  cape.reviewedAt = now;
  cape.reviewedBy = admin;
  if (action === "reject" && typeof body.reason === "string" && body.reason.trim()) {
    cape.reason = body.reason.trim().slice(0, MAX_REASON);
  } else {
    delete cape.reason;
  }
  // Entschieden: offene Meldungen sind erledigt (das Protokoll steht im Journal)
  if (action === "approve" && reports) {
    cape.dismissedReporters = [...new Set([...(cape.dismissedReporters ?? []), ...cape.reports.map((r) => r.by)])].slice(-500);
  }
  delete cape.reports;
  delete cape.hiddenByReports;
  delete cape.formerExclusive;
  scheduleSave();
  // Alle, die das Cape tragen: Mitspieler sehen die Freigabe (oder Sperre) sofort
  for (const [uuid, player] of wearers) {
    const visible = visibleCape(player, uuid);
    if (JSON.stringify(visible) !== visibleBefore.get(uuid)) broadcast(uuid, visible);
  }
  console.log(
    `[salami-capes] ${admin}: Cape ${id.slice(0, 12)} ${cape.status}${reports ? ` (${reports} Meldungen erledigt)` : ""}`,
  );
  send(res, 200, { id, status: cape.status });
}

// ------------------------------------------------------------------ Live-Änderungen (Server-Sent Events)

/** Offene Live-Verbindungen: res → { ip, kind } – kind "capes" (Cape-Änderungen) oder "friends" (friends.mjs) */
const streams = new Map();
/** IP (IPv6: /64) → Zahl offener Live-Verbindungen */
const streamsPerIp = new Map();
/** Offene Verbindungen ohne Anmeldung (kind "capes") */
let anonStreams = 0;
/** Offene Anruf-Verbindungen (WebSocket, calls.mjs) – zählen in MAX_STREAMS und MAX_STREAMS_PER_IP mit */
let socketStreams = 0;
/** Davon noch nicht angemeldet: nur wenige, damit sie niemandem den Platz wegnehmen. */
let pendingSockets = 0;
const MAX_PENDING_SOCKETS = env("MAX_PENDING_SOCKETS", 300);

/**
 * Platz für eine Anruf-Verbindung (WebSocket) in denselben Grenzen wie die Live-Verbindungen.
 * → Freigabe-Funktion (mehrfacher Aufruf schadet nicht) oder null, wenn voll.
 */
function reserveSocket(ip) {
  if (pendingSockets >= MAX_PENDING_SOCKETS) return null;
  if (streams.size + socketStreams >= MAX_STREAMS || (streamsPerIp.get(ip) ?? 0) >= MAX_STREAMS_PER_IP) return null;
  socketStreams += 1;
  pendingSockets += 1;
  streamsPerIp.set(ip, (streamsPerIp.get(ip) ?? 0) + 1);
  let released = false;
  let pending = true;
  /** Nach der Anmeldung: den Warteplatz wieder hergeben. */
  const authenticated = () => {
    if (pending) pendingSockets -= 1;
    pending = false;
  };
  return Object.assign(() => {
    if (released) return;
    released = true;
    authenticated();
    socketStreams -= 1;
    const left = (streamsPerIp.get(ip) ?? 1) - 1;
    if (left > 0) streamsPerIp.set(ip, left);
    else streamsPerIp.delete(ip);
  }, { authenticated });
}

/**
 * Öffnet eine Live-Verbindung. MAX_STREAMS und MAX_STREAMS_PER_IP gelten für Cape- und Freunde-Verbindungen
 * zusammen; die anonymen Cape-Verbindungen dürfen davon höchstens MAX_ANON_STREAMS belegen.
 * onClose läuft genau einmal, wenn die Verbindung zugeht.
 */
function openStream(req, res, ip, kind, onClose) {
  const anonymous = kind === "capes";
  if (
    streams.size + socketStreams >= MAX_STREAMS ||
    (anonymous && anonStreams >= MAX_ANON_STREAMS) ||
    (streamsPerIp.get(ip) ?? 0) >= MAX_STREAMS_PER_IP
  ) {
    throw new HttpError(503, "zu viele Verbindungen");
  }
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    // nginx: nicht puffern, sonst kommen Änderungen erst verspätet an
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 5000\n: verbunden\n\n");
  streams.set(res, { ip, kind });
  streamsPerIp.set(ip, (streamsPerIp.get(ip) ?? 0) + 1);
  if (anonymous) anonStreams += 1;
  const drop = () => {
    if (!streams.delete(res)) return;
    const left = (streamsPerIp.get(ip) ?? 1) - 1;
    if (left > 0) streamsPerIp.set(ip, left);
    else streamsPerIp.delete(ip);
    if (anonymous) anonStreams -= 1;
    onClose?.();
  };
  req.on("close", drop);
  res.on("close", drop);
  res.on("error", drop);
}

/** Meldet allen offenen Cape-Verbindungen, was andere jetzt von diesem Spieler sehen. */
function broadcast(uuid, cape) {
  if (streams.size === 0) return;
  const event = `data: ${JSON.stringify({ uuid, cape })}\n\n`;
  for (const [res, stream] of streams) if (stream.kind === "capes") pushLine(res, event);
}

setInterval(() => {
  for (const res of streams.keys()) pushLine(res, ": ping\n\n");
}, HEARTBEAT_MS).unref();

// ------------------------------------------------------------------ Kataloge (Emotes, Hüte, offizielle Capes)

/**
 * Ein Katalog aus einer JSON-Datei: was der Server ausliefert (`items`), die erlaubten Namen (`ids`)
 * und der Stand der Datei. `load` liest die Datei nur, wenn sie sich geändert hat. Ein kaputter Eintrag
 * wird übersprungen, eine kaputte Datei lässt den bisherigen Katalog stehen. Mit `announce` erfahren es
 * alle offenen Spiele sofort.
 *
 * parse:      geprüfte Einträge und übersprungene ({ items, skipped }) aus dem JSON
 * extraStamp: weiterer Stand neben der Datei (die Bilder der offiziellen Capes)
 * applied:    läuft nach jedem Laden mit geändertem Inhalt
 */
function fileCatalog({ kind, label, file, parse, extraStamp, applied }) {
  const catalog = { version: "", items: [], ids: new Set(), byId: new Map(), stamp: "" };
  catalog.load = (announce) => {
    let stamp;
    try {
      const stat = statSync(file);
      stamp = `${stat.mtimeMs}:${stat.size}${extraStamp ? extraStamp() : ""}`;
    } catch {
      if (catalog.stamp !== "missing") console.warn(`[salami-capes] ${label}-Katalog fehlt: ${file}`);
      catalog.stamp = "missing";
      return;
    }
    if (stamp === catalog.stamp) return;
    catalog.stamp = stamp;
    let parsed;
    try {
      parsed = parse(JSON.parse(readFileSync(file, "utf8")));
    } catch (e) {
      console.warn(`[salami-capes] ${label}-Katalog nicht lesbar, der alte bleibt: ${e.message}`);
      return;
    }
    for (const reason of parsed.skipped) console.warn(`[salami-capes] ${label} übersprungen – ${reason}`);
    const version = createHash("sha256").update(JSON.stringify(parsed.items)).digest("hex").slice(0, 16);
    if (version === catalog.version) return;
    catalog.version = version;
    catalog.items = parsed.items;
    catalog.ids = new Set(parsed.items.map((item) => item.id));
    catalog.byId = new Map(parsed.items.map((item) => [item.id, item]));
    console.log(`[salami-capes] ${label}-Katalog geladen: ${parsed.items.length} Einträge (${version})`);
    applied?.(parsed.items);
    if (announce) {
      const event = `data: ${JSON.stringify({ catalog: version, kind })}\n\n`;
      for (const [res, stream] of streams) if (stream.kind === "capes") pushLine(res, event);
    }
  };
  return catalog;
}

const emoteCatalog = fileCatalog({
  kind: "emotes",
  label: "Emote",
  file: EMOTES_FILE,
  parse: (root) => {
    const { emotes, skipped } = parseCatalog(root);
    return { items: emotes, skipped };
  },
});

const hatCatalog = fileCatalog({
  kind: "hats",
  label: "Hut",
  file: HATS_FILE,
  parse: (root) => {
    const { hats, skipped } = parseHatCatalog(root);
    return { items: hats, skipped };
  },
});

const buddyCatalog = fileCatalog({
  kind: "buddies",
  label: "Buddy",
  file: BUDDIES_FILE,
  parse: (root) => {
    const { buddies, skipped } = parseBuddyCatalog(root);
    return { items: buddies, skipped };
  },
});

const beltCatalog = fileCatalog({
  kind: "belts",
  label: "Gürtel",
  file: BELTS_FILE,
  parse: (root) => {
    const { belts, skipped } = parseBeltCatalog(root);
    return { items: belts, skipped };
  },
});

const wingsCatalog = fileCatalog({
  kind: "wings",
  label: "Flügel",
  file: WINGS_FILE,
  parse: (root) => {
    const { wings, skipped } = parseWingsCatalog(root);
    return { items: wings, skipped };
  },
});

/** Stand aller Bilder in einem Ordner (offizielle Capes, Schilde) – ein neues oder ersetztes Bild lädt den Katalog neu. */
function imagesStamp(dir) {
  try {
    return readdirSync(dir)
      .filter((name) => name.endsWith(".png"))
      .sort()
      .map((name) => {
        const stat = statSync(join(dir, name));
        return `|${name}:${stat.mtimeMs}:${stat.size}`;
      })
      .join("");
  } catch {
    return "|kein Ordner";
  }
}

/**
 * Liest zu jedem Eintrag das Bild official-capes/<id>.png, prüft es wie ein eigenes Cape und legt es
 * unter seiner Bild-ID ab. Einträge ohne gültiges Bild werden übersprungen.
 */
const animStripPath = (officialId) => join(OFFICIAL_CAPES_DIR, `${officialId}.anim.png`);

function parseOfficialCapes(root) {
  const { capes, skipped } = parseOfficialCatalog(root);
  const items = [];
  for (const cape of capes) {
    try {
      const png = readFileSync(join(OFFICIAL_CAPES_DIR, `${cape.id}.png`));
      if (png.length === 0 || png.length > MAX_PNG_BYTES) throw new PngError("Bild größer als 4 MiB");
      const decoded = decodeCape(png);
      const id = capeId(decoded.width, decoded.height, decoded.rgba);
      if (!existsSync(imagePath(id))) writeFileSync(imagePath(id), encodeRgba(decoded.width, decoded.height, decoded.rgba));
      const item = { ...cape, cape: id, width: decoded.width, height: decoded.height };
      if (cape.anim) {
        try {
          item.anim = { ...cape.anim, v: checkAnimStrip(animStripPath(cape.id), cape.anim, decoded.width, decoded.height) };
        } catch (e) {
          // kaputter Streifen: das Cape bleibt, nur ohne Animation
          delete item.anim;
          skipped.push(`${cape.id}: ${e instanceof PngError ? e.message : "Animation nicht lesbar"} – ohne Animation`);
        }
      }
      items.push(item);
    } catch (e) {
      skipped.push(`${cape.id}: ${e instanceof PngError ? e.message : `Bild ${cape.id}.png nicht lesbar`}`);
    }
  }
  return { items, skipped };
}

/**
 * Offizielle Capes sind freigegeben, solange sie in der Liste stehen – auch wenn dasselbe Bild vorher
 * eingereicht, abgelehnt oder gemeldet war. Fliegt eins aus der Liste, bleibt es ein gewöhnliches
 * freigegebenes Cape, bis ein Admin es sperrt – außer es war exklusiv: dann wäre es plötzlich für alle
 * offen (auch bei einem Tippfehler in "owners", der den Eintrag überspringt). Solche Capes werden
 * versteckt (pending, formerExclusive) und warten, bis sie zurückkommen oder ein Admin entscheidet.
 *
 * Exklusiv ist ein Bild, wenn jeder Eintrag mit diesem Bild "owners" hat (Besitzer = alle zusammen).
 * Danach bekommt jeder Spieler, dessen Sichtbarkeit sich dadurch geändert hat, ein Ereignis.
 */
function applyOfficialCapes(items) {
  const now = new Date().toISOString();
  const wearersBefore = new Map();
  for (const [uuid, player] of Object.entries(db.players)) {
    if (player.cape?.id) wearersBefore.set(uuid, JSON.stringify(visibleCape(player, uuid)));
  }
  const wanted = new Map();
  const owners = new Map();
  const open = new Set();
  const rewards = new Map();
  const free = new Set();
  for (const item of items) {
    wanted.set(item.cape, item);
    if (!item.owners) open.add(item.cape);
    else owners.set(item.cape, new Set([...(owners.get(item.cape) ?? []), ...item.owners]));
    if (item.reward) rewards.set(item.cape, item.reward);
    else free.add(item.cape);
  }
  for (const id of open) owners.delete(id);
  for (const id of free) rewards.delete(id);
  exclusiveOwners = owners;
  rewardCapes = rewards;
  const anims = new Map();
  for (const item of items) {
    if (item.anim && !anims.has(item.cape)) anims.set(item.cape, { ...item.anim, file: animStripPath(item.id) });
  }
  capeAnims = anims;
  for (const [id, cape] of Object.entries(db.capes)) {
    if (!cape.official || wanted.has(id)) continue;
    delete cape.official;
    if (cape.exclusive) {
      delete cape.exclusive;
      cape.status = "pending";
      cape.formerExclusive = now;
      console.warn(`[salami-capes] exklusives Cape ${id.slice(0, 12)} nicht mehr in der Liste – versteckt bis zur Prüfung`);
    }
  }
  for (const [id, item] of wanted) {
    const existing = db.capes[id];
    const cape = existing ?? {
      width: item.width,
      height: item.height,
      submittedAt: now,
      submittedBy: "official",
      submittedName: "Salami",
    };
    cape.status = "approved";
    cape.official = item.id;
    cape.approvedAt ??= now;
    if (owners.has(id) || rewards.has(id)) cape.exclusive = true;
    else delete cape.exclusive;
    delete cape.reason;
    delete cape.reports;
    delete cape.hiddenByReports;
    delete cape.formerExclusive;
    db.capes[id] = cape;
  }
  for (const [uuid, before] of wearersBefore) {
    const visible = visibleCape(db.players[uuid], uuid);
    if (JSON.stringify(visible) !== before) broadcast(uuid, visible);
  }
  scheduleSave();
}

/** ?uuid= von Katalog und Galerie: fehlt → null, sonst die UUID klein (ungültig → 400). */
function viewerParam(url) {
  const raw = url.searchParams.get("uuid");
  if (raw === null || raw === "") return null;
  const uuid = raw.toLowerCase();
  if (!UUID.test(uuid)) throw new HttpError(400, "uuid ist ungültig");
  return uuid;
}

/** Katalog der offiziellen Capes für einen Betrachter: exklusive nur für ihre Besitzer, Besitzer nie drin. */
function officialCatalogFor(viewer) {
  return officialCatalog.items
    .filter((item) => mayWear(viewer, item.cape))
    .map(({ owners, ...item }) => item);
}

const officialCatalog = fileCatalog({
  kind: "capes",
  label: "Cape",
  file: OFFICIAL_CAPES_FILE,
  parse: parseOfficialCapes,
  extraStamp: () => imagesStamp(OFFICIAL_CAPES_DIR),
  applied: applyOfficialCapes,
});

const shieldFile = (id, strip) => join(SHIELDS_DIR, strip ? `${id}.anim.png` : `${id}.png`);

const shieldCatalog = fileCatalog({
  kind: "shields",
  label: "Schild",
  file: SHIELDS_FILE,
  parse: (root) => {
    const { shields, skipped } = parseShieldCatalog(root, (id) => shieldFile(id, false), (id) => shieldFile(id, true));
    return { items: shields, skipped };
  },
  extraStamp: () => imagesStamp(SHIELDS_DIR),
  // Besitzer geändert oder Schild weg: Träger sofort bei allen neu zeigen
  applied: () => {
    for (const [uuid, player] of Object.entries(db.players)) if (player.shield) broadcast(uuid, visibleCape(player, uuid));
  },
});

/** Schild-Katalog für einen Betrachter: alle Schilde ohne Besitzerlisten; was ihm nicht gehört, ist "exclusive". */
function shieldCatalogFor(viewer) {
  return shieldCatalog.items.map(({ owners, ...item }) => (owners && !owners.includes(viewer) ? { ...item, exclusive: true } : item));
}

const bundleCatalog = fileCatalog({
  kind: "bundles",
  label: "Bundle",
  file: BUNDLES_FILE,
  parse: (root) => {
    const { bundles, skipped } = parseBundleCatalog(root);
    return { items: bundles, skipped };
  },
});

const shopCatalog = fileCatalog({
  kind: "shop",
  label: "Punkte-Shop",
  file: SHOP_FILE,
  parse: (root) => {
    const { shop, skipped } = parseShopCatalog(root);
    return { items: shop, skipped };
  },
});

/** Teilart → Katalog: woher Bundles und Punkte-Shop Name und Belohnung nehmen. */
const ITEM_SOURCES = { hat: hatCatalog, belt: beltCatalog, wings: wingsCatalog, buddy: buddyCatalog, emote: emoteCatalog, cape: officialCatalog };

const CATALOGS = [emoteCatalog, hatCatalog, buddyCatalog, beltCatalog, wingsCatalog, shieldCatalog, bundleCatalog, shopCatalog, officialCatalog];

// ------------------------------------------------------------------ Emotes

/**
 * SHA-256(Token) → { uuid, expires } – nur im Speicher, Emotes selbst werden nie gespeichert.
 * Reihenfolge der Anmeldung (gleiche Laufzeit: die ältesten vorn).
 */
const emoteSessions = new Map();
/** uuid → Token-Hashes dieses Spielers, älteste zuerst */
const emoteSessionsOf = new Map();
const tokenHash = (token) => createHash("sha256").update(token).digest("hex");

function dropEmoteSession(hash) {
  const session = emoteSessions.get(hash);
  if (!session) return;
  emoteSessions.delete(hash);
  const list = emoteSessionsOf.get(session.uuid);
  const index = list ? list.indexOf(hash) : -1;
  if (index >= 0) list.splice(index, 1);
  if (list?.length === 0) emoteSessionsOf.delete(session.uuid);
}

function sweepEmoteSessions(now = Date.now()) {
  for (const [hash, session] of emoteSessions) {
    if (session.expires >= now) break;
    dropEmoteSession(hash);
  }
}

async function handleEmoteSession(req, res) {
  const body = await readJson(req, MAX_SMALL_BODY);
  const { uuid, name } = await verifyPlayer(body.name, body.serverId);
  // Wie bei den Freunde-Tokens: höchstens ein paar je Spieler, bei der nächsten fällt die älteste weg
  for (let mine = emoteSessionsOf.get(uuid); mine?.length >= MAX_EMOTE_SESSIONS_PER_PLAYER; mine = emoteSessionsOf.get(uuid)) {
    dropEmoteSession(mine[0]);
  }
  if (emoteSessions.size >= MAX_EMOTE_SESSIONS) sweepEmoteSessions();
  // immer noch voll: die älteste Anmeldung überhaupt fällt weg, statt alle neuen abzuweisen
  while (emoteSessions.size > 0 && emoteSessions.size >= MAX_EMOTE_SESSIONS) dropEmoteSession(emoteSessions.keys().next().value);
  const token = randomBytes(24).toString("base64url");
  const hash = tokenHash(token);
  emoteSessions.set(hash, { uuid, expires: Date.now() + EMOTE_SESSION_MS });
  emoteSessionsOf.set(uuid, [...(emoteSessionsOf.get(uuid) ?? []), hash]);
  send(res, 200, { token, uuid, name });
}

function emotePlayer(req) {
  const auth = req.headers.authorization;
  const token = typeof auth === "string" && auth.startsWith("Bearer ") ? auth.slice("Bearer ".length).trim() : "";
  const session = token ? emoteSessions.get(tokenHash(token)) : undefined;
  if (!session || session.expires < Date.now()) throw new HttpError(401, "nicht angemeldet");
  return session.uuid;
}

async function handleEmote(req, res) {
  const uuid = emotePlayer(req);
  const body = await readJson(req, MAX_SMALL_BODY);
  if (typeof body.emote !== "string" || !emoteCatalog.ids.has(body.emote)) throw new HttpError(400, "unbekanntes Emote");
  const emote = emoteCatalog.items.find((item) => item.id === body.emote);
  if (!hasReward(uuid, emote?.reward)) throw new HttpError(403, "Dieses Emote gibt es nur als Belohnung einer Special Quest");
  if (rateLimited("emote", uuid, EMOTES_PER_MINUTE)) throw new HttpError(429, "zu viele Emotes");
  broadcastEmote(uuid, body.emote);
  send(res, 200, { ok: true });
}

/** Emote an alle Cape-Verbindungen – ohne "uuid" oben, damit ältere Spiele die Zeile nicht als Cape lesen. */
function broadcastEmote(uuid, id) {
  if (streams.size === 0) return;
  const event = `data: ${JSON.stringify({ emote: { uuid, id } })}\n\n`;
  for (const [res, stream] of streams) if (stream.kind === "capes") pushLine(res, event);
}

// ------------------------------------------------------------------ Admin-Webseite

const ADMIN_FILES = {
  "index.html": "text/html; charset=utf-8",
  "app.js": "text/javascript; charset=utf-8",
  "app.css": "text/css; charset=utf-8",
  // Als Handy-App installierbar (PWA); Web-Push kommt vom Host-Dienst salami-cape-mail (/capes/push/)
  "manifest.webmanifest": "application/manifest+json; charset=utf-8",
  "sw.js": "text/javascript; charset=utf-8",
  "icon-192.png": "image/png",
  "icon-512.png": "image/png",
  "icon-maskable-512.png": "image/png",
  "apple-touch-icon.png": "image/png",
  "badge-96.png": "image/png",
};
const adminFiles = Object.fromEntries(
  Object.entries(ADMIN_FILES).map(([file, type]) => [file, { type, data: readFileSync(new URL(`./admin/${file}`, import.meta.url)) }]),
);
const ADMIN_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function serveAdminFile(res, file) {
  const entry = adminFiles[file];
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    "Content-Type": entry.type,
    "Content-Security-Policy": ADMIN_CSP,
    "Cache-Control": "no-cache",
    "Content-Length": entry.data.length,
  });
  res.end(entry.data);
}

// ------------------------------------------------------------------ Routing

async function route(req, res) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;
  // Alle Grenzen „pro IP“ zählen bei IPv6 pro /64-Netz (sonst nimmt man einfach die nächste Adresse)
  const ip = ipBucket(clientIp(req));

  if (req.method === "GET" && path === "/health") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    return res.end("ok");
  }

  if (req.method === "GET" && path === "/admin") {
    res.writeHead(301, { Location: "admin/" });
    return res.end();
  }
  if (req.method === "GET" && path.startsWith("/admin/")) {
    const file = path === "/admin/" ? "index.html" : path.slice("/admin/".length);
    if (Object.hasOwn(ADMIN_FILES, file)) return serveAdminFile(res, file);
    return send(res, 404, { error: "nicht gefunden" });
  }

  const image = /^\/v1\/(capes|admin)\/img\/([0-9a-f]{64})\.png$/.exec(path);
  if (req.method === "GET" && image) {
    if (image[1] === "admin") {
      authenticateAdmin(req, ip);
      return handleImage(res, image[2], true);
    }
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return handleImage(res, image[2], false);
  }

  const anim = /^\/v1\/capes\/anim\/([0-9a-f]{64})\.png$/.exec(path);
  if (req.method === "GET" && anim) {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return handleAnim(res, anim[1]);
  }

  if (req.method === "GET" && path === "/v1/capes/events") {
    if (rateLimited("events", ip, RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return openStream(req, res, ip, "capes");
  }

  const beta = /^\/v1\/beta\/([0-9a-fA-F-]{36})$/.exec(path);
  if (req.method === "GET" && beta) {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    const uuid = beta[1].toLowerCase();
    return send(res, 200, UUID.test(uuid) ? { ...betaAccess(uuid), ...(reviewerName(uuid) !== null && { reviewer: true }) } : { beta: false, owner: false });
  }

  if (path === "/v1/friends" || path.startsWith("/v1/friends/")) return friends.route(req, res, url, ip);
  if (path === "/v1/shares" || path.startsWith("/v1/shares/")) return shares.route(req, res, url, ip);

  if (req.method === "POST" && path === "/v1/capes/lookup") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return handleLookup(req, res);
  }

  if (ARENA_DIGEST && req.method === "POST" && path === "/v1/arena/disguise") {
    // Aufrufe mit richtigem Schlüssel zählen getrennt (wie bei der App): Fremde brauchen das Kontingent des Spielservers nicht auf.
    if (rateLimited(hasArenaKey(req) ? "arena:ok" : "arena", ip, 600)) throw new HttpError(429, "zu viele Anfragen");
    return handleDisguise(req, res);
  }

  if (req.method === "POST" && path === "/v1/salami/users") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return handleSalamiUsers(req, res);
  }

  if (req.method === "GET" && path === "/v1/capes/gallery") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return handleGallery(res, viewerParam(url));
  }

  if (path.startsWith("/v1/admin/")) {
    const admin = authenticateAdmin(req, ip);
    if (req.method === "GET" && path === "/v1/admin/me") return send(res, 200, { name: admin });
    if (req.method === "GET" && path === "/v1/admin/capes") {
      const status = url.searchParams.get("status") ?? "pending";
      if (!ADMIN_TABS.includes(status)) throw new HttpError(400, "unbekannter Status");
      return send(res, 200, adminList(status));
    }
    const review = /^\/v1\/admin\/capes\/([0-9a-f]{64})\/(approve|reject)$/.exec(path);
    const only = url.searchParams.get("if");
    if (req.method === "POST" && review && only && db.capes[review[1]] && db.capes[review[1]].status !== only) {
      throw new HttpError(409, "Darüber hat schon jemand entschieden");
    }
    if (req.method === "POST" && review) return handleReview(req, res, admin, review[1], review[2]);
    return send(res, 404, { error: "nicht gefunden" });
  }

  if (req.method === "GET" && path === "/v1/emotes/catalog") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return send(res, 200, { version: emoteCatalog.version, emotes: emoteCatalog.items });
  }

  if (req.method === "GET" && path === "/v1/hats/catalog") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return send(res, 200, { version: hatCatalog.version, hats: hatCatalog.items });
  }

  if (req.method === "GET" && path === "/v1/buddies/catalog") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return send(res, 200, { version: buddyCatalog.version, buddies: buddyCatalog.items });
  }

  if (req.method === "GET" && path === "/v1/belts/catalog") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return send(res, 200, { version: beltCatalog.version, belts: beltCatalog.items });
  }

  if (req.method === "GET" && path === "/v1/wings/catalog") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return send(res, 200, { version: wingsCatalog.version, wings: wingsCatalog.items });
  }

  if (req.method === "GET" && path === "/v1/shields/catalog") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return send(res, 200, { version: shieldCatalog.version, shields: shieldCatalogFor(viewerParam(url)) });
  }

  const shieldImage = /^\/v1\/shields\/(img|anim)\/([a-z0-9_]{1,24})\.png$/.exec(path);
  if (req.method === "GET" && shieldImage) {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return handleShieldImage(res, shieldImage[1], shieldImage[2]);
  }

  if (req.method === "GET" && path === "/v1/bundles/catalog") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    const bundles = publishBundles(bundleCatalog.items, (type, id) => ITEM_SOURCES[type].byId.get(id));
    return send(res, 200, { version: bundleCatalog.version, bundles });
  }

  if (req.method === "GET" && path === "/v1/shop/catalog") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    return send(res, 200, { version: shopCatalog.version, shop: publishShop(shopCatalog.items, (type, id) => ITEM_SOURCES[type].byId.get(id)) });
  }

  if (req.method === "GET" && path === "/v1/capes/catalog") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    // "anims" nennt alle animierten Bilder, auch exklusive: Mitspieler sollen die Animation am Besitzer sehen
    const anims = Object.fromEntries([...capeAnims].map(([id, { frames, ms, v }]) => [id, { frames, ms, v }]));
    return send(res, 200, { version: officialCatalog.version, capes: officialCatalogFor(viewerParam(url)), anims });
  }

  if (req.method === "POST" && path === "/v1/app/rewards" && APP_SUBMIT_DIGEST) {
    if (appRateLimited("app", req, ip)) throw new HttpError(429, "zu viele Anfragen");
    return handleAppReward(req, res, ip);
  }

  if (req.method === "GET" && path === "/v1/rewards") {
    if (rateLimited("lookup", ip, LOOKUP_RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
    const uuid = (url.searchParams.get("uuid") || "").toLowerCase();
    if (!UUID.test(uuid)) throw new HttpError(400, "uuid fehlt oder ist ungültig");
    return send(res, 200, { rewards: db.rewards[uuid] ?? [], capes: BUILTIN_REWARDS });
  }

  if (req.method === "POST" && path === "/v1/app/friends/session" && APP_SUBMIT_DIGEST) {
    if (appRateLimited("app", req, ip)) throw new HttpError(429, "zu viele Anfragen");
    return handleAppFriendsSession(req, res, ip);
  }

  if (req.method === "POST" && path === "/v1/app/friends/revoke" && APP_SUBMIT_DIGEST) {
    // eigene Grenze: Widerrufen darf nicht an vielen Anmeldungen scheitern
    if (appRateLimited("apprevoke", req, ip)) throw new HttpError(429, "zu viele Anfragen");
    return handleAppFriendsRevoke(req, res, ip);
  }

  if (req.method === "POST" && path === "/v1/app/capes/submit" && APP_SUBMIT_DIGEST) {
    // eigene Grenze: alle App-Einreichungen kommen vom App-Server (eine IP)
    if (appRateLimited("app", req, ip)) throw new HttpError(429, "zu viele Anfragen");
    return handleAppSubmit(req, res, ip);
  }

  if (req.method === "POST" && path === "/v1/emotes") {
    if (rateLimited("emotes", ip, RATE_PER_MINUTE * 2)) throw new HttpError(429, "zu viele Anfragen");
    return handleEmote(req, res);
  }

  if (rateLimited("api", ip, RATE_PER_MINUTE)) throw new HttpError(429, "zu viele Anfragen");
  if (req.method === "POST" && path === "/v1/auth/challenge") return send(res, 200, { serverId: newChallenge(ip) });
  if (req.method === "POST" && path === "/v1/emotes/session") return handleEmoteSession(req, res);
  if (req.method === "POST" && path === "/v1/review/session") return handleReviewSession(req, res);
  if (req.method === "PUT" && path === "/v1/capes/me") return handleSetCape(req, res, ip);
  if (req.method === "POST" && path === "/v1/capes/submit") return handleSubmit(req, res, ip);
  if (req.method === "POST" && path === "/v1/capes/status") return handleStatus(req, res);
  if (req.method === "POST" && path === "/v1/capes/report") return handleReport(req, res);

  send(res, 404, { error: "nicht gefunden" });
}

loadDb();
for (const catalog of CATALOGS) catalog.load(false);
const friends = createFriends({
  dataDir: DATA_DIR,
  env,
  verifyPlayer,
  HttpError,
  send,
  readJson,
  rateLimited,
  openStream,
  reserveSocket,
  apiRatePerMinute: RATE_PER_MINUTE,
  maxBody: MAX_SMALL_BODY,
});
/** Profile per Code teilen (shares.mjs): Anmeldung und Freundschaften kommen von den Freunden. */
const shares = createShares({
  dataDir: DATA_DIR,
  env,
  HttpError,
  send,
  readJson,
  rateLimited,
  authenticate: friends.authenticate,
  areFriends: friends.areFriends,
  findUser: friends.findUser,
  nameOf: friends.nameOf,
});
if (ADMINS.length === 0) console.warn("[salami-capes] ADMIN_TOKENS ist leer – niemand kann Capes prüfen.");
if (APP_SUBMIT_TOKEN && APP_SUBMIT_TOKEN.length < 24) console.warn("[salami-capes] APP_SUBMIT_TOKEN ist kürzer als 24 Zeichen.");
for (const admin of ADMINS) if (admin.weak) console.warn(`[salami-capes] Admin-Schlüssel von ${admin.name} ist kürzer als 16 Zeichen.`);

const server = createServer((req, res) => {
  route(req, res).catch((e) => {
    if (res.headersSent) return res.destroy();
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    console.error("[salami-capes] Fehler:", e);
    send(res, 500, { error: "interner Fehler" });
  });
});

// Anrufe unter Freunden laufen über einen WebSocket (calls.mjs); alles andere mit „Upgrade“ gibt es nicht.
server.on("upgrade", (req, socket, head) => {
  socket.on("error", () => {});
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/v1/friends/call") return refuseUpgrade(socket, 404, "nicht gefunden");
    friends.upgrade(req, socket, head, ipBucket(clientIp(req)));
  } catch (e) {
    console.error("[salami-capes] Fehler beim Upgrade:", e);
    socket.destroy();
  }
});

// Clips im Freunde-Chat sind bis zu 50 MB groß und brauchen bei langsamer Leitung ein paar Minuten;
// die Kopfzeilen müssen trotzdem schnell da sein, damit hängende Verbindungen nicht offen bleiben.
server.requestTimeout = 300_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;

setInterval(sweep, 30_000).unref();
setInterval(() => {
  for (const catalog of CATALOGS) catalog.load(true);
}, CATALOG_RELOAD_MS).unref();

server.listen(PORT, HOST, () => {
  console.log(
    `[salami-capes] listening on http://${HOST}:${PORT} (data ${DATA_DIR}, ${ADMINS.length} admins, trust proxy ${TRUST_PROXY})`,
  );
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (saveTimer) saveNow();
    friends.flush();
    shares.flush();
    friends.close();
    for (const res of streams.keys()) res.end();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2_000).unref();
  });
}
