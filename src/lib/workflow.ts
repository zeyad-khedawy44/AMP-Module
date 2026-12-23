// Academy lifecycle engine: program creation, stage gates, assignments, notifications.
// Every rule and message here comes from the Academy WMS specification.
import { create, list, update } from "./dv";
import { requestLaunchSupport } from "./integrations/marketingStudio";
import { bind, C, choiceLabel, lid, lname, v, type Rec, type TableName } from "./model";
import type { Session } from "./session";

export class RuleError extends Error {}
const fail = (msg: string): never => { throw new RuleError(msg); };

/** Stage definitions plus the Academy settings read from environment variables (TODO(BIZ) values). */
export interface Ref { stages: Rec[]; settings?: AcademySettings }
export interface AcademySettings { curriculumMinLength: number; masterEditors: string[] }
export const DEFAULT_SETTINGS: AcademySettings = { curriculumMinLength: 0, masterEditors: [] };

export const STAGE_TABLES: { table: TableName; label: string }[] = [
  { table: "curriculum", label: "Curriculum" },
  { table: "instructorsetup", label: "Instructor Setup" },
  { table: "launchplan", label: "Launch Plan" },
  { table: "commercial", label: "Commercial" },
  { table: "finance", label: "Program Finance" },
  { table: "readiness", label: "Readiness" },
  { table: "delivery", label: "Delivery" },
  { table: "assessment", label: "Assessment" },
  { table: "graduateoutcome", label: "Graduate Outcome" },
  { table: "improvementreview", label: "Improvement Review" },
  { table: "closure", label: "Program Closure" },
];

export const LANES = [
  { lane: "Instructors" },
  { lane: "Logistics & Place" }, // retired (R25): delivery mode and location are on the program; old rows are ignored
  { lane: "Attendees" },
  { lane: "Sponsorships" },
] as const;
/** Lanes created for new programs. */
const NEW_LANES = LANES.filter((l) => l.lane !== "Logistics & Place");

