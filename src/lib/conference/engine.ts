// Conference lifecycle engine (CLAUDE.md §3.3, §4, §8). Same tables as the Academy; rows carry amp_entity = Conference.
// Stages open by prerequisites (gate mode "Prerequisites"), not in strict order. Academy behaviour is untouched.
// Server-side enforcement (plug-ins / flows) is still to come — see CLAUDE.md §8; the app mirrors the rules and messages.
import { create, list, q, remove, update } from "../dv";
import { bind, C, choiceLabel, lid, lname, v, type Rec, type TableName } from "../model";
import type { Session } from "../session";
import { closeAssignments, createAssignment, notifyUser, RuleError, type AssignmentSpec, type Check, type Ref } from "../workflow";
import { CONF_STAGES, COUNTRY_CURRENCY, PRODUCTION_CATEGORIES, STAGE_DOC_TYPES } from "./config";

const fail = (msg: string): never => { throw new RuleError(msg); };
const nowIso = () => new Date().toISOString();
export const todayIso = () => new Date().toISOString().slice(0, 10);
const filled = (x: unknown) => x !== null && x !== undefined && String(x).trim() !== "";
const num = (x: unknown) => (x === null || x === undefined || x === "" ? 0 : Number(x));
const lbl = (set: string, val: unknown) => choiceLabel(set, val as number);
const ENT = { amp_entity: C("entity", "Conference") };

// ---- Bundle -----------------------------------------------------------------
export interface ConfBundle {
  program: Rec;
  stages: (Rec & { seq: number })[];
  partner?: Rec;
  faculty: Rec[]; sessions: Rec[]; workshops: Rec[]; eventdays: Rec[]; permits: Rec[];
  sponsorships: Rec[]; packages: Rec[]; venueoptions: Rec[]; pricelists: Rec[];
  registrations: Rec[]; items: Rec[]; budgetlines: Rec[]; payments: Rec[]; guests: Rec[];
  visits: Rec[]; documents: Rec[]; assignments: Rec[];
  masterdata: Rec[];
}

export async function loadConf(programId: string, ref: Ref): Promise<ConfBundle> {
  const f = `_amp_programid_value eq ${programId}`;
  const [programs, stages, faculty, sessions, workshops, eventdays, permits, sponsorships, packages, venueoptions, pricelists,
    registrations, items, budgetlines, payments, guests, visits, documents, assignments, masterdata] = await Promise.all([
    list("program", { filter: `amp_programid eq ${programId}` }),
    list("programstage", { filter: f }),
    list("programinstructor", { filter: f }),
    list("deliverysession", { filter: f, orderBy: ["amp_start asc"] }),
    list("workshop", { filter: f, orderBy: ["amp_start asc"] }),
    list("eventday", { filter: f, orderBy: ["amp_date asc"] }),
    list("permit", { filter: f }),
    list("sponsorship", { filter: f }),
    list("sponsorpackage", { filter: f }),
    list("venueoption", { filter: f }),
    list("pricelist", { filter: f }),
    list("registration", { filter: f, orderBy: ["createdon desc"] }),
    list("registrationitem", { filter: `amp_registrationid/_amp_programid_value eq ${programId}` }),
    list("budgetline", { filter: f }),
    list("payment", { filter: f, orderBy: ["amp_duedate asc"] }),
    list("guest", { filter: f }),
    list("visit", { filter: f, orderBy: ["amp_visitdate desc"] }),
    list("document", { filter: f, orderBy: ["createdon desc"] }),
    list("assignment", { filter: f, orderBy: ["createdon desc"] }),
    list("masterdata", { filter: "statecode eq 0" }),
  ]);
  const program = programs[0];
  if (!program) fail("Conference not found");
  const seqOf = (st: Rec) => v(ref.stages.find((d) => d.amp_stagedefinitionid === lid(st, "stagedefinitionid")), "sequence") ?? 99;
  const partner = await (lid(program, "partnerid") ? list("partner", { filter: `amp_partnerid eq ${lid(program, "partnerid")}` }).then((r) => r[0]) : Promise.resolve(undefined));
  return {
    program, partner, faculty, sessions, workshops, eventdays, permits, sponsorships, packages, venueoptions, pricelists, registrations, items,
    budgetlines, payments, guests, visits, documents, assignments, masterdata,
    stages: stages.map((s) => ({ ...s, seq: seqOf(s) })).sort((a, b) => a.seq - b.seq),
  };
}

// ---- Currency (CLAUDE.md golden rule 6) ---------------------------------------
let currencyCache: Rec[] | null = null;
export async function currencyId(iso: string): Promise<string> {
  currencyCache ??= await list("transactioncurrency", { select: ["transactioncurrencyid", "isocurrencycode"] });
  const c = currencyCache.find((x) => x.isocurrencycode === iso);
  if (!c) fail(`Currency ${iso} is not set up in Dataverse`);
  return c!.transactioncurrencyid;
}
export const currencyBind = (program: Rec): Rec =>
  program?._transactioncurrencyid_value ? { "transactioncurrencyid@odata.bind": `/transactioncurrencies(${program._transactioncurrencyid_value})` } : {};
// Dataverse returns the currency's name ("Egyptian Pound"); amounts show the short code instead.
const CURRENCY_CODES: Record<string, string> = { "egyptian pound": "EGP", "saudi riyal": "SAR", "us dollar": "USD", euro: "EUR" };
export const currencyCode = (program: Rec | undefined) => {
  const name = String(program?.["_transactioncurrencyid_value@OData.Community.Display.V1.FormattedValue"] ?? "");
  return CURRENCY_CODES[name.toLowerCase()] ?? name;
};
/** Fixed payload for a child record of the conference: program + its currency (money never crosses currencies). */
export const childFixed = (program: Rec): Rec => ({ ...bind("programid", "program", program.amp_programid), ...currencyBind(program) });
export const money = (program: Rec | undefined, n: number | null | undefined) =>
  n == null ? "—" : `${currencyCode(program)} ${new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(n)}`.trim();

// ---- Helpers over the bundle ----------------------------------------------------
export const mdName = (cb: ConfBundle, id?: string) => cb.masterdata.find((m) => m.amp_masterdataid === id)?.amp_name ?? "";
export const isProductionLine = (cb: ConfBundle, l: Rec) =>
  !!lid(l, "producttypeid") || PRODUCTION_CATEGORIES.includes(mdName(cb, lid(l, "costcategoryid")));
export const lineDone = (l: Rec) => ["Contracted", "Ordered", "Delivered", "Paid"].includes(lbl("linestatus", l.amp_linestatus));
/** Board members are on the program faculty with role "Board member" (R1); everyone else except instructors is a speaker. */
export const isBoardRow = (r: Rec) => lbl("facultyrole", r.amp_role) === "Board member";
export const isSpeakerRole = (r: Rec) => !["Instructor", "Board member"].includes(lbl("facultyrole", r.amp_role));
export const isRemoved = (r: Rec) => lbl("confirmationstatus", r.amp_confirmationstatus) === "Removed";
/** Documents, photos and confirmation emails are SharePoint links (R2, R6, R8, R12). */
export const isSharePointLink = (url: unknown) => {
  try { const u = new URL(String(url ?? "").trim()); return u.protocol === "https:" && /(^|\.)sharepoint\.com$/i.test(u.hostname); } catch { return false; }
};
export const SHAREPOINT_MSG = "Paste a SharePoint link (https://…sharepoint.com/…) to the file.";
/** Document types offered on a stage: the stage definition's own list, else the default (R6). */
export function stageDocTypes(stageDef: Rec | undefined, seq: number): string[] {
  const own = String(stageDef?.amp_documenttypes ?? "").split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
  return own.length ? own : STAGE_DOC_TYPES[seq] ?? ["Other"];
}
export const agreedVenue = (cb: ConfBundle) =>
  cb.venueoptions.find((o) => o.amp_venueoptionid === lid(cb.program, "agreedvenueoptionid")) ??
  cb.venueoptions.find((o) => lbl("venueoptionstatus", o.amp_optionstatus) === "Agreed");
