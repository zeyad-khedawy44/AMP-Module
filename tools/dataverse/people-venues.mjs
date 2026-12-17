// People & venues migration (decision 2026-12-16): the app stops using the shared Account / Contact tables and the
// amp_instructor table. Everyone is an amp_person (typed); venues and hotels are amp_venue; activities are amp_visit.
// No publish step anywhere. Run the phases in order:
//   node people-venues.mjs snapshot          -> saves today's links to %USERPROFILE%/.amp-dataverse/people-venues-snapshot.json
//   node people-venues.mjs drop [--apply]    -> lists / deletes the old lookups (and the alternate keys that use them)
//   node build.mjs                           -> creates amp_person, amp_venue, the choices and the new lookups / keys
//   node people-venues.mjs migrate           -> recreates the links from the snapshot on the new columns
//   (push the app)  node people-venues.mjs drop-instructor [--apply]  -> deletes the amp_instructor table
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { api } from "./dv.mjs";
import { choices } from "../../src/lib/schemaDef.ts";

const P = "amp";
const OPT = 749320000;
const phase = process.argv[2];
const APPLY = process.argv.includes("--apply");
const SNAP = path.join(os.homedir(), ".amp-dataverse", "people-venues-snapshot.json");
const log = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
const FV = "@OData.Community.Display.V1.FormattedValue";
const set = (t) => ({ amp_eventday: "amp_eventdaies", amp_masterdata: "amp_masterdatas", amp_operationalactivity: "amp_operationalactivities", amp_delivery: "amp_deliveries" }[t] ?? `${t}s`);
const getAll = async (t, select, filter) => (await api("GET", `${set(t)}?$select=${select.join(",")}${filter ? `&$filter=${filter}` : ""}`, undefined, { Prefer: 'odata.include-annotations="*"' })).value;

// Old link -> how to recreate it. kind: person (with a type) / venue.
const OLD = [
  { t: "amp_programinstructor", old: "amp_instructorid", neu: "personid", kind: "person", type: "Instructor" },
  { t: "amp_deliverysession", old: "amp_instructorid", neu: "personid", kind: "person", type: "Instructor" },
  { t: "amp_deliverysession", old: "amp_venueid", neu: "venueid", kind: "venue" },
  { t: "amp_operationalactivity", old: "amp_venueid", neu: "venueid", kind: "venue" },
  { t: "amp_operationalactivity", old: "amp_sponsorid", neu: "sponsorid", kind: "person", type: "Sponsor" },
  { t: "amp_visit", old: "amp_contactid", neu: "personid", kind: "person", type: "Doctor" },
  { t: "amp_partner", old: "amp_contactid", neu: "personid", kind: "person", type: "Partner" },
  { t: "amp_partner", old: "amp_accountid", neu: "personid", kind: "person", type: "Partner", org: true },
  { t: "amp_sponsorship", old: "amp_accountid", neu: "sponsorid", kind: "person", type: "Sponsor", org: true },
  { t: "amp_venueoption", old: "amp_accountid", neu: "venueid", kind: "venue" },
  { t: "amp_venueoption", old: "amp_contactid", neu: "contactpersonid", kind: "person", type: "Venue contact" },
  { t: "amp_registration", old: "amp_contactid", neu: null },
  { t: "amp_guest", old: "amp_contactid", neu: "personid", kind: "person", type: "Guest" },
  { t: "amp_guest", old: "amp_hotelid", neu: "hotelid", kind: "venue", vtype: "Hotel" },
  { t: "amp_budgetline", old: "amp_vendorid", neu: "vendorid", kind: "person", type: "Vendor", org: true },
  { t: "amp_quotation", old: "amp_vendorid", neu: "vendorid", kind: "person", type: "Vendor", org: true },
  { t: "amp_document", old: "amp_vendorid", neu: "vendorid", kind: "person", type: "Vendor", org: true },
];
const OLD_TARGETS = { amp_instructorid: ["amp_instructor"], amp_contactid: ["contact"], amp_accountid: ["account"], amp_vendorid: ["account"], amp_hotelid: ["account"], amp_venueid: ["amp_masterdata"], amp_sponsorid: ["amp_masterdata"] };

async function lookupMeta(t) {
  return (await api("GET", `EntityDefinitions(LogicalName='${t}')?$select=LogicalName&$expand=ManyToOneRelationships($select=SchemaName,ReferencingAttribute,ReferencedEntity),Keys($select=SchemaName,KeyAttributes,MetadataId)`));
}

