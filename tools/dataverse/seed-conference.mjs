// Loads the Conference configuration into DT New (CLAUDE.md §12 step 1). Data rows only — no customizations, nothing published.
//   1. Back-fills amp_entity on existing rows (Academy; Shared for Academy master data)
//   2. Creates the 13 Conference stage definitions (gate mode Prerequisites) and links prerequisites (N:N)
//   3. Seeds the Conference master data (§7.3)
// Safe to re-run. Use --dry-run to only report what would change.
//
// IMPORTANT: run this only together with (or after) pushing the new app. The app version that is live before this
// change creates a stage row for every stage definition, so Conference stages would leak into new Academy programs.
//
//   cd tools/dataverse && node seed-conference.mjs [--dry-run]
import { api, ORG } from "./dv.mjs";
import { CONF_MASTER_DATA, CONF_STAGES } from "../../src/lib/conference/config.ts";
import { choices } from "../../src/lib/schemaDef.ts";

const DRY = process.argv.includes("--dry-run");
const OPT = 749320000;
const C = (set, label) => { const i = choices[set].indexOf(label); if (i < 0) throw new Error(`Unknown ${set}.${label}`); return OPT + i; };
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const all = async (rel) => { const out = []; let url = rel; while (url) { const r = await api("GET", url, undefined, { Prefer: "odata.maxpagesize=500" }); out.push(...r.value); url = r["@odata.nextLink"]; } return out; };
const patch = (set, id, body) => (DRY ? Promise.resolve() : api("PATCH", `${set}(${id})`, body));
const post = async (set, body) => (DRY ? { [`${set}id`]: "dry" } : api("POST", set, body, { Prefer: "return=representation" }));
let changes = 0;

// 1. Back-fill amp_entity
const backfill = [
  ["amp_programs", "amp_programid", () => C("entity", "Academy")],
  ["amp_tasks", "amp_taskid", () => C("entity", "Academy")],
  ["amp_assignments", "amp_assignmentid", () => C("entity", "Academy")],
  ["amp_masterdatas", "amp_masterdataid", () => C("entity", "Shared")],
];
for (const [set, pk, val] of backfill) {
  const rows = await all(`${set}?$select=${pk},amp_name,amp_entity&$filter=amp_entity eq null`);
  for (const r of rows) { await patch(set, r[pk], { amp_entity: val(r) }); changes++; }
  log(`${set}: ${rows.length} row(s) back-filled`);
}
const academyStages = await all(`amp_stagedefinitions?$select=amp_stagedefinitionid,amp_entity,amp_gatemode&$filter=amp_entity eq null or amp_entity eq ${C("entity", "Academy")}`);
for (const r of academyStages) {
  if (r.amp_entity == null || r.amp_gatemode == null) { await patch("amp_stagedefinitions", r.amp_stagedefinitionid, { amp_entity: C("entity", "Academy"), amp_gatemode: C("gatemode", "Sequential") }); changes++; }
}
log(`Academy stage definitions checked: ${academyStages.length}`);

// 2. Conference stage definitions
const confStages = await all(`amp_stagedefinitions?$select=amp_stagedefinitionid,amp_sequence&$filter=amp_entity eq ${C("entity", "Conference")}`);
const bySeq = new Map(confStages.map((r) => [r.amp_sequence, r.amp_stagedefinitionid]));
for (const st of CONF_STAGES) {
  if (bySeq.has(st.seq)) continue;
  const r = await post("amp_stagedefinitions", {
    amp_name: st.name, amp_shortname: st.short, amp_sequence: st.seq, amp_purpose: st.purpose, amp_ownerpositions: st.owners, amp_requirement: st.requirement,
    amp_entity: C("entity", "Conference"), amp_gatemode: C("gatemode", "Prerequisites"), amp_isoptional: !!st.optional, amp_isongoing: !!st.ongoing,
    amp_completionrule: st.rule, amp_prerequisites: st.prerequisites.join(","),
  });
  bySeq.set(st.seq, r.amp_stagedefinitionid); changes++;
  log(`+ stage ${st.seq}. ${st.name}`);
}
// Prerequisite N:N: Entity1 = the stage, Entity2 = its prerequisite
if (!DRY) {
  const rel = await api("GET", "RelationshipDefinitions/Microsoft.Dynamics.CRM.ManyToManyRelationshipMetadata?$select=SchemaName,Entity1NavigationPropertyName,Entity2NavigationPropertyName&$filter=SchemaName eq 'amp_stagedefinition_prerequisite'");
  const nav = rel.value[0]?.Entity1NavigationPropertyName;
  if (!nav) log("! N:N amp_stagedefinition_prerequisite not found — run build.mjs first");
  else {
    for (const st of CONF_STAGES) {
      const id = bySeq.get(st.seq);
      const have = new Set((await all(`amp_stagedefinitions(${id})/${nav}?$select=amp_stagedefinitionid`)).map((x) => x.amp_stagedefinitionid));
      for (const p of st.prerequisites) {
        const pid = bySeq.get(p);
        if (!pid || have.has(pid)) continue;
        await api("POST", `amp_stagedefinitions(${id})/${nav}/$ref`, { "@odata.id": `${ORG}/api/data/v9.2/amp_stagedefinitions(${pid})` });
        changes++;
      }
    }
    log("prerequisites linked");
  }
}

// 3. Conference master data
const md = await all("amp_masterdatas?$select=amp_name,amp_category");
const key = (c, n) => `${c}|${String(n).toLowerCase()}`;
const have = new Set(md.map((m) => key(m.amp_category, m.amp_name)));
for (const [cat, values] of Object.entries(CONF_MASTER_DATA)) {
  const c = C("masterdatacategory", cat);
  let order = 1, added = 0;
  for (const v of values) {
    if (!have.has(key(c, v))) { await post("amp_masterdatas", { amp_name: v, amp_category: c, amp_sortorder: order, amp_entity: C("entity", "Conference") }); added++; changes++; }
    order++;
  }
  if (added) log(`+ ${added} ${cat}`);
}
log(`${DRY ? "Would change" : "Changed"} ${changes} row(s). Nothing published.`);
