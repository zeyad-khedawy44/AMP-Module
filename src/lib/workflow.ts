// Academy lifecycle engine: program creation, stage gates, assignments, notifications.
// Every rule and message here comes from the Academy WMS specification.
import { POS } from "./config";
import { create, list, update } from "./dv";
import { bind, C, choiceLabel, lid, v, type Rec, type TableName } from "./model";
import type { Session } from "./session";

export class RuleError extends Error {}
const fail = (msg: string): never => { throw new RuleError(msg); };

export interface Ref { stages: Rec[]; positions: Rec[] }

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
  { lane: "Instructors", owner: POS.OS_IC },
  { lane: "Logistics & Place", owner: POS.OS_LOG },
  { lane: "Attendees", owner: POS.OS_REG },
  { lane: "Sponsorships", owner: POS.OS_PS },
] as const;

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
export const positionByName = (ref: Ref, name: string) => ref.positions.find((p) => v(p, "name") === name);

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
}

export async function loadBundle(programId: string, ref: Ref): Promise<Bundle> {
  const f = `_amp_programid_value eq ${programId}`;
  const [programs, stages, lanes, sessions, incidents, actions, pis, assignments, documents, visits, tasks, ...stageRecs] = await Promise.all([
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
    ...STAGE_TABLES.map((s) => list(s.table, { filter: f })),
  ]);
  const rec: Bundle["rec"] = {};
  STAGE_TABLES.forEach((s, i) => (rec[s.table] = stageRecs[i][0]));
  const seqOf = (st: Rec) => v(ref.stages.find((d) => d.amp_stagedefinitionid === lid(st, "stagedefinitionid")), "sequence") ?? 99;
  const sortedStages = stages.map((s) => ({ ...s, seq: seqOf(s) })).sort((a, b) => a.seq - b.seq);
  const laneOrder = LANES.map((l) => C("operationallane", l.lane));
  lanes.sort((a, b) => laneOrder.indexOf(a.amp_lane) - laneOrder.indexOf(b.amp_lane));
  return { program: programs[0], stages: sortedStages, rec, lanes, sessions, incidents, actions, programInstructors: pis, assignments, documents, visits, tasks };
}

export const stageStatus = (b: Bundle, seq: number) => choiceLabel("stagestatus", b.stages.find((s) => s.seq === seq)?.amp_stagestatus);
export const stageDone = (b: Bundle, seq: number) => ["Completed", "N/A"].includes(stageStatus(b, seq));
export const activeSeq = (b: Bundle) => b.stages.find((s) => choiceLabel("stagestatus", s.amp_stagestatus) === "Active")?.seq ?? (b.stages.every((s) => ["Completed", "N/A"].includes(choiceLabel("stagestatus", s.amp_stagestatus))) ? 9 : 1);

// ---- Assignments & notifications -----------------------------------------
export interface AssignmentSpec { stage: number; position: string; action: string; key: string; dueDays?: number; activityId?: string; entity?: "Academy" | "Conference" }

