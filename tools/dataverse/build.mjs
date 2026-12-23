// Creates in Dataverse (DT New) whatever src/lib/schemaDef.ts defines that is missing:
// global choices (and missing values of existing choices), tables, columns, lookups, N:N relationships,
// alternate keys and environment variables. Every component goes into the AMPModule solution.
// It NEVER publishes customizations (other teams share the environment). Safe to re-run.
//
//   cd tools/dataverse && npm install && node build.mjs
import { api } from "./dv.mjs";
import { tables, choices, choiceDisplay, standardExtensions, manyToMany, removedKeys } from "../../src/lib/schemaDef.ts";

const P = "amp";
const SOLUTION = "AMPModule";
const OPT_BASE = 74932 * 10000; // publisher option value prefix
const SOL = { "MSCRM.SolutionUniqueName": SOLUTION };
const failures = [];
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const label = (text) => ({ "@odata.type": "Microsoft.Dynamics.CRM.Label", LocalizedLabels: [{ "@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel", Label: text, LanguageCode: 1033 }] });
const reqLevel = (req) => ({ Value: req ? "ApplicationRequired" : "None", CanBeChanged: true, ManagedPropertyLogicalName: "canmodifyrequirementlevelsettings" });
const ln = (t) => (t.startsWith("@") ? `${P}_${t.slice(1)}` : t);
const pkOf = (t) => `${ln(t)}id`;
const full = (name) => (["account", "contact", "systemuser", "team"].includes(name) ? name : `${P}_${name}`);

async function step(desc, fn, exists) {
  for (let i = 1; i <= 4; i++) {
    try { if (i > 1 && exists && (await exists().catch(() => false))) return true; await fn(); return true; } catch (e) {
      const transient = /customization|lock|try again|timeout|deadlock|another operation|ECONNRESET|fetch failed/i.test(e.message);
      if (transient && i < 4) { log(`  retry ${i} ${desc}: ${e.message.slice(0, 160)}`); await new Promise((s) => setTimeout(s, 15000 * i)); continue; }
      log(`  FAILED ${desc}: ${e.message.slice(0, 400)}`); failures.push(`${desc}: ${e.message.slice(0, 400)}`); return null;
    }
  }
}

let osId = {};
function attrBody([name, display, type, o = {}]) {
  const base = { SchemaName: `${P}_${name}`, DisplayName: label(display), Description: label(display), RequiredLevel: reqLevel(o.req) };
  switch (type) {
    case "text": return { "@odata.type": "Microsoft.Dynamics.CRM.StringAttributeMetadata", ...base, MaxLength: o.len || 200, FormatName: { Value: o.fmt || "Text" } };
    case "auto": return { "@odata.type": "Microsoft.Dynamics.CRM.StringAttributeMetadata", ...base, MaxLength: 100, FormatName: { Value: "Text" }, AutoNumberFormat: o.format };
    case "memo": return { "@odata.type": "Microsoft.Dynamics.CRM.MemoAttributeMetadata", ...base, Format: "TextArea", MaxLength: o.len || 4000 };
    case "int": return { "@odata.type": "Microsoft.Dynamics.CRM.IntegerAttributeMetadata", ...base, Format: "None", MinValue: o.min ?? -2147483648, MaxValue: o.max ?? 2147483647 };
    case "dec": return { "@odata.type": "Microsoft.Dynamics.CRM.DecimalAttributeMetadata", ...base, Precision: 2, MinValue: o.min ?? -100000000000, MaxValue: o.max ?? 100000000000 };
    case "money": return { "@odata.type": "Microsoft.Dynamics.CRM.MoneyAttributeMetadata", ...base, PrecisionSource: 2, MinValue: o.min ?? 0, MaxValue: 922337203685477 };
    case "date": return { "@odata.type": "Microsoft.Dynamics.CRM.DateTimeAttributeMetadata", ...base, Format: "DateOnly", DateTimeBehavior: { Value: "DateOnly" } };
    case "dt": return { "@odata.type": "Microsoft.Dynamics.CRM.DateTimeAttributeMetadata", ...base, Format: "DateAndTime", DateTimeBehavior: { Value: "UserLocal" } };
    case "bool": return { "@odata.type": "Microsoft.Dynamics.CRM.BooleanAttributeMetadata", ...base, DefaultValue: !!o.def,
      OptionSet: { "@odata.type": "Microsoft.Dynamics.CRM.BooleanOptionSetMetadata", TrueOption: { Value: 1, Label: label("Yes") }, FalseOption: { Value: 0, Label: label("No") } } };
    case "choice": return { "@odata.type": "Microsoft.Dynamics.CRM.PicklistAttributeMetadata", ...base, "GlobalOptionSet@odata.bind": `/GlobalOptionSetDefinitions(${osId[`${P}_${o.set}`]})` };
    case "mchoice": return { "@odata.type": "Microsoft.Dynamics.CRM.MultiSelectPicklistAttributeMetadata", ...base, "GlobalOptionSet@odata.bind": `/GlobalOptionSetDefinitions(${osId[`${P}_${o.set}`]})` };
    case "file": return { "@odata.type": "Microsoft.Dynamics.CRM.FileAttributeMetadata", ...base, MaxSizeInKB: 32768 };
    default: throw new Error(`unknown type ${type}`);
  }
}

