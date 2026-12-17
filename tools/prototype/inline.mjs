// Turns the prototype build (dist-prototype) into one self-contained HTML file: docs/Conference-Prototype.html
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.join(root, "dist-prototype");
let html = fs.readFileSync(path.join(dist, "index.html"), "utf8");

html = html.replace(/<link rel="stylesheet"[^>]*href="\.?\/?([^"]+)"[^>]*>/g, (_, href) => `<style>\n${fs.readFileSync(path.join(dist, href), "utf8")}\n</style>`);
html = html.replace(/<script type="module"[^>]*src="\.?\/?([^"]+)"[^>]*><\/script>/g, (_, src) => {
  const js = fs.readFileSync(path.join(dist, src), "utf8").replace(/<\/script/gi, "<\\/script");
  return `<script type="module">\n${js}\n</script>`;
});
if (/src="\.?\/?assets\//.test(html) || /href="\.?\/?assets\//.test(html)) throw new Error("An asset was not inlined");

const out = path.join(root, "docs", "Conference-Prototype.html");
fs.writeFileSync(out, html);
console.log(`${out}  ${(fs.statSync(out).size / 1024 / 1024).toFixed(2)} MB`);