export const permitOf = (cb: ConfBundle, type: "Accreditation" | "Licence") => cb.permits.find((p) => lbl("permittype", p.amp_permittype) === type);
export const lastEventDay = (cb: ConfBundle) => cb.eventdays.map((d) => String(d.amp_date).slice(0, 10)).sort().pop();
export const stageRow = (cb: ConfBundle, seq: number) => cb.stages.find((s) => s.seq === seq);
export const confStageStatus = (cb: ConfBundle, seq: number) => lbl("stagestatus", stageRow(cb, seq)?.amp_stagestatus);
export const confStageDone = (cb: ConfBundle, seq: number) => ["Completed", "N/A"].includes(confStageStatus(cb, seq));
export const stageSeed = (seq: number) => CONF_STAGES.find((s) => s.seq === seq)!;
/** A stage's data can be edited while it is Active, and an ongoing stage stays editable after completion. */
export const confStageOpen = (cb: ConfBundle, seq: number) => {
  const st = confStageStatus(cb, seq);
  const seed = stageSeed(seq);
  return st === "Active" || (["Completed", "N/A"].includes(st) && (!!seed.ongoing || !!seed.editableAfterComplete)) || (seq === 7 && st !== "Upcoming");
};
export const isClosed = (cb: ConfBundle) => ["Cancelled", "Completed"].includes(lbl("programstatus", cb.program.amp_programstatus));

// ---- Completion rules per stage (aca_completionrule keys) ---------------------------
const ck = (label: string, ok: unknown): Check => ({ label, ok: !!ok });
export function confStageChecks(cb: ConfBundle, seq: number): Check[] {
  const p = cb.program;
  switch (seq) {
    case 1: return [
      ck("Conference created from the partner's Yes", !!lid(p, "partnerid")),
      ck("Primary board member set", !!lid(p, "primaryboardmemberid")),
      ck("Signed partner contract uploaded", cb.documents.some((d) => lbl("documenttype", d.amp_documenttype) === "Partner contract")),
    ];
    case 2: {
      const people = cb.faculty.filter((x) => isSpeakerRole(x) && !isRemoved(x));
      const pending = people.filter((x) => ["Invited", "In discussion", ""].includes(lbl("confirmationstatus", x.amp_confirmationstatus)));
      return [
        ck("At least one speaker confirmed", people.some((x) => lbl("confirmationstatus", x.amp_confirmationstatus) === "Confirmed")),
        ck(`No speaker still pending${pending.length ? ` (${pending.length} pending)` : ""}`, pending.length === 0),
      ];
    }
    case 3: {
      const removed = new Set(cb.faculty.filter(isRemoved).map((x) => x.amp_programinstructorid));
      const orphan = cb.sessions.filter((x) => removed.has(lid(x, "programinstructorid")));
      return [
        ck("At least one session in the agenda", cb.sessions.length > 0),
        ck(`No session left with a removed speaker${orphan.length ? ` (${orphan.length})` : ""}`, orphan.length === 0),
      ];
    }
    case 4: {
      const missing = cb.workshops.filter((w) => w.amp_requirementsneeded && !filled(w.amp_requirementsdetails));
      return [
        ck("Workshop list defined, or 'No workshop needed'", !!p.amp_noworkshops || cb.workshops.length > 0),
        ck(`Every workshop that needs requirements lists them${missing.length ? ` (${missing.length} missing)` : ""}`, missing.length === 0),
      ];
    }
    case 5: return [ck("Accreditation status = Obtained", lbl("permitstatus", permitOf(cb, "Accreditation")?.amp_permitstatus) === "Obtained")];
    case 6: {
      const open = cb.sponsorships.filter((x) => !["Confirmed", "Declined"].includes(lbl("sponsorshipstatus", x.amp_sponsorshipstatus)));
      const noAmount = cb.sponsorships.filter((x) => lbl("sponsorshipstatus", x.amp_sponsorshipstatus) === "Confirmed" && !(num(x.amp_amount) > 0));
      return [
        ck(`Every sponsor closed as Confirmed or Declined${open.length ? ` (${open.length} open)` : ""}`, open.length === 0),
        ck("Every confirmed sponsor has an amount", noAmount.length === 0),
      ];
    }
    case 7: return [ck("Conference price list set", cb.pricelists.some((x) => !lid(x, "workshopid")))];
    case 8: {
      const ven = agreedVenue(cb);
      return [
        ck("Venue agreed", !!ven && lbl("venueoptionstatus", ven.amp_optionstatus) === "Agreed"),
        ck("Hall and exhibition dimensions entered", !!ven && num(ven.amp_hallwidth) > 0 && num(ven.amp_halldepth) > 0 && num(ven.amp_expowidth) > 0 && num(ven.amp_expodepth) > 0),
      ];
    }
    case 9: return [ck("Licence status = Obtained", lbl("permitstatus", permitOf(cb, "Licence")?.amp_permitstatus) === "Obtained")];
    case 10: {
      const lines = cb.budgetlines.filter((l) => isProductionLine(cb, l));
      return [ck(`Every production line marked done${lines.length ? ` (${lines.filter(lineDone).length}/${lines.length})` : ""}`, lines.every(lineDone))];
    }
    case 11: {
      const confirmed = cb.sponsorships.filter((x) => lbl("sponsorshipstatus", x.amp_sponsorshipstatus) === "Confirmed");
      const unplaced = confirmed.filter((x) => x.amp_boothx == null || x.amp_boothy == null);
      const travel = cb.guests.filter((g) => lbl("ticketstatus", g.amp_ticketstatus) === "Requested" || !g.amp_ticketstatus);
      return [
        ck(`Every confirmed sponsor placed on the floor plan${unplaced.length ? ` (${unplaced.length} not placed)` : ""}`, unplaced.length === 0),
        ck(`Guest travel complete${travel.length ? ` (${travel.length} open)` : ""}`, travel.length === 0),
      ];
    }
    case 12: {
      const last = lastEventDay(cb);
      return [
        ck("Campaign name, registration target and campaign start date set", filled(p.amp_campaignname) && num(p.amp_registrationtarget) > 0 && filled(p.amp_campaignstartdate)),
        ck("Event has taken place", !!last && todayIso() > last),
      ];
    }
    case 13: {
      const unpaid = cb.budgetlines.filter((l) => num(l.amp_actualamount) > 0 && lbl("linepaymentstatus", l.amp_paymentstatus) !== "Paid");
      const share = num(p.amp_partnershareamount);
      const sharePaid = cb.payments.filter((x) => lid(x, "partnerid") && lbl("paymentdirection", x.amp_direction) === "Out" && lbl("paymentrecordstatus", x.amp_paymentstatus) === "Paid")
        .reduce((a, x) => a + num(x.amp_amount), 0);
      return [
        ck("Stages 1–12 closed", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].every((n) => confStageDone(cb, n))),
        ck(`All cost lines paid${unpaid.length ? ` (${unpaid.length} unpaid)` : ""}`, unpaid.length === 0),
        ck("Partner share settled", share <= 0 || sharePaid >= share),
        ck("Closing report issued", cb.documents.some((d) => lbl("documenttype", d.amp_documenttype) === "Closing report")),
      ];
    }
    default: return [];
  }
}
export const confStageProgress = (cb: ConfBundle, seq: number) => {
  if (confStageDone(cb, seq)) return 100;
  const c = confStageChecks(cb, seq);
  return c.length ? Math.round((c.filter((x) => x.ok).length / c.length) * 100) : 0;
};

