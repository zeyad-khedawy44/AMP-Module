// Data for the Academy requirement changes of 17 Dec 2026 (R1, R5, R28). Data rows only — no customizations, nothing published.
//   1. Master data "Studio & Marketing Assets" (R5)            TODO(BIZ): final list from Marketing / Studio
//   2. Academy cost categories for the cost breakdown (R28)     TODO(BIZ): final cost type list from Finance
//   3. Back-fills amp_country on Academy programs from the region name (R1); programs it cannot place are listed, not guessed.
// Safe to re-run. Use --dry-run to only report what would change.
//
//   cd tools/dataverse && node seed-academy-changes.mjs [--dry-run]
import { api } from "./dv.mjs";
import { choices } from "../../src/lib/schemaDef.ts";

const DRY = process.argv.includes("--dry-run");
const OPT = 749320000;
const C = (set, label) => { const i = choices[set].indexOf(label); if (i < 0) throw new Error(`Unknown ${set}.${label}`); return OPT + i; };
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const all = async (rel) => { const out = []; let url = rel; while (url) { const r = await api("GET", url, undefined, { Prefer: "odata.maxpagesize=500,odata.include-annotations=\"OData.Community.Display.V1.FormattedValue\"" }); out.push(...r.value); url = r["@odata.nextLink"]; } return out; };
const patch = (set, id, body) => (DRY ? Promise.resolve() : api("PATCH", `${set}(${id})`, body));
const post = (set, body) => (DRY ? Promise.resolve() : api("POST", set, body));
let changes = 0;

const SEED = {
  // TODO(BIZ): placeholder list from the 17 Dec meeting notes.
  "Studio & Marketing Assets": { entity: "Academy", values: ["Instructor video shooting", "Content", "Script", "PDF", "Media buying", "Posts", "Commitment"] },
  // TODO(BIZ): Academy cost types (Conference keeps its own list from the costing sheets).
  "Cost Categories": { entity: "Academy", values: ["Marketing spend", "Sponsor-related costs", "Accreditation", "Coffee break", "Lunch", "Instructor fee", "Venue", "Materials", "Other"] },
};

// 1–2. Master data
const md = await all("amp_masterdatas?$select=amp_name,amp_category,amp_entity");
const key = (c, n) => `${c}|${String(n).trim().toLowerCase()}`;
const have = new Map(md.map((m) => [key(m.amp_category, m.amp_name), m]));
for (const [cat, { entity, values }] of Object.entries(SEED)) {
  const c = C("masterdatacategory", cat);
  let order = 1, added = 0, skipped = 0;
  for (const v of values) {
    const ex = have.get(key(c, v));
    if (!ex) { await post("amp_masterdatas", { amp_name: v, amp_category: c, amp_sortorder: order, amp_entity: C("entity", entity) }); added++; changes++; }
    else skipped++; // the same value already exists (e.g. a Conference cost category): the category/value key allows only one row, so it stays as it is
    order++;
  }
  log(`${cat}: ${added} added, ${skipped} already present`);
}

// 3. Country on Academy programs
const KSA = /\b(ksa|saudi|riyadh|jeddah|jedda|dammam|khobar|makkah|mecca|madinah|medina)\b/i;
const EGY = /\b(egypt|egy|cairo|giza|alex|alexandria|delta|upper egypt|mansoura|tanta)\b/i;
const programs = await all(`amp_programs?$select=amp_programid,amp_programcode,amp_name,amp_country,amp_entity,_amp_regionid_value&$filter=amp_country eq null and (amp_entity eq null or amp_entity eq ${C("entity", "Academy")})`);
const unknown = [];
for (const p of programs) {
  const region = p["_amp_regionid_value@OData.Community.Display.V1.FormattedValue"] ?? "";
  const country = KSA.test(region) ? "KSA" : EGY.test(region) ? "Egypt" : null;
  if (!country) { unknown.push(`${p.amp_programcode ?? ""} ${p.amp_name} (region: ${region || "none"})`); continue; }
  await patch("amp_programs", p.amp_programid, { amp_country: C("country", country) });
  changes++;
}
log(`Academy programs without a country: ${programs.length}; set ${programs.length - unknown.length}`);
if (unknown.length) log(`Could not tell the country — set it on the program:\n  ${unknown.join("\n  ")}`);
log(`${DRY ? "DRY RUN — would change" : "Changed"} ${changes} row(s).`);
