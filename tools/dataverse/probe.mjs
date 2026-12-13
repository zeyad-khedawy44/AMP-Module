import { api } from "./dv.mjs";
const sol = (await api("GET", "solutions?$select=uniquename,friendlyname,version,ismanaged,_publisherid_value&$filter=uniquename eq 'AMPModule'")).value[0];
const pub = await api("GET", `publishers(${sol._publisherid_value})?$select=uniquename,customizationprefix,customizationoptionvalueprefix`);
console.log("solution", sol.uniquename, sol.friendlyname, sol.version, "managed", sol.ismanaged, "| publisher", pub.uniquename, pub.customizationprefix, pub.customizationoptionvalueprefix);
const cur = (await api("GET", "transactioncurrencies?$select=isocurrencycode,currencyname,exchangerate,statecode")).value;
console.log("currencies:", cur.map(c => `${c.isocurrencycode}(${c.exchangerate},state ${c.statecode})`).join(", "));
const org = (await api("GET", "organizations?$select=_basecurrencyid_value")).value[0];
console.log("base currency id", org._basecurrencyid_value, cur.find(c=>c.transactioncurrencyid===org._basecurrencyid_value));
const ps = await api("GET", "GlobalOptionSetDefinitions(Name='amp_programstatus')");
console.log("programstatus:", ps.Options.map(o => `${o.Value}=${o.Label.UserLocalizedLabel.Label}`).join(", "));
const keys = (await api("GET", "EntityDefinitions(LogicalName='amp_stagedefinition')/Keys?$select=SchemaName,KeyAttributes")).value;
console.log("stagedef keys:", JSON.stringify(keys.map(k=>[k.SchemaName,k.KeyAttributes])));
const ev = (await api("GET", "environmentvariabledefinitions?$select=schemaname&$filter=startswith(schemaname,'amp_')")).value;
console.log("env vars:", ev.map(e=>e.schemaname).join(", ") || "none");
const bus = (await api("GET", "businessunits?$select=name,_parentbusinessunitid_value")).value;
console.log("business units:", bus.map(b=>b.name).join(" | "));
for (const t of ["amp_program","amp_masterdata","amp_stagedefinition","amp_position","amp_task","amp_assignment","amp_employeeprofile","amp_employeeposition"]) {
  const r = await api("GET", `${t === "amp_masterdata" ? "amp_masterdatas" : t === "amp_task" ? "amp_tasks" : t+"s"}?$select=createdon&$count=true&$top=1`, null, { Prefer: "odata.include-annotations=*" }).catch(e => ({ err: e.message.slice(0,120) }));
  console.log(t, r.err ?? r["@odata.count"]);
}
const acct = await api("GET", "EntityDefinitions(LogicalName='account')/Attributes?$select=LogicalName&$filter=startswith(LogicalName,'amp_')");
console.log("account amp_ cols:", acct.value.map(a=>a.LogicalName).join(",") || "none");
