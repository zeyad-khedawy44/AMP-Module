// Data for the conference changes agreed in the Recording 1 review (R1, R5, R7, R8). Data rows only — no customizations, nothing published.
//   1. Conference stage definitions: Program (3) and Workshops (4) now require only Board (1), so they run side by side with Speakers (R5, R7).
//      Updates the "Prerequisite Sequences" text, the purpose / requirement texts, and the prerequisite N:N links.
//   2. Master data "Accreditation Types" placeholders (R8)          TODO(BIZ) D1: the real list
//   3. Back-fills the primary board member (R1) on existing conferences from the partner's doctor / contact person; the rest are listed.
// Safe to re-run. Use --dry-run to only report what would change.
//
//   cd tools/dataverse && node seed-conference-changes.mjs [--dry-run]
import { api, ORG } from "./dv.mjs";
import { choices } from "../../src/lib/schemaDef.ts";
import { CONF_STAGES, CONF_MASTER_DATA } from "../../src/lib/conference/config.ts";

const DRY = process.argv.includes("--dry-run");
const OPT = 749320000;
const C = (set, label) => { const i = choices[set].indexOf(label); if (i < 0) throw new Error(`Unknown ${set}.${label}`); return OPT + i; };
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const all = async (rel) => { const out = []; let url = rel; while (url) { const r = await api("GET", url, undefined, { Prefer: "odata.maxpagesize=500,odata.include-annotations=\"OData.Community.Display.V1.FormattedValue\"" }); out.push(...r.value); url = r["@odata.nextLink"]; } return out; };
const patch = (set, id, body) => (DRY ? Promise.resolve() : api("PATCH", `${set}(${id})`, body));
const post = (set, body) => (DRY ? Promise.resolve() : api("POST", set, body));
let changes = 0;

// 1. Stage definitions
const defs = await all(`amp_stagedefinitions?$select=amp_stagedefinitionid,amp_sequence,amp_prerequisites,amp_purpose,amp_requirement&$filter=amp_entity eq ${C("entity", "Conference")}`);
const bySeq = new Map(defs.map((d) => [d.amp_sequence, d]));
for (const st of CONF_STAGES) {
  const d = bySeq.get(st.seq);
  if (!d) { log(`! stage ${st.seq} is missing — run seed-conference.mjs first`); continue; }
  const body = {};
  if ((d.amp_prerequisites ?? "") !== st.prerequisites.join(",")) body.amp_prerequisites = st.prerequisites.join(",");
  if (d.amp_purpose !== st.purpose) body.amp_purpose = st.purpose;
  if (d.amp_requirement !== st.requirement) body.amp_requirement = st.requirement;
  if (Object.keys(body).length) { await patch("amp_stagedefinitions", d.amp_stagedefinitionid, body); changes++; log(`stage ${st.seq}: ${Object.keys(body).join(", ")}`); }
}
const rel = await api("GET", "RelationshipDefinitions/Microsoft.Dynamics.CRM.ManyToManyRelationshipMetadata?$select=SchemaName,Entity1NavigationPropertyName&$filter=SchemaName eq 'amp_stagedefinition_prerequisite'");
const nav = rel.value[0]?.Entity1NavigationPropertyName;
if (!nav) log("! N:N amp_stagedefinition_prerequisite not found");
else {
  const idToSeq = new Map(defs.map((d) => [d.amp_stagedefinitionid, d.amp_sequence]));
  for (const st of CONF_STAGES) {
    const id = bySeq.get(st.seq)?.amp_stagedefinitionid;
    if (!id) continue;
    const linked = (await all(`amp_stagedefinitions(${id})/${nav}?$select=amp_stagedefinitionid`)).map((x) => x.amp_stagedefinitionid);
    for (const pid of linked) {
      if (st.prerequisites.includes(idToSeq.get(pid))) continue;
      if (!DRY) await api("DELETE", `amp_stagedefinitions(${id})/${nav}(${pid})/$ref`);
      changes++; log(`stage ${st.seq}: prerequisite ${idToSeq.get(pid)} unlinked`);
    }
    for (const p of st.prerequisites) {
      const pid = bySeq.get(p)?.amp_stagedefinitionid;
      if (!pid || linked.includes(pid)) continue;
      if (!DRY) await api("POST", `amp_stagedefinitions(${id})/${nav}/$ref`, { "@odata.id": `${ORG}/api/data/v9.2/amp_stagedefinitions(${pid})` });
      changes++; log(`stage ${st.seq}: prerequisite ${p} linked`);
    }
  }
}

// 2. Accreditation types
const md = await all("amp_masterdatas?$select=amp_name,amp_category");
const key = (c, n) => `${c}|${String(n).trim().toLowerCase()}`;
const have = new Set(md.map((m) => key(m.amp_category, m.amp_name)));
const cat = C("masterdatacategory", "Accreditation Types");
let order = 1, added = 0;
for (const v of CONF_MASTER_DATA["Accreditation Types"]) {
  if (!have.has(key(cat, v))) { await post("amp_masterdatas", { amp_name: v, amp_category: cat, amp_sortorder: order, amp_entity: C("entity", "Conference") }); added++; changes++; }
  order++;
}
log(`Accreditation Types: ${added} added`);

// 3. Primary board member on existing conferences
const confs = await all(`amp_programs?$select=amp_programid,amp_programcode,amp_name,_amp_partnerid_value,_amp_primaryboardmemberid_value&$filter=amp_entity eq ${C("entity", "Conference")} and _amp_primaryboardmemberid_value eq null`);
const partners = new Map((await all("amp_partners?$select=amp_partnerid,_amp_personid_value")).map((p) => [p.amp_partnerid, p._amp_personid_value]));
const missing = [];
for (const p of confs) {
  const person = partners.get(p._amp_partnerid_value);
  if (!person) { missing.push(`${p.amp_programcode ?? ""} ${p.amp_name}`); continue; }
  await patch("amp_programs", p.amp_programid, { "amp_primaryboardmemberid@odata.bind": `/amp_persons(${person})` });
  changes++;
}
log(`Conferences without a primary board member: ${confs.length}; set from the partner ${confs.length - missing.length}`);
if (missing.length) log(`Set the primary board member in Stage 1 of:\n  ${missing.join("\n  ")}`);
log(`${DRY ? "DRY RUN — would change" : "Changed"} ${changes} row(s).`);
