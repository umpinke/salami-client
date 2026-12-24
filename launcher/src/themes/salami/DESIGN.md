# Salami-Design „Anschnitt“

Dunkel, warm und ruhig; Salami erkennt man am roten Band, an der angeschnittenen Scheibe und an der breiten, fetten Schrift.
Aufbau, Variablen und Bausteine stehen in `themes/looks/CONTRACT.md` – hier nur, was man beim Gestalten im Kopf haben muss.
Der Salami-Modus (Texte wie „Anschneiden“) ist ein Extra obendrauf.

## Farben

- **Creme gefüllt = die eine Hauptaktion der Seite.** Unabhängig vom Akzent. Kein Gold, kein Gelb als Schmuck.
- **Akzent = Zeichen:** gewählt, an, Fortschritt, wartet auf dich. Nie als Füllung gewöhnlicher Knöpfe.
- **Rot als große Fläche** nur im Band. Arbeitsflächen sind warmes Fast-Schwarz, Karten eine Stufe heller.
- Bundles behalten ihre farbigen Bildflächen, sonst sind Bildflächen neutral. Grün heißt online oder geschafft.
- Der Akzent ist einstellbar: nie `#b23a3a` eintragen, sondern `--schnitt-akzent` und Verwandte nehmen.

## Form

- Was man drückt, ist rund; was etwas hält, hat 14 px Radius; Felder und Umschalter 10 px.
- Listen haben Linien statt Kästen, je Zeile höchstens eine gefüllte Aktion, Nebenaktionen als reine Symbole.
- Schatten nur unter Menüs und Dialogen. Symbole im Umriss-Stil.
- Leeres: `EmptyState` – Symbol, ein Satz, höchstens eine Aktion.

## Schrift und Text

- Archivo überall: Titel, Namen und Knöpfe fett (Titel breit), Fließtext normal. Der Riese steht nur im Band.
- Deutsch und Englisch über i18n (`i18n/translations`, Salami-eigenes in `themes/salami/salami-texts.ts`).
