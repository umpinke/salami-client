import { build } from "esbuild";
// Die Kataloge kommen direkt aus dem Repo; `@tauri-apps/api` braucht das Video nicht.
await build({ entryPoints: ["src/main.js"], bundle: true, format: "esm", outfile: "dist/main.js", target: "chrome120", loader: { ".ttf": "file" }, nodePaths: ["node_modules"],
  plugins: [{ name: "stub", setup(b) { b.onResolve({ filter: /^@tauri-apps\// }, () => ({ path: "tauri", namespace: "stub" })); b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const invoke = () => Promise.reject(new Error('kein Launcher'))" })); } }] });
