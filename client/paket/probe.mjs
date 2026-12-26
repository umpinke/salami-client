// Prüft ein eben gebautes Probepaket auf dem Rechner, der es gebaut hat (Windows, macOS): Tests, Umstieg vom
// alten Launcher, neue Installation, Start. Läuft nur auf Wegwerf-Rechnern von GitHub: Es ändert die
// hosts-Datei und installiert Programme. Beweise (Bilder, Listen, Protokolle) landen in $OUT_DIR/probe.
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (process.env.GITHUB_ACTIONS !== "true") {
  console.error("Nur auf GitHub: Diese Probe installiert Programme und ändert die hosts-Datei.");
  process.exit(1);
}
delete process.env.SALAMI_CURSEFORGE_API_KEY;
delete process.env.CURSEFORGE_KEY;
const client = join(dirname(fileURLToPath(import.meta.url)), "..");
const launcher = join(client, "../launcher");
const args = process.argv.slice(2);
const ziel = args.includes("--target") ? args[args.indexOf("--target") + 1] : undefined;
const windows = process.platform === "win32";
const mac = process.platform === "darwin";
const aus = resolve(launcher, process.env.OUT_DIR ?? "release-out", "probe");
mkdirSync(aus, { recursive: true });
const buendel = join(launcher, "src-tauri/target", ...(ziel ? [ziel] : []), "release/bundle");
const ALT = "2.1.6";
const warte = (s) => new Promise((f) => setTimeout(f, s * 1000));

const ergebnis = [];
function merke(name, gut, mehr = "") {
  ergebnis.push({ name, gut, mehr });
  console.log(`PROBE ${gut ? "gut     " : "SCHLECHT"} ${name} ${mehr}`);
}
/** Lauf mit Protokoll; bricht nie ab, damit alle Beweise zusammenkommen. */
function lauf(name, befehl, argumente, { cwd = client, frist = 40 * 60 } = {}) {
  const r = spawnSync(befehl, argumente, { cwd, encoding: "utf8", maxBuffer: 256 << 20, timeout: frist * 1000 });
  const text = `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ?? ""}`;
  appendFileSync(join(aus, `${name}.log`), `> ${befehl} ${argumente.join(" ")}\n${text}\n= ${r.status}\n`);
  return { status: r.status, text };
}
const ps = (name, skript) => lauf(name, "powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", skript]);

function liste(name, ordner) {
  const zeilen = [];
  const gehen = (o) => {
    for (const e of readdirSync(o, { withFileTypes: true })) {
      const p = join(o, e.name);
      if (e.isDirectory() && zeilen.length < 5000) gehen(p);
      else if (e.isFile()) zeilen.push(`${statSync(p).size}\t${relative(ordner, p)}`);
    }
  };
  if (existsSync(ordner)) gehen(ordner);
  writeFileSync(join(aus, `${name}.txt`), `${ordner}\n${zeilen.sort().join("\n")}\n`);
  return zeilen.map((z) => z.split("\t")[1].replaceAll("\\", "/"));
}

function foto(name) {
  const datei = join(aus, `${name}.png`);
  if (mac) lauf("foto", "screencapture", ["-x", datei], { frist: 30 });
  if (windows)
    ps("foto", `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Left,$b.Top,0,0,$i.Size); $i.Save('${datei}')`);
}

function tests() {
  lauf("pruefen", "rustup", ["component", "add", "clippy"]);
  const c = lauf("pruefen", "cargo", ["clippy", "--workspace", "--all-targets", "--locked", "--", "-D", "warnings"]);
  merke("clippy", c.status === 0);
  // Die Clip-Tests prüfen ihre Videos mit ffmpeg
  if (windows) lauf("ffmpeg", "choco", ["install", "ffmpeg", "-y", "--no-progress"], { frist: 300 });
  else if (mac) lauf("ffmpeg", "brew", ["install", "ffmpeg"], { frist: 600 });
  else lauf("ffmpeg", "sudo", ["apt-get", "install", "-y", "ffmpeg"], { frist: 300 });
  // Brauchen den Server der Handy-App, den es auf GitHub nicht gibt; hier auf dem Server laufen sie mit.
  const ohne = [
    "abgewiesenes_bild_geht_nur_einmal_hoch",
    "alte_kopplung_und_freunde_gelten_weiter",
    "entferntes_konto_laesst_keine_sitzung_zurueck",
    "faule_spielzeit_haelt_die_uebrige_nicht_auf",
    "kein_token_in_dateien_ereignissen_und_fehlern",
    "koppeln_hochladen_trennen_loeschen",
    "nur_mit_schalter_und_kopplung",
    "quest_abholen",
    "spielzeit_uebersteht_ausfall_und_neustart",
    "voll_und_abgelehnt",
  ];
  const t = lauf("tests", "cargo", ["test", "--workspace", "--locked", "--no-fail-fast", "--", ...ohne.flatMap((n) => ["--skip", n])]);
  const gut = [...t.text.matchAll(/(\d+) passed; (\d+) failed/g)];
  const summe = (i) => gut.reduce((s, m) => s + Number(m[i]), 0);
  merke("Rust-Tests", t.status === 0, `${summe(1)} gut, ${summe(2)} schlecht`);
}

