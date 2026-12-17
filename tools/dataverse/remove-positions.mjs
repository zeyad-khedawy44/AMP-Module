// Removes the role model (Positions) from DT New: the lookup columns on amp_ tables that point at amp_position,
// then the amp_employeeposition and amp_position tables. Access is now governed by Dataverse security roles (DevOps).
// Touches nothing else: only relationships whose referenced table is one of the two, and whose referencing table is
// an amp_ table. No publish step (deleting metadata takes effect without publishing).
//
// Run only after the app version without these tables is pushed (a live app that still lists them blocks the delete).
//   cd tools/dataverse && node remove-positions.mjs            -> lists what would be deleted
//   cd tools/dataverse && node remove-positions.mjs --apply    -> deletes
import { api } from "./dv.mjs";

const APPLY = process.argv.includes("--apply");
const TABLES = ["amp_employeeposition", "amp_position"]; // delete order: the junction table first
const log = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);

const plan = [];
for (const t of TABLES) {
  const meta = await api("GET", `EntityDefinitions(LogicalName='${t}')?$select=LogicalName,MetadataId&$expand=OneToManyRelationships($select=SchemaName,ReferencingEntity,ReferencingAttribute,IsCustomRelationship)`).catch((e) => {
    if (e.status === 404) return null;
    throw e;
  });
  if (!meta) { log(`${t}: already gone`); continue; }
  for (const r of meta.OneToManyRelationships) {
    if (TABLES.includes(r.ReferencingEntity)) continue; // goes with the table itself
    if (!r.IsCustomRelationship) continue; // system relationship (syncerror, asyncoperation…): removed with the table
    if (!r.ReferencingEntity.startsWith("amp_")) throw new Error(`Stopping: ${r.ReferencingEntity}.${r.ReferencingAttribute} (not an amp_ table) points at ${t}. Review it by hand.`);
    plan.push({ kind: "lookup", name: r.SchemaName, what: `${r.ReferencingEntity}.${r.ReferencingAttribute} -> ${t}` });
  }
  plan.push({ kind: "table", name: t, id: meta.MetadataId, what: `table ${t}` });
}

const lookups = plan.filter((p) => p.kind === "lookup");
const tables = plan.filter((p) => p.kind === "table");
log(`${lookups.length} lookup column(s) and ${tables.length} table(s):`);
for (const p of plan) log(`  ${p.kind === "table" ? "TABLE " : "lookup"} ${p.what}`);
if (!APPLY) { log("Dry run: nothing deleted. Re-run with --apply to delete."); process.exit(0); }

for (const p of lookups) {
  await api("DELETE", `RelationshipDefinitions(SchemaName='${p.name}')`);
  log(`deleted lookup ${p.what}`);
}
for (const p of tables) {
  await api("DELETE", `EntityDefinitions(${p.id})`);
  log(`deleted ${p.what}`);
}
log("DONE");
