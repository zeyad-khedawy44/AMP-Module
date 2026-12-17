// Read-only copy of the app's tables in DT New, for the local UI preview (tools/ui-preview). Writes to the path in argv[2].
import fs from "node:fs";
import { api } from "../dataverse/dv.mjs";
import { dataSourcesInfo } from "../../.power/schemas/appschemas/dataSourcesInfo.ts";

const out = process.argv[2];
const PREFER = { Prefer: 'odata.include-annotations="*",odata.maxpagesize=500' };
const data = {};
for (const set of Object.keys(dataSourcesInfo)) {
  if (!set.startsWith("amp_") && !["systemusers", "transactioncurrencies"].includes(set)) continue;
  const filter = set === "systemusers" ? "?$select=systemuserid,fullname,internalemailaddress,domainname&$filter=systemuserid eq c9619e17-8195-f111-8075-00224882d001" : "";
  try { data[set] = (await api("GET", `${set}${filter}`, undefined, PREFER)).value; }
  catch (e) { console.log(`skip ${set}: ${String(e.message ?? e).slice(0, 80)}`); data[set] = []; }
}
fs.writeFileSync(out, JSON.stringify(data));
console.log(Object.entries(data).map(([k, v]) => `${k}:${v.length}`).join(" "));
