// Typed access to the amp_ data model: tables, fields, choices, entity sets.
import { choices, tables, type Col, type ColOpts, type ColType, type TableDef } from "./schemaDef";

export const P = "amp";
export const OPT_BASE = 749320000;

export type TableName =
  | "program" | "programstage" | "stagedefinition" | "employeeprofile"
  | "curriculum" | "person" | "venue" | "instructorsetup" | "programinstructor" | "launchplan" | "commercial"
  | "operationalactivity" | "visit" | "readiness" | "delivery" | "deliverysession" | "incident" | "assessment"
  | "finance" | "graduateoutcome" | "improvementreview" | "improvementaction" | "closure" | "task"
  | "assignment" | "document" | "notification" | "masterdata"
  // Conference extension (CLAUDE.md §7) — shared, entity-neutral tables
  | "partner" | "workshop" | "eventday" | "permit" | "sponsorship" | "sponsorpackage" | "venueoption" | "pricelist"
  | "registration" | "registrationitem" | "attendancescan" | "surveyresponse" | "budgetline" | "quotation" | "payment"
  | "guest"
  // Academy requirement changes (17 Dec 2026)
  | "masterprogram" | "financevalidation";

export type StdTable = "systemuser" | "account" | "contact" | "transactioncurrency" | "environmentvariabledefinition" | "environmentvariablevalue"
  // Marketing & Recruitment app (other team's tables; read only from this app)
  | "cre75_courseowners" | "cre75_courseownersrecruitment" | "cre75_actions";
export type AnyTable = TableName | StdTable;

const ENTITY_SET_OVERRIDES: Record<string, string> = {
  amp_curriculum: "amp_curriculums",
  amp_delivery: "amp_deliveries",
  amp_readiness: "amp_readinesses",
  amp_masterdata: "amp_masterdatas",
  amp_operationalactivity: "amp_operationalactivities",
  amp_eventday: "amp_eventdaies", // Dataverse's own plural for "eventday"
  transactioncurrency: "transactioncurrencies",
  systemuser: "systemusers",
  account: "accounts",
  contact: "contacts",
  cre75_courseowners: "cre75_courseownerses",
  cre75_courseownersrecruitment: "cre75_courseownersrecruitments",
  cre75_actions: "cre75_actionses",
};

const STD = new Set<string>(["systemuser", "account", "contact", "transactioncurrency", "environmentvariabledefinition", "environmentvariablevalue",
  "cre75_courseowners", "cre75_courseownersrecruitment", "cre75_actions"]);
export const logical = (t: AnyTable) => (STD.has(t) ? t : `${P}_${t}`);
export const entitySet = (t: AnyTable) => {
  const l = logical(t);
  return ENTITY_SET_OVERRIDES[l] ?? `${l}s`;
};
export const pk = (t: AnyTable) => `${logical(t)}id`;

export interface Field {
  name: string; // logical name incl. prefix (e.g. amp_startdate)
  short: string; // without prefix
  label: string;
  type: ColType;
  opts: ColOpts;
  target?: AnyTable; // lookups
}

const byName = new Map<string, TableDef>(tables.map((t) => [t.name, t]));
export const tableDef = (t: TableName) => byName.get(t)!;

const toField = (c: Col): Field => {
  const [short, label, type, opts = {}] = c as [string, string, ColType, ColOpts?];
  const target = opts.target ? ((opts.target.startsWith("@") ? opts.target.slice(1) : opts.target) as AnyTable) : undefined;
  return { name: `${P}_${short}`, short, label, type, opts, target };
};

export function fields(t: TableName): Field[] {
  const d = tableDef(t);
  const [pLabel, pLen, pReq] = d.primary;
  const primary: Field = { name: `${P}_name`, short: "name", label: pLabel, type: "text", opts: { len: pLen, req: !!pReq } };
  return [primary, ...d.cols.map(toField)];
}
export const field = (t: TableName, short: string) => fields(t).find((f) => f.short === short)!;

// ---- Choices -------------------------------------------------------------
export type ChoiceSet = keyof typeof choices;
export const choiceOptions = (set: string) => (choices[set] || []).map((label, i) => ({ value: OPT_BASE + i, label }));
export const choiceValue = (set: string, label: string) => {
  const i = (choices[set] || []).indexOf(label);
  if (i < 0) throw new Error(`Unknown choice ${set}.${label}`);
  return OPT_BASE + i;
};
export const choiceLabel = (set: string, value: number | null | undefined) =>
  value == null ? "" : (choices[set] || [])[value - OPT_BASE] ?? "";

