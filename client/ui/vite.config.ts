import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // Die Vorschau liest die Kataloge des Servers; ins fertige Programm kommen sie so nicht.
  server: { host: "127.0.0.1", port: 1440, strictPort: true, fs: { allow: [".", "../../server/capes"] } },
  preview: { host: "127.0.0.1", port: 1440, strictPort: true },
  // WebKitGTK, WKWebView und WebView2
  build: {
    target: ["chrome110", "safari16.4"],
    assetsInlineLimit: 0,
    // Das Update-Fenster und der Hinweis über dem Spiel sind eigene kleine Seiten.
    rolldownOptions: { input: ["index.html", "update.html", "hinweis.html"] },
  },
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
});