// ---- Assignments opened when a stage becomes Active ----------------------------------
const STAGE_ASSIGNMENTS: Record<number, Omit<AssignmentSpec, "stage" | "entity">[]> = {
  2: [{ action: "Invite speakers and board members and record each answer", key: "c2:speakers" }],
  3: [{ action: "Build the conference agenda", key: "c3:program" }],
  4: [{ action: "Define the workshops, or mark 'no workshops'", key: "c4:workshops" }],
  5: [{ action: "Submit the accreditation and record its status", key: "c5:accreditation", dueDays: 15 }],
  6: [{ action: "Contact every sponsor until Confirmed or Declined", key: "c6:sponsors", dueDays: 20 }],
  7: [{ action: "Set the price list and open registration", key: "c7:registration" }],
  8: [{ action: "Agree the venue, set the conference days and enter the dimensions", key: "c8:venue", dueDays: 10 }],
  9: [{ action: "Apply for the licence and record its status", key: "c9:licence", dueDays: 15 }],
  10: [{ action: "Order the production items and mark each line done", key: "c10:production", dueDays: 15 }],
  11: [{ action: "Place sponsors on the floor plan and complete guest travel", key: "c11:logistics", dueDays: 10 }],
  12: [
    { action: "Run the marketing campaign until the event", key: "c12:marketing", dueDays: 30 },
    { action: "Deliver the studio items for the event", key: "c12:studio", dueDays: 30 },
  ],
  13: [{ action: "Pay every line, settle the partner share and issue the closing report", key: "c13:close", dueDays: 15 }],
};

/** Open the Upcoming stages whose prerequisites are complete (e.g. Program and Workshops on conferences created before they ran in parallel). */
export async function openReadyStages(ref: Ref, cb: ConfBundle) {
  if (isClosed(cb)) fail("This conference is closed");
  await activateReady(ref, cb);
  await syncProgramProgress(cb);
}

/** Open every Upcoming stage whose prerequisites are all closed; create its assignments. */
async function activateReady(ref: Ref, cb: ConfBundle) {
  const done = new Set(cb.stages.filter((s) => ["Completed", "N/A"].includes(lbl("stagestatus", s.amp_stagestatus))).map((s) => s.seq));
  for (const st of cb.stages) {
    if (lbl("stagestatus", st.amp_stagestatus) !== "Upcoming") continue;
    const seed = stageSeed(st.seq);
    if (!seed.prerequisites.every((p) => done.has(p))) continue;
    await update("programstage", st.amp_programstageid, { amp_stagestatus: C("stagestatus", "Active"), amp_activatedon: nowIso() });
    st.amp_stagestatus = C("stagestatus", "Active");
    for (const a of STAGE_ASSIGNMENTS[st.seq] || []) await createAssignment(ref, cb.program.amp_programid, { ...a, stage: st.seq, entity: "Conference" });
  }
}

async function syncProgramProgress(cb: ConfBundle) {
  const closed = cb.stages.filter((s) => ["Completed", "N/A"].includes(lbl("stagestatus", s.amp_stagestatus)));
  const active = cb.stages.find((s) => lbl("stagestatus", s.amp_stagestatus) === "Active");
  const all = closed.length === cb.stages.length && cb.stages.length > 0;
  await update("program", cb.program.amp_programid, {
    amp_overallprogress: Math.round((closed.length / Math.max(1, cb.stages.length)) * 100),
    ...(active ? bind("currentstageid", "stagedefinition", lid(active, "stagedefinitionid")!) : {}),
    ...(all ? { amp_programstatus: C("programstatus", "Completed") } : {}),
  });
}

export async function completeConfStage(s: Session, ref: Ref, cb: ConfBundle, seq: number) {
  if (isClosed(cb)) fail("This conference is closed");
  const row = stageRow(cb, seq);
  if (!row) fail("Stage not found");
  const status = confStageStatus(cb, seq);
  if (["Completed", "N/A"].includes(status)) fail("This lifecycle stage is already completed");
  if (status !== "Active") fail(`Complete the prerequisite stages first: ${stageSeed(seq).prerequisites.filter((p) => !confStageDone(cb, p)).join(", ")}`);
  const failing = confStageChecks(cb, seq).filter((c) => !c.ok && !(seq === 1 && c.label.startsWith("Signed partner contract")));
  if (failing.length) fail(`Complete first: ${failing.map((c) => c.label).join("; ")}`);
  const na = seq === 4 && !!cb.program.amp_noworkshops && cb.workshops.length === 0;
  await closeAssignments(s, cb.program.amp_programid, `c${seq}:`);
  await update("programstage", row!.amp_programstageid, {
    amp_stagestatus: C("stagestatus", na ? "N/A" : "Completed"), amp_progress: 100, amp_completedon: nowIso(),
    ...bind("completedbyid", "systemuser", s.userId),
  });
  row!.amp_stagestatus = C("stagestatus", na ? "N/A" : "Completed");
  await activateReady(ref, cb);
  await syncProgramProgress(cb);
}

// ---- Create a conference from a partner's Yes (CLAUDE.md §4.1, rule 1–2) ----------------
/** days = the conference days picked on the calendar (YYYY-MM-DD); start / end dates are derived from them. */
export interface NewConference { name: string; country: "Egypt" | "KSA"; city?: string; specialtyId?: string; days: string[]; targetcapacity?: number; currency?: string; primaryBoardMemberId?: string }

export async function createConference(s: Session, ref: Ref, partner: Rec, yesActivity: Rec, input: NewConference): Promise<string> {
  if (lbl("activityoutcome", yesActivity.amp_activityoutcome) !== "Yes" || lid(yesActivity, "partnerid") !== partner.amp_partnerid) fail("A conference can only be created from a partner activity with outcome Yes");
  if (lid(yesActivity, "programid")) fail("This Yes is already linked to a conference");
  if (!filled(input.name)) fail("Conference name is required");
  if (!input.primaryBoardMemberId) fail("Choose the primary board member: the person the contract is made with");
  if (!input.days?.length) fail("Select the conference days on the calendar");
  const days = [...new Set(input.days)].sort();
  if (ref.stages.length !== 13) fail("The conference stages are not configured yet. Ask the administrator to load the conference configuration");
  const iso = input.currency || COUNTRY_CURRENCY[input.country] || "EGP";
  const program = await create("program", {
    ...ENT,
    amp_name: input.name.trim(),
    amp_country: C("country", input.country),
    amp_city: input.city || null,
    ...(input.specialtyId ? bind("specialtyid", "masterdata", input.specialtyId) : {}),
    amp_startdate: days[0],
    amp_enddate: days[days.length - 1],
    amp_targetcapacity: input.targetcapacity ?? null,
    amp_objective: `Conference with ${partner.amp_name}`,
    amp_campaignname: input.name.trim(), // campaign name matches the program so leads attach (§4.11)
    amp_programstatus: C("programstatus", "Preparing"),
    amp_overallprogress: 0,
    amp_partnersharetype: partner.amp_defaultsharetype ?? C("partnersharetype", "Percentage"),
    amp_partnersharepercent: partner.amp_defaultsharepercent ?? null,
    amp_certificaterule: C("certificaterule", "Survey + entry scan"), // F4 default — TODO(BIZ)
    amp_printcmehours: true, // F4 default — TODO(BIZ)
    amp_workshopscancontrol: false, // F3 default Off — TODO(BIZ)
    "transactioncurrencyid@odata.bind": `/transactioncurrencies(${await currencyId(iso)})`,
    ...bind("partnerid", "partner", partner.amp_partnerid),
    ...bind("primaryboardmemberid", "person", input.primaryBoardMemberId!),
    ...bind("programownerid", "systemuser", s.userId),
    ...bind("currentstageid", "stagedefinition", ref.stages[0].amp_stagedefinitionid),
  });
  const id: string = program.amp_programid;
  const code: string = program.amp_programcode || input.name;
  await ensurePersonType(input.primaryBoardMemberId!, "Board member");
  // Conference days: one amp_eventday per selected date
  for (const [i, d] of days.entries()) await create("eventday", { amp_name: `${code} Day ${i + 1}`, amp_label: `Day ${i + 1}`, amp_date: d, ...bind("programid", "program", id) });
  // Link the Yes activity to the conference
  await update("visit", yesActivity.amp_visitid, bind("programid", "program", id));
  // 13 stage rows: stage 1 Completed, the rest Upcoming (activateReady opens those whose prerequisites are met)
  const rows: (Rec & { seq: number })[] = [];
  for (const d of ref.stages) {
    const seq = v(d, "sequence") as number;
    const r = await create("programstage", {
      amp_name: `${code} · ${v(d, "shortname")}`,
      ...bind("programid", "program", id), ...bind("stagedefinitionid", "stagedefinition", d.amp_stagedefinitionid),
      amp_stagestatus: C("stagestatus", seq === 1 ? "Completed" : "Upcoming"), amp_progress: seq === 1 ? 100 : 0,
      ...(seq === 1 ? { amp_activatedon: nowIso(), amp_completedon: nowIso(), ...bind("completedbyid", "systemuser", s.userId) } : {}),
    });
    rows.push({ ...r, amp_stagestatus: C("stagestatus", seq === 1 ? "Completed" : "Upcoming"), seq, _amp_stagedefinitionid_value: d.amp_stagedefinitionid });
  }
  const full = (await list("program", { filter: `amp_programid eq ${id}` }))[0];
  // Sponsor import: every sponsor company from earlier conferences, status Not contacted
  await importSponsors(full);
  // Integrations (§9) — stubs until access is granted
  await integrations.createCampaign(full);
  await integrations.createStudioEvent(full);
  const cb = { program: full, stages: rows } as unknown as ConfBundle;
  await activateReady(ref, cb);
  await syncProgramProgress(cb);
  return id;
}