export async function createAssignment(ref: Ref, programId: string, a: AssignmentSpec) {
  const pos = positionByName(ref, a.position);
  const stage = stageBySeq(ref, a.stage);
  if (!pos || !stage) return;
  const rec = await create("assignment", {
    amp_name: a.action,
    ...bind("programid", "program", programId),
    ...bind("stagedefinitionid", "stagedefinition", stage.amp_stagedefinitionid),
    ...bind("ownerpositionid", "position", pos.amp_positionid),
    ...(a.activityId ? bind("activityid", "operationalactivity", a.activityId) : {}),
    amp_duedate: addWorkingDays(a.dueDays ?? 5),
    amp_assignmentstatus: C("assignmentstatus", "Open"),
    amp_sourcetable: a.key,
    amp_entity: C("entity", a.entity ?? "Academy"),
  });
  // Notify everyone who holds the Position
  const holders = await list("employeeposition", { filter: `_amp_positionid_value eq ${pos.amp_positionid} and amp_isactive eq true and statecode eq 0` });
  await Promise.all(
    [...new Set(holders.map((h) => lid(h, "userid")).filter(Boolean))].map((uid) =>
      create("notification", {
        amp_name: `New assignment: ${a.action}`,
        amp_message: `${a.position} — ${a.action}`,
        amp_type: C("notificationtype", "Assignment"),
        amp_isread: false,
        ...bind("recipientid", "systemuser", uid!),
        ...bind("programid", "program", programId),
        ...bind("assignmentid", "assignment", rec.amp_assignmentid),
      }),
    ),
  );
  return rec;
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

/** Complete an assignment from My Work: only holders of the owner Position (or the Manager). */
export async function completeAssignment(s: Session, a: Rec) {
  const posName = a["_amp_ownerpositionid_value@OData.Community.Display.V1.FormattedValue"];
  if (!s.has(posName)) fail("You can complete only work assigned to your active Position");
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
  return e;
}

export async function createProgram(s: Session, ref: Ref, data: Rec): Promise<string> {
  if (!s.canCreateProgram) fail("Your current Position cannot create a Program in Prototype V5".replace(" in Prototype V5", ""));
  const errs = validateProgramRequest(data);
  if (errs.length) fail(errs[0]);
  const program = await create("program", {
    ...data,
    amp_entity: C("entity", "Academy"),
    amp_programstatus: C("programstatus", "Planned"),
    amp_overallprogress: 0,
    ...bind("programownerid", "systemuser", s.userId),
    ...(s.primaryPositionId ? bind("ownerpositionid", "position", s.primaryPositionId) : {}),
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
  })));
  await Promise.all(LANES.map((l) => create("operationalactivity", {
    amp_name: `${code} · ${l.lane}`,
    ...bind("programid", "program", id),
    amp_lane: C("operationallane", l.lane),
    amp_activitystatus: C("activitystatus", "Not Started"),
    amp_progress: 0,
    ...(positionByName(ref, l.owner) ? bind("ownerpositionid", "position", positionByName(ref, l.owner)!.amp_positionid) : {}),
  })));
  await createAssignment(ref, id, { stage: 1, position: POS.AM, action: "Review the program request and decide Greenlight", key: "s1:greenlight", dueDays: 3 });
  return id;
}

// ---- Stage 1: Greenlight --------------------------------------------------
export async function decideGreenlight(s: Session, ref: Ref, b: Bundle, decision: "Approved" | "Returned", reason?: string) {
  if (!s.isManager) fail("Only the Academy Manager can approve Greenlight");
  if (stageDone(b, 1)) fail("This lifecycle stage is already completed");
  if (decision === "Approved") {
    const errs = validateProgramRequest(b.program);
    if (errs.length) fail(errs[0]);
  }
  await update("program", b.program.amp_programid, {
    amp_greenlightdecision: C("decision", decision),
    amp_greenlighton: nowIso(),
    ...bind("greenlightbyid", "systemuser", s.userId),
  });
  await closeAssignments(s, b.program.amp_programid, "s1:greenlight");
  if (decision === "Returned") {
    const owner = lid(b.program, "programownerid");
    if (owner) await notifyUser(owner, "Program request returned", reason || "The Academy Manager returned the request for revision.", b.program.amp_programid, "Decision");
    await createAssignment(ref, b.program.amp_programid, { stage: 1, position: b.program["_amp_ownerpositionid_value@OData.Community.Display.V1.FormattedValue"] || POS.POE, action: `Revise returned program request${reason ? `: ${reason}` : ""}`, key: "s1:revise" });
  }
}

// ---- Requirement checks per stage ----------------------------------------
export interface Check { label: string; ok: boolean }
const ck = (label: string, ok: boolean): Check => ({ label, ok: !!ok });

export const CURRICULUM_FIELDS = ["outline", "topic", "competences", "duration", "learningoutcomes", "structure", "assessmentblueprint", "draftfile"];
export const curriculumFieldsDone = (c?: Rec) => !!c && CURRICULUM_FIELDS.every((f) => filled(v(c, f)));
export const QA_FIELDS = ["qadetails", "qaoutcomes", "qastructure", "qaassessment"];

export const LAUNCH_REQUIRED = ["workshop", "price", "minparticipants", "capacity", "research", "referencelink", "budget", "expectedrevenue", "marketingbrief", "launchdate"];
export const launchPlanComplete = (l?: Rec) => !!l && LAUNCH_REQUIRED.every((f) => filled(v(l, f))) && !!l.amp_scheduleconfirmed;

