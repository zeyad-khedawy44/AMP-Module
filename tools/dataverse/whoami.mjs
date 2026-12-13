import { api, ORG } from "./dv.mjs";
const w = await api("GET", "WhoAmI");
const org = await api("GET", `organizations(${w.OrganizationId})?$select=name`);
console.log(ORG, "|", org.name, "| user", w.UserId);