/** Adds a Person Type to a person if they do not have it yet (people are master data, R2). */
export async function ensurePersonType(personId: string, type: string) {
  const p = (await list("person", { filter: `amp_personid eq ${personId}`, select: ["amp_personid", "amp_persontypes"] }))[0];
  if (!p) return;
  const have = String(p.amp_persontypes ?? "").split(",").filter(Boolean);
  const val = String(C("persontype", type));
  if (!have.includes(val)) await update("person", personId, { amp_persontypes: [...have, val].join(",") });
}

// ---- Sponsor suggestions from the conference specialty (R9) -------------------------------
export interface SponsorPast { programId: string; name: string; status: string; amount: number; received: number; currency: string }
export interface SponsorHistory {
  sponsorId: string; name: string; organization?: string;
  specialties: string[]; // specialty ids: the sponsor's own and those of the conferences they were on
  past: SponsorPast[]; joined: number; contacted: boolean; matches: boolean;
}
/** Every sponsor in People with their history on earlier conferences, matched against this conference's specialty. */
export async function sponsorHistory(program: Rec): Promise<SponsorHistory[]> {
  const specialty = lid(program, "specialtyid");
  const [people, confs, sps, visits] = await Promise.all([
    list("person", { filter: "statecode eq 0", select: ["amp_personid", "amp_name", "amp_organization", "amp_persontypes", "_amp_specialtyid_value"] }),
    list("program", { filter: `amp_entity eq ${C("entity", "Conference")}`, select: ["amp_programid", "amp_name", "amp_programcode", "_amp_specialtyid_value", "_transactioncurrencyid_value"] }),
    list("sponsorship", { select: ["amp_sponsorshipid", "_amp_sponsorid_value", "_amp_programid_value", "amp_sponsorshipstatus", "amp_amount", "amp_amountreceived"] }),
    list("visit", { filter: "_amp_sponsorshipid_value ne null", select: ["_amp_sponsorshipid_value"] }),
  ]);
  const contactedSp = new Set(visits.map((x) => x._amp_sponsorshipid_value));
  const conf = new Map(confs.map((c) => [c.amp_programid, c]));
  const sponsorType = String(C("persontype", "Sponsor"));
  const ids = new Set([...people.filter((p) => String(p.amp_persontypes ?? "").split(",").includes(sponsorType)).map((p) => p.amp_personid), ...sps.map((x) => x._amp_sponsorid_value)]);
  return people.filter((p) => ids.has(p.amp_personid)).map((p) => {
    const mine = sps.filter((x) => x._amp_sponsorid_value === p.amp_personid && x._amp_programid_value !== program.amp_programid && conf.has(x._amp_programid_value));
    const past: SponsorPast[] = mine.map((x) => {
      const c = conf.get(x._amp_programid_value)!;
      return { programId: c.amp_programid, name: c.amp_programcode ? `${c.amp_programcode} · ${c.amp_name}` : c.amp_name, status: lbl("sponsorshipstatus", x.amp_sponsorshipstatus),
        amount: num(x.amp_amount), received: num(x.amp_amountreceived), currency: currencyCode(c) };
    });
    const specialties = [...new Set([p._amp_specialtyid_value, ...mine.map((x) => conf.get(x._amp_programid_value)?._amp_specialtyid_value)].filter(Boolean))] as string[];
    const contacted = mine.some((x) => contactedSp.has(x.amp_sponsorshipid) || lbl("sponsorshipstatus", x.amp_sponsorshipstatus) !== "Not contacted");
    return {
      sponsorId: p.amp_personid, name: p.amp_name, organization: p.amp_organization ?? undefined, specialties, past,
      joined: past.filter((x) => x.status === "Confirmed").length, contacted, matches: !!specialty && specialties.includes(specialty),
    };
  });
}
/** Paid amounts per currency, never summed across currencies (golden rule 6). */
export const paidByCurrency = (past: SponsorPast[]) => {
  const m = new Map<string, number>();
  past.forEach((x) => x.received > 0 && m.set(x.currency, (m.get(x.currency) ?? 0) + x.received));
  return [...m.entries()].map(([c, n]) => `${c} ${new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(n)}`).join(" · ");
};

/** Adds sponsors to the conference as Not contacted (potential clients). */
export async function addPotentialSponsors(program: Rec, list2: SponsorHistory[]) {
  const have = new Set((await list("sponsorship", { filter: `_amp_programid_value eq ${program.amp_programid}`, select: ["_amp_sponsorid_value"] })).map((x) => x._amp_sponsorid_value));
  let n = 0;
  for (const h of list2) {
    if (have.has(h.sponsorId)) continue;
    await create("sponsorship", {
      amp_name: h.name, ...childFixed(program), ...bind("sponsorid", "person", h.sponsorId),
      amp_source: C("sponsorshipsource", h.past.length ? "Earlier events" : "New"), amp_sponsorshipstatus: C("sponsorshipstatus", "Not contacted"),
    });
    n++;
  }
  return n;
}

/** On creation: the sponsors whose specialty matches the conference's are loaded as potential clients (R9). */
export async function importSponsors(program: Rec) {
  if (!lid(program, "specialtyid")) return 0;
  return addPotentialSponsors(program, (await sponsorHistory(program)).filter((h) => h.matches));
}

