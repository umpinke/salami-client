// node render.mjs [--fps 60] [--workers 4] [--at 1,2.5,…]   (--at: nur Standbilder nach out/stills)
import { createRequire } from "node:module"; import { mkdirSync, writeFileSync, existsSync } from "node:fs"; import { serve } from "./serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i < 0 ? d : process.argv[i + 1]; };
const s = await serve(), url = `http://127.0.0.1:${s.address().port}/`, stills = arg("at"), fps = +arg("fps", 60), workers = +arg("workers", 4);
const dir = stills ? "out/stills" : "out/frames"; mkdirSync(dir, { recursive: true });
const open = async () => { const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on("pageerror", (e) => console.log("FEHLER", e.message)); p.on("console", (m) => m.type() === "error" && console.log("konsole", m.text())); await p.goto(url); await p.waitForFunction("window.READY", null, { timeout: 60000 }); return [b, p]; };
const shot = async (p, t, f) => { await p.evaluate((x) => window.seek(x), t); await p.screenshot({ path: f, type: "jpeg", quality: stills ? 85 : 94 }); };
const list = stills ? stills.split(",").map((t) => [+t, `${dir}/${(+t).toFixed(2).padStart(5, "0")}.jpg`]) : null;
let jobs = list; if (!jobs) { const [b, p] = await open(); const d = await p.evaluate("window.DURATION"); await b.close(); jobs = Array.from({ length: Math.round(d * fps) }, (_, i) => [i / fps, `${dir}/${String(i).padStart(5, "0")}.jpg`]).filter(([, f]) => !existsSync(f)); }
const total = jobs.length, t0 = Date.now(); let done = 0; const per = 40, chunks = []; for (let i = 0; i < jobs.length; i += per) chunks.push(jobs.slice(i, i + per));
await Promise.all(Array.from({ length: Math.min(workers, chunks.length || 1) }, async () => { const [b, p] = await open(); for (let c; (c = chunks.shift()); ) { for (const [t, f] of c) { await shot(p, t, f); done++; } if (!stills) writeFileSync("out/progress.txt", `${done}/${total} ${((Date.now() - t0) / 1000).toFixed(0)}s\n`); } await b.close(); }));
console.log(`${done} Bilder in ${((Date.now() - t0) / 1000).toFixed(1)}s`); s.close();
