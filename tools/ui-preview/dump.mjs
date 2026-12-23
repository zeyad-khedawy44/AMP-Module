// Read-only copy of the app's tables in DT New, for the local UI preview (tools/ui-preview). Writes to the path in argv[2].
import fs from "node:fs";
import { api } from "../dataverse/dv.mjs";
import { dataSourcesInfo } from "../../.power/schemas/appschemas/dataSourcesInfo.ts";

const out = process.argv[2];
const PREFER = { Prefer: 'odata.include-annotations="*",odata.maxpagesize=500' };
const data = {};
for (const set of Object.keys(dataSourcesInfo)) {
  // Marketing & Recruitment tables: course names only, and no lead personal data (counting columns only).
  const MR = { cre75_courseownerses: "?$select=cre75_name", cre75_courseownersrecruitments: "?$select=cre75_name,cre75_jobfamily",
    cre75_actionses: "?$select=cre75_name,cre75_coursename,cre75_lastcallstatus,cre75_booked,cre75_isenrolled,cre75_leadsource,cre75_leadsoursekind,_cre75_leadownermarketing_value,_amp_marketingcourseid_value,createdon&$filter=startswith(cre75_name,%27AMP%20Test%20Lead%27)" };
  if (!set.startsWith("amp_") && !["systemusers", "transactioncurrencies"].includes(set) && !MR[set]) continue;
  const filter = set === "systemusers" ? "?$select=systemuserid,fullname,internalemailaddress,domainname&$filter=systemuserid eq c9619e17-8195-f111-8075-00224882d001" : MR[set] ?? "";
  try { data[set] = (await api("GET", `${set}${filter}`, undefined, PREFER)).value; }
  catch (e) { console.log(`skip ${set}: ${String(e.message ?? e).slice(0, 80)}`); data[set] = []; }
}
fs.writeFileSync(out, JSON.stringify(data));
console.log(Object.entries(data).map(([k, v]) => `${k}:${v.length}`).join(" "));