if (phase === "snapshot") {
  const snap = { takenOn: new Date().toISOString(), rows: {}, instructors: [], contacts: {}, accounts: {}, masterdata: {} };
  snap.instructors = await getAll("amp_instructor", ["amp_instructorid", "amp_name", "amp_email", "amp_phone", "amp_title", "amp_organization", "amp_level", "amp_source", "amp_workschedule", "amp_availability", "amp_notes", "_amp_specialtyid_value", "_amp_regionid_value", "_amp_userid_value"]);
  for (const o of OLD) {
    const meta = await lookupMeta(o.t);
    const rel = meta.ManyToOneRelationships.find((r) => r.ReferencingAttribute === o.old);
    if (!rel || !OLD_TARGETS[o.old].includes(rel.ReferencedEntity)) { log(`${o.t}.${o.old}: not an old link (${rel?.ReferencedEntity ?? "missing"}), skipped`); continue; }
    const rows = await getAll(o.t, [`${o.t}id`, `_${o.old}_value`], `_${o.old}_value ne null`);
    snap.rows[`${o.t}.${o.old}`] = rows.map((r) => ({ id: r[`${o.t}id`], ref: r[`_${o.old}_value`], name: r[`_${o.old}_value${FV}`] }));
    for (const r of rows) {
      const ref = r[`_${o.old}_value`];
      if (rel.ReferencedEntity === "contact") snap.contacts[ref] = (await api("GET", `contacts(${ref})?$select=fullname,emailaddress1,telephone1,jobtitle,_parentcustomerid_value`));
      if (rel.ReferencedEntity === "account") snap.accounts[ref] = (await api("GET", `accounts(${ref})?$select=name,emailaddress1,telephone1,address1_city`));
      if (rel.ReferencedEntity === "amp_masterdata") snap.masterdata[ref] = { name: r[`_${o.old}_value${FV}`] };
    }
    log(`${o.t}.${o.old} -> ${rel.ReferencedEntity}: ${rows.length} row(s) with a value`);
  }
  fs.writeFileSync(SNAP, JSON.stringify(snap, null, 2));
  log(`saved ${SNAP} (${snap.instructors.length} instructors, ${Object.keys(snap.contacts).length} contacts, ${Object.keys(snap.accounts).length} accounts, ${Object.keys(snap.masterdata).length} master-data values)`);
} else if (phase === "drop") {
  if (!fs.existsSync(SNAP)) throw new Error("Take the snapshot first.");
  const plan = [];
  for (const t of [...new Set(OLD.map((o) => o.t))]) {
    const meta = await lookupMeta(t);
    for (const o of OLD.filter((x) => x.t === t)) {
      const rel = meta.ManyToOneRelationships.find((r) => r.ReferencingAttribute === o.old);
      if (!rel || !OLD_TARGETS[o.old].includes(rel.ReferencedEntity)) continue;
      for (const k of meta.Keys.filter((k) => k.KeyAttributes.includes(o.old))) plan.push({ kind: "key", t, k });
      plan.push({ kind: "lookup", t, rel, what: `${t}.${o.old} -> ${rel.ReferencedEntity}` });
    }
  }
  const keys = [...new Map(plan.filter((p) => p.kind === "key").map((p) => [p.k.MetadataId, p])).values()];
  const lookups = plan.filter((p) => p.kind === "lookup");
  for (const p of keys) log(`  key    ${p.t}.${p.k.SchemaName} (${p.k.KeyAttributes.join(", ")})`);
  for (const p of lookups) log(`  lookup ${p.what}`);
  if (!APPLY) { log("Dry run: nothing deleted."); process.exit(0); }
  for (const p of keys) { await api("DELETE", `EntityDefinitions(LogicalName='${p.t}')/Keys(${p.k.MetadataId})`); log(`deleted key ${p.t}.${p.k.SchemaName}`); }
  for (const p of lookups) { await api("DELETE", `RelationshipDefinitions(SchemaName='${p.rel.SchemaName}')`); log(`deleted lookup ${p.what}`); }
  log("DONE");
} else if (phase === "migrate") {
  const snap = JSON.parse(fs.readFileSync(SNAP, "utf8"));
  const choiceVal = (setName, label) => OPT + choices[setName].indexOf(label);
  const people = await getAll("amp_person", ["amp_personid", "amp_name", "amp_persontypes", "amp_email"]);
  const venues = await getAll("amp_venue", ["amp_venueid", "amp_name"]);
  const norm = (s) => String(s ?? "").trim().toLowerCase();
  const typeVal = (l) => choiceVal("persontype", l);

  async function person(name, type, extra = {}) {
    let p = people.find((x) => norm(x.amp_name) === norm(name));
    if (!p) {
      const r = await api("POST", "amp_persons", { amp_name: name, amp_persontypes: String(typeVal(type)), ...extra }, { Prefer: "return=representation" });
      p = { amp_personid: r.amp_personid, amp_name: name, amp_persontypes: String(typeVal(type)) };
      people.push(p);
      log(`+ person ${name} (${type})`);
    } else if (!String(p.amp_persontypes ?? "").split(",").includes(String(typeVal(type)))) {
      p.amp_persontypes = [...String(p.amp_persontypes ?? "").split(",").filter(Boolean), String(typeVal(type))].join(",");
      await api("PATCH", `amp_persons(${p.amp_personid})`, { amp_persontypes: p.amp_persontypes });
      log(`~ person ${name}: + ${type}`);
    }
    return p.amp_personid;
  }
  async function venue(name, vtype = "Venue", extra = {}) {
    let v = venues.find((x) => norm(x.amp_name) === norm(name));
    if (!v) {
      const r = await api("POST", "amp_venues", { amp_name: name, amp_venuetype: choiceVal("venuetype", vtype), ...extra }, { Prefer: "return=representation" });
      v = { amp_venueid: r.amp_venueid, amp_name: name };
      venues.push(v);
      log(`+ venue ${name} (${vtype})`);
    }
    return v.amp_venueid;
  }

  // 1. Instructors -> people (type Instructor), keeping their details
  const instructorPerson = {};
  for (const i of snap.instructors) {
    const b = (k, tgt, v) => (v ? { [`amp_${k}@odata.bind`]: `/${tgt}(${v})` } : {});
    instructorPerson[i.amp_instructorid] = await person(i.amp_name, "Instructor", {
      amp_email: i.amp_email, amp_phone: i.amp_phone, amp_title: i.amp_title, amp_organization: i.amp_organization, amp_notes: i.amp_notes,
      amp_level: i.amp_level, amp_source: i.amp_source, amp_workschedule: i.amp_workschedule, amp_availability: i.amp_availability,
      ...b("specialtyid", "amp_masterdatas", i._amp_specialtyid_value), ...b("regionid", "amp_masterdatas", i._amp_regionid_value), ...b("userid", "systemusers", i._amp_userid_value),
    });
  }
  // 2. Every saved link -> new lookup
  for (const o of OLD) {
    const rows = snap.rows[`${o.t}.${o.old}`] ?? [];
    if (!o.neu) { if (rows.length) log(`${o.t}.${o.old}: ${rows.length} link(s) dropped (attendees stay on the registration)`); continue; }
    const tgt = o.kind === "person" ? "amp_persons" : "amp_venues";
    for (const r of rows) {
      let id;
      if (o.old === "amp_instructorid") id = instructorPerson[r.ref];
      else if (o.kind === "venue") {
        const a = snap.accounts[r.ref];
        id = await venue(a?.name ?? r.name, o.vtype ?? "Venue", a ? { amp_city: a.address1_city ?? null, amp_phone: a.telephone1 ?? null, amp_email: a.emailaddress1 ?? null } : {});
      } else {
        const c = snap.contacts[r.ref], a = snap.accounts[r.ref];
        id = await person(c?.fullname ?? a?.name ?? r.name, o.type, c ? { amp_email: c.emailaddress1 ?? null, amp_phone: c.telephone1 ?? null, amp_title: c.jobtitle ?? null }
          : a ? { amp_organization: a.name, amp_email: a.emailaddress1 ?? null, amp_phone: a.telephone1 ?? null, amp_city: a.address1_city ?? null } : {});
      }
      if (!id) { log(`! ${o.t} ${r.id}: could not resolve ${r.name}`); continue; }
      await api("PATCH", `${set(o.t)}(${r.id})`, { [`amp_${o.neu}@odata.bind`]: `/${tgt}(${id})` });
      log(`  ${o.t}.${P}_${o.neu} = ${r.name}`);
    }
  }
  log("DONE");
} else if (phase === "drop-instructor") {
  const meta = await api("GET", "EntityDefinitions(LogicalName='amp_instructor')?$select=MetadataId&$expand=OneToManyRelationships($select=SchemaName,ReferencingEntity,IsCustomRelationship)").catch((e) => (e.status === 404 ? null : Promise.reject(e)));
  if (!meta) { log("amp_instructor: already gone"); process.exit(0); }
  const custom = meta.OneToManyRelationships.filter((r) => r.IsCustomRelationship && r.ReferencingEntity !== "amp_instructor");
  if (custom.length) throw new Error(`Stopping: still referenced by ${custom.map((r) => r.ReferencingEntity).join(", ")}`);
  log("amp_instructor has no remaining custom links.");
  if (!APPLY) { log("Dry run: nothing deleted."); process.exit(0); }
  await api("DELETE", `EntityDefinitions(${meta.MetadataId})`);
  log("deleted table amp_instructor");
} else {
  console.log("Usage: node people-venues.mjs snapshot | drop [--apply] | migrate | drop-instructor [--apply]");
}