// ---- Speakers: removal with a reason and replacement (R4) ----------------------------------
export async function removeSpeaker(s: Session, cb: ConfBundle, row: Rec, reason: string, replacementPersonId?: string) {
  if (isClosed(cb)) fail("This conference is closed");
  if (!filled(reason)) fail("Enter the reason for removing this speaker");
  if (isRemoved(row)) fail("This speaker is already removed");
  if (replacementPersonId && cb.faculty.some((f) => lid(f, "personid") === replacementPersonId)) fail("The replacement is already on this conference; choose someone else");
  const name = lname(row, "personid") || String(row.amp_name ?? "").split(" · ")[0];
  await update("programinstructor", row.amp_programinstructorid, {
    amp_confirmationstatus: C("confirmationstatus", "Removed"), amp_removedon: nowIso(), amp_removalreason: reason.trim(), ...bind("removedbyid", "systemuser", s.userId),
  });
  // Audit record in the activity log (no outcome side effects)
  await create("visit", {
    amp_name: `Removed ${name} from the conference`, amp_notes: reason.trim(), amp_visitstatus: C("visitstatus", "Completed"), amp_visitdate: nowIso(),
    amp_activityoutcome: C("activityoutcome", "No"), ...bind("programinstructorid", "programinstructor", row.amp_programinstructorid),
    ...bind("programid", "program", cb.program.amp_programid), ...currencyBind(cb.program),
  });
  if (replacementPersonId) {
    const rep = await create("programinstructor", {
      amp_name: `Replacement for ${name}`, ...childFixed(cb.program), ...bind("personid", "person", replacementPersonId),
      amp_role: row.amp_role ?? C("facultyrole", "Speaker"), amp_confirmationstatus: C("confirmationstatus", "Invited"),
      ...(lid(row, "workshopid") ? bind("workshopid", "workshop", lid(row, "workshopid")!) : {}),
      ...bind("replacesid", "programinstructor", row.amp_programinstructorid),
    });
    await ensurePersonType(replacementPersonId, "Speaker");
    return rep;
  }
  return null;
}

// ---- Finance validation of confirmed sponsorship money (R12) ------------------------------
export interface ConfSettings { financeValidators: string[] }
export const canValidateFinance = (s: Session, settings: ConfSettings) =>
  settings.financeValidators.length === 0 || settings.financeValidators.includes(String(s.upn ?? "").toLowerCase());
export async function financeCheckSponsorship(s: Session, settings: ConfSettings, sp: Rec, outcome: "Completed" | "Returned", note?: string) {
  if (!canValidateFinance(s, settings)) fail("Only the people named in the Finance validators setting can validate sponsorship money");
  if (lbl("sponsorshipstatus", sp.amp_sponsorshipstatus) !== "Confirmed") fail("Only a confirmed sponsorship can be validated");
  if (!isSharePointLink(sp.amp_confirmationlink)) fail("Add the SharePoint link to the confirmation email before Finance validates it");
  if (outcome === "Returned" && !filled(note)) fail("Enter what Finance needs corrected");
  await update("sponsorship", sp.amp_sponsorshipid, {
    amp_financecheck: C("financecheck", outcome), amp_financenote: note?.trim() || null, amp_financecheckedon: nowIso(), ...bind("financecheckedbyid", "systemuser", s.userId),
  });
}

// ---- Targets (R13): breakdown per conference only; levels and rules come from Strategy (D2) ----------
export function targetProgress(cb: ConfBundle) {
  const p = cb.program;
  const confirmed = cb.sponsorships.filter((x) => lbl("sponsorshipstatus", x.amp_sponsorshipstatus) === "Confirmed");
  const regRevenue = cb.registrations.reduce((a, r) => a + num(r.amp_amountpaid), 0);
  return {
    sponsorship: { amount: confirmed.reduce((a, x) => a + num(x.amp_amount), 0), amountTarget: num(p.amp_sponsorshiptargetamount), count: confirmed.length, countTarget: num(p.amp_sponsorshiptargetcount) },
    registration: { amount: regRevenue, amountTarget: num(p.amp_registrationtargetamount), count: cb.registrations.length, countTarget: num(p.amp_registrationtarget) },
  };
}

// ---- Integrations (CLAUDE.md §9): stub implementations behind one interface --------------
export interface Integrations {
  createCampaign(program: Rec): Promise<string | null>; // Marketing CRM — TODO(DEV): API / tables
  createStudioEvent(program: Rec): Promise<string | null>; // Venture Studio Management — TODO(DEV): API / tables
}
export const integrations: Integrations = {
  async createCampaign() { return null; },
  async createStudioEvent() { return null; },
};

// ---- Activities with outcome side effects (rule 5) -------------------------------------
// "stage" = a general activity logged on a program stage (central activity log, both entities); no side effects.
export type Regarding = { kind: "partner" | "faculty" | "sponsorship" | "venueoption" | "stage"; id: string };
const REG_LOOKUP: Record<Regarding["kind"], [string, TableName]> = {
  partner: ["partnerid", "partner"], faculty: ["programinstructorid", "programinstructor"],
  sponsorship: ["sponsorshipid", "sponsorship"], venueoption: ["venueoptionid", "venueoption"], stage: ["programstageid", "programstage"],
};

export async function logActivity(program: Rec | undefined, regarding: Regarding, data: Rec) {
  const outcome = lbl("activityoutcome", data.amp_activityoutcome);
  if (!outcome) fail("Choose the outcome: Yes, No or Follow-up");
  if (!filled(data.amp_name)) fail("Activity Objective/Outcome is required");
  if (outcome === "Follow-up" && !filled(data.amp_followupdate)) fail("Enter the next follow-up date");
  if (regarding.kind === "sponsorship" && outcome === "Yes" && !(num(data.amp_amount) > 0)) fail("Enter the sponsorship amount before closing it as Yes");
  const [short, table] = REG_LOOKUP[regarding.kind];
  // A new activity on the same partner, speaker, sponsor or venue option closes its earlier open follow-ups (R14).
  // Stage-level activities can be about different people, so they are left open.
  if (regarding.kind !== "stage") {
    const open = await list("visit", { filter: `_amp_${short}_value eq ${regarding.id} and amp_followupdate ne null and (amp_followupcompleted eq false or amp_followupcompleted eq null)`, select: ["amp_visitid"] });
    for (const o of open) await update("visit", o.amp_visitid, { amp_followupcompleted: true });
  }
  await create("visit", {
    ...data,
    amp_visitstatus: C("visitstatus", "Completed"),
    amp_visitdate: data.amp_visitdate || nowIso(),
    ...bind(short, table, regarding.id),
    ...(program ? { ...bind("programid", "program", program.amp_programid), ...currencyBind(program) } : {}),
  });
  if (regarding.kind === "faculty") {
    const row = (await list("programinstructor", { filter: `amp_programinstructorid eq ${regarding.id}`, select: ["amp_confirmationstatus", "amp_role"] }))[0];
    // Removed speakers keep their status; board members are not confirmed through activities (R1)
    if (row && !isRemoved(row) && !isBoardRow(row))
      await update("programinstructor", regarding.id, { amp_confirmationstatus: C("confirmationstatus", outcome === "Yes" ? "Confirmed" : outcome === "No" ? "Declined" : "In discussion") });
  } else if (regarding.kind === "sponsorship") {
    await update("sponsorship", regarding.id, outcome === "Yes"
      ? { amp_sponsorshipstatus: C("sponsorshipstatus", "Confirmed"), amp_amount: num(data.amp_amount), amp_confirmedon: todayIso() }
      : { amp_sponsorshipstatus: C("sponsorshipstatus", outcome === "No" ? "Declined" : "In discussion") });
  } else if (regarding.kind === "venueoption" && outcome === "Yes") {
    await update("venueoption", regarding.id, { amp_optionstatus: C("venueoptionstatus", "Yes from contact") });
  }
}

/** Latest activity per partner — a partner whose latest outcome is Yes and has no conference shows "Create conference". */
/** Board split: Retention = an existing client to keep; Acquisition = a new client to win (the default). */
export const clientType = (partner: Rec): "Acquisition" | "Retention" =>
  lbl("clienttype", partner.amp_clienttype) === "Retention" || (!partner.amp_clienttype && partner.amp_isreturning) ? "Retention" : "Acquisition";
export const isRetention = (partner: Rec) => clientType(partner) === "Retention";

export function latestActivity(visits: Rec[], partnerId: string) {
  return visits.filter((x) => lid(x, "partnerid") === partnerId).sort((a, b) => String(b.amp_visitdate ?? b.createdon).localeCompare(String(a.amp_visitdate ?? a.createdon)))[0];
}

