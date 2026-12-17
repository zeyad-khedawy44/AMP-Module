// Stakeholder prototype build (not used by `npm run build` / pac code push).
// The real app's code with the Power Apps SDK replaced by an in-browser demo data store, built into ONE html file.
//   Dev:   npx vite --config tools/prototype/vite.config.ts
//   Build: npx vite build --config tools/prototype/vite.config.ts && node tools/prototype/inline.mjs
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

const here = __dirname;
const root = path.resolve(here, "../..");

// The prototype shows the Conference side only. These source tweaks apply to the prototype build alone.
const conferenceOnly = (): Plugin => ({
  name: "conference-only",
  enforce: "pre",
  transform(code, id) {
    const f = id.replace(/\\/g, "/");
    if (f.endsWith("/src/lib/session.tsx")) return code.replace(`entities: ["Academy", "Conference"]`, `entities: ["Conference"]`);
    // Training is the Academy 8-stage walkthrough: not part of the Conference prototype
    if (f.endsWith("/src/components/Layout.tsx")) return code.replace(`const HIDDEN_NAV = [`, `const HIDDEN_NAV = ["/training", `);
    return null;
  },
});

export default defineConfig({
  root: here,
  base: "./",
  publicDir: false,
  plugins: [conferenceOnly(), react()],
  resolve: {
    alias: {
      "@microsoft/power-apps/data": path.resolve(here, "mock-data.ts"),
      "@microsoft/power-apps/app": path.resolve(here, "mock-app.ts"),
    },
  },
  server: { port: 5198, strictPort: true, fs: { allow: [root] } },
  build: {
    outDir: path.resolve(root, "dist-prototype"),
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    modulePreload: false,
    chunkSizeWarningLimit: 100_000,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