export const routeOf = (b: Bundle) => choiceLabel("route", b.program.amp_route) || "B2C";
export function commercialErrors(b: Bundle): string[] {
  const c = b.rec.commercial;
  const e: string[] = [];
  if (!c) return ["Commercial record missing"];
  const route = routeOf(b);
  if (route === "B2C" || route === "Mixed") {
    if (choiceLabel("activitystatus", c.amp_b2cstatus) !== "Completed") e.push("B2C route status must be Completed.");
    const leads = num(c.amp_b2cleads) ?? 0, reg = num(c.amp_b2cregistered) ?? 0, paid = num(c.amp_b2cpaid) ?? 0, wait = num(c.amp_b2cwaitlist) ?? 0;
    if (reg > leads) e.push("B2C registered participants cannot exceed leads.");
    if (paid > reg) e.push("B2C paid participants cannot exceed registered participants.");
    if (wait < 0) e.push("B2C waitlist cannot be negative.");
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

export const LANE_REQUIRED: Record<string, string[]> = {
  Instructors: ["instructortype", "fee", "agenda"],
  "Logistics & Place": ["venueid", "materials", "budget"],
  Attendees: ["attendeetype", "paymentmethodid", "expectedcount", "attendeelist"],
  Sponsorships: ["sponsorid", "amount"],
};
export const laneName = (l: Rec) => choiceLabel("operationallane", l.amp_lane);
export const laneDataOk = (l: Rec) =>
  (LANE_REQUIRED[laneName(l)] || []).every((f) => (f.endsWith("id") ? !!lid(l, f) : filled(v(l, f))));
export const laneVisits = (b: Bundle, l: Rec) => b.visits.filter((x) => lid(x, "activityid") === l.amp_operationalactivityid);
export const laneOpenFollowups = (b: Bundle, l: Rec) => laneVisits(b, l).filter((x) => filled(x.amp_followupdate) && !x.amp_followupcompleted).length;
export const laneDone = (l: Rec) => choiceLabel("activitystatus", l.amp_activitystatus) === "Completed";

export const READINESS_ITEMS: [string, string][] = [
  ["chkagenda", "Agenda"], ["chkinstructorcontract", "Instructor contract"], ["chkvenue", "Venue"], ["chkmaterials", "Materials"],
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
      ck("Request complete (name, objective, demand evidence, dates, attendees, budget)", validateProgramRequest(b.program).length === 0),
      ck("Greenlight approved by the Academy Manager", choiceLabel("decision", b.program.amp_greenlightdecision) === "Approved"),
    ];
    case 2: return [
      ck("Outline, topic, competences, duration, outcomes, structure, blueprint and pack recorded", curriculumFieldsDone(r.curriculum)),
      ck("All four academic QA checks passed", !!r.curriculum && QA_FIELDS.every((f) => !!v(r.curriculum, f))),
      ck("Curriculum locked and released", !!r.curriculum?.amp_locked),
    ];
    case 3: {
      const s = r.instructorsetup;
      return [
        ck("Instructor selected", b.programInstructors.some((p) => choiceLabel("selectionstatus", p.amp_selectionstatus) === "Selected")),
        ck("R/H, engagement, schedule, level, groups and source recorded",
          !!s && filled(s.amp_rateperhour) && s.amp_projectbased != null && filled(s.amp_workschedule) && filled(s.amp_level) && filled(s.amp_assignedgroups) && filled(s.amp_instructorsource)),
        ck("Fee approved", !!s?.amp_feeapproved),
        ck("Contract signed", !!s?.amp_contractsigned),
        ck("Onboarding complete", !!s?.amp_onboardingcomplete),
      ];
    }
    case 4: return [
      ck("Launch plan approved (Go)", choiceLabel("godecision", r.launchplan?.amp_managerdecision) === "Go"),
      ck("Commercial routes completed", choiceLabel("recordstatus", r.commercial?.amp_recordstatus) === "Completed"),
      ck("Four operational lanes completed", b.lanes.length === 4 && b.lanes.every(laneDone)),
      ck("Lanes approved by the Operations Supervisor", b.lanes.length === 4 && b.lanes.every((l) => !!l.amp_supervisorapproved)),
      ck("Treasury settlements and PMB P&L closed", choiceLabel("recordstatus", r.finance?.amp_recordstatus) === "Completed"),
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
  2: "Complete all curriculum fields, the four academic QA checks and lock the curriculum first",
  3: "Complete instructor selection, R/H, engagement details, level, assigned groups, source, approved fee, contract and onboarding first",
  4: "Complete the approved launch plan, commercial routes, four approved operational lanes and finance controls first",
  5: "Record the readiness decision, complete delivery and assessment first",
  6: "Graduate outcome counts are inconsistent or evidence is missing",
  7: "Complete the performance report, course review, and every improvement action first",
  8: "Approve both closure controls and record lessons learned",
};

// Assignments that open when a stage becomes Active
const STAGE_ASSIGNMENTS: Record<number, AssignmentSpec[]> = {
  2: [
    { stage: 2, position: POS.CD, action: "Build the curriculum outline, topics, competences, outcomes, structure and pack", key: "s2:build" },
    { stage: 2, position: POS.CDM, action: "Review curriculum QA and lock release", key: "s2:qa", dueDays: 7 },
  ],
  3: [
    { stage: 3, position: POS.POE, action: "Select the instructor and record engagement details", key: "s3:setup" },
    { stage: 3, position: POS.LEGAL, action: "Review and sign the instructor contract", key: "s3:contract", dueDays: 7 },
  ],
  4: [
    { stage: 4, position: POS.POE, action: "Prepare the launch plan and submit it to the Academy Manager", key: "s4:launch" },
    { stage: 4, position: POS.MKT, action: "Prepare the marketing brief", key: "s4:launch:mkt" },
    { stage: 4, position: POS.STUDIO, action: "Handle the studio request and instructor shooting", key: "s4:launch:studio" },
  ],
  5: [{ stage: 5, position: POS.AOS, action: "Prepare the readiness checklist", key: "s5:readiness" }],
  6: [{ stage: 6, position: POS.REC, action: "Record graduate outcomes and evidence (or mark N/A)", key: "s6:outcomes" }],
  7: [{ stage: 7, position: POS.AOS, action: "Prepare the performance report and complete the course review", key: "s7:review" }],
  8: [{ stage: 8, position: POS.AM, action: "Approve operational and financial closure and record lessons learned", key: "s8:closure" }],
};

const STATUS_AFTER: Record<number, string> = { 1: "Preparing", 4: "Ready", 5: "Delivered", 8: "Completed" };

export async function completeStage(s: Session, ref: Ref, b: Bundle, seq: number) {
  if (!s.isManager) fail("Stage completion is restricted to the Academy Manager");
  if (stageDone(b, seq)) fail("This lifecycle stage is already completed");
  if (seq > 1 && !stageDone(b, seq - 1)) fail("Complete the preceding lifecycle stage first");
  const checks = stageChecks(b, seq);
  if (checks.some((c) => !c.ok)) fail(STAGE_MESSAGES[seq]);
  const id = b.program.amp_programid;
  await closeAssignments(s, id, `s${seq}:`);
  const open = (await list("assignment", { filter: `_amp_programid_value eq ${id} and amp_assignmentstatus eq ${C("assignmentstatus", "Open")}` }))
    .filter((a) => v(ref.stages.find((d) => d.amp_stagedefinitionid === lid(a, "stagedefinitionid")), "sequence") === seq);
  if (open.length) fail(`Close the ${open.length} open assignment(s) for this stage first`);

  const row = b.stages.find((x) => x.seq === seq)!;
  const na = seq === 6 && b.rec.graduateoutcome?.amp_applicable === false;
  await update("programstage", row.amp_programstageid, {
    amp_stagestatus: C("stagestatus", na ? "N/A" : "Completed"), amp_progress: 100, amp_completedon: nowIso(),
    ...bind("completedbyid", "systemuser", s.userId),
  });
  const next = b.stages.find((x) => x.seq === seq + 1);
  if (next) await update("programstage", next.amp_programstageid, { amp_stagestatus: C("stagestatus", "Active"), amp_activatedon: nowIso() });
  const completed = b.stages.filter((x) => x.seq <= seq).length;
  await update("program", id, {
    amp_overallprogress: Math.round((completed / 8) * 100),
    ...(STATUS_AFTER[seq] ? { amp_programstatus: C("programstatus", STATUS_AFTER[seq]) } : {}),
    ...(next ? bind("currentstageid", "stagedefinition", lid(next, "stagedefinitionid")!) : {}),
  });
  // mark the 1:1 record of the stage completed where relevant
  const recFor: Record<number, TableName[]> = { 2: ["curriculum"], 3: ["instructorsetup"], 4: ["launchplan"], 6: ["graduateoutcome"], 7: ["improvementreview"], 8: ["closure"] };
  await Promise.all((recFor[seq] || []).map((t) => b.rec[t] && update(t, b.rec[t]![`amp_${t}id`], { amp_recordstatus: C("recordstatus", "Completed") })));
  for (const a of STAGE_ASSIGNMENTS[seq + 1] || []) await createAssignment(ref, id, a);
}

// ---- Stage 2: curriculum QA & lock ---------------------------------------
export function assertCanQA(s: Session, b: Bundle) {
  if (!s.has(POS.CDM)) fail("Academic QA requires Curriculum Management or Academy Manager authority");
  if (choiceLabel("decision", b.program.amp_greenlightdecision) !== "Approved") fail("Greenlight must be approved before curriculum QA");
  if (!curriculumFieldsDone(b.rec.curriculum)) fail("Complete every curriculum field before QA");
}
export async function lockCurriculum(s: Session, b: Bundle) {
  assertCanQA(s, b);
  const c = b.rec.curriculum!;
  if (!QA_FIELDS.every((f) => !!v(c, f))) fail("Complete all four academic QA checks");
  await update("curriculum", c.amp_curriculumid, { amp_qapassed: true, amp_locked: true, amp_releasedon: nowIso(), amp_recordstatus: C("recordstatus", "Ready for Manager") });
  await closeAssignments(s, b.program.amp_programid, "s2:");
}

// ---- Stage 4: launch, commercial, lanes, finance -------------------------
export async function submitLaunchPlan(s: Session, ref: Ref, b: Bundle) {
  if (!s.has(POS.POE, POS.MBA, POS.AOS)) fail("This activity belongs to another Position");
  if (!launchPlanComplete(b.rec.launchplan)) fail("The complete Launch Planning record is required before Go");
  await update("launchplan", b.rec.launchplan!.amp_launchplanid, { amp_recordstatus: C("recordstatus", "Ready for Manager") });
  await closeAssignments(s, b.program.amp_programid, "s4:launch");
  await createAssignment(ref, b.program.amp_programid, { stage: 4, position: POS.AM, action: "Decide Launch Planning Go / No-Go", key: "s4:go", dueDays: 3 });
}

export async function decideLaunch(s: Session, ref: Ref, b: Bundle, decision: "Go" | "No-Go", reason: string) {
  if (!s.isManager) fail("Only the Academy Manager can record the launch decision");
  if (!launchPlanComplete(b.rec.launchplan)) fail("The complete Launch Planning record is required before Go");
  if (decision === "No-Go" && !filled(reason)) fail("Enter the No-Go reason before recording the decision");
  const lp = b.rec.launchplan!;
  await update("launchplan", lp.amp_launchplanid, {
    amp_managerdecision: C("godecision", decision), amp_decisionreason: reason || null, amp_decidedon: nowIso(),
    amp_recordstatus: C("recordstatus", decision === "Go" ? "Completed" : "Returned"),
    ...bind("decidedbyid", "systemuser", s.userId),
  });
  await closeAssignments(s, b.program.amp_programid, "s4:go");
  const id = b.program.amp_programid;
  if (decision === "Go") {
    const route = routeOf(b);
    if (route !== "B2B") await createAssignment(ref, id, { stage: 4, position: POS.BD, action: "Run the B2C commercial route (leads, registrations, payments)", key: "s4:commercial:b2c" });
    if (route !== "B2C") await createAssignment(ref, id, { stage: 4, position: POS.BDH, action: "Close the B2B opportunity (proposal, contract, value)", key: "s4:commercial:b2b" });
  } else {
    await createAssignment(ref, id, { stage: 4, position: POS.POE, action: `Corrective work after No-Go: ${reason}`, key: "s4:launch:corrective" });
  }
}

export function assertCommercialOpen(b: Bundle) {
  if (choiceLabel("godecision", b.rec.launchplan?.amp_managerdecision) !== "Go") fail("Academy Manager Go is required before Commercial can begin.");
}

export async function completeCommercial(s: Session, ref: Ref, b: Bundle) {
  if (!s.has(POS.BDH, POS.BD)) fail("This activity belongs to another Position");
  assertCommercialOpen(b);
  const errs = commercialErrors(b);
  if (errs.length) fail(errs[0]);
  await update("commercial", b.rec.commercial!.amp_commercialid, { amp_recordstatus: C("recordstatus", "Completed") });
  await closeAssignments(s, b.program.amp_programid, "s4:commercial");
  for (const l of b.lanes) {
    await update("operationalactivity", l.amp_operationalactivityid, { amp_activitystatus: C("activitystatus", "In Progress") });
    const owner = LANES.find((x) => x.lane === laneName(l))!.owner;
    await createAssignment(ref, b.program.amp_programid, { stage: 4, position: owner, action: `Complete the ${laneName(l)} operational activity`, key: `s4:lane:${laneName(l)}`, activityId: l.amp_operationalactivityid });
  }
}

export function assertLaneOpen(b: Bundle) {
  if (choiceLabel("recordstatus", b.rec.commercial?.amp_recordstatus) !== "Completed") fail("Commercial must be completed before Operational Activities begin.");
}

export async function completeLane(s: Session, b: Bundle, l: Rec) {
  const owner = LANES.find((x) => x.lane === laneName(l))!.owner;
  if (!s.has(owner, POS.AOS)) fail("This activity belongs to another Position");
  assertLaneOpen(b);
  if (!laneDataOk(l) || laneVisits(b, l).length === 0 || laneOpenFollowups(b, l) > 0)
    fail("Complete the required activity data, record an interaction, and close follow-ups first");
  await update("operationalactivity", l.amp_operationalactivityid, { amp_activitystatus: C("activitystatus", "Completed"), amp_progress: 100 });
  await closeAssignments(s, b.program.amp_programid, `s4:lane:${laneName(l)}`);
}

export async function approveLanes(s: Session, ref: Ref, b: Bundle) {
  if (!s.has(POS.AOS)) fail("Supervisor approval requires the Academy Operations Supervisor or Academy Manager");
  if (!(b.lanes.length === 4 && b.lanes.every(laneDone))) fail("All four operational activities must be completed before supervisor approval");
  await Promise.all(b.lanes.map((l) => update("operationalactivity", l.amp_operationalactivityid, { amp_supervisorapproved: true })));
  await createAssignment(ref, b.program.amp_programid, { stage: 4, position: POS.FIN_TR, action: "Confirm sponsorship collection and settle instructor and vendor payments", key: "s4:finance:treasury" });
  await createAssignment(ref, b.program.amp_programid, { stage: 4, position: POS.FIN_PMB, action: "Record actual revenue and cost and close the P&L", key: "s4:finance:pmb" });
}

export function assertFinanceOpen(b: Bundle) {
  if (!(b.lanes.length === 4 && b.lanes.every((l) => !!l.amp_supervisorapproved))) fail("Operational activities must be approved by the supervisor before Finance begins.");
}

export async function closeFinance(s: Session, b: Bundle) {
  if (!s.has(POS.FIN_PMB, POS.FIN_TR)) fail("This activity belongs to another Position");
  assertFinanceOpen(b);
  const f = b.rec.finance!;
  if (!(f.amp_sponsorshipcollected && f.amp_instructorpaid && f.amp_vendorpaid && filled(f.amp_paymentproof) && f.amp_pnlclosed))
    fail("Complete Treasury settlements/evidence and close the PMB P&L first");
  await update("finance", f.amp_financeid, { amp_recordstatus: C("recordstatus", "Completed") });
  await closeAssignments(s, b.program.amp_programid, "s4:finance");
}

// ---- Stage 5: readiness, delivery, assessment ----------------------------
export function readinessFromEvidence(b: Bundle): Rec {
  const lane = (n: string) => b.lanes.find((l) => laneName(l) === n);
  const docs = (t: string) => b.documents.some((d) => choiceLabel("documenttype", d.amp_documenttype) === t);
  return {
    amp_chkagenda: filled(lane("Instructors")?.amp_agenda) || docs("Agenda"),
    amp_chkinstructorcontract: !!b.rec.instructorsetup?.amp_contractsigned,
    amp_chkvenue: !!lid(lane("Logistics & Place"), "venueid"),
    amp_chkmaterials: filled(lane("Logistics & Place")?.amp_materials),
    amp_chkattendees: !!lane("Attendees") && laneDone(lane("Attendees")!),
    amp_chksponsor: !!lane("Sponsorships") && laneDone(lane("Sponsorships")!),
    amp_chkfinance: choiceLabel("recordstatus", b.rec.finance?.amp_recordstatus) === "Completed",
  };
}

export async function decideReadiness(s: Session, ref: Ref, b: Bundle, decision: "Go" | "Conditional Go" | "No-Go", conditions: string) {
  if (!s.isManager) fail("Only the Academy Manager can record the readiness decision");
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
    await createAssignment(ref, id, { stage: 5, position: POS.PC, action: "Deliver the sessions: check-in, attendance, evidence and incidents", key: "s5:delivery" });
    await createAssignment(ref, id, { stage: 5, position: POS.CDM, action: "Complete assessment and certification", key: "s5:assessment" });
  }
}

export function assertDeliveryOpen(b: Bundle) {
  if (!["Go", "Conditional Go"].includes(choiceLabel("readinessdecision", b.rec.readiness?.amp_decision)))
    fail("Delivery is locked until the Academy Manager records Go or Conditional Go");
}

export async function completeDelivery(s: Session, b: Bundle) {
  if (!s.has(POS.PC, POS.AOS)) fail("This activity belongs to another Position");
  assertDeliveryOpen(b);
  const e = deliveryErrors(b);
  if (e.length) fail(e[0]);
  await update("delivery", b.rec.delivery!.amp_deliveryid, { amp_recordstatus: C("recordstatus", "Completed"), amp_openincidents: 0 });
  await closeAssignments(s, b.program.amp_programid, "s5:delivery");
}

export async function completeAssessment(s: Session, b: Bundle) {
  if (!s.has(POS.CDM, POS.PC)) fail("This activity belongs to another Position");
  assertDeliveryOpen(b);
  const e = assessmentErrors(b);
  if (e.length) fail(e[0]);
  await update("assessment", b.rec.assessment!.amp_assessmentid, { amp_recordstatus: C("recordstatus", "Completed") });
  await closeAssignments(s, b.program.amp_programid, "s5:assessment");
}

// ---- Incidents & improvement actions ---------------------------------------
export async function addIncident(s: Session, ref: Ref, b: Bundle, data: Rec) {
  if (!filled(data.amp_name)) fail("Description is required");
  const inc = await create("incident", { ...data, ...bind("programid", "program", b.program.amp_programid), amp_incidentstatus: C("incidentstatus", "Open") });
  const owner = data._ownerPositionName as string | undefined;
  if (owner) await createAssignment(ref, b.program.amp_programid, { stage: 5, position: owner, action: `Resolve delivery incident: ${data.amp_name}`, key: `inc:${inc.amp_incidentid}` });
}

export async function resolveIncident(s: Session, b: Bundle, inc: Rec, resolution: string) {
  await update("incident", inc.amp_incidentid, { amp_incidentstatus: C("incidentstatus", "Resolved"), amp_resolution: resolution });
  await closeAssignments(s, b.program.amp_programid, `inc:${inc.amp_incidentid}`);
}

export async function addImprovementAction(s: Session, ref: Ref, b: Bundle, name: string, ownerPositionId: string, ownerName: string, due: string) {
  if (!filled(name) || !ownerPositionId || !filled(due)) fail("Improvement Action, Owner Position and Due Date are required");
  const a = await create("improvementaction", {
    amp_name: name, amp_duedate: due, amp_actionstatus: C("actionstatus", "Open"),
    ...bind("programid", "program", b.program.amp_programid), ...bind("ownerpositionid", "position", ownerPositionId),
  });
  await createAssignment(ref, b.program.amp_programid, { stage: 7, position: ownerName, action: `Improvement action: ${name}`, key: `act:${a.amp_improvementactionid}` });
}

export async function completeImprovementAction(s: Session, b: Bundle, a: Rec) {
  const owner = a["_amp_ownerpositionid_value@OData.Community.Display.V1.FormattedValue"];
  if (!s.has(owner)) fail("You can complete only work assigned to your active Position");
  await update("improvementaction", a.amp_improvementactionid, { amp_actionstatus: C("actionstatus", "Done") });
  await closeAssignments(s, b.program.amp_programid, `act:${a.amp_improvementactionid}`);
}

export const isOverdue = (t: Rec) =>
  !!t.amp_duedate && t.amp_duedate < today() && !["Completed", "Cancelled"].includes(choiceLabel("taskstatus", t.amp_taskstatus));
export { today, nowIso, filled };