// ---- Venue agreement --------------------------------------------------------------
export async function agreeVenue(s: Session, cb: ConfBundle, option: Rec) {
  if (!(num(option.amp_expowidth) > 0 && num(option.amp_expodepth) > 0)) fail("Enter the exhibition area dimensions before agreeing the venue");
  for (const o of cb.venueoptions) {
    if (o.amp_venueoptionid !== option.amp_venueoptionid && lbl("venueoptionstatus", o.amp_optionstatus) === "Agreed")
      await update("venueoption", o.amp_venueoptionid, { amp_optionstatus: C("venueoptionstatus", "Rejected") });
  }
  await update("venueoption", option.amp_venueoptionid, { amp_optionstatus: C("venueoptionstatus", "Agreed") });
  await update("program", cb.program.amp_programid, bind("agreedvenueoptionid", "venueoption", option.amp_venueoptionid));
}

// ---- Permits (rule 19): status change stamps its date; fee creates a budget line ----------
export async function setPermitStatus(cb: ConfBundle, permit: Rec, status: string) {
  const stamp: Rec = {};
  if (status === "Submitted" && !permit.amp_submittedon) stamp.amp_submittedon = todayIso();
  if (status === "Paid" && !permit.amp_paidon) stamp.amp_paidon = todayIso();
  if (status === "Obtained" && !permit.amp_obtainedon) stamp.amp_obtainedon = todayIso();
  await update("permit", permit.amp_permitid, { amp_permitstatus: C("permitstatus", status), ...stamp });
}
export async function ensurePermitFeeLine(cb: ConfBundle, permit: Rec) {
  if (!(num(permit.amp_fee) > 0)) return;
  const type = lbl("permittype", permit.amp_permittype);
  const name = `${type} fee`;
  const existing = cb.budgetlines.find((l) => l.amp_name === name);
  const cat = cb.masterdata.find((m) => lbl("masterdatacategory", m.amp_category) === "Cost Categories" &&
    m.amp_name === (type === "Accreditation" ? "Accreditation and CME hours" : "Exhibitions and conferences licence fee"));
  const payload = { amp_name: name, amp_budgetamount: num(permit.amp_fee), ...(cat ? bind("costcategoryid", "masterdata", cat.amp_masterdataid) : {}) };
  if (existing) await update("budgetline", existing.amp_budgetlineid, { amp_budgetamount: num(permit.amp_fee) });
  else await create("budgetline", { ...payload, ...childFixed(cb.program), amp_linestatus: C("linestatus", "Planned"), amp_paymentstatus: C("linepaymentstatus", "Unpaid") });
}

// ---- Conference days ------------------------------------------------------------------
/** Days that sessions, workshops or scans already use cannot be removed. */
export const usedDays = (cb: ConfBundle) => cb.eventdays
  .filter((d) => [...cb.sessions, ...cb.workshops].some((x) => lid(x, "eventdayid") === d.amp_eventdayid))
  .map((d) => String(d.amp_date).slice(0, 10));

/** Replaces the conference days with the dates picked on the calendar; relabels them Day 1…n and keeps the program's start / end dates in step. */
export async function setConferenceDays(cb: ConfBundle, picked: string[]) {
  const days = [...new Set(picked)].sort();
  if (!days.length) fail("A conference needs at least one day");
  const dateOf = (d: Rec) => String(d.amp_date).slice(0, 10);
  const blocked = usedDays(cb).filter((d) => !days.includes(d));
  if (blocked.length) fail(`Move the sessions or workshops off ${blocked.join(", ")} before removing that day`);
  const scans = await list("attendancescan", { filter: `_amp_programid_value eq ${cb.program.amp_programid}`, select: ["_amp_eventdayid_value"] });
  for (const d of cb.eventdays.filter((x) => !days.includes(dateOf(x)))) {
    if (scans.some((x) => x._amp_eventdayid_value === d.amp_eventdayid)) fail(`${dateOf(d)} already has attendance scans and cannot be removed`);
    await remove("eventday", d.amp_eventdayid);
  }
  const code = cb.program.amp_programcode ?? cb.program.amp_name;
  for (const [i, d] of days.entries()) {
    const label = `Day ${i + 1}`;
    const have = cb.eventdays.find((x) => dateOf(x) === d);
    if (!have) await create("eventday", { amp_name: `${code} ${label}`, amp_label: label, amp_date: d, ...bind("programid", "program", cb.program.amp_programid) });
    else if (have.amp_label !== label) await update("eventday", have.amp_eventdayid, { amp_label: label, amp_name: `${code} ${label}` });
  }
  await update("program", cb.program.amp_programid, { amp_startdate: days[0], amp_enddate: days[days.length - 1] });
}

// ---- Venue options: start from the venue's own details -----------------------------------
/** Creates a venue option; blank dimensions, sockets and contact person are taken from the chosen venue. */
export async function createVenueOption(payload: Rec) {
  const id = /\(([^)]+)\)/.exec(String(payload["amp_venueid@odata.bind"] ?? ""))?.[1];
  if (!id) fail("Choose the venue");
  const venue = (await list("venue", { filter: `amp_venueid eq ${id}` }))[0];
  const fill: Rec = {};
  for (const k of ["amp_hallwidth", "amp_halldepth", "amp_expowidth", "amp_expodepth", "amp_sockets"]) if (payload[k] == null && venue?.[k] != null) fill[k] = venue[k];
  if (!payload["amp_contactpersonid@odata.bind"] && lid(venue, "contactpersonid")) Object.assign(fill, bind("contactpersonid", "person", lid(venue, "contactpersonid")!));
  return create("venueoption", { ...payload, ...fill, amp_name: payload.amp_name || venue?.amp_name || "Venue option" });
}

// ---- Quotations (rule 18) ----------------------------------------------------------
export async function awardQuotation(quotes: Rec[], quote: Rec, line: Rec) {
  for (const x of quotes) if (x.amp_awarded && x.amp_quotationid !== quote.amp_quotationid) await update("quotation", x.amp_quotationid, { amp_awarded: false });
  await update("quotation", quote.amp_quotationid, { amp_awarded: true });
  await update("budgetline", line.amp_budgetlineid, {
    ...(lid(quote, "vendorid") ? bind("vendorid", "person", lid(quote, "vendorid")!) : {}),
    amp_actualamount: num(quote.amp_amount),
    ...(lbl("linestatus", line.amp_linestatus) === "Planned" || !line.amp_linestatus ? { amp_linestatus: C("linestatus", "Quoted") } : {}),
  });
}

// ---- Marketing pacing (§4.11): targets spread evenly over the campaign ----------------------
export function marketingPacing(p: Rec) {
  const start = p?.amp_campaignstartdate ? Date.parse(String(p.amp_campaignstartdate).slice(0, 10)) : NaN;
  const dur = num(p?.amp_campaigndurationdays);
  const elapsed = Number.isNaN(start) || !dur ? 0 : Math.max(0, Math.min(dur, Math.floor((Date.now() - start) / 86_400_000) + 1));
  const toDate = (target: unknown) => (dur ? Math.round((num(target) * elapsed) / dur) : 0);
  return { dur, elapsed, toDate };
}

