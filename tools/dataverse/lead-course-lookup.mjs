// Adds the lookup Leads (cre75_actions) -> Course Owners (cre75_courseowners) as amp_marketingcourseid,
// in the AMPModule solution. Existing leads are NOT changed. Nothing is published.
//   node lead-course-lookup.mjs                        -> create the lookup if missing
//   node lead-course-lookup.mjs --test-leads PRG-1003  -> also add 6 clearly-marked test leads linked to that program's course
import { api } from "./dv.mjs";

const SOL = { "MSCRM.SolutionUniqueName": "AMPModule" };
const label = (t) => ({ "@odata.type": "Microsoft.Dynamics.CRM.Label", LocalizedLabels: [{ "@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", Label: t, LanguageCode: 1033 }] });
const REL = "amp_cre75_courseowners_cre75_actions_marketingcourseid";

// 1. The lookup
const have = await api("GET", "EntityDefinitions(LogicalName='cre75_actions')/Attributes?$select=LogicalName&$filter=LogicalName eq 'amp_marketingcourseid'");
if (have.value.length) console.log("= lookup cre75_actions.amp_marketingcourseid already exists");
else {
  await api("POST", "RelationshipDefinitions", {
    "@odata.type": "Microsoft.Dynamics.CRM.OneToManyRelationshipMetadata", SchemaName: REL,
    ReferencedEntity: "cre75_courseowners", ReferencedAttribute: "cre75_courseownersid", ReferencingEntity: "cre75_actions",
    CascadeConfiguration: { Assign: "NoCascade", Delete: "RemoveLink", Merge: "NoCascade", Reparent: "NoCascade", Share: "NoCascade", Unshare: "NoCascade", RollupView: "NoCascade" },
    // Hidden from the other team's forms and navigation; they can show it when they agree.
    AssociatedMenuConfiguration: { Behavior: "DoNotDisplay", Group: "Details", Order: 10000 },
    Lookup: {
      "@odata.type": "Microsoft.Dynamics.CRM.LookupAttributeMetadata", SchemaName: "amp_marketingcourseid",
      DisplayName: label("Marketing Course"), Description: label("The Course Owners row this lead belongs to. Added by the AMP integration; the text Course Name stays as it is."),
      RequiredLevel: { Value: "None", CanBeChanged: true, ManagedPropertyLogicalName: "canmodifyrequirementlevelsettings" },
    },
  }, SOL);
  console.log("+ lookup cre75_actions.amp_marketingcourseid -> cre75_courseowners");
}

// 2. Optional test leads
const i = process.argv.indexOf("--test-leads");
if (i > 0) {
  const code = process.argv[i + 1];
  const H = { Prefer: 'odata.include-annotations="*"' };
  const p = (await api("GET", `amp_programs?$select=amp_coursename,amp_country,amp_entity,_amp_marketingcourseid_value,_amp_coursemarketingownerid_value,_amp_courserecruitmentownerid_value&$filter=amp_programcode eq '${code}'`, undefined, H)).value[0];
  if (!p?._amp_marketingcourseid_value) { console.log(`${code} has no marketing course yet; request it in the app first.`); process.exit(1); }
  const nav = Object.fromEntries((await api("GET", "EntityDefinitions(LogicalName='cre75_actions')/ManyToOneRelationships?$select=ReferencingAttribute,ReferencingEntityNavigationPropertyName")).value
    .map((r) => [r.ReferencingAttribute, r.ReferencingEntityNavigationPropertyName]));
  const FV = "@OData.Community.Display.V1.FormattedValue";
  const REACHED = 431350000, NOT_REACHED = 431350001, BOOKED = 431350000; // cre75_lastcallstatus / cre75_booked
  const plan = [
    { call: REACHED, booked: true, enrolled: true },
    { call: REACHED, booked: true },
    { call: REACHED },
    { call: NOT_REACHED },
    { call: NOT_REACHED },
    {},
  ];
  const existing = (await api("GET", `cre75_actionses?$select=cre75_name&$filter=startswith(cre75_name,'AMP Test Lead') and _amp_marketingcourseid_value eq ${p._amp_marketingcourseid_value}`)).value.length;
  if (existing) { console.log(`= ${existing} test leads already exist for ${code}; nothing added.`); process.exit(0); }
  let n = 0;
  for (const [k, x] of plan.entries()) {
    await api("POST", "cre75_actionses", {
      cre75_name: `AMP Test Lead ${k + 1}`,
      cre75_email: `amp.testlead${k + 1}@example.com`, // sample data only (example.com never delivers)
      cre75_coursename: p.amp_coursename,
      cre75_entity: p[`amp_entity${FV}`] ?? null,
      cre75_region: p[`amp_country${FV}`] ?? null,
      cre75_leadsource: "AMP test",
      ...(x.call ? { cre75_lastcallstatus: x.call } : {}),
      ...(x.booked ? { cre75_booked: BOOKED } : {}),
      ...(x.enrolled ? { cre75_isenrolled: true } : {}),
      [`${nav.amp_marketingcourseid}@odata.bind`]: `/cre75_courseownerses(${p._amp_marketingcourseid_value})`,
      ...(p._amp_coursemarketingownerid_value ? { [`${nav.cre75_leadownermarketing}@odata.bind`]: `/systemusers(${p._amp_coursemarketingownerid_value})` } : {}),
      ...(p._amp_courserecruitmentownerid_value ? { [`${nav.cre75_leadownerrecruitment}@odata.bind`]: `/systemusers(${p._amp_courserecruitmentownerid_value})` } : {}),
    });
    n++;
  }
  console.log(`+ ${n} test leads for ${code} (course "${p.amp_coursename}")`);
}