// ---- Program kind (R3, R26) ----------------------------------------------
/** Delivery Type = Fully Internal: company staff only, no marketing, studio, media buying or CRM (R4). */
export const isInternal = (p?: Rec) => choiceLabel("route", p?.amp_route) === "Fully Internal";
/** Sponsorship is only for workshops (R26): program type "Workshop". */
export const isWorkshop = (p?: Rec) => /workshop/i.test(lname(p, "programtypeid"));
/** Course-name comparison that ignores case, spaces and punctuation (R6). */
export const normName = (x: unknown) => String(x ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Studio and marketing assets chosen for the program (R5). */
export const requiredAssets = (p?: Rec) => String(p?.amp_requiredassets ?? "").split(";").map((x) => x.trim()).filter(Boolean);

// ---- small utils ---------------------------------------------------------
const today = () => new Date().toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString();
export function addWorkingDays(days: number, from = new Date()) {
  const d = new Date(from);
  let n = 0;
  while (n < days) {
    d.setDate(d.getDate() + 1);
    const wd = d.getDay(); // Sun-Thu working week
    if (wd !== 5 && wd !== 6) n++;
  }
  return d.toISOString().slice(0, 10);
}
const filled = (x: unknown) => x !== null && x !== undefined && String(x).trim() !== "";
const num = (x: unknown) => (x === null || x === undefined || x === "" ? null : Number(x));

export const stageBySeq = (ref: Ref, seq: number) => ref.stages.find((s) => v(s, "sequence") === seq);

// ---- Bundle ---------------------------------------------------------------
export interface Bundle {
  program: Rec;
  stages: Rec[]; // programstage rows sorted by sequence (with seq attached)
  rec: Partial<Record<TableName, Rec>>; // 1:1 stage records
  lanes: Rec[];
  sessions: Rec[];
  incidents: Rec[];
  actions: Rec[];
  programInstructors: Rec[];
  assignments: Rec[];
  documents: Rec[];
  visits: Rec[];
  tasks: Rec[];
  sponsorships: Rec[]; // R26
  registrations: Rec[]; // R23
  costLines: Rec[]; // R28
  validations: Rec[]; // R27
  settings: AcademySettings;
}

export async function loadBundle(programId: string, ref: Ref): Promise<Bundle> {
  const f = `_amp_programid_value eq ${programId}`;
  const [programs, stages, lanes, sessions, incidents, actions, pis, assignments, documents, visits, tasks, sponsorships, registrations, costLines, validations, ...stageRecs] = await Promise.all([
    list("program", { filter: `amp_programid eq ${programId}` }),
    list("programstage", { filter: f }),
    list("operationalactivity", { filter: f }),
    list("deliverysession", { filter: f, orderBy: ["amp_start asc"] }),
    list("incident", { filter: f }),
    list("improvementaction", { filter: f }),
    list("programinstructor", { filter: f }),
    list("assignment", { filter: f, orderBy: ["createdon desc"] }),
    list("document", { filter: f, orderBy: ["createdon desc"] }),
    list("visit", { filter: f, orderBy: ["amp_visitdate desc"] }),
    list("task", { filter: f }),
    list("sponsorship", { filter: f, orderBy: ["createdon asc"] }),
    list("registration", { filter: f, orderBy: ["createdon desc"] }),
    list("budgetline", { filter: f, orderBy: ["createdon asc"] }),
    list("financevalidation", { filter: f }),
    ...STAGE_TABLES.map((s) => list(s.table, { filter: f })),
  ]);
  const rec: Bundle["rec"] = {};
  STAGE_TABLES.forEach((s, i) => (rec[s.table] = stageRecs[i][0]));
  const seqOf = (st: Rec) => v(ref.stages.find((d) => d.amp_stagedefinitionid === lid(st, "stagedefinitionid")), "sequence") ?? 99;
  const sortedStages = stages.map((s) => ({ ...s, seq: seqOf(s) })).sort((a, b) => a.seq - b.seq);
  const laneOrder = LANES.map((l) => C("operationallane", l.lane));
  lanes.sort((a, b) => laneOrder.indexOf(a.amp_lane) - laneOrder.indexOf(b.amp_lane));
  return { program: programs[0], stages: sortedStages, rec, lanes, sessions, incidents, actions, programInstructors: pis, assignments, documents, visits, tasks,
    sponsorships, registrations, costLines, validations, settings: ref.settings ?? DEFAULT_SETTINGS };
}

export const stageStatus = (b: Bundle, seq: number) => choiceLabel("stagestatus", b.stages.find((s) => s.seq === seq)?.amp_stagestatus);
export const stageDone = (b: Bundle, seq: number) => ["Completed", "N/A"].includes(stageStatus(b, seq));
/** Academy stage prerequisites (R20): Curriculum (2) and Instructor (3) open together after the Greenlight and run in parallel;
 *  Launch (4) needs both. Every other stage follows the one before it. */
export const ACADEMY_PREREQ: Record<number, number[]> = { 1: [], 2: [1], 3: [1], 4: [2, 3], 5: [4], 6: [5], 7: [6], 8: [7] };
export const prereqsOf = (seq: number) => ACADEMY_PREREQ[seq] ?? (seq > 1 ? [seq - 1] : []);
export const missingPrereqs = (b: Bundle, seq: number) => prereqsOf(seq).filter((n) => !stageDone(b, n));
export const activeSeq = (b: Bundle) => b.stages.find((s) => choiceLabel("stagestatus", s.amp_stagestatus) === "Active")?.seq ?? (b.stages.every((s) => ["Completed", "N/A"].includes(choiceLabel("stagestatus", s.amp_stagestatus))) ? 9 : 1);

// ---- Assignments & notifications -----------------------------------------
export interface AssignmentSpec { stage: number; action: string; key: string; dueDays?: number; dueDate?: string; activityId?: string; entity?: "Academy" | "Conference" }

/** Open a piece of work on a program stage. Access is governed by Dataverse security roles, so assignments are not tied to a person or role. */
export async function createAssignment(ref: Ref, programId: string, a: AssignmentSpec) {
  const stage = stageBySeq(ref, a.stage);
  if (!stage) return;
  return create("assignment", {
    amp_name: a.action,
    ...bind("programid", "program", programId),
    ...bind("stagedefinitionid", "stagedefinition", stage.amp_stagedefinitionid),
    ...(a.activityId ? bind("activityid", "operationalactivity", a.activityId) : {}),
    amp_duedate: a.dueDate ?? addWorkingDays(a.dueDays ?? 5),
    amp_assignmentstatus: C("assignmentstatus", "Open"),
    amp_sourcetable: a.key,
    amp_entity: C("entity", a.entity ?? "Academy"),
  });
}

export async function closeAssignments(s: Session, programId: string, keyPrefix: string) {
  const open = await list("assignment", { filter: `_amp_programid_value eq ${programId} and amp_assignmentstatus eq ${C("assignmentstatus", "Open")}` });
  await Promise.all(
    open.filter((a) => String(a.amp_sourcetable ?? "").startsWith(keyPrefix)).map((a) =>
      update("assignment", a.amp_assignmentid, {
        amp_assignmentstatus: C("assignmentstatus", "Completed"),
        amp_completedon: nowIso(),
        ...bind("completedbyid", "systemuser", s.userId),
      }),
    ),
  );
}

/** Complete an assignment from My Work. */
export async function completeAssignment(s: Session, a: Rec) {
  await update("assignment", a.amp_assignmentid, {
    amp_assignmentstatus: C("assignmentstatus", "Completed"),
    amp_completedon: nowIso(),
    ...bind("completedbyid", "systemuser", s.userId),
  });
}

export async function notifyUser(userId: string, title: string, message: string, programId?: string, type = "Info") {
  await create("notification", {
    amp_name: title, amp_message: message, amp_type: C("notificationtype", type), amp_isread: false,
    ...bind("recipientid", "systemuser", userId),
    ...(programId ? bind("programid", "program", programId) : {}),
  });
}

// ---- Program creation -----------------------------------------------------
export function validateProgramRequest(p: Rec): string[] {
  const e: string[] = [];
  if (!filled(p.amp_name)) e.push("Program Name is required.");
  if (!filled(p.amp_objective)) e.push("Objective is required.");
  if (!filled(p.amp_demandevidence)) e.push("Demand Evidence is required.");
  if (!filled(p.amp_startdate) || !filled(p.amp_enddate)) e.push("Start and end dates are required.");
  else if (p.amp_enddate < p.amp_startdate) e.push("Program end date cannot be before start date");
  if (!(num(p.amp_expectedattendees)! > 0)) e.push("Expected Attendees must be greater than zero.");
  if (!(num(p.amp_preliminarybudget)! > 0)) e.push("Preliminary Budget must be greater than zero.");
  if (p.amp_country == null) e.push("Country is required.");
  if (p.amp_route == null) e.push("Delivery Type is required.");
  if (choiceLabel("activitytype", p.amp_activitytype) === "Old" && !filled(p._amp_masterprogramid_value ?? p["amp_masterprogramid@odata.bind"])) e.push("Select the existing course for an Old activity.");
  return e;
}

/** Copy of the master program's fixed data into a new run's curriculum (R8). */
const masterToCurriculum = (m?: Rec): Rec => !m ? {} : {
  amp_competences: m.amp_competences ?? null, amp_learningoutcomes: m.amp_learningoutcomes ?? null, amp_structure: m.amp_structure ?? null,
  amp_assessmentblueprint: m.amp_assessmentblueprint ?? null, amp_durationdetails: m.amp_duration ?? null, amp_curriculumreference: m.amp_curriculumreference ?? null,
  amp_competenceslink: m.amp_competenceslink ?? null, amp_outcomeslink: m.amp_outcomeslink ?? null, amp_structurelink: m.amp_structurelink ?? null, amp_blueprintlink: m.amp_blueprintlink ?? null,
  amp_topic: m.amp_name ? String(m.amp_name).slice(0, 300) : null,
};

/** The master program for a new run: the chosen one (Old), or a new one created from the name (New). Prevents a second spelling of the same course (R6, R7). */
async function resolveMaster(data: Rec, masterId?: string): Promise<Rec> {
  const masters = await list("masterprogram", { filter: "statecode eq 0" });
  if (choiceLabel("activitytype", data.amp_activitytype) === "Old") {
    const m = masters.find((x) => x.amp_masterprogramid === masterId);
    if (!m) fail("Select the existing course for an Old activity.");
    return m!;
  }
  const same = masters.find((x) => normName(x.amp_name) === normName(data.amp_name));
  if (same) fail(`"${same.amp_name}" is already in the course list. Choose Activity Type = Old and select it, so the same course is not entered twice.`);
  const pick = (k: string) => (data[`amp_${k}@odata.bind`] ? { [`amp_${k}@odata.bind`]: data[`amp_${k}@odata.bind`] } : {});
  return create("masterprogram", { amp_name: String(data.amp_name).trim(), amp_objectives: data.amp_objective ?? null, ...pick("programtypeid"), ...pick("specialtyid") });
}

export async function createProgram(s: Session, ref: Ref, data: Rec, masterId?: string): Promise<string> {
  if (!data.amp_activitytype) data = { ...data, amp_activitytype: C("activitytype", "New") };
  if (choiceLabel("activitytype", data.amp_activitytype) === "Old" && masterId) data = { ...data, ...bind("masterprogramid", "masterprogram", masterId) };
  const errs = validateProgramRequest(data);
  if (errs.length) fail(errs[0]);
  const master = await resolveMaster(data, masterId);
  const runs = await list("program", { filter: `_amp_masterprogramid_value eq ${master.amp_masterprogramid}`, select: ["amp_programid"] });
  const program = await create("program", {
    ...data,
    amp_name: master.amp_name,
    ...bind("masterprogramid", "masterprogram", master.amp_masterprogramid),
    amp_runnumber: runs.length + 1,
    amp_entity: C("entity", "Academy"),
    amp_programstatus: C("programstatus", "Planned"),
    amp_overallprogress: 0,
    ...bind("programownerid", "systemuser", s.userId),
    ...bind("currentstageid", "stagedefinition", stageBySeq(ref, 1)!.amp_stagedefinitionid),
  });
  const id: string = program.amp_programid;
  const code: string = program.amp_programcode || data.amp_name;

  const stageRows = [...ref.stages].sort((a, b) => v(a, "sequence") - v(b, "sequence"));
  await Promise.all(stageRows.map((st) => create("programstage", {
    amp_name: `${code} · ${v(st, "shortname")}`,
    ...bind("programid", "program", id),
    ...bind("stagedefinitionid", "stagedefinition", st.amp_stagedefinitionid),
    amp_stagestatus: C("stagestatus", v(st, "sequence") === 1 ? "Active" : "Upcoming"),
    amp_progress: 0,
    ...(v(st, "sequence") === 1 ? { amp_activatedon: nowIso() } : {}),
  })));
  await Promise.all(STAGE_TABLES.map((t) => create(t.table, {
    amp_name: `${code} · ${t.label}`,
    ...bind("programid", "program", id),
    amp_recordstatus: C("recordstatus", "Draft"),
    ...(t.table === "graduateoutcome" ? { amp_applicable: true } : {}),
    ...(t.table === "curriculum" ? masterToCurriculum(master) : {}),
  })));
  await Promise.all(NEW_LANES.map((l) => create("operationalactivity", {
    amp_name: `${code} · ${l.lane}`,
    ...bind("programid", "program", id),
    amp_lane: C("operationallane", l.lane),
    amp_activitystatus: C("activitystatus", "Not Started"),
    amp_progress: 0,
  })));
  await createAssignment(ref, id, { stage: 1, action: "Review the program request and decide Greenlight", key: "s1:greenlight", dueDays: 3 });
  return id;
}

// ---- Stage 1: Greenlight --------------------------------------------------
/** Other runs of the same course whose dates overlap, or programs with the same name, for the approver's duplicate check (R11). */
export function possibleDuplicates(p: Rec, all: Rec[]): Rec[] {
  const mid = lid(p, "masterprogramid");
  const overlap = (x: Rec) => !p.amp_startdate || !x.amp_startdate || (x.amp_startdate <= (p.amp_enddate ?? p.amp_startdate) && (x.amp_enddate ?? x.amp_startdate) >= p.amp_startdate);
  return all.filter((x) => x.amp_programid !== p.amp_programid && choiceLabel("programstatus", x.amp_programstatus) !== "Cancelled"
    && ((mid && lid(x, "masterprogramid") === mid) || normName(x.amp_name) === normName(p.amp_name)) && overlap(x));
}

export async function decideGreenlight(s: Session, ref: Ref, b: Bundle, decision: "Approved" | "Returned", reason?: string) {
  if (stageDone(b, 1)) fail("This lifecycle stage is already completed");
  if (decision === "Approved") {
    const errs = validateProgramRequest(b.program);
    if (errs.length) fail(errs[0]);
  }
  await update("program", b.program.amp_programid, {
    amp_greenlightdecision: C("decision", decision),
    amp_greenlighton: nowIso(),
    amp_greenlightcomment: reason || null, // optional on approval (R11), required when returned
    ...bind("greenlightbyid", "systemuser", s.userId),
  });
  await closeAssignments(s, b.program.amp_programid, "s1:greenlight");
  if (decision === "Approved") {
    await autoComplete(s, ref, b.program.amp_programid, 1); // opens Curriculum and Instructor together (R20)
    // R4, R5, R11: the studio / marketing request goes out on approval, never for an internal program.
    if (!isInternal(b.program)) {
      await requestLaunchSupport(b.program, requiredAssets(b.program));
      await update("program", b.program.amp_programid, { amp_launchrequestedon: nowIso() });
    }
  }
  if (decision === "Returned") {
    const owner = lid(b.program, "programownerid");
    if (owner) await notifyUser(owner, "Program request returned", reason || "The Academy Manager returned the request for revision.", b.program.amp_programid, "Decision");
    await createAssignment(ref, b.program.amp_programid, { stage: 1, action: `Revise returned program request${reason ? `: ${reason}` : ""}`, key: "s1:revise" });
  }
}

// ---- Requirement checks per stage ----------------------------------------
export interface Check { label: string; ok: boolean }
const ck = (label: string, ok: boolean): Check => ({ label, ok: !!ok });

export const CURRICULUM_FIELDS = ["outline", "topic", "competences", "durationdetails", "learningoutcomes", "structure", "assessmentblueprint", "draftfile"];
const CURRICULUM_LABELS: Record<string, string> = { outline: "Outline", topic: "Topic", competences: "Competences", durationdetails: "Duration", learningoutcomes: "Learning Outcomes",
  structure: "Program Structure", assessmentblueprint: "Assessment Blueprint", draftfile: "Curriculum Pack Reference" };
/** Summaries marketing reads; each needs the configured minimum length (R14). */
export const CURRICULUM_SUMMARIES = ["competences", "learningoutcomes", "structure", "assessmentblueprint"];
const currVal = (c: Rec, f: string) => (f === "durationdetails" ? v(c, f) ?? v(c, "duration") : v(c, f)); // older records keep the short Duration
export function curriculumMissing(c?: Rec, minLength = 0): string[] {
  if (!c) return ["Curriculum record"];
  const out = CURRICULUM_FIELDS.filter((f) => !filled(currVal(c, f))).map((f) => CURRICULUM_LABELS[f]);
  if (minLength > 0) for (const f of CURRICULUM_SUMMARIES)
    if (filled(v(c, f)) && String(v(c, f)).trim().length < minLength) out.push(`${CURRICULUM_LABELS[f]} summary of at least ${minLength} characters`);
  return out;
}
export const curriculumFieldsDone = (c?: Rec, minLength = 0) => curriculumMissing(c, minLength).length === 0;
export const QA_FIELDS = ["qadetails", "qaoutcomes", "qastructure", "qaassessment"];

// Launch plan fields agreed on 17 Dec 2026 (R21): launch date, capacity, min and max participants, budget (from the cost breakdown),
// marketing brief and studio assets; price (R22). Internal programs need no price, revenue or marketing brief (R4).
export const LAUNCH_REQUIRED = ["launchdate"];
const LAUNCH_REQUIRED_EXTERNAL = ["marketingbrief"];
const LAUNCH_LABELS: Record<string, string> = {
  month: "Launch Month", workshop: "Workshop", specialtyid: "Specialty", level: "Level", targetaudience: "Target Audience", duration: "Duration",
  teachingmethod: "Teaching Method", shootingstatus: "Instructor Shooting Status", supplementchange: "Supplement Change (enter None if there is none)",
  launchdate: "Launch Date", priority: "Priority", research: "Research", marketingbrief: "Marketing Brief", referencelink: "Reference Link",
};

// ---- Pricing and offline registrations (R22, R23) ----------------------------
/** Discount % of a category, from the launch plan (TODO(BIZ): group minimum and discount per program). */
export function discountPercent(b: Bundle, category?: string): number {
  const l = b.rec.launchplan;
  const k = category === "B2B" ? "discountb2b" : category === "B2C" ? "discountb2c" : category === "Internal" ? "discountinternal" : category === "Group" ? "groupdiscount" : "";
  return k ? Number(v(l, k) ?? 0) || 0 : 0;
}
export function registrationAmounts(b: Bundle, category: string | undefined, paid: number) {
  const price = Number(b.rec.launchplan?.amp_price ?? 0) || 0;
  const discount = Math.round(price * discountPercent(b, category)) / 100;
  const remaining = price - discount - paid;
  const status = paid <= 0 ? (price - discount <= 0 ? "Complimentary" : "Unpaid") : remaining <= 0 ? "Paid" : "Partly paid";
  return { price, discount, remaining, status };
}
const digits = (x: unknown) => String(x ?? "").replace(/\D/g, "").replace(/^0+/, "");
/** Registrations of the program with the same email or phone (online CRM or offline). */
export function duplicateRegistrations(b: Bundle, email?: string, phone?: string, exceptId?: string) {
  const e = String(email ?? "").trim().toLowerCase(), p = digits(phone);
  return b.registrations.filter((r) => r.amp_registrationid !== exceptId
    && ((e && String(r.amp_email ?? "").trim().toLowerCase() === e) || (p.length >= 7 && digits(r.amp_phone) === p)));
}
export interface OfflineRegistration { name: string; email: string; phone?: string; category?: string; paid: number; receipt?: string }
export async function saveOfflineRegistration(b: Bundle, x: OfflineRegistration, existing?: Rec) {
  if (!filled(x.name)) fail("Participant name is required");
  if (!filled(x.email)) fail("Email is required so the registration can be matched with online leads");
  if (x.paid < 0) fail("Amount paid cannot be negative");
  const dup = duplicateRegistrations(b, x.email, x.phone, existing?.amp_registrationid);
  if (dup.length) fail(`${dup[0].amp_name} is already registered for this program (${choiceLabel("registrationsource", dup[0].amp_source) || "online"}) with the same email or phone. Update that registration instead of adding a duplicate.`);
  if (x.paid > 0 && !filled(x.receipt)) fail("Attach the payment receipt (link to the file or screenshot)");
  const a = registrationAmounts(b, x.category, x.paid);
  const data: Rec = {
    amp_name: x.name.trim(), amp_email: x.email.trim(), amp_phone: x.phone?.trim() || null, amp_receipt: x.receipt?.trim() || null,
    amp_discountcategory: x.category ? C("discountcategory", x.category) : null,
    amp_coursefee: a.price, amp_discountamount: a.discount, amp_amountdue: a.price - a.discount, amp_amountpaid: x.paid, amp_remaining: a.remaining,
    amp_paymentstatus: C("registrationpaymentstatus", a.status),
  };
  if (existing) await update("registration", existing.amp_registrationid, data);
  else await create("registration", { ...data, amp_source: C("registrationsource", "Offline / Operations"), ...bind("programid", "program", b.program.amp_programid) });
}
const lpNum = (l: Rec, f: string) => Number(v(l, f) ?? 0) || 0;
/** What is still missing before the Academy Manager can record Go (saved values only). */
export function launchPlanMissing(b: Bundle): string[] {
  const l = b.rec.launchplan;
  if (!l) return ["Launch Planning record"];
  const internal = isInternal(b.program);
  const out = [...LAUNCH_REQUIRED, ...(internal ? [] : LAUNCH_REQUIRED_EXTERNAL)].filter((f) => !filled(v(l, f))).map((f) => LAUNCH_LABELS[f] ?? f);
  if (lpNum(l, "capacity") <= 0) out.push("Capacity above 0");
  if (lpNum(l, "minparticipants") <= 0) out.push("Min Participants above 0");
  if (lpNum(l, "maxparticipants") <= 0) out.push("Max Participants above 0");
  if (lpNum(l, "maxparticipants") > 0 && lpNum(l, "minparticipants") > lpNum(l, "maxparticipants")) out.push("Min Participants not more than Max Participants");
  if (lpNum(l, "capacity") > 0 && lpNum(l, "maxparticipants") > lpNum(l, "capacity")) out.push("Max Participants not more than Capacity");
  if (costTotals(b).budget <= 0 && lpNum(l, "budget") <= 0) out.push("Budget breakdown (at least one cost line with a budget)");
  if (!internal) {
    if (lpNum(l, "price") <= 0) out.push("Price above 0");
    if (lpNum(l, "expectedrevenue") <= 0) out.push("Expected Revenue above 0");
  }
  return out;
}
export const launchPlanComplete = (b: Bundle) => launchPlanMissing(b).length === 0;

// ---- Cost breakdown (R28) --------------------------------------------------
export const lineVariance = (l: Rec) => (num(l.amp_actualamount) ?? 0) - (num(l.amp_budgetamount) ?? 0);
export function costTotals(b: Bundle) {
  const budget = b.costLines.reduce((t, l) => t + (num(l.amp_budgetamount) ?? 0), 0);
  const actual = b.costLines.reduce((t, l) => t + (num(l.amp_actualamount) ?? 0), 0);
  return { budget, actual, variance: actual - budget };
}
/** The launch plan budget is the sum of the cost breakdown while the plan is open. */
export async function syncLaunchBudget(b: Bundle) {
  const lp = b.rec.launchplan;
  if (!lp || choiceLabel("godecision", lp.amp_managerdecision) === "Go") return;
  const fresh = await list("budgetline", { filter: `_amp_programid_value eq ${b.program.amp_programid}`, select: ["amp_budgetamount"] });
  await update("launchplan", lp.amp_launchplanid, { amp_budget: fresh.reduce((t, l) => t + (num(l.amp_budgetamount) ?? 0), 0) });
}

export const routeOf = (b: Bundle) => choiceLabel("route", b.program.amp_route) || "B2C";
export function commercialErrors(b: Bundle): string[] {
  const c = b.rec.commercial;
  const e: string[] = [];
  if (!c) return ["Commercial record missing"];
  const route = routeOf(b);
  if (route === "Fully Internal") return e; // no commercial route for internal programs (R4)
  if (route === "B2C" || route === "Mixed") {
    // Leads and registrations now come from the Marketing CRM (R21); the manual counters are no longer used.
    if (choiceLabel("activitystatus", c.amp_b2cstatus) !== "Completed") e.push("B2C route status must be Completed.");
    if (!filled(c.amp_b2cfee)) e.push("B2C fee is required.");
  }
  if (route === "B2B" || route === "Mixed") {
    if (!["Contracted", "Won"].includes(choiceLabel("opportunitystage", c.amp_b2bstage))) e.push("B2B opportunity must reach Contracted or Won.");
    if (!lid(c, "b2baccountid")) e.push("B2B account is required.");
    if (!filled(c.amp_b2bproposal)) e.push("B2B proposal reference is required.");
    if (!filled(c.amp_b2bcontract)) e.push("B2B contract reference is required.");
    if ((num(c.amp_b2bvalue) ?? 0) < 0 || (num(c.amp_b2bparticipants) ?? 0) < 0) e.push("B2B value and participants cannot be negative.");
  }
  return e;
}

// Data each lane needs before it can be completed (same as the Academy prototype, section 4C).
export const LANE_REQUIRED: Record<string, string[]> = {
  Instructors: ["agenda"], // instructor data itself lives in People and stage 3 (R24)
  Attendees: ["attendeelist"],
  Sponsorships: [], // sponsors are a list (R26)
};
const LANE_LABELS: Record<string, string> = { agenda: "Agenda", deliverymode: "Delivery Mode", materials: "Materials", attendeelist: "Attendee List", sponsorid: "Sponsor" };
export const laneName = (l: Rec) => choiceLabel("operationallane", l.amp_lane);
/** Lanes that apply to the program: Logistics moved to the program (R25); Sponsorships only for workshops (R26). */
export const activeLanes = (b: Bundle) => b.lanes.filter((l) => { const n = laneName(l); return n !== "Logistics & Place" && (n !== "Sponsorships" || isWorkshop(b.program)); });
export const lanesAllDone = (b: Bundle) => activeLanes(b).length > 0 && activeLanes(b).every(laneDone);
export const lanesApproved = (b: Bundle) => activeLanes(b).length > 0 && activeLanes(b).every((l) => !!l.amp_supervisorapproved);
export const sponsorTotals = (b: Bundle) => ({
  agreed: b.sponsorships.reduce((t, x) => t + (num(x.amp_amount) ?? 0), 0),
  collected: b.sponsorships.reduce((t, x) => t + (num(x.amp_amountreceived) ?? 0), 0),
});
export function laneMissing(l: Rec, b?: Bundle): string[] {
  const name = laneName(l);
  const out = (LANE_REQUIRED[name] || []).filter((f) => !(f.endsWith("id") ? !!lid(l, f) : filled(v(l, f)))).map((f) => LANE_LABELS[f] ?? f);
  if (name === "Attendees" && !((num(l.amp_expectedcount) ?? 0) > 0)) out.push("Expected Count above 0");
  if (name === "Sponsorships" && b && !b.sponsorships.some((x) => (num(x.amp_amount) ?? 0) > 0)) out.push("At least one sponsor with an agreed amount");
  return out;
}
export const laneDataOk = (l: Rec, b?: Bundle) => laneMissing(l, b).length === 0;
/** Delivery mode and location are on the program (R25). */
export function deliveryMissing(p: Rec): string[] {
  const out: string[] = [];
  if (p.amp_deliverymode == null) out.push("Delivery Mode");
  if (p.amp_offsite && !filled(p.amp_locationdetails)) out.push("Location Details (the course is held outside our venues)");
  return out;
}
/** Saving lane data or logging an interaction moves a lane to In Progress and raises its progress (prototype: 30% / 55%). */
export function laneTouch(l: Rec, minProgress: number): Rec {
  const st = choiceLabel("activitystatus", l.amp_activitystatus);
  return {
    ...(st === "Completed" ? {} : { amp_activitystatus: C("activitystatus", "In Progress") }),
    amp_progress: Math.max(num(l.amp_progress) ?? 0, minProgress),
  };
}
/** Follow-up from an interaction becomes a task on the lane, due on the follow-up date. */
export const followupKey = (l: Rec, visitId: string) => `s4:lane:${laneName(l)}:fu:${visitId}`;
export async function afterLaneInteraction(ref: Ref, b: Bundle, l: Rec, visit: Rec) {
  await update("operationalactivity", l.amp_operationalactivityid, { ...laneTouch(l, 55), amp_interactioncount: laneVisits(b, l).length + 1 });
  if (filled(visit.amp_followupdate)) {
    const target = visit["_amp_personid_value@OData.Community.Display.V1.FormattedValue"] || visit.amp_name || laneName(l);
    await createAssignment(ref, b.program.amp_programid, { stage: 4, action: `Follow up with ${target}`, key: followupKey(l, visit.amp_visitid),
      dueDate: String(visit.amp_followupdate).slice(0, 10), activityId: l.amp_operationalactivityid });
  }
}
export async function closeLaneFollowup(s: Session, b: Bundle, l: Rec, visitId: string) {
  await update("visit", visitId, { amp_followupcompleted: true });
  await closeAssignments(s, b.program.amp_programid, followupKey(l, visitId));
}
export const laneVisits = (b: Bundle, l: Rec) => b.visits.filter((x) => lid(x, "activityid") === l.amp_operationalactivityid);
export const laneOpenFollowups = (b: Bundle, l: Rec) => laneVisits(b, l).filter((x) => filled(x.amp_followupdate) && !x.amp_followupcompleted).length;
export const laneDone = (l: Rec) => choiceLabel("activitystatus", l.amp_activitystatus) === "Completed";

export const READINESS_ITEMS: [string, string][] = [
  ["chkagenda", "Agenda"], ["chkinstructorcontract", "Instructor contract"], ["chkvenue", "Delivery mode set"], ["chkmaterials", "Materials"],
  ["chkattendees", "Attendees communicated"], ["chksponsor", "Sponsor confirmed"], ["chkfinance", "Finance clearance"], ["chkavtest", "AV test"],
];

export function graduateErrors(g?: Rec): string[] {
  if (!g) return ["Graduate outcome record missing"];
  if (g.amp_applicable === false) return [];
  const n = (f: string) => num(v(g, f)) ?? 0;
  const funnel = ["eligible", "consented", "jobready", "placementpool", "shortlisted", "placed"].map(n);
  const e: string[] = [];
  for (let i = 1; i < funnel.length; i++) if (funnel[i] > funnel[i - 1]) { e.push("Graduate outcome counts are inconsistent"); break; }
  if (!filled(g.amp_evidence)) e.push("Add graduate outcome evidence before completion");
  return e;
}

export function assessmentErrors(b: Bundle): string[] {
  const a = b.rec.assessment, d = b.rec.delivery;
  const e: string[] = [];
  if (!a) return ["Assessment record missing"];
  if (!a.amp_assessmentcompleted) e.push("Assessment must be completed.");
  const pass = num(a.amp_passcount) ?? 0, att = num(d?.amp_actualattendees) ?? 0, certs = num(a.amp_certificatesissued) ?? 0, fb = num(a.amp_feedbackscore);
  if (pass > att) e.push("Pass count cannot exceed actual attendance.");
  if (certs > pass) e.push("Certificates issued cannot exceed the approved pass count.");
  if (fb === null || fb < 0 || fb > 5) e.push("Feedback score must be between 0 and 5.");
  if (!filled(a.amp_resultfile)) e.push("Results evidence is required.");
  if (!filled(a.amp_certificatefile)) e.push("Certificate evidence is required.");
  return e;
}

export function deliveryErrors(b: Bundle): string[] {
  const d = b.rec.delivery;
  const e: string[] = [];
  if (!d) return ["Delivery record missing"];
  if (!d.amp_instructorarrived) e.push("Instructor check-in is required.");
  if (!b.sessions.length) e.push("Add at least one delivery session.");
  if (b.sessions.some((s) => choiceLabel("sessionstatus", s.amp_sessionstatus) !== "Completed" && choiceLabel("sessionstatus", s.amp_sessionstatus) !== "Cancelled"))
    e.push("All sessions must be completed.");
  if (!filled(d.amp_evidence)) e.push("Execution evidence is required.");
  if (b.incidents.some((i) => choiceLabel("incidentstatus", i.amp_incidentstatus) !== "Resolved")) e.push("Resolve all open delivery incidents before completion");
  return e;
}

export function stageChecks(b: Bundle, seq: number): Check[] {
  const r = b.rec;
  switch (seq) {
    case 1: return [
      ck("Request complete (course, country, delivery type, objective, demand evidence, dates, attendees, budget)", validateProgramRequest(b.program).length === 0),
      ck("Greenlight approved by the Academy Manager", choiceLabel("decision", b.program.amp_greenlightdecision) === "Approved"),
    ];
    case 2: return [
      ck("Outline, topic, competences, duration, outcomes, structure, blueprint and pack recorded", curriculumFieldsDone(r.curriculum, b.settings.curriculumMinLength)),
      ck("All four academic QA checks passed", !!r.curriculum && QA_FIELDS.every((f) => !!v(r.curriculum, f))),
      ck("Quality approved and curriculum locked", !!r.curriculum?.amp_locked),
    ];
    case 3: {
      const s = r.instructorsetup;
      const sel = selectedInstructors(b);
      return [
        ck("Instructor selected", sel.length > 0),
        ck("R/H, engagement, schedule, level, groups and source recorded",
          !!s && filled(s.amp_rateperhour) && s.amp_projectbased != null && filled(s.amp_workschedule) && filled(s.amp_level) && filled(s.amp_assignedgroups) && filled(s.amp_instructorsource)),
        ck("Selected instructor evaluated", sel.some((p) => filled(p.amp_evaluation))),
        ck("Agreed fee above 0 and approved", ((num(s?.amp_agreedfee) ?? 0) > 0 || sel.some((p) => (num(p.amp_agreedfee) ?? 0) > 0)) && !!s?.amp_feeapproved),
        ck("Contract signed with reference", !!s?.amp_contractsigned && (filled(s?.amp_contractreference) || sel.some((p) => filled(p.amp_contractreference)))),
        ck("Onboarding complete with reference", !!s?.amp_onboardingcomplete && filled(s?.amp_onboardingreference)),
      ];
    }
    case 4: return [
      ck("Launch plan approved (Go)", choiceLabel("godecision", r.launchplan?.amp_managerdecision) === "Go"),
      ck(isInternal(b.program) ? "Commercial not needed (internal program)" : "Commercial routes completed", choiceLabel("recordstatus", r.commercial?.amp_recordstatus) === "Completed"),
      ck("Operational activities completed", lanesAllDone(b)),
      ck("Operational activities approved by the Operations Supervisor", lanesApproved(b)),
      ck("Function numbers validated and finance confirmed", choiceLabel("recordstatus", r.finance?.amp_recordstatus) === "Completed"),
    ];
    case 5: return [
      ck("Readiness decision Go / Conditional Go", ["Go", "Conditional Go"].includes(choiceLabel("readinessdecision", r.readiness?.amp_decision))),
      ck("Delivery completed, incidents resolved", choiceLabel("recordstatus", r.delivery?.amp_recordstatus) === "Completed"),
      ck("Assessment and certification evidence valid", choiceLabel("recordstatus", r.assessment?.amp_recordstatus) === "Completed"),
    ];
    case 6: return [
      ck("Outcome counts consistent and evidence added — or stage marked N/A", graduateErrors(r.graduateoutcome).length === 0),
    ];
    case 7: return [
      ck("Performance report attached", filled(r.improvementreview?.amp_reportfile)),
      ck("Course review completed", !!r.improvementreview?.amp_reviewcompleted),
      ck("All improvement actions done", b.actions.every((a) => choiceLabel("actionstatus", a.amp_actionstatus) === "Done")),
    ];
    case 8: return [
      ck("Stages 1–7 closed", [1, 2, 3, 4, 5, 6, 7].every((n) => stageDone(b, n))),
      ck("Operational closure approved", !!r.closure?.amp_operationalclosed),
      ck("Financial closure approved", !!r.closure?.amp_financialclosed),
      ck("Lessons learned recorded", filled(r.closure?.amp_lessons)),
      ck("All other assignments closed", b.assignments.filter((a) => choiceLabel("assignmentstatus", a.amp_assignmentstatus) === "Open" && !String(a.amp_sourcetable).startsWith("s8:")).length === 0),
    ];
    default: return [];
  }
}

export const stageProgress = (b: Bundle, seq: number) => {
  if (stageDone(b, seq)) return 100;
  const c = stageChecks(b, seq);
  return c.length ? Math.round((c.filter((x) => x.ok).length / c.length) * 100) : 0;
};

const STAGE_MESSAGES: Record<number, string> = {
  1: "Complete the request and obtain Greenlight approval first",
  2: "Complete all curriculum fields, the four academic QA checks and the quality approval first",
  3: "Complete instructor selection, R/H, engagement details, level, assigned groups, source, approved fee, contract and onboarding first",
  4: "Complete the approved launch plan, commercial routes, approved operational activities and finance validation first",
  5: "Record the readiness decision, complete delivery and assessment first",
  6: "Graduate outcome counts are inconsistent or evidence is missing",
  7: "Complete the performance report, course review, and every improvement action first",
  8: "Approve both closure controls and record lessons learned",
};

// Assignments that open when a stage becomes Active
const STAGE_ASSIGNMENTS: Record<number, AssignmentSpec[]> = {
  2: [
    { stage: 2, action: "Build the curriculum outline, topics, competences, outcomes, structure and pack", key: "s2:build" },
    { stage: 2, action: "Review curriculum QA and lock release", key: "s2:qa", dueDays: 7 },
  ],
  3: [
    { stage: 3, action: "Select the instructor and record engagement details", key: "s3:setup" },
    { stage: 3, action: "Review and sign the instructor contract", key: "s3:contract", dueDays: 7 },
  ],
  4: [
    { stage: 4, action: "Prepare the launch plan and submit it to the Academy Manager", key: "s4:launch" },
    { stage: 4, action: "Prepare the marketing brief", key: "s4:launch:mkt" },
    { stage: 4, action: "Handle the studio request and instructor shooting", key: "s4:launch:studio" },
  ],
  5: [{ stage: 5, action: "Prepare the readiness checklist", key: "s5:readiness" }],
  6: [{ stage: 6, action: "Record graduate outcomes and evidence (or mark N/A)", key: "s6:outcomes" }],
  7: [{ stage: 7, action: "Prepare the performance report and complete the course review", key: "s7:review" }],
  8: [{ stage: 8, action: "Approve operational and financial closure and record lessons learned", key: "s8:closure" }],
};

const STATUS_AFTER: Record<number, string> = { 1: "Preparing", 4: "Ready", 5: "Delivered", 8: "Completed" };

const stageWord = (b: Bundle, n: number) => { const row = b.stages.find((x) => x.seq === n); return `stage ${n}${row ? ` (${lname(row, "stagedefinitionid")})` : ""}`; };
export async function completeStage(s: Session, ref: Ref, b: Bundle, seq: number) {
  if (stageDone(b, seq)) fail("This lifecycle stage is already completed");
  const missing = missingPrereqs(b, seq);
  if (missing.length) fail(`Complete ${missing.map((n) => stageWord(b, n)).join(" and ")} first`);
  const checks = stageChecks(b, seq);
  if (checks.some((c) => !c.ok)) fail(STAGE_MESSAGES[seq]);
  const id = b.program.amp_programid;
  await closeAssignments(s, id, `s${seq}:`);
  // As in the prototype, completing a stage closes every task still open on it.
  const open = (await list("assignment", { filter: `_amp_programid_value eq ${id} and amp_assignmentstatus eq ${C("assignmentstatus", "Open")}` }))
    .filter((a) => v(ref.stages.find((d) => d.amp_stagedefinitionid === lid(a, "stagedefinitionid")), "sequence") === seq);
  await Promise.all(open.map((a) => update("assignment", a.amp_assignmentid, { amp_assignmentstatus: C("assignmentstatus", "Completed"), amp_completedon: nowIso() })));

  const row = b.stages.find((x) => x.seq === seq)!;
  const na = seq === 6 && b.rec.graduateoutcome?.amp_applicable === false;
  await update("programstage", row.amp_programstageid, {
    amp_stagestatus: C("stagestatus", na ? "N/A" : "Completed"), amp_progress: 100, amp_completedon: nowIso(),
    ...bind("completedbyid", "systemuser", s.userId),
  });
  // Open every stage whose prerequisites are now all closed (stages 2 and 3 open together, R20).
  const doneNow = new Set([...b.stages.filter((x) => stageDone(b, x.seq)).map((x) => x.seq), seq]);
  const opening = b.stages.filter((x) => choiceLabel("stagestatus", x.amp_stagestatus) === "Upcoming" && x.seq !== seq && prereqsOf(x.seq).every((n) => doneNow.has(n)));
  await Promise.all(opening.map((x) => update("programstage", x.amp_programstageid, { amp_stagestatus: C("stagestatus", "Active"), amp_activatedon: nowIso() })));
  const stillActive = b.stages.filter((x) => x.seq !== seq && (choiceLabel("stagestatus", x.amp_stagestatus) === "Active" || opening.includes(x)));
  const current = stillActive.sort((a, z) => a.seq - z.seq)[0];
  await update("program", id, {
    amp_overallprogress: Math.round((doneNow.size / 8) * 100),
    ...(STATUS_AFTER[seq] ? { amp_programstatus: C("programstatus", STATUS_AFTER[seq]) } : {}),
    ...(current ? bind("currentstageid", "stagedefinition", lid(current, "stagedefinitionid")!) : {}),
  });
  // mark the 1:1 record of the stage completed where relevant
  const recFor: Record<number, TableName[]> = { 2: ["curriculum"], 3: ["instructorsetup"], 4: ["launchplan"], 6: ["graduateoutcome"], 7: ["improvementreview"], 8: ["closure"] };
  await Promise.all((recFor[seq] || []).map((t) => b.rec[t] && update(t, b.rec[t]![`amp_${t}id`], { amp_recordstatus: C("recordstatus", "Completed") })));
  for (const x of opening) for (const a of STAGE_ASSIGNMENTS[x.seq] || []) await createAssignment(ref, id, a);
}

/** Programs started before stages 2 and 3 ran in parallel: open an Upcoming stage whose prerequisites are already closed. */
export async function openStage(ref: Ref, b: Bundle, seq: number) {
  const row = b.stages.find((x) => x.seq === seq);
  if (!row || stageStatus(b, seq) !== "Upcoming") fail("This stage is not waiting to open");
  const missing = missingPrereqs(b, seq);
  if (missing.length) fail(`Complete ${missing.map((n) => stageWord(b, n)).join(" and ")} first`);
  await update("programstage", row!.amp_programstageid, { amp_stagestatus: C("stagestatus", "Active"), amp_activatedon: nowIso() });
  for (const a of STAGE_ASSIGNMENTS[seq] || []) await createAssignment(ref, b.program.amp_programid, a);
}

// ---- Stage 2: curriculum QA & lock ---------------------------------------
export function assertCanQA(s: Session, b: Bundle) {
  if (choiceLabel("decision", b.program.amp_greenlightdecision) !== "Approved") fail("Greenlight must be approved before curriculum QA");
  const miss = curriculumMissing(b.rec.curriculum, b.settings.curriculumMinLength);
  if (miss.length) fail(`Complete every curriculum field before QA. Still needed: ${miss.join(", ")}`);
}
/** The stage's last action completes it when every requirement is met (prototype behaviour). */
export async function autoComplete(s: Session, ref: Ref, programId: string, seq: number) {
  const fresh = await loadBundle(programId, ref);
  if (stageStatus(fresh, seq) === "Active" && stageChecks(fresh, seq).every((c) => c.ok)) await completeStage(s, ref, fresh, seq);
}

export async function lockCurriculum(s: Session, ref: Ref, b: Bundle) {
  assertCanQA(s, b);
  const c = b.rec.curriculum!;
  if (!QA_FIELDS.every((f) => !!v(c, f))) fail("Complete all four academic QA checks");
  // R15: record the quality approver and time; the curriculum is read-only from now on.
  await update("curriculum", c.amp_curriculumid, { amp_qapassed: true, amp_locked: true, amp_releasedon: nowIso(), amp_qaapprovedon: nowIso(),
    ...bind("qaapprovedbyid", "systemuser", s.userId), amp_recordstatus: C("recordstatus", "Ready for Manager") });
  await closeAssignments(s, b.program.amp_programid, "s2:");
  await autoComplete(s, ref, b.program.amp_programid, 2);
}

// ---- Stage 4: launch, commercial, lanes, finance -------------------------
export async function submitLaunchPlan(s: Session, ref: Ref, b: Bundle) {
  if (!launchPlanComplete(b)) fail(`Complete the Launch Planning record before Go. Still needed: ${launchPlanMissing(b).join(", ")}`);
  await update("launchplan", b.rec.launchplan!.amp_launchplanid, { amp_recordstatus: C("recordstatus", "Ready for Manager") });
  await closeAssignments(s, b.program.amp_programid, "s4:launch");
  await createAssignment(ref, b.program.amp_programid, { stage: 4, action: "Decide Launch Planning Go / No-Go", key: "s4:go", dueDays: 3 });
}

export async function decideLaunch(s: Session, ref: Ref, b: Bundle, decision: "Go" | "No-Go", reason: string) {
  if (decision === "Go" && !launchPlanComplete(b)) fail(`Complete the Launch Planning record before Go. Still needed: ${launchPlanMissing(b).join(", ")}`);
  if (decision === "No-Go" && !filled(reason)) fail("Enter the No-Go reason before recording the decision");
  const lp = b.rec.launchplan!;
  await update("launchplan", lp.amp_launchplanid, {
    amp_managerdecision: C("godecision", decision), amp_decisionreason: reason || null, amp_decidedon: nowIso(),
    amp_recordstatus: C("recordstatus", decision === "Go" ? "Completed" : "Returned"),
    ...bind("decidedbyid", "systemuser", s.userId),
  });
  await closeAssignments(s, b.program.amp_programid, "s4:go");
  const id = b.program.amp_programid;
  if (decision === "Go" && isInternal(b.program)) {
    // Internal programs skip marketing, studio and the commercial routes (R4): go straight to operations.
    await update("commercial", b.rec.commercial!.amp_commercialid, { amp_recordstatus: C("recordstatus", "Completed") });
    await openLanes(ref, b);
  } else if (decision === "Go") {
    const route = routeOf(b);
    // M&R integration: one marketing course per run, requested after Go (closed when the course is requested).
    if (choiceLabel("coursestatus", b.program.amp_coursestatus) !== "Created")
      await createAssignment(ref, id, { stage: 4, action: "Request the marketing and recruitment course", key: "s4:course", dueDays: 2 });
    if (route !== "B2B") await createAssignment(ref, id, { stage: 4, action: "Run the B2C commercial route (leads, registrations, payments)", key: "s4:commercial:b2c" });
    if (route !== "B2C") await createAssignment(ref, id, { stage: 4, action: "Close the B2B opportunity (proposal, contract, value)", key: "s4:commercial:b2b" });
  } else {
    await createAssignment(ref, id, { stage: 4, action: `Corrective work after No-Go: ${reason}`, key: "s4:launch:corrective" });
  }
}

export function assertCommercialOpen(b: Bundle) {
  if (choiceLabel("godecision", b.rec.launchplan?.amp_managerdecision) !== "Go") fail("Academy Manager Go is required before Commercial can begin.");
}

export async function completeCommercial(s: Session, ref: Ref, b: Bundle) {
  assertCommercialOpen(b);
  const errs = commercialErrors(b);
  if (errs.length) fail(errs[0]);
  await update("commercial", b.rec.commercial!.amp_commercialid, { amp_recordstatus: C("recordstatus", "Completed") });
  await closeAssignments(s, b.program.amp_programid, "s4:commercial");
  await openLanes(ref, b);
}

async function openLanes(ref: Ref, b: Bundle) {
  for (const l of activeLanes(b)) {
    await update("operationalactivity", l.amp_operationalactivityid, { amp_activitystatus: C("activitystatus", "In Progress") });
    await createAssignment(ref, b.program.amp_programid, { stage: 4, action: `Complete the ${laneName(l)} operational activity`, key: `s4:lane:${laneName(l)}`, activityId: l.amp_operationalactivityid });
  }
}

export function assertLaneOpen(b: Bundle) {
  if (choiceLabel("recordstatus", b.rec.commercial?.amp_recordstatus) !== "Completed") fail("Commercial must be completed before Operational Activities begin.");
}

export async function completeLane(s: Session, b: Bundle, l: Rec) {
  assertLaneOpen(b);
  if (!laneDataOk(l, b) || laneVisits(b, l).length === 0 || laneOpenFollowups(b, l) > 0)
    fail(`Complete the required activity data, record an interaction, and close follow-ups first${laneMissing(l, b).length ? ` (missing: ${laneMissing(l, b).join(", ")})` : ""}`);
  await update("operationalactivity", l.amp_operationalactivityid, { amp_activitystatus: C("activitystatus", "Completed"), amp_progress: 100 });
  await closeAssignments(s, b.program.amp_programid, `s4:lane:${laneName(l)}`);
}

export async function approveLanes(s: Session, ref: Ref, b: Bundle) {
  const lanes = activeLanes(b);
  const dm = deliveryMissing(b.program);
  if (!lanesAllDone(b) || dm.length) {
    await Promise.all(lanes.map((l) => update("operationalactivity", l.amp_operationalactivityid, { amp_reviewstatus: C("opsreview", "Returned") })));
    fail(dm.length ? `Review returned: set the delivery and location first (${dm.join(", ")})` : "Review returned: every operational activity must be completed before supervisor approval");
  }
  await Promise.all(lanes.map((l) => update("operationalactivity", l.amp_operationalactivityid, { amp_supervisorapproved: true, amp_reviewstatus: C("opsreview", "Approved") })));
  await ensureValidations(b);
  await createAssignment(ref, b.program.amp_programid, { stage: 4, action: "Validate each function's numbers (marketing, CRM, B2B, operations, instructor)", key: "s4:finance:validate" });
  await createAssignment(ref, b.program.amp_programid, { stage: 4, action: "Confirm actual collections and costs and close the P&L", key: "s4:finance:pmb" });
}

export function assertFinanceOpen(b: Bundle) {
  if (!lanesApproved(b)) fail("Operational activities must be approved by the supervisor before Finance begins.");
}

// ---- Finance validation per function (R27) -------------------------------------
export const FUNCTIONS = ["Digital marketing", "CRM", "B2B sales", "Operations", "Instructor"] as const;
export type FinanceFunction = (typeof FUNCTIONS)[number];
/** Functions that do not apply to the program start as Not applicable. */
export function functionApplies(b: Bundle, fn: FinanceFunction) {
  const route = routeOf(b);
  if (fn === "Digital marketing" || fn === "CRM") return route !== "Fully Internal" && route !== "B2B";
  if (fn === "B2B sales") return route === "B2B" || route === "Mixed";
  return true;
}
export const fnName = (r: Rec) => choiceLabel("financefunction", r.amp_function) as FinanceFunction;
export async function ensureValidations(b: Bundle) {
  const have = new Set((await list("financevalidation", { filter: `_amp_programid_value eq ${b.program.amp_programid}` })).map(fnName));
  for (const fn of FUNCTIONS) if (!have.has(fn)) await create("financevalidation", {
    amp_name: `${b.program.amp_programcode ?? ""} · ${fn}`, amp_function: C("financefunction", fn),
    amp_validationstatus: C("validationstatus", functionApplies(b, fn) ? "Pending" : "Not applicable"),
    ...bind("programid", "program", b.program.amp_programid),
  });
}
export const selectedInstructors = (b: Bundle) => b.programInstructors.filter((p) => choiceLabel("selectionstatus", p.amp_selectionstatus) === "Selected");
/** Numbers the app already holds for each function. Digital marketing and CRM come from the program's marketing columns,
 *  which the Marketing CRM flow keeps up to date (TODO(DEV): live CRM feed). */
export function functionFeed(b: Bundle, fn: FinanceFunction): Rec | null {
  const p = b.program, c = b.rec.commercial;
  const sum = (rows: Rec[], k: string) => rows.reduce((t, r) => t + (num(r[k]) ?? 0), 0);
  const offline = b.registrations.filter((r) => choiceLabel("registrationsource", r.amp_source) !== "Marketing CRM");
  const online = b.registrations.filter((r) => choiceLabel("registrationsource", r.amp_source) === "Marketing CRM");
  switch (fn) {
    case "Digital marketing": return { amp_spend: num(p.amp_marketingspend), amp_leads: num(p.amp_leadsactual), amp_bookings: num(p.amp_registrationsactual), amp_cost: num(p.amp_marketingspend) };
    case "CRM": return { amp_leads: num(p.amp_leadsactual), amp_registrations: online.length || num(p.amp_registrationsactual), amp_revenue: sum(online, "amp_amountpaid") };
    case "B2B sales": return { amp_bookings: num(c?.amp_b2bparticipants), amp_revenue: num(c?.amp_b2bvalue) };
    case "Operations": return { amp_registrations: offline.length, amp_bookings: offline.length, amp_revenue: sum(offline, "amp_amountpaid") };
    case "Instructor": {
      const fees = selectedInstructors(b).reduce((t, x) => t + (num(x.amp_agreedfee) ?? 0), 0) || (num(b.rec.instructorsetup?.amp_agreedfee) ?? 0);
      return { amp_cost: fees };
    }
  }
  return null;
}
/** Refresh every row that Finance has not validated yet with the numbers from the app. */
export async function refreshValidations(b: Bundle) {
  await ensureValidations(b);
  const rows = await list("financevalidation", { filter: `_amp_programid_value eq ${b.program.amp_programid}` });
  for (const r of rows) {
    if (choiceLabel("validationstatus", r.amp_validationstatus) === "Validated") continue;
    const feed = functionFeed(b, fnName(r));
    if (!feed) continue;
    const changes = Object.fromEntries(Object.entries(feed).filter(([, x]) => x != null));
    if (Object.keys(changes).length) await update("financevalidation", r.amp_financevalidationid, changes);
  }
}
export async function validateFunction(s: Session, r: Rec, status: "Validated" | "Wrong" | "Not applicable" | "Pending", comment: string) {
  if (status === "Wrong" && !filled(comment)) fail("Say what is wrong in the comment so the function can correct it");
  await update("financevalidation", r.amp_financevalidationid, {
    amp_validationstatus: C("validationstatus", status), amp_comment: comment || r.amp_comment || null,
    amp_validatedon: nowIso(), ...bind("validatedbyid", "systemuser", s.userId),
  });
}
export const validationRows = (b: Bundle) => FUNCTIONS.map((fn) => b.validations.find((r) => fnName(r) === fn)).filter(Boolean) as Rec[];
export const validationsDone = (b: Bundle) => validationRows(b).length >= FUNCTIONS.length
  && validationRows(b).every((r) => ["Validated", "Not applicable"].includes(choiceLabel("validationstatus", r.amp_validationstatus)));
/** Program dashboard per function: revenue, volume, cost, profit. */
export function functionDashboard(b: Bundle) {
  const rows = validationRows(b).filter((r) => choiceLabel("validationstatus", r.amp_validationstatus) !== "Not applicable").map((r) => {
    const revenue = num(r.amp_revenue) ?? 0, cost = num(r.amp_cost) ?? 0;
    return { fn: fnName(r), status: choiceLabel("validationstatus", r.amp_validationstatus), revenue, volume: num(r.amp_bookings) ?? num(r.amp_registrations) ?? 0, cost, profit: revenue - cost };
  });
  const sponsorship = isWorkshop(b.program) ? sponsorTotals(b).collected : 0;
  const revenue = rows.reduce((t, r) => t + r.revenue, 0) + sponsorship;
  const cost = b.costLines.length ? costTotals(b).actual : rows.reduce((t, r) => t + r.cost, 0);
  return { rows, sponsorship, revenue, cost, profit: revenue - cost };
}

export const financeNet = (f?: Rec) => (num(f?.amp_actualrevenue) ?? 0) + (num(f?.amp_sponsorshipamount) ?? 0) - (num(f?.amp_actualcost) ?? 0);
/** Closing Finance also completes stage 4 and opens stage 5, as in the prototype. */
export async function closeFinance(s: Session, ref: Ref, b: Bundle) {
  assertFinanceOpen(b);
  const f = b.rec.finance!;
  if (!validationsDone(b)) fail("Finance must validate every function's numbers (or mark it Not applicable) first");
  const instructorPaid = f.amp_instructorpaid || choiceLabel("instructorpaymentstatus", f.amp_instructorpaymentstatus) === "Paid";
  if (!(instructorPaid && f.amp_vendorpaid && filled(f.amp_paymentproof) && f.amp_pnlclosed))
    fail("Complete Treasury settlements/evidence and close the PMB P&L first");
  if (!f.amp_financeconfirmed) fail("Tick Finance Confirmation to confirm the actual collections and costs");
  const done = { amp_recordstatus: C("recordstatus", "Completed"), ...bind("confirmedbyid", "systemuser", s.userId), amp_confirmedon: nowIso() };
  await update("finance", f.amp_financeid, done);
  await closeAssignments(s, b.program.amp_programid, "s4:finance");
  await completeStage(s, ref, { ...b, rec: { ...b.rec, finance: { ...f, ...done } } }, 4);
}

// ---- Stage 5: readiness, delivery, assessment ----------------------------
export function readinessFromEvidence(b: Bundle): Rec {
  const lane = (n: string) => b.lanes.find((l) => laneName(l) === n);
  const docs = (t: string) => b.documents.some((d) => choiceLabel("documenttype", d.amp_documenttype) === t);
  return {
    amp_chkagenda: filled(lane("Instructors")?.amp_agenda) || docs("Agenda"),
    amp_chkinstructorcontract: !!b.rec.instructorsetup?.amp_contractsigned,
    amp_chkvenue: b.program.amp_deliverymode != null,
    amp_chkattendees: !!lane("Attendees") && laneDone(lane("Attendees")!),
    amp_chksponsor: !isWorkshop(b.program) || (!!lane("Sponsorships") && laneDone(lane("Sponsorships")!)), // sponsorship applies to workshops only
    amp_chkfinance: choiceLabel("recordstatus", b.rec.finance?.amp_recordstatus) === "Completed",
  };
}

export async function decideReadiness(s: Session, ref: Ref, b: Bundle, decision: "Go" | "Conditional Go" | "No-Go", conditions: string) {
  if (!stageDone(b, 4)) fail("Complete the preceding lifecycle stage first");
  const r = b.rec.readiness!;
  if (decision !== "No-Go" && !READINESS_ITEMS.every(([f]) => !!r[`amp_${f}`])) fail("Complete every readiness checklist item before authorizing delivery");
  if (decision === "Conditional Go" && !filled(conditions)) fail("Enter the conditions for a Conditional Go");
  await update("readiness", r.amp_readinessid, {
    amp_decision: C("readinessdecision", decision), amp_conditions: conditions || null,
    amp_recordstatus: C("recordstatus", decision === "No-Go" ? "Returned" : "Completed"),
    ...bind("decidedbyid", "systemuser", s.userId),
  });
  await closeAssignments(s, b.program.amp_programid, "s5:readiness");
  const id = b.program.amp_programid;
  if (decision === "No-Go") {
    await update("program", id, { amp_programstatus: C("programstatus", "On Hold") });
  } else {
    await update("program", id, { amp_programstatus: C("programstatus", "Ready") });
    await createAssignment(ref, id, { stage: 5, action: "Deliver the sessions: check-in, attendance, evidence and incidents", key: "s5:delivery" });
    await createAssignment(ref, id, { stage: 5, action: "Complete assessment and certification", key: "s5:assessment" });
  }
}

export function assertDeliveryOpen(b: Bundle) {
  if (!["Go", "Conditional Go"].includes(choiceLabel("readinessdecision", b.rec.readiness?.amp_decision)))
    fail("Delivery is locked until the Academy Manager records Go or Conditional Go");
}

export async function completeDelivery(s: Session, b: Bundle) {
  assertDeliveryOpen(b);
  const e = deliveryErrors(b);
  if (e.length) fail(e[0]);
  await update("delivery", b.rec.delivery!.amp_deliveryid, { amp_recordstatus: C("recordstatus", "Completed"), amp_openincidents: 0 });
  await closeAssignments(s, b.program.amp_programid, "s5:delivery");
}

export async function completeAssessment(s: Session, ref: Ref, b: Bundle) {
  assertDeliveryOpen(b);
  const e = assessmentErrors(b);
  if (e.length) fail(e[0]);
  await update("assessment", b.rec.assessment!.amp_assessmentid, { amp_recordstatus: C("recordstatus", "Completed") });
  await closeAssignments(s, b.program.amp_programid, "s5:assessment");
  await autoComplete(s, ref, b.program.amp_programid, 5);
}

// ---- Incidents & improvement actions ---------------------------------------
export async function addIncident(s: Session, ref: Ref, b: Bundle, data: Rec) {
  if (!filled(data.amp_name)) fail("Description is required");
  const inc = await create("incident", { ...data, ...bind("programid", "program", b.program.amp_programid), amp_incidentstatus: C("incidentstatus", "Open") });
  await createAssignment(ref, b.program.amp_programid, { stage: 5, action: `Resolve delivery incident: ${data.amp_name}`, key: `inc:${inc.amp_incidentid}` });
}

export async function resolveIncident(s: Session, b: Bundle, inc: Rec, resolution: string) {
  await update("incident", inc.amp_incidentid, { amp_incidentstatus: C("incidentstatus", "Resolved"), amp_resolution: resolution });
  await closeAssignments(s, b.program.amp_programid, `inc:${inc.amp_incidentid}`);
}

export async function addImprovementAction(s: Session, ref: Ref, b: Bundle, name: string, due: string) {
  if (!filled(name) || !filled(due)) fail("Improvement Action and Due Date are required");
  const a = await create("improvementaction", {
    amp_name: name, amp_duedate: due, amp_actionstatus: C("actionstatus", "Open"),
    ...bind("programid", "program", b.program.amp_programid),
  });
  await createAssignment(ref, b.program.amp_programid, { stage: 7, action: `Improvement action: ${name}`, key: `act:${a.amp_improvementactionid}` });
}

export async function completeImprovementAction(s: Session, ref: Ref, b: Bundle, a: Rec) {
  await update("improvementaction", a.amp_improvementactionid, { amp_actionstatus: C("actionstatus", "Done") });
  await closeAssignments(s, b.program.amp_programid, `act:${a.amp_improvementactionid}`);
  await autoComplete(s, ref, b.program.amp_programid, 7);
}

// ---- Master programs and "Run similar" (R8–R10) -------------------------------
/** Who may edit master program data (setting amp_MasterProgramEditors; empty = anyone Dataverse lets write). */
export const canEditMasters = (s: Session, settings: AcademySettings) =>
  settings.masterEditors.length === 0 || settings.masterEditors.includes(String(s.upn ?? "").toLowerCase());

const LOOKUP_TARGET: Record<string, TableName> = { locationid: "venue", curriculumownerid: "masterdata", personid: "person" };
const USER_LOOKUPS = new Set(["curriculumownerid", "internalinstructorid"]);
function copyFields(src: Rec | undefined, fields: string[]): Rec {
  const out: Rec = {};
  if (!src) return out;
  for (const f of fields) {
    if (f.endsWith("id")) {
      const id = lid(src, f);
      if (id) Object.assign(out, bind(f, USER_LOOKUPS.has(f) ? "systemuser" : (LOOKUP_TARGET[f] ?? "masterdata"), id));
    } else if (src[`amp_${f}`] != null) out[`amp_${f}`] = src[`amp_${f}`];
  }
  return out;
}
const COPY_PROGRAM = ["programtypeid", "route", "specialtyid", "regionid", "country", "city", "expectedattendees", "preliminarybudget", "priority", "objective",
  "demandevidence", "targetsegment", "marketresearchlink", "includesinternal", "requiredassets", "deliverymode", "offsite", "locationid", "locationdetails",
  "hasaccreditation", "accreditationfees"];
const COPY_CURRICULUM = ["curriculumownerid", "outline", "topic", "competences", "duration", "durationdetails", "learningoutcomes", "structure", "assessmentblueprint",
  "draftfile", "version", "curriculumreference", "competenceslink", "outcomeslink", "structurelink", "blueprintlink"];
const COPY_SETUP = ["rateperhour", "projectbased", "workschedule", "level", "assignedgroups", "instructorsource", "agreedfee"];
const COPY_LAUNCH = ["workshop", "specialtyid", "level", "targetaudience", "duration", "teachingmethod", "handson", "shootingstatus", "supplementchange", "price",
  "priority", "research", "referencelink", "minparticipants", "maxparticipants", "capacity", "budget", "expectedrevenue", "marginstatus", "marketingbrief",
  "discountb2b", "discountb2c", "discountinternal", "groupminimum", "groupdiscount", "comment"];

/** New run copying the process and data of an earlier run (R10). Approvals and quality steps start pending, nothing counts as done,
 *  and instructor activities (calls, meetings) are not copied, so nobody is credited for work done on the earlier run. */
export async function runSimilar(s: Session, ref: Ref, src: Bundle, dates: { start: string; end: string }): Promise<string> {
  if (!filled(dates.start) || !filled(dates.end)) fail("Enter the new run's start and end dates");
  if (dates.end < dates.start) fail("Program end date cannot be before start date");
  let masterId = lid(src.program, "masterprogramid");
  if (!masterId) {
    // Program created before master programs existed: register its course once, from its own data.
    const masters = await list("masterprogram", { filter: "statecode eq 0" });
    const same = masters.find((x) => normName(x.amp_name) === normName(src.program.amp_name));
    const c = src.rec.curriculum;
    masterId = same?.amp_masterprogramid ?? (await create("masterprogram", {
      amp_name: String(src.program.amp_name).trim(), amp_objectives: src.program.amp_objective ?? null,
      amp_competences: c?.amp_competences ?? null, amp_learningoutcomes: c?.amp_learningoutcomes ?? null, amp_structure: c?.amp_structure ?? null,
      amp_assessmentblueprint: c?.amp_assessmentblueprint ?? null, amp_duration: c?.amp_durationdetails ?? c?.amp_duration ?? null,
      ...copyFields(src.program, ["programtypeid", "specialtyid"]),
    })).amp_masterprogramid;
    await update("program", src.program.amp_programid, { ...bind("masterprogramid", "masterprogram", masterId!), amp_activitytype: C("activitytype", "New"), amp_runnumber: 1 });
  }
  const id = await createProgram(s, ref, {
    ...copyFields(src.program, COPY_PROGRAM), amp_activitytype: C("activitytype", "Old"), amp_startdate: dates.start, amp_enddate: dates.end,
  }, masterId);
  const fresh = await loadBundle(id, ref);
  // The run's own curriculum (it may differ from the master), not yet quality-approved or locked.
  if (fresh.rec.curriculum) await update("curriculum", fresh.rec.curriculum.amp_curriculumid, copyFields(src.rec.curriculum, COPY_CURRICULUM));
  if (fresh.rec.instructorsetup) await update("instructorsetup", fresh.rec.instructorsetup.amp_instructorsetupid, { ...copyFields(src.rec.instructorsetup, COPY_SETUP), amp_feeapproved: false, amp_contractsigned: false, amp_onboardingcomplete: false });
  if (fresh.rec.launchplan) await update("launchplan", fresh.rec.launchplan.amp_launchplanid, copyFields(src.rec.launchplan, COPY_LAUNCH));
  for (const p of src.programInstructors) {
    if (!lid(p, "personid")) continue;
    await create("programinstructor", {
      amp_name: `${fresh.program.amp_programcode ?? ""} · ${lname(p, "personid")}`, amp_selectionstatus: C("selectionstatus", "Shortlisted"),
      ...bind("programid", "program", id), ...bind("personid", "person", lid(p, "personid")!),
      ...(lid(p, "internalinstructorid") ? bind("internalinstructorid", "systemuser", lid(p, "internalinstructorid")!) : {}),
      amp_quotedfee: p.amp_quotedfee ?? null,
    });
  }
  for (const l of src.costLines) {
    await create("budgetline", { amp_name: l.amp_name, amp_budgetamount: l.amp_budgetamount ?? null, ...bind("programid", "program", id),
      ...(lid(l, "costcategoryid") ? bind("costcategoryid", "masterdata", lid(l, "costcategoryid")!) : {}) });
  }
  return id;
}

/** Edit the master's fixed data; runs keep their own copies (R9). */
export async function saveMasterProgram(s: Session, settings: AcademySettings, id: string | undefined, data: Rec) {
  if (!canEditMasters(s, settings)) fail("Only the people named in the Master program editors setting can change master program data");
  if (!filled(data.amp_name ?? (id ? "x" : ""))) fail("Course Name is required");
  if (data.amp_name != null) {
    const masters = await list("masterprogram", { filter: "statecode eq 0", select: ["amp_masterprogramid", "amp_name"] });
    const same = masters.find((x) => x.amp_masterprogramid !== id && normName(x.amp_name) === normName(data.amp_name));
    if (same) fail(`"${same.amp_name}" is already in the course list`);
  }
  return id ? update("masterprogram", id, data) : create("masterprogram", data);
}

export const isOverdue = (t: Rec) =>
  !!t.amp_duedate && t.amp_duedate < today() && !["Completed", "Cancelled"].includes(choiceLabel("taskstatus", t.amp_taskstatus));
export { today, nowIso, filled };