// ---- Totals (rules 16–17): kept by the app until flows/plug-ins take over -------------------
export function computeTotals(cb: ConfBundle) {
  const p = cb.program;
  const done = cb.budgetlines.filter(lineDone);
  const paidIn = cb.payments.filter((x) => lbl("paymentdirection", x.amp_direction) === "In" && lbl("paymentrecordstatus", x.amp_paymentstatus) === "Paid");
  const regRevenue = cb.registrations.reduce((a, r) => a + num(r.amp_amountpaid), 0);
  const sponsorRevenue = paidIn.filter((x) => lid(x, "sponsorshipid")).reduce((a, x) => a + num(x.amp_amount), 0);
  const otherIn = paidIn.filter((x) => !lid(x, "sponsorshipid")).reduce((a, x) => a + num(x.amp_amount), 0);
  const revenue = regRevenue + sponsorRevenue + otherIn;
  const budget = cb.budgetlines.reduce((a, l) => a + num(l.amp_budgetamount), 0);
  const actual = done.reduce((a, l) => a + num(l.amp_actualamount || l.amp_budgetamount), 0);
  const shareType = lbl("partnersharetype", p.amp_partnersharetype);
  const share = shareType === "Fixed amount" ? num(p.amp_partnershareamount) : Math.round(revenue * num(p.amp_partnersharepercent)) / 100;
  const present = cb.registrations.filter((r) => r.amp_ispresent).length;
  const workshops = cb.workshops.map((w) => {
    const lines = cb.budgetlines.filter((l) => lid(l, "workshopid") === w.amp_workshopid);
    const items = cb.items.filter((i) => lid(i, "workshopid") === w.amp_workshopid);
    const paidRegs = new Set(cb.registrations.filter((r) => ["Paid", "Partly paid"].includes(lbl("registrationpaymentstatus", r.amp_paymentstatus))).map((r) => r.amp_registrationid));
    const wRevenue = items.filter((i) => paidRegs.has(lid(i, "registrationid"))).reduce((a, i) => a + num(i.amp_fee), 0);
    const wBudget = lines.reduce((a, l) => a + num(l.amp_budgetamount), 0);
    const wActual = lines.filter(lineDone).reduce((a, l) => a + num(l.amp_actualamount || l.amp_budgetamount), 0);
    return { w, budget: wBudget, actual: wActual, revenue: wRevenue, net: wRevenue - wActual, registered: items.length };
  });
  return { revenue, regRevenue, sponsorRevenue, otherIn, budget, actual, share, net: revenue - actual - share, registered: cb.registrations.length, present, workshops };
}

export async function saveTotals(cb: ConfBundle) {
  const t = computeTotals(cb);
  const p = cb.program;
  const isFixed = lbl("partnersharetype", p.amp_partnersharetype) === "Fixed amount";
  await update("program", p.amp_programid, {
    amp_totalbudget: t.budget, amp_totalactualcost: t.actual, amp_totalrevenue: t.revenue, amp_netresult: t.net,
    amp_registeredcount: t.registered, amp_attendedcount: t.present, ...(isFixed ? {} : { amp_partnershareamount: t.share }),
  });
  for (const w of t.workshops) {
    await update("workshop", w.w.amp_workshopid, {
      amp_totalbudget: w.budget, amp_totalactualcost: w.actual, amp_totalrevenue: w.revenue, amp_netresult: w.net, amp_registeredcount: w.registered,
    });
  }
  // Budget-line payment status from Out payments; sponsorship amount received from In payments
  for (const l of cb.budgetlines) {
    const pays = cb.payments.filter((x) => lid(x, "budgetlineid") === l.amp_budgetlineid && lbl("paymentrecordstatus", x.amp_paymentstatus) === "Paid");
    const paid = pays.reduce((a, x) => a + num(x.amp_amount), 0);
    const due = num(l.amp_actualamount || l.amp_budgetamount);
    const status = !pays.length ? "Unpaid" : paid >= due && due > 0 ? "Paid" : pays.every((x) => lbl("paymenttype", x.amp_paymenttype) === "Deposit") ? "Deposit paid" : "Partly paid";
    const last = pays.map((x) => String(x.amp_paiddate ?? "")).sort().pop() || null;
    if (lbl("linepaymentstatus", l.amp_paymentstatus) !== status || (last && l.amp_lastpaymentdate?.slice?.(0, 10) !== last))
      await update("budgetline", l.amp_budgetlineid, { amp_paymentstatus: C("linepaymentstatus", status), amp_lastpaymentdate: last, amp_isdone: lineDone(l) });
  }
  for (const sp of cb.sponsorships) {
    const rec = cb.payments.filter((x) => lid(x, "sponsorshipid") === sp.amp_sponsorshipid && lbl("paymentrecordstatus", x.amp_paymentstatus) === "Paid")
      .reduce((a, x) => a + num(x.amp_amount), 0);
    if (num(sp.amp_amountreceived) !== rec) await update("sponsorship", sp.amp_sponsorshipid, { amp_amountreceived: rec });
  }
}

/** Reload the conference and store its totals (until flows / plug-ins keep them). */
export async function recalc(programId: string, ref: Ref) {
  await saveTotals(await loadConf(programId, ref));
}

// ---- Registration (rule 10) -------------------------------------------------------
export function newToken() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export interface RegistrationInput {
  fullName: string; email: string; phone?: string; categoryId?: string; source: string; crmReference?: string;
  workshopIds: string[]; includeConference: boolean; paymentMethodId?: string; amountPaid?: number;
}

export function feeFor(cb: ConfBundle, categoryId: string | undefined, workshopId: string | null) {
  const row = cb.pricelists.find((x) => (lid(x, "workshopid") ?? null) === workshopId && lid(x, "categoryid") === categoryId)
    ?? cb.pricelists.find((x) => (lid(x, "workshopid") ?? null) === workshopId && !lid(x, "categoryid"));
  return num(row?.amp_fee);
}

export async function registerAttendee(s: Session, cb: ConfBundle, r: RegistrationInput) {
  if (!filled(r.fullName) || !filled(r.email)) fail("Name and email are required");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email.trim())) fail("Enter a valid email address");
  if (!r.includeConference && !r.workshopIds.length) fail("Book the conference and/or at least one workshop");
  if (!cb.pricelists.length) fail("Set the price list before registering attendees");
  // Attendees stay on the registration (decision 2026-12-16): one registration per email per program.
  if (cb.registrations.some((x) => String(x.amp_email ?? "").trim().toLowerCase() === r.email.trim().toLowerCase())) fail("This person is already registered for this conference");
  const items: { type: "Conference" | "Workshop"; workshopId: string | null; fee: number }[] = [
    ...(r.includeConference ? [{ type: "Conference" as const, workshopId: null, fee: feeFor(cb, r.categoryId, null) }] : []),
    ...r.workshopIds.map((w) => ({ type: "Workshop" as const, workshopId: w, fee: feeFor(cb, r.categoryId, w) })),
  ];
  const due = items.reduce((a, i) => a + i.fee, 0); // combined rule: Add fees (default) — TODO(BIZ) bundle price
  const paid = num(r.amountPaid);
  const status = due === 0 ? "Complimentary" : paid <= 0 ? "Unpaid" : paid >= due ? "Paid" : "Partly paid";
  const reg = await create("registration", {
    amp_name: r.fullName.trim(), ...childFixed(cb.program),
    amp_email: r.email.trim(), amp_phone: r.phone || null,
    ...(r.categoryId ? bind("categoryid", "masterdata", r.categoryId) : {}),
    ...(r.paymentMethodId ? bind("paymentmethodid", "masterdata", r.paymentMethodId) : {}),
    amp_source: C("registrationsource", r.source), amp_crmreference: r.crmReference || null,
    amp_amountdue: due, amp_amountpaid: paid, amp_paymentstatus: C("registrationpaymentstatus", status),
    amp_qrtoken: newToken(), amp_ispresent: false, amp_surveystatus: C("surveystatus", "Not sent"),
  });
  for (const i of items) {
    await create("registrationitem", {
      amp_name: `${r.fullName.trim()} · ${i.type === "Conference" ? "Conference" : cb.workshops.find((w) => w.amp_workshopid === i.workshopId)?.amp_name ?? "Workshop"}`,
      ...bind("registrationid", "registration", reg.amp_registrationid), ...currencyBind(cb.program),
      amp_itemtype: C("itemtype", i.type), ...(i.workshopId ? bind("workshopid", "workshop", i.workshopId) : {}), amp_fee: i.fee,
    });
  }
  return reg;
}

