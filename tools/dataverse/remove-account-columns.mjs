// Removes the three amp_ columns that were added to the standard Account table (decision 2026-12-16: the app keeps
// its own people / organization tables and does not extend shared standard tables). Refuses if any account has data
// in them. No publish step (deleting metadata takes effect without publishing).
//   node remove-account-columns.mjs           -> dry run
//   node remove-account-columns.mjs --apply   -> delete
import { api } from "./dv.mjs";

const APPLY = process.argv.includes("--apply");
const log = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
const COLS = ["amp_relationshiptypes", "amp_powernotes", "amp_vendorcategoryid"];

const used = await api("GET", `accounts?$select=accountid&$filter=${COLS.map((c) => (c === "amp_vendorcategoryid" ? "_amp_vendorcategoryid_value" : c) + " ne null").join(" or ")}&$top=1`);
if (used.value.length) throw new Error("Stopping: some accounts have values in these columns. Review them by hand.");

const meta = await api("GET", "EntityDefinitions(LogicalName='account')?$select=LogicalName&$expand=Attributes($select=LogicalName,MetadataId),ManyToOneRelationships($select=SchemaName,ReferencingAttribute)");
const attrs = meta.Attributes.filter((a) => COLS.includes(a.LogicalName));
const rel = meta.ManyToOneRelationships.find((r) => r.ReferencingAttribute === "amp_vendorcategoryid");
log(`found: ${attrs.map((a) => a.LogicalName).join(", ") || "none"}${rel ? `; lookup relationship ${rel.SchemaName}` : ""}`);
if (!APPLY) { log("Dry run: nothing deleted."); process.exit(0); }

if (rel) { await api("DELETE", `RelationshipDefinitions(SchemaName='${rel.SchemaName}')`); log(`deleted lookup amp_vendorcategoryid (${rel.SchemaName})`); }
for (const a of attrs.filter((x) => x.LogicalName !== "amp_vendorcategoryid")) {
  await api("DELETE", `EntityDefinitions(LogicalName='account')/Attributes(${a.MetadataId})`);
  log(`deleted column ${a.LogicalName}`);
}
log("DONE");