// Every table whose columns we manage: custom tables + standard-table extensions
const managed = [
  ...tables.map((t) => ({ name: t.name, logical: full(t.name), cols: t.cols, keys: t.keys })),
  ...standardExtensions.map((x) => ({ name: x.table, logical: x.table, cols: x.cols, keys: [] })),
];
const attrsOf = async (logical) => new Set((await api("GET", `EntityDefinitions(LogicalName='${logical}')/Attributes?$select=LogicalName`)).value.map((a) => a.LogicalName));

// 1. Global choices: create missing sets; add missing values to existing sets (append-only)
const allOS = (await api("GET", "GlobalOptionSetDefinitions")).value;
const byName = Object.fromEntries(allOS.filter((o) => o.Name?.startsWith(`${P}_`)).map((o) => [o.Name, o]));
for (const [name, labels] of Object.entries(choices)) {
  const fullName = `${P}_${name}`;
  const existing = byName[fullName];
  if (!existing) {
    await step(`choice ${fullName}`, () => api("POST", "GlobalOptionSetDefinitions", {
      "@odata.type": "Microsoft.Dynamics.CRM.OptionSetMetadata", Name: fullName, DisplayName: label(choiceDisplay[name] || name), Description: label(choiceDisplay[name] || name),
      IsGlobal: true, OptionSetType: "Picklist", Options: labels.map((l, i) => ({ Value: OPT_BASE + i, Label: label(l) })),
    }, SOL));
    log(`+ choice ${fullName}`);
    continue;
  }
  const have = new Set((existing.Options || []).map((o) => o.Value));
  for (let i = 0; i < labels.length; i++) {
    if (have.has(OPT_BASE + i)) continue;
    await step(`value ${fullName}.${labels[i]}`, () => api("POST", "InsertOptionValue", {
      OptionSetName: fullName, Value: OPT_BASE + i, Label: label(labels[i]), SolutionUniqueName: SOLUTION,
    }));
    log(`+ value ${fullName} ${OPT_BASE + i}=${labels[i]}`);
  }
}
osId = {};
for (const o of (await api("GET", "GlobalOptionSetDefinitions?$select=Name")).value) if (o.Name.startsWith(`${P}_`)) osId[o.Name] = o.MetadataId;

// 2. Tables
const existingEnt = new Set((await api("GET", "EntityDefinitions?$select=LogicalName")).value.map((e) => e.LogicalName));
for (const t of tables) {
  const logical = full(t.name);
  if (existingEnt.has(logical)) continue;
  const [pDisp, pLen, pReq] = t.primary;
  const r = await step(`table ${logical}`, () => api("POST", "EntityDefinitions", {
    "@odata.type": "Microsoft.Dynamics.CRM.EntityMetadata", SchemaName: logical,
    DisplayName: label(t.display), DisplayCollectionName: label(t.plural), Description: label(t.desc),
    OwnershipType: "UserOwned", IsActivity: false, HasActivities: false, HasNotes: false,
    IsAuditEnabled: { Value: !!t.audit, CanBeChanged: true, ManagedPropertyLogicalName: "canmodifyauditsettings" },
    Attributes: [{ "@odata.type": "Microsoft.Dynamics.CRM.StringAttributeMetadata", SchemaName: `${P}_name`, IsPrimaryName: true,
      RequiredLevel: reqLevel(pReq), MaxLength: pLen, FormatName: { Value: "Text" }, DisplayName: label(pDisp), Description: label(pDisp) }],
  }, SOL));
  if (r !== null) log(`+ table ${logical}`);
}