async function laden(name) {
  const r = await fetch(`https://github.com/umpinke/salami-client/releases/download/v${ALT}/${name}`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  const datei = join(process.env.RUNNER_TEMP, name);
  writeFileSync(datei, Buffer.from(await r.arrayBuffer()));
  return datei;
}

async function aufWindows() {
  const daten = join(process.env.APPDATA, "salamiclient", "SalamiClient");
  const ort = join(process.env.LOCALAPPDATA, "Salami Client");
  const exe = join(ort, "salami-client.exe");
  const weg = () => lauf("beenden", "taskkill", ["/F", "/T", "/IM", "salami-client.exe"]);
  const laeuft = () => lauf("prozesse", "tasklist", ["/FI", "IMAGENAME eq salami-client.exe"]).text.includes("salami-client.exe");
  const setup = readdirSync(join(buendel, "nsis")).find((n) => n.endsWith("-setup.exe"));
  const neu = join(buendel, "nsis", setup);

  lauf("installieren", await laden(`Salami-Client_${ALT}_x64-setup.exe`), ["/S"], { frist: 300 });
  const altDateien = liste("alt-programm", ort);
  merke("alter Launcher installiert", existsSync(exe), altDateien.length + " Dateien");
  if (existsSync(exe)) spawn(exe, [], { detached: true, stdio: "ignore" }).unref();
  await warte(40);
  foto("1-alt");
  weg();
  await warte(3);
  liste("alt-daten", daten);

  // So ruft der Updater des alten Launchers das neue Setup auf; /R startet danach das Programm.
  lauf("installieren", neu, ["/P", "/R", "/UPDATE"], { frist: 600 });
  await warte(40);
  foto("2-nach-update");
  merke("läuft nach dem Update", laeuft());
  const neuDateien = liste("neu-programm", ort);
  const reste = neuDateien.filter((d) => /capture|avcodec|avformat|avutil|swresample|graphics-hook|^mods\/|referral/.test(d));
  merke("keine Reste vom alten Programm", reste.length === 0, reste.join(", "));
  merke("Mods mitgeliefert", neuDateien.filter((d) => /^beilagen\/salami-core-.*\.jar$/.test(d)).length === 6);
  liste("neu-daten", daten);
  lauf("version", exe, ["--version"], { frist: 20 });
  ps("eintraege", `Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* | Where-Object DisplayName -like '*Salami*' | Format-List DisplayName,DisplayVersion,InstallLocation,MainBinaryName,UninstallString; $s=New-Object -ComObject WScript.Shell; Get-ChildItem "$env:APPDATA\\Microsoft\\Windows\\Start Menu","$env:USERPROFILE\\Desktop" -Recurse -Filter *Salami*.lnk | ForEach-Object { $_.FullName + ' -> ' + $s.CreateShortcut($_.FullName).TargetPath }; Get-ItemProperty HKCU:\\Software\\Classes\\salami\\shell\\open\\command,HKCU:\\Software\\Classes\\.salamipack | Format-List`);
  weg();
  await warte(3);

  lauf("installieren", join(ort, "uninstall.exe"), ["/S"], { frist: 300 });
  await warte(15);
  merke("deinstalliert sauber", !existsSync(exe), liste("nach-deinstallation", ort).join(", "));
  merke("Spielerdaten bleiben beim Deinstallieren", existsSync(daten));
  lauf("installieren", neu, ["/S"], { frist: 600 });
  if (existsSync(exe)) spawn(exe, [], { detached: true, stdio: "ignore" }).unref();
  await warte(30);
  foto("3-frisch");
  merke("frisch installiert läuft", laeuft());
  weg();
  protokolle(daten);
}

async function aufMac() {
  const daten = join(homedir(), "Library/Application Support/dev.salamiclient.SalamiClient");
  const app = "/Applications/Salami Client.app";
  const laeuft = () => lauf("prozesse", "pgrep", ["-fl", "Salami Client.app"]).status === 0;
  const weg = () => lauf("beenden", "pkill", ["-f", "Salami Client.app/Contents/MacOS"]);
  const altName = `Salami-Client_${ALT}_macOS-${ziel?.startsWith("x86_64") ? "Intel" : "Apple-Silicon"}.app.tar.gz`;
  lauf("installieren", "tar", ["-xzf", await laden(altName), "-C", "/Applications"]);
  liste("alt-programm", app);
  lauf("starten", "open", [app]);
  await warte(40);
  foto("1-alt");
  merke("alter Launcher läuft", laeuft());
  weg();
  await warte(3);
  liste("alt-daten", daten);

  const dmg = readdirSync(join(buendel, "dmg")).find((n) => n.endsWith(".dmg"));
  lauf("installieren", "hdiutil", ["attach", join(buendel, "dmg", dmg), "-nobrowse", "-mountpoint", "/tmp/salami-dmg"]);
  liste("dmg", "/tmp/salami-dmg");
  lauf("installieren", "rm", ["-rf", app]);
  lauf("installieren", "ditto", ["/tmp/salami-dmg/Salami Client.app", app]);
  lauf("installieren", "hdiutil", ["detach", "/tmp/salami-dmg"]);
  merke("Signatur gültig", lauf("signatur", "codesign", ["--verify", "--deep", "--strict", "--verbose=2", app]).status === 0);
  lauf("signatur", "codesign", ["-d", "--entitlements", "-", app]);
  lauf("signatur", "plutil", ["-p", join(app, "Contents/Info.plist")]);
  const dateien = liste("neu-programm", app);
  merke("Mods mitgeliefert", dateien.filter((d) => /Resources\/beilagen\/salami-core-.*\.jar$/.test(d)).length === 6);
  lauf("starten", "open", [app]);
  await warte(40);
  foto("2-nach-update");
  merke("läuft nach dem Update", laeuft());
  weg();
  // Zeigt dieser Rechner WebGL überhaupt, und was bleibt nach dem Einblenden stehen?
  const server = createServer((_, a) => a.writeHead(200, { "content-type": "text/html" }).end(WEBGL));
  await new Promise((f) => server.listen(0, "127.0.0.1", f));
  lauf("starten", "open", ["-a", "Safari"]);
  await warte(8);
  lauf("starten", "open", ["-a", "Safari", `http://127.0.0.1:${server.address().port}/`]);
  await warte(20);
  foto("3-webgl");
  lauf("beenden", "pkill", ["-x", "Safari"]);
  server.close();
  liste("neu-daten", daten);
  protokolle(daten);
}

/** Leinwände: ständig gezeichnet, einmal gezeichnet und eingeblendet, eingeblendet und kurz nachgezeichnet, Abzug der ersten in 2D */
const WEBGL = `<!doctype html><meta charset="utf-8"><style>canvas{width:200px;height:200px;transition:opacity .2s}p{display:inline-block;margin:10px;background:#a00}</style>
<p>immer<br><canvas id=a></canvas></p><p>einmal<br><canvas id=b style="opacity:0"></canvas></p><p>nach<br><canvas id=c style="opacity:0"></canvas></p><p>abzug<br><canvas id=d></canvas></p><pre id=t></pre>
<script>
const neu=(id)=>{const c=document.getElementById(id),g=c.getContext("webgl2",{alpha:false});return[c,()=>{g.clearColor(0,1,0,1);g.clear(g.COLOR_BUFFER_BIT)},g]};
const[,a,g]=neu("a"),[b,bz]=neu("b"),[c,cz]=neu("c");
const d=document.getElementById("d").getContext("2d");
const immer=()=>{a();d.drawImage(document.getElementById("a"),0,0);requestAnimationFrame(immer)};immer();
setTimeout(()=>{bz();b.style.opacity=1;cz();c.style.opacity=1;const bis=performance.now()+600;const nach=(z)=>{cz();if(z<bis)requestAnimationFrame(nach)};requestAnimationFrame(nach)},1000);
const i=g.getExtension("WEBGL_debug_renderer_info");t.textContent=navigator.userAgent+"\\n"+g.getParameter(i?i.UNMASKED_RENDERER_WEBGL:g.RENDERER);
</script>`;

/** Protokolle des Launchers; auf dem Wegwerf-Rechner steht nichts Persönliches darin. */
function protokolle(daten) {
  for (const o of ["logs", "log"]) if (existsSync(join(daten, o))) cpSync(join(daten, o), join(aus, "protokolle", o), { recursive: true });
}

// Testläufe dürfen nichts an die echten Salami-Server schicken.
const sperre = ["salami-client-zaehler.umpinke.de", "salami-client.umpinke.de", "umpinke.de"].map((h) => `0.0.0.0 ${h}`).join("\n");
if (windows) appendFileSync("C:\\Windows\\System32\\drivers\\etc\\hosts", `\r\n${sperre.replaceAll("\n", "\r\n")}\r\n`);
else spawnSync("sudo", ["tee", "-a", "/etc/hosts"], { input: `\n${sperre}\n`, stdio: ["pipe", "ignore", "inherit"] });

try {
  if (windows) await aufWindows();
  if (mac) await aufMac();
} catch (e) {
  merke("Installation", false, String(e?.stack ?? e));
}
// Rosetta und zweimal dieselben Tests lohnen nicht.
if (!ziel?.startsWith("x86_64-apple")) tests();
writeFileSync(join(aus, "ergebnis.json"), JSON.stringify(ergebnis, null, 1));
