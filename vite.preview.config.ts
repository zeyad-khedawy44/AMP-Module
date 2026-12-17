// Local UI preview (not used by `npm run build` / pac code push): the Power Apps SDK is replaced by an in-memory copy
// of DT New test data. FIXTURE=<path to JSON from tools/ui-preview/dump.mjs> npx vite --config vite.preview.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";

const fixture = process.env.FIXTURE ?? "";
export default defineConfig({
  plugins: [react(), {
    name: "fixture", resolveId: (id) => (id === "virtual:fixture" ? "\0fixture" : null),
    load: (id) => (id === "\0fixture" ? `export default ${fs.readFileSync(fixture, "utf8")};` : null),
  }],
  resolve: { alias: {
    "@microsoft/power-apps/data": path.resolve(__dirname, "tools/ui-preview/mock-data.ts"),
    "@microsoft/power-apps/app": path.resolve(__dirname, "tools/ui-preview/mock-app.ts"),
  } },
  server: { port: 5199, strictPort: true },
});
