// Removes amp_person.amp_userid (Linked User lookup to systemuser), replaced by amp_linkedin (LinkedIn Profile URL)
// on 2026-12-16. Refuses if any person has a value in it. No publish step.
//   node remove-person-userid.mjs           -> dry run
//   node remove-person-userid.mjs --apply   -> delete
import { api } from "./dv.mjs";

const APPLY = process.argv.includes("--apply");
const log = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
const used = await api("GET", "amp_persons?$select=amp_personid&$filter=_amp_userid_value ne null&$top=1");
if (used.value.length) throw new Error("Stopping: some people have a Linked User value. Review them by hand.");
const meta = await api("GET", "EntityDefinitions(LogicalName='amp_person')?$select=LogicalName&$expand=ManyToOneRelationships($select=SchemaName,ReferencingAttribute)");
const rel = meta.ManyToOneRelationships.find((r) => r.ReferencingAttribute === "amp_userid");
log(rel ? `found lookup relationship ${rel.SchemaName}` : "amp_userid not found");
if (!APPLY || !rel) { log("Nothing deleted."); process.exit(0); }
await api("DELETE", `RelationshipDefinitions(SchemaName='${rel.SchemaName}')`);
log("deleted amp_person.amp_userid");
