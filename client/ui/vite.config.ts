import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", port: 1440, strictPort: true },
  preview: { host: "127.0.0.1", port: 1440, strictPort: true },
  // WebKitGTK, WKWebView und WebView2
  build: { target: ["chrome110", "safari16.4"], assetsInlineLimit: 0 },
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
});