// 3. Columns (non-lookup)
for (const t of managed) {
  const have = await attrsOf(t.logical);
  let n = 0;
  for (const c of t.cols) {
    if (c[2] === "lookup" || have.has(`${P}_${c[0]}`)) continue;
    const r = await step(`column ${t.logical}.${P}_${c[0]}`, () => api("POST", `EntityDefinitions(LogicalName='${t.logical}')/Attributes`, attrBody(c), SOL),
      () => api("GET", `EntityDefinitions(LogicalName='${t.logical}')/Attributes(LogicalName='${P}_${c[0]}')?$select=LogicalName`).then(() => true));
    if (r !== null) n++;
  }
  if (n) log(`columns ${t.logical}: +${n}`);
}

// 3b. Range changes on existing whole-number columns (e.g. stage sequence 1–8 → 1–99 for conference stages)
for (const t of managed) {
  for (const [name, , type, o = {}] of t.cols) {
    if (type !== "int" || o.max == null) continue;
    const path = `EntityDefinitions(LogicalName='${t.logical}')/Attributes(LogicalName='${P}_${name}')/Microsoft.Dynamics.CRM.IntegerAttributeMetadata`;
    const a = await api("GET", path).catch(() => null);
    if (!a || (a.MaxValue === o.max && a.MinValue === (o.min ?? a.MinValue))) continue;
    await step(`range ${t.logical}.${P}_${name}`, async () => {
      const body = { ...a, MaxValue: o.max, MinValue: o.min ?? a.MinValue, "@odata.type": "Microsoft.Dynamics.CRM.IntegerAttributeMetadata" };
      delete body["@odata.context"];
      await api("PUT", `EntityDefinitions(LogicalName='${t.logical}')/Attributes(${a.MetadataId})`, body, { ...SOL, "MSCRM.MergeLabels": "true" });
      log(`~ range ${t.logical}.${P}_${name}: ${a.MinValue}–${a.MaxValue} → ${body.MinValue}–${o.max}`);
    });
  }
}

// 4. Lookups (1:N relationships)
const existingRel = new Set((await api("GET", "RelationshipDefinitions?$select=SchemaName")).value.map((r) => r.SchemaName.toLowerCase()));
for (const t of managed) {
  const have = await attrsOf(t.logical);
  for (const [name, display, type, o = {}] of t.cols) {
    if (type !== "lookup" || have.has(`${P}_${name}`)) continue;
    const target = ln(o.target);
    const relName = `${P}_${target.replace(`${P}_`, "")}_${t.name}_${name}`;
    if (existingRel.has(relName.toLowerCase())) continue;
    const stdCustomer = target === "account" || target === "contact";
    const cascade = o.parental
      ? { Assign: "NoCascade", Delete: "Cascade", Merge: "NoCascade", Reparent: "NoCascade", Share: "NoCascade", Unshare: "NoCascade", RollupView: "NoCascade" }
      : { Assign: "NoCascade", Delete: "RemoveLink", Merge: stdCustomer ? "Cascade" : "NoCascade", Reparent: "NoCascade", Share: "NoCascade", Unshare: "NoCascade", RollupView: "NoCascade" };
    const r = await step(`lookup ${t.logical}.${P}_${name} -> ${target}`, () => api("POST", "RelationshipDefinitions", {
      "@odata.type": "Microsoft.Dynamics.CRM.OneToManyRelationshipMetadata", SchemaName: relName,
      ReferencedEntity: target, ReferencedAttribute: pkOf(o.target), ReferencingEntity: t.logical,
      CascadeConfiguration: cascade,
      // Custom→custom: show under Related; anything touching a standard table: hide, so other teams' forms do not change
      AssociatedMenuConfiguration: { Behavior: o.target.startsWith("@") && t.logical.startsWith(`${P}_`) ? "UseCollectionName" : "DoNotDisplay", Group: "Details", Order: 10000 },
      Lookup: { "@odata.type": "Microsoft.Dynamics.CRM.LookupAttributeMetadata", SchemaName: `${P}_${name}`, DisplayName: label(display), Description: label(display), RequiredLevel: reqLevel(o.req) },
    }, SOL));
    if (r !== null) log(`+ lookup ${t.logical}.${P}_${name} -> ${target}`);
  }
}

// 5. N:N relationships
for (const m of manyToMany) {
  const schema = `${P}_${m.name}`;
  if (existingRel.has(schema.toLowerCase())) continue;
  const e1 = full(m.table1), e2 = full(m.table2);
  const r = await step(`n:n ${schema}`, () => api("POST", "RelationshipDefinitions", {
    "@odata.type": "Microsoft.Dynamics.CRM.ManyToManyRelationshipMetadata", SchemaName: schema, IntersectEntityName: schema,
    Entity1LogicalName: e1, Entity2LogicalName: e2,
    Entity1AssociatedMenuConfiguration: { Behavior: "UseLabel", Group: "Details", Label: label("Required By"), Order: 10000 },
    Entity2AssociatedMenuConfiguration: { Behavior: "UseLabel", Group: "Details", Label: label("Prerequisites"), Order: 10000 },
  }, SOL));
  if (r !== null) log(`+ n:n ${schema}`);
}