export async function recordPayment(cb: ConfBundle, reg: Rec, amountPaid: number) {
  const due = num(reg.amp_amountdue);
  const status = due === 0 ? "Complimentary" : amountPaid <= 0 ? "Unpaid" : amountPaid >= due ? "Paid" : "Partly paid";
  await update("registration", reg.amp_registrationid, { amp_amountpaid: amountPaid, amp_paymentstatus: C("registrationpaymentstatus", status) });
}

// ---- Attendance scans (rules 11–12) ---------------------------------------------------
export interface ScanInput { token: string; point: "Entry" | "Lunch" | "Workshop"; eventDayId: string; workshopId?: string; deviceId: string; scannedOn: string }
export interface ScanResult { result: string; name?: string; message: string }

export const scanKey = (regId: string, point: string, dayId: string, workshopId?: string) => `${regId}|${point}|${dayId}|${workshopId ?? ""}`;

export async function recordScan(s: Session, program: Rec, x: ScanInput): Promise<ScanResult> {
  const reg = (await list("registration", { filter: `amp_qrtoken eq ${q(x.token.trim())} and _amp_programid_value eq ${program.amp_programid}`, top: 1 }))[0];
  const base: Rec = {
    amp_name: `${x.point} · ${x.scannedOn.slice(0, 16).replace("T", " ")}`, ...bind("programid", "program", program.amp_programid),
    amp_scanpoint: C("scanpoint", x.point), ...bind("eventdayid", "eventday", x.eventDayId),
    ...(x.workshopId ? bind("workshopid", "workshop", x.workshopId) : {}),
    amp_scannedon: x.scannedOn, amp_syncedon: nowIso(), amp_deviceid: x.deviceId, ...bind("scannedbyid", "systemuser", s.userId),
  };
  const reject = async (result: string, message: string, name?: string, regId?: string): Promise<ScanResult> => {
    // Rejected rows get their own unique key so they never collide with the uniqueness key of accepted scans
    await create("attendancescan", { ...base, ...(regId ? bind("registrationid", "registration", regId) : {}), amp_result: C("scanresult", result), amp_uniquekey: `rejected|${newToken()}` });
    return { result, name, message };
  };
  if (!reg) return reject("Rejected – invalid", "This QR code is not valid for this conference");
  const name = reg.amp_name as string;
  if (x.point === "Workshop") {
    if (!x.workshopId) return reject("Rejected – invalid", "Choose the workshop being scanned", name, reg.amp_registrationid);
    if (program.amp_workshopscancontrol) {
      const booked = await list("registrationitem", { filter: `_amp_registrationid_value eq ${reg.amp_registrationid} and _amp_workshopid_value eq ${x.workshopId}`, top: 1 });
      if (!booked.length) return reject("Rejected – not booked", `${name} did not book this workshop`, name, reg.amp_registrationid);
    }
  }
  const key = scanKey(reg.amp_registrationid, x.point, x.eventDayId, x.point === "Workshop" ? x.workshopId : undefined);
  try {
    await create("attendancescan", { ...base, ...bind("registrationid", "registration", reg.amp_registrationid), amp_result: C("scanresult", "Accepted"), amp_uniquekey: key });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/duplicate|already exists|0x80060892|unique/i.test(msg)) return reject("Rejected – already used", `${name} was already scanned at ${x.point} today`, name, reg.amp_registrationid);
    throw e;
  }
  if (x.point === "Entry" && !reg.amp_ispresent) await update("registration", reg.amp_registrationid, { amp_ispresent: true });
  return { result: "Accepted", name, message: `${name} — ${x.point} accepted` };
}

// ---- Survey and certificates (rules 13–14) ------------------------------------------------
export const certificateEligible = (program: Rec, reg: Rec) =>
  lbl("surveystatus", reg.amp_surveystatus) === "Completed" &&
  (lbl("certificaterule", program.amp_certificaterule) === "Survey only" || !!reg.amp_ispresent);

export async function sendSurvey(cb: ConfBundle) {
  const last = lastEventDay(cb);
  if (!last || todayIso() <= last) fail("The survey is sent after the last conference day");
  const targets = cb.registrations.filter((r) => r.amp_ispresent && lbl("surveystatus", r.amp_surveystatus) === "Not sent");
  // TODO(DEV): email through the shared mailbox flow; the app records that the survey was sent
  for (const r of targets) await update("registration", r.amp_registrationid, { amp_surveystatus: C("surveystatus", "Sent") });
  return targets.length;
}

export async function recordSurvey(cb: ConfBundle, reg: Rec, score: number, comments: string, link?: string) {
  if (score < 0 || score > 5) fail("Score must be between 0 and 5");
  const existing = await list("surveyresponse", { filter: `_amp_registrationid_value eq ${reg.amp_registrationid}`, top: 1 });
  const payload = { amp_overallscore: score, amp_comments: comments || null, amp_responselink: link || null, amp_submittedon: nowIso() };
  if (existing[0]) await update("surveyresponse", existing[0].amp_surveyresponseid, payload);
  else await create("surveyresponse", { amp_name: `${reg.amp_name} · survey`, ...bind("registrationid", "registration", reg.amp_registrationid), ...payload });
  const after = { ...reg, amp_surveystatus: C("surveystatus", "Completed") };
  const eligible = certificateEligible(cb.program, after);
  await update("registration", reg.amp_registrationid, {
    amp_surveystatus: C("surveystatus", "Completed"),
    ...(eligible && !reg.amp_certificateissuedon ? { amp_certificateissuedon: nowIso() } : {}),
  });
  return eligible;
}

// ---- Floor plan (rule 8) ------------------------------------------------------------
export interface Booth { id: string; name: string; x: number; y: number; w: number; d: number; power: boolean }
export const parseSockets = (raw: unknown): [number, number][] => {
  try { const v2 = JSON.parse(String(raw ?? "[]")); return Array.isArray(v2) ? v2.filter((p) => Array.isArray(p) && p.length === 2).map((p) => [Number(p[0]), Number(p[1])]) : []; }
  catch { return []; }
};
export function boothProblems(b: Booth, others: Booth[], areaW: number, areaD: number, sockets: [number, number][]) {
  const errors: string[] = [], warnings: string[] = [];
  if (b.x < 0 || b.y < 0 || b.x + b.w > areaW || b.y + b.d > areaD) errors.push(`${b.name}: the booth is outside the exhibition area`);
  for (const o of others) {
    if (o.id === b.id) continue;
    if (b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.d && o.y < b.y + b.d) errors.push(`${b.name} overlaps ${o.name}`);
  }
  if (b.power) {
    const near = sockets.some(([sx, sy]) => {
      const dx = Math.max(b.x - sx, 0, sx - (b.x + b.w)), dy = Math.max(b.y - sy, 0, sy - (b.y + b.d));
      return Math.hypot(dx, dy) <= 1;
    });
    if (!near) warnings.push(`${b.name} needs power but no socket is within 1 m`);
  }
  return { errors, warnings };
}

// ---- Cancel / postpone (rule 21) ------------------------------------------------------
export async function cancelOrPostpone(s: Session, cb: ConfBundle, action: "Cancelled" | "Postponed", reason: string, newDate?: string) {
  if (!filled(reason)) fail("Enter the reason");
  if (action === "Postponed" && !filled(newDate)) fail("Enter the new date for a postponed conference");
  await update("program", cb.program.amp_programid, {
    amp_programstatus: C("programstatus", action), amp_statusnote: reason, ...(action === "Postponed" ? { amp_postponedto: newDate } : {}),
  });
  if (action === "Cancelled") {
    for (const a of cb.assignments.filter((x) => lbl("assignmentstatus", x.amp_assignmentstatus) === "Open"))
      await update("assignment", a.amp_assignmentid, { amp_assignmentstatus: C("assignmentstatus", "Cancelled") });
  }
  const owner = lid(cb.program, "programownerid");
  if (owner) await notifyUser(owner, `Conference ${action.toLowerCase()}`, `${cb.program.amp_name}: ${reason}`, cb.program.amp_programid, "Decision");
}

