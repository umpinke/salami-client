# Aussehen des Launchers – Regeln und Bausteine

Es gibt einen Look: `anschnitt`. `LookSync` setzt `<html data-look="anschnitt">`, alle Regeln hängen an
`:root[data-look="anschnitt"]`. Vorbild ist eine angeschnittene Salami: eine fast schwarze Leiste, ein rotes Band,
darunter ruhige dunkle Arbeitsfläche. Die Kurzfassung für Farben und Text steht in `themes/salami/DESIGN.md`.

## Drei Zonen

1. **Leiste** (`look-topbar`, 52 px): Logo, Reiter (`AnschnittNav`), Update, − 100 % +, laufende Spiele, Konto, Zahnrad,
   Fensterknöpfe. Knöpfe dort: `schnitt-bar-btn`. Der offene Reiter hat die Farbe des Bandes und geht ohne Naht in es über,
   deshalb steht **unter der Leiste immer ein Band**. Zähler kommen aus `TopNavItem.count`.
   Wird es eng, kürzt sich der Kontoname; unter 1360 px zeigt der Update-Knopf nur sein Symbol, unter 980 px schieben sich die Reiter.
2. **Band** (`PageHead`, `AppLayout` setzt es auf jede Seite): trägt den Seitennamen. Größe und Scheibe stehen in `PAGE_BAND`
   (`anschnitt/PageHead.tsx`): `flach` 76 px, `mittel` 124 px, `gross`. Wer dort fehlt, ist eine Arbeitsseite: flach, ohne
   Scheibe. „Spielen“ (`schnitt-stage`) und die Profilseite (`schnitt-profile-top`) bringen ihr eigenes Band mit.
3. **Blatt** (`schnitt-page-body`): Inhalt mit Rand `--rand`; Hauptspalte ab `--schnitt-spalte` + `--schnitt-luecke`.

**Scheibe** (`Disc`): nur auf Spielen, Profile, Skins und Shop, dazu `MiniSlice` als Fortschritt und Profilbild. Sie liegt nie
über oder unter Bedienbarem und wird immer von einer anderen Fläche angeschnitten. `disc: "links" | "rechts"` zieht das Band als
Spalte der Breite `--figur` hinter eine Figur.

Plätze für Seiteninhalt (Portale aus `PageHead.tsx`): `HeadSlot` = Suche und Knöpfe (im flachen Band rechts, bei `gross` in der
Zeile darunter), `BandSlot` = Inhalt des großen Bandes (ersetzt sichtbar den Seitennamen), `DiscSlot` = Bild auf der Scheibe,
`turnSlice` dreht sie.

## Variablen (`anschnitt/look.css`)

| Gruppe | Namen (`--schnitt-…`) |
|---|---|
| Flächen, hinten → vorn | `leiste`, `blatt`, `karte`, `feld`, `feld-hell` (Maus, gewählt) |
| Band | `band`, `band-tief` (Felder darauf), `auf-band`, `auf-band-leise` |
| Schrift | `creme` (Titel), `text`, `leise`, `matt` (nur auf Blatt und Karte) |
| Hauptaktion | `creme` + `auf-creme` |
| Akzent | `akzent` (Fläche, Linie), `auf-akzent` (Schrift darauf), `akzent-hell` (Akzent als Schrift oder Symbol) |
| Zustand | `online`, `fehler`, `warnung` |
| Form | `pille`, `r-karte` 14, `r-feld` 10, `r-dialog` 20, `schatten` (nur Menüs und Dialoge) |
| Schriftgrade | `t-klein` 13, `t-text` 15, `t-name` 18, `t-abschnitt` 22, `t-seite` 38 |
| Raster | `--rand`, `spalte` 200, `luecke` 32 |

Alles Rote und alle Flächen sind per `oklch(from var(--accent) …)` abgeleitet; Creme und Fett bleiben fest. Auf dem Band sind
`karte`, `feld`, `creme`, `text`, `leise` umgebogen – dieselben Bausteine passen dort ohne eigene Regeln. Die Namen aus
`design-system.ts` (`SURFACE`, `--surface-*`) zeigen auf dieselben Werte. `<body>` überschreibt `--accent` mit der lesbaren
Fassung; `accentColor.value` aus dem Store ist die rohe Farbe und auf dunklen Flächen oft zu dunkel → lieber die Variablen.

## Bausteine (`anschnitt/bausteine.css`) – benutzen statt nachbauen