// 6. Alternate keys: remove replaced keys, then create missing ones
for (const [table, key] of removedKeys) {
  const logical = full(table);
  const ks = (await api("GET", `EntityDefinitions(LogicalName='${logical}')/Keys?$select=SchemaName,MetadataId`)).value;
  const k = ks.find((x) => x.SchemaName.toLowerCase() === `${P}_${key}`);
  if (!k) continue;
  await step(`remove key ${logical}.${P}_${key}`, () => api("DELETE", `EntityDefinitions(LogicalName='${logical}')/Keys(${k.MetadataId})`));
  log(`- key ${logical}.${P}_${key}`);
}
for (const t of managed) {
  if (!t.keys?.length) continue;
  const have = new Set((await api("GET", `EntityDefinitions(LogicalName='${t.logical}')/Keys?$select=SchemaName`)).value.map((k) => k.SchemaName.toLowerCase()));
  for (const [kname, kdisp, attrs] of t.keys) {
    const schema = `${P}_${kname}`;
    if (have.has(schema.toLowerCase())) continue;
    const r = await step(`key ${t.logical}.${schema}`, () => api("POST", `EntityDefinitions(LogicalName='${t.logical}')/Keys`, {
      SchemaName: schema, DisplayName: label(kdisp), KeyAttributes: attrs.map((a) => `${P}_${a}`),
    }, SOL));
    if (r !== null) log(`+ key ${t.logical}.${schema}`);
  }
}

// 7. Environment variables for open business decisions (CLAUDE.md §11)
const ENV_TYPE = { String: 100000000, Number: 100000001, Boolean: 100000002, JSON: 100000003 };
const envVars = [
  ["amp_FeatureFinance", "Feature: financial layer", "Boolean", "yes", "F10: show the budget, payment and partner-share screens."],
  ["amp_FeatureQrScanning", "Feature: QR scanning", "Boolean", "yes", "Turn the QR scanner and attendance screens on or off."],
  ["amp_BoothNeedsVenueArea", "Booth area needs venue exhibition area", "Boolean", "yes", "F9: booth sizes can only be entered once the agreed venue has exhibition dimensions."],
  ["amp_CertificateDefaultRule", "Default certificate rule", "String", "Survey + entry scan", "F4: default certificate eligibility for new programs (Survey only / Survey + entry scan)."],
  ["amp_MasterProgramEditors", "Master program editors", "String", "", "R8: sign-in names (emails) of the people who may edit master program data, separated by commas or semicolons. Empty = anyone with Dataverse write access. TODO(BIZ)."],
  ["amp_FinanceValidators", "Finance validators", "String", "", "Conference R12: sign-in names (emails) of the Finance people who may validate sponsorship money, separated by commas or semicolons. Empty = anyone with Dataverse write access. TODO(BIZ)."],
  ["amp_CourseNotificationEmails", "Marketing course notification emails", "String", "", "M&R integration: emails told when a marketing course is created or fails, separated by commas or semicolons. TODO(BIZ): fill at go-live."],
  ["amp_CurriculumSummaryMinLength", "Curriculum summary minimum length", "Number", "0", "R14: minimum characters for the competences, outcomes, structure and blueprint summaries. 0 = no minimum. TODO(BIZ): Dr. Hossam."],
];
const haveEnv = new Set((await api("GET", "environmentvariabledefinitions?$select=schemaname")).value.map((e) => e.schemaname.toLowerCase()));
for (const [schema, display, type, def, desc] of envVars) {
  if (haveEnv.has(schema.toLowerCase())) continue;
  const r = await step(`env var ${schema}`, () => api("POST", "environmentvariabledefinitions", {
    schemaname: schema, displayname: display, type: ENV_TYPE[type], defaultvalue: def, description: desc,
  }, SOL));
  if (r !== null) log(`+ env var ${schema}`);
}

// 8. Report entity set names (the app needs them) — no publish step on purpose
const sets = (await api("GET", "EntityDefinitions?$select=LogicalName,EntitySetName")).value.filter((e) => e.LogicalName.startsWith(`${P}_`));
log("entity sets:", sets.map((e) => `${e.LogicalName}=${e.EntitySetName}`).join(" "));
log(`DONE. Failures: ${failures.length}`);
for (const f of failures) console.log(" - " + f);
