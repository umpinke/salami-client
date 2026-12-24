import type { Protokollteil } from "../typen";

const FEST: [number, string, string, string][] = [
  [0, "main", "INFO", "Loading Minecraft 1.21.11 with Fabric Loader 0.18.4"],
  [0, "main", "INFO", "Loading 52 mods:\n\t- fabric-api 0.141.6+1.21.11\n\t- salami 0.1.0\n\t- sodium 0.8.13+mc1.21.11"],
  [1, "main", "WARN", "Mod 'Reese's Sodium Options' recommends version 0.4.2 or later of sodium-extra, which is missing!"],
  [3, "Render thread", "INFO", "Backend library: LWJGL version 3.3.3-snapshot"],
  [4, "Render thread", "INFO", "[Salami] Salami Client 0.1.0 geladen, 42 Module"],
  [5, "Render thread", "INFO", "Reloading ResourceManager: vanilla, fabric, salami"],
  [7, "Render thread", "WARN", "Missing sound for event: minecraft:item.goat_horn.play"],
  [9, "Render thread", "INFO", "Sound engine started"],
  [10, "Render thread", "INFO", "Created: 1024x1024x4 minecraft:textures/atlas/blocks.png-atlas"],
  [15, "Server thread", "INFO", "Starting integrated minecraft server version 1.21.11"],
  [17, "Render thread", "INFO", "Preparing spawn area: 84%"],
  [19, "Render thread", "ERROR", "Failed to load texture salami:textures/cape/custom.png\njava.io.FileNotFoundException: salami:textures/cape/custom.png\n\tat net.minecraft.client.renderer.texture.SimpleTexture.load(SimpleTexture.java:45)\n\tat dev.beispiel.Umhang.laden(Umhang.java:131)"],
  [20, "Render thread", "INFO", "Connecting to localhost, 25565"],
  [21, "Render thread", "INFO", "[CHAT] SalamiFan joined the game"],
  [22, "Netty Client IO #1", "DEBUG", "Handshake with localhost finished in 12 ms"],
  [35, "Render thread", "WARN", "Received passengers for unknown entity"],
  [57, "Render thread", "INFO", "[CHAT] Welcome to the server!"],
];
const SPAETER: [string, string, string][] = [
  ["Render thread", "INFO", "[CHAT] <Krustenkoenig> Kommt jemand mit in die Höhle?"],
  ["Server thread", "INFO", "Saving chunks for level 'ServerLevel[Neue Welt]'/minecraft:overworld"],
  ["Worker-Main-3", "INFO", "Loaded 7 recipes, 1520 advancements and a rather long list of data pack entries that nobody ever reads to the end, but it is here so that a long line can be tried out: minecraft:recipes/building_blocks/polished_deepslate_from_cobbled_deepslate_stonecutting"],
  ["Render thread", "WARN", "Can't keep up! Is the server overloaded? Running 2041ms or 40 ticks behind"],
  ["IO-Worker-2", "INFO", "Unpacking region r.0.-1.mca"],
];

const BASIS = 21 * 3600 + 27 * 60 + 5;
const zwei = (n: number) => String(Math.floor(n)).padStart(2, "0");
const zeile = (sek: number, thread: string, stufe: string, text: string) =>
  `[${zwei((sek / 3600) % 24)}:${zwei((sek / 60) % 60)}:${zwei(sek % 60)}] [${thread}/${stufe}]: ${text}\n`;

/** Wachsendes Beispielprotokoll; `zeilen` füllt es am Anfang auf. */
export class Beispielprotokoll {
  private text = FEST.map(([s, ...rest]) => zeile(BASIS + s, ...rest)).join("");
  private zuletzt = Date.now();
  private nr = 0;

  constructor(zeilen = 0) {
    const mehr: string[] = [];
    for (let i = 22; i < zeilen; i++) mehr.push(this.naechste(BASIS + 60 + i / 20));
    this.text += mehr.join("");
  }

  private naechste(sek: number) {
    const [thread, stufe, text] = SPAETER[this.nr++ % SPAETER.length] ?? ["main", "INFO", ""];
    return zeile(sek, thread, stufe, text);
  }

  lesen(marke: number, menge: number, laeuft: boolean): Protokollteil {
    while (laeuft && Date.now() - this.zuletzt > 1500) {
      this.zuletzt += 1500;
      this.text += this.naechste(BASIS + 60 + this.nr);
    }
    const beginn = marke < 0 ? Math.max(0, this.text.length + marke) : marke;
    let ende = Math.min(this.text.length, beginn + menge);
    if (ende < this.text.length) ende = this.text.lastIndexOf("\n", ende) + 1;
    return { text: this.text.slice(beginn, ende), marke: ende, beginn, fertig: ende === this.text.length, abgeschnitten: false };
  }
}