- **Knöpfe**, höchstens drei Stufen: Creme (`Button variant="3d"`, `schnitt-pill schnitt-pill--lg`) = die eine Hauptaktion der
  Seite · Feld (`Button`, `schnitt-pill`) · nur Symbol (`IconButton variant="ghost"`, `schnitt-icon-btn`, Gruppe `schnitt-tools`).
  In Zeilen (`schnitt-row`, `look-mod-row`) wird Creme erst bei Maus oder Fokus sichtbar. Dazu `--destructive/--danger`,
  `--success`, `--warning`, `look-btn--active` (Umschalt-Knopf an).
- **Felder:** `look-input` (`SearchWithFilters`, `Input`, `Select`, `CustomDropdown`). Der Fokusrahmen liegt am ganzen Feld.
- **Umschalter:** `schnitt-switch` mit `button[aria-pressed]`. **Reiter in der Seite:** `look-tabs`/`schnitt-tabs` mit
  `role="tab"` und `aria-selected`.
- **Schalter:** `ToggleSwitch` bzw. `schnitt-toggle` (`role="switch"`). **Kästchen:** `Checkbox`, `CheckboxV2`, `schnitt-check`.
- **Karte:** `schnitt-karte`/`look-card`, nur für etwas, das ein Bild oder eine Figur hält; nie Karte in Karte.
- **Zeilenliste:** `schnitt-row` (Linie statt Kasten, Fläche unter der Maus); die Spalten setzt die Seite.
- **Wählbare Kachel:** `look-option` mit `data-selected`. **Zähler:** `schnitt-count`. **Balken:** `schnitt-bar > span`.
- **Eigenschaften** (`look-label`, `look-tag`): schlichter Text; nur als `<button>` eine Pille.
- **Menüs:** `look-menu`, `look-menu-item` (`data-active`, `data-tone="danger"`), `look-menu-head`, `look-menu-line`.
- **Dialoge:** `Modal` (`look-modal`, `-head`, `-body`, `-foot`): Knöpfe immer in `footer`, rechtsbündig, Hauptaktion zuletzt als `3d`, „Zurück“ links.
  Darin `schnitt-dlg-text`, `-hint`, `-label`, `-title`, `-name`, `-wait` (lädt), `-error` (`dialogs.css`). Ansehen: `src/dev/dialog-preview.tsx`. **Leer:** `EmptyState` (`look-empty`).
- **Fokus:** 2 px Creme, 3 px Abstand, gilt überall von selbst – nicht pro Bauteil setzen.

`kante()`, `KANTE_SOFT`, `kopfband()` und inline gesetzte Akzentfüllungen sind Altlasten: Auffangregeln machen daraus
gewöhnliche Feld-Knöpfe. Auf Creme gehört dunkle Schrift, auch für Meldungen (kein `text-red-400`, `text-green-400`). Beim Anfassen einer Stelle durch die Bausteine ersetzen.

## Dateien

`look.css` Rahmen · `bausteine.css` · je Seite eine: `spielen`, `profile` (Übersicht, Detailseite, Inhaltsliste), `mods`,
`skins`, `shop`, `freunde`, `quests`, `clips`, `settings`, `dialogs` (Meldungen, Willkommen, Update), `logs`. Seitenregeln gehören
in die Datei der Seite, nicht in die Bausteine. Der Shop (`components/cosmetics`, `components/salami-capes`) wird nur über
`shop.css` gestaltet.

`index.tsx` liefert die `LookDefinition` (`types.ts`): `Nav`, `PlayView`, `ProfileDetail`, `ContentItem`. Die Logik bleibt in den
gemeinsamen Bauteilen (`MainLaunchButton`, `ProfileDetailViewV3`, `ContentTile`), der Look ordnet nur fertige Teile an.

Eigener Hintergrund (Einstellungen → Darstellung): `look-shell[data-media]` lässt Blatt und Bühne durchscheinen. Neue deckende
Flächen dort eintragen, sonst verdecken sie ihn.

## Regeln

- Dunkel mit heller Schrift; Text mindestens 4,5:1. Verhalten und Texte bleiben, neue Texte über i18n (de + en).
- Kein CSS-`lowercase`/`uppercase`, kein Blur, keine Daueranimation, keine Verläufe oder Leuchten.
- Bewegung 150–200 ms; `prefers-reduced-motion` schaltet alle Übergänge ab.
- Neue Symbole: Umriss (`solar:…-linear`), danach `yarn icons` – sonst fehlt das Symbol im Offline-Paket.
- Prüfen bei 1000×700, 1280×760 und 1600×900 (kleinstes Fenster ist 1080 px breit, mit Zoom wird es enger), Deutsch und Englisch,
  mit Clips-Reiter (`?clips=on`) und mit blauem, grünem, gelbem und lila Akzent.
- Vorschau: `design-preview.html` (`src/dev/design-preview.ts`): `?window=updater&status=downloading`, `?window=logs`,
  `?signedout`, `?clips=on`, `?profil=<Name>`.