/** Shorthand: C("programstatus", "Planned") -> 749320000 */
export const C = choiceValue;

// Master data categories used by lookup columns that point at amp_masterdata (one category, or several)
export const MASTER_CATEGORY: Record<string, string | string[]> = {
  programtypeid: "Program Types",
  specialtyid: "Specialties",
  regionid: "Regions",
  paymentmethodid: "Payment Methods",
  b2cpaymentmethodid: "Payment Methods",
  attendeesubtypeid: "Attendee Subtypes",
  // Conference extension
  partnertypeid: "Partner Types",
  sessiontypeid: "Session Types",
  costcategoryid: "Cost Categories",
  vendorcategoryid: "Cost Categories",
  producttypeid: "Product Types",
  categoryid: "Attendee Categories",
  roomtypeid: "Room Types",
  transporttypeid: "Transport Types",
  issuingbodyid: ["Accrediting Bodies", "Licensing Bodies"],
  accreditationtypeid: "Accreditation Types",
};
export const masterCategoryMatches = (short: string, categoryValue: number | null | undefined) => {
  const cat = MASTER_CATEGORY[short];
  if (!cat) return true;
  const label = choiceLabel("masterdatacategory", categoryValue);
  return Array.isArray(cat) ? cat.includes(label) : cat === label;
};

// ---- Entity (Academy / Conference) — CLAUDE.md §5 ---------------------------
export type Entity = "Academy" | "Conference";
/** Entity of a record; rows created before the conference extension have no value and are Academy. */
export const entityOf = (r: Rec | undefined): Entity | "Shared" => {
  const l = choiceLabel("entity", r?.amp_entity);
  return l === "Conference" ? "Conference" : l === "Shared" ? "Shared" : "Academy";
};
// ---- People and venues (decision 2026-12-16) ---------------------------------
/** Person types of a person record ("Instructor", "Speaker"…). */
export const personTypes = (r: Rec | undefined): string[] =>
  String(r?.amp_persontypes ?? "").split(",").filter(Boolean).map((v) => choiceLabel("persontype", Number(v)) ?? "").filter(Boolean);
/** True when the person has one of the types in `types` ("Speaker|Instructor"). */
export const isPersonType = (r: Rec | undefined, types: string) => { const mine = personTypes(r); return types.split("|").some((t) => mine.includes(t)); };
/** Venue matches a venue-type filter; "Hotel and venue" counts as both. */
export const isVenueType = (r: Rec | undefined, type: string) => {
  const l = choiceLabel("venuetype", r?.amp_venuetype) ?? "";
  return l === type || l === "Hotel and venue";
};
export const inEntity = (r: Rec | undefined, e: Entity) => { const x = entityOf(r); return x === e || x === "Shared"; };
/** OData filter for rows of one entity (null counts as Academy). */
export const entityFilter = (e: Entity) =>
  e === "Conference" ? `amp_entity eq ${OPT_BASE + 1}` : `(amp_entity eq ${OPT_BASE} or amp_entity eq null)`;

// ---- Record helpers ------------------------------------------------------
export type Rec = Record<string, any>;
const FV = "@OData.Community.Display.V1.FormattedValue";

/** id of a lookup on a record, e.g. lid(rec, "programid") */
export const lid = (r: Rec | undefined, short: string): string | undefined => r?.[`_${P}_${short}_value`] ?? undefined;
/** display text of a lookup */
export const lname = (r: Rec | undefined, short: string): string => r?.[`_${P}_${short}_value${FV}`] ?? "";
/** formatted value of any column (choice labels, money, dates) */
export const fmt = (r: Rec | undefined, name: string): string => r?.[`${name}${FV}`] ?? (r?.[name] != null ? String(r[name]) : "");
/** plain column value by short name */
export const v = (r: Rec | undefined, short: string) => r?.[`${P}_${short}`];
export const idOf = (t: AnyTable, r: Rec | undefined): string => r?.[pk(t)];
export const ownerName = (r: Rec | undefined) => r?.[`_ownerid_value${FV}`] ?? "";

/** OData bind payload for a lookup */
export const bind = (short: string, target: AnyTable, id: string | null | undefined): Rec =>
  ({ [`${P}_${short}@odata.bind`]: id ? `/${entitySet(target)}(${id})` : null });
