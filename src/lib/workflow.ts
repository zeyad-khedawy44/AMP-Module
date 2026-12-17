// Academy lifecycle engine: program creation, stage gates, assignments, notifications.
// Every rule and message here comes from the Academy WMS specification.
import { create, list, update } from "./dv";
import { bind, C, choiceLabel, lid, v, type Rec, type TableName } from "./model";
import type { Session } from "./session";

export class RuleError extends Error {}
const fail = (msg: string): never => { throw new RuleError(msg); };

export interface Ref { stages: Rec[] }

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
  { lane: "Logistics & Place" },
  { lane: "Attendees" },
  { lane: "Sponsorships" },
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
  return e;
}

export async function createProgram(s: Session, ref: Ref, data: Rec): Promise<string> {
  const errs = validateProgramRequest(data);
  if (errs.length) fail(errs[0]);
  const program = await create("program", {
    ...data,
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
  })));
  await Promise.all(LANES.map((l) => create("operationalactivity", {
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
export async function decideGreenlight(s: Session, ref: Ref, b: Bundle, decision: "Approved" | "Returned", reason?: string) {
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
  if (decision === "Approved") await autoComplete(s, ref, b.program.amp_programid, 1); // prototype: Greenlight opens Curriculum
  if (decision === "Returned") {
    const owner = lid(b.program, "programownerid");
    if (owner) await notifyUser(owner, "Program request returned", reason || "The Academy Manager returned the request for revision.", b.program.amp_programid, "Decision");
    await createAssignment(ref, b.program.amp_programid, { stage: 1, action: `Revise returned program request${reason ? `: ${reason}` : ""}`, key: "s1:revise" });
  }
}

// ---- Requirement checks per stage ----------------------------------------
export interface Check { label: string; ok: boolean }
const ck = (label: string, ok: boolean): Check => ({ label, ok: !!ok });

export const CURRICULUM_FIELDS = ["outline", "topic", "competences", "duration", "learningoutcomes", "structure", "assessmentblueprint", "draftfile"];
export const curriculumFieldsDone = (c?: Rec) => !!c && CURRICULUM_FIELDS.every((f) => filled(v(c, f)));
export const QA_FIELDS = ["qadetails", "qaoutcomes", "qastructure", "qaassessment"];

// Fields that must be filled before Go (same list as the Academy prototype, section 4A).
export const LAUNCH_REQUIRED = ["month", "workshop", "specialtyid", "level", "targetaudience", "duration", "teachingmethod", "shootingstatus",
  "supplementchange", "launchdate", "priority", "research", "marketingbrief", "referencelink"];
const LAUNCH_LABELS: Record<string, string> = {
  month: "Launch Month", workshop: "Workshop", specialtyid: "Specialty", level: "Level", targetaudience: "Target Audience", duration: "Duration",
  teachingmethod: "Teaching Method", shootingstatus: "Instructor Shooting Status", supplementchange: "Supplement Change (enter None if there is none)",
  launchdate: "Launch Date", priority: "Priority", research: "Research", marketingbrief: "Marketing Brief", referencelink: "Reference Link",
};
const lpNum = (l: Rec, f: string) => Number(v(l, f) ?? 0) || 0;
/** What is still missing before the Academy Manager can record Go (saved values only). */
export function launchPlanMissing(l?: Rec): string[] {
  if (!l) return ["Launch Planning record"];
  const out = LAUNCH_REQUIRED.filter((f) => !filled(f.endsWith("id") ? lid(l, f) : v(l, f))).map((f) => LAUNCH_LABELS[f] ?? f);
  if (lpNum(l, "price") <= 0) out.push("Price above 0");
  if (lpNum(l, "minparticipants") <= 0) out.push("Min Participants above 0");
  if (lpNum(l, "capacity") <= 0) out.push("Capacity above 0");
  else if (lpNum(l, "minparticipants") > lpNum(l, "capacity")) out.push("Min Participants not more than Capacity");
  if (lpNum(l, "budget") <= 0) out.push("Budget above 0");
  if (lpNum(l, "expectedrevenue") <= 0) out.push("Expected Revenue above 0");
  if (!l.amp_scheduleconfirmed) out.push("Schedule Confirmed (tick it)");
  if (!l.amp_studiorequested) out.push("Studio Requested (tick it)");
  if (choiceLabel("studiostatus", l.amp_studiostatus) !== "Ready") out.push("Studio Status = Ready");
  return out;
}
export const launchPlanComplete = (l?: Rec) => launchPlanMissing(l).length === 0;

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

// Data each lane needs before it can be completed (same as the Academy prototype, section 4C).
export const LANE_REQUIRED: Record<string, string[]> = {
  Instructors: ["agenda"],
  "Logistics & Place": ["deliverymode", "materials"], // Academy has no venue: Delivery mode stands in for the prototype's Venue
  Attendees: ["attendeelist"],
  Sponsorships: ["sponsorid"],
};
const LANE_LABELS: Record<string, string> = { agenda: "Agenda", deliverymode: "Delivery Mode", materials: "Materials", attendeelist: "Attendee List", sponsorid: "Sponsor" };
export const laneName = (l: Rec) => choiceLabel("operationallane", l.amp_lane);
export function laneMissing(l: Rec): string[] {
  const name = laneName(l);
  const out = (LANE_REQUIRED[name] || []).filter((f) => !(f.endsWith("id") ? !!lid(l, f) : filled(v(l, f)))).map((f) => LANE_LABELS[f] ?? f);
  if (name === "Attendees" && !((num(l.amp_expectedcount) ?? 0) > 0)) out.push("Expected Count above 0");
  if (name === "Sponsorships" && !((num(l.amp_amount) ?? 0) > 0)) out.push("Sponsorship Amount above 0");
  return out;
}
export const laneDataOk = (l: Rec) => laneMissing(l).length === 0;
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
        ck("Selected instructor evaluated", b.programInstructors.some((p) => choiceLabel("selectionstatus", p.amp_selectionstatus) === "Selected" && filled(p.amp_evaluation))),
        ck("Agreed fee above 0 and approved", (num(s?.amp_agreedfee) ?? 0) > 0 && !!s?.amp_feeapproved),
        ck("Contract signed with reference", !!s?.amp_contractsigned && filled(s?.amp_contractreference)),
        ck("Onboarding complete with reference", !!s?.amp_onboardingcomplete && filled(s?.amp_onboardingreference)),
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

export async function completeStage(s: Session, ref: Ref, b: Bundle, seq: number) {
  if (stageDone(b, seq)) fail("This lifecycle stage is already completed");
  if (seq > 1 && !stageDone(b, seq - 1)) fail("Complete the preceding lifecycle stage first");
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
  if (choiceLabel("decision", b.program.amp_greenlightdecision) !== "Approved") fail("Greenlight must be approved before curriculum QA");
  if (!curriculumFieldsDone(b.rec.curriculum)) fail("Complete every curriculum field before QA");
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
  await update("curriculum", c.amp_curriculumid, { amp_qapassed: true, amp_locked: true, amp_releasedon: nowIso(), amp_recordstatus: C("recordstatus", "Ready for Manager") });
  await closeAssignments(s, b.program.amp_programid, "s2:");
  await autoComplete(s, ref, b.program.amp_programid, 2);
}

// ---- Stage 4: launch, commercial, lanes, finance -------------------------
export async function submitLaunchPlan(s: Session, ref: Ref, b: Bundle) {
  if (!launchPlanComplete(b.rec.launchplan)) fail(`Complete the Launch Planning record before Go. Still needed: ${launchPlanMissing(b.rec.launchplan).join(", ")}`);
  await update("launchplan", b.rec.launchplan!.amp_launchplanid, { amp_recordstatus: C("recordstatus", "Ready for Manager") });
  await closeAssignments(s, b.program.amp_programid, "s4:launch");
  await createAssignment(ref, b.program.amp_programid, { stage: 4, action: "Decide Launch Planning Go / No-Go", key: "s4:go", dueDays: 3 });
}

export async function decideLaunch(s: Session, ref: Ref, b: Bundle, decision: "Go" | "No-Go", reason: string) {
  if (decision === "Go" && !launchPlanComplete(b.rec.launchplan)) fail(`Complete the Launch Planning record before Go. Still needed: ${launchPlanMissing(b.rec.launchplan).join(", ")}`);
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
  for (const l of b.lanes) {
    await update("operationalactivity", l.amp_operationalactivityid, { amp_activitystatus: C("activitystatus", "In Progress") });
    await createAssignment(ref, b.program.amp_programid, { stage: 4, action: `Complete the ${laneName(l)} operational activity`, key: `s4:lane:${laneName(l)}`, activityId: l.amp_operationalactivityid });
  }
}

export function assertLaneOpen(b: Bundle) {
  if (choiceLabel("recordstatus", b.rec.commercial?.amp_recordstatus) !== "Completed") fail("Commercial must be completed before Operational Activities begin.");
}

export async function completeLane(s: Session, b: Bundle, l: Rec) {
  assertLaneOpen(b);
  if (!laneDataOk(l) || laneVisits(b, l).length === 0 || laneOpenFollowups(b, l) > 0)
    fail(`Complete the required activity data, record an interaction, and close follow-ups first${laneMissing(l).length ? ` (missing: ${laneMissing(l).join(", ")})` : ""}`);
  await update("operationalactivity", l.amp_operationalactivityid, { amp_activitystatus: C("activitystatus", "Completed"), amp_progress: 100 });
  await closeAssignments(s, b.program.amp_programid, `s4:lane:${laneName(l)}`);
}

export async function approveLanes(s: Session, ref: Ref, b: Bundle) {
  if (!(b.lanes.length === 4 && b.lanes.every(laneDone))) {
    await Promise.all(b.lanes.map((l) => update("operationalactivity", l.amp_operationalactivityid, { amp_reviewstatus: C("opsreview", "Returned") })));
    fail("Review returned: all four operational activities must be completed before supervisor approval");
  }
  await Promise.all(b.lanes.map((l) => update("operationalactivity", l.amp_operationalactivityid, { amp_supervisorapproved: true, amp_reviewstatus: C("opsreview", "Approved") })));
  await createAssignment(ref, b.program.amp_programid, { stage: 4, action: "Confirm sponsorship collection and settle instructor and vendor payments", key: "s4:finance:treasury" });
  await createAssignment(ref, b.program.amp_programid, { stage: 4, action: "Record actual revenue and cost and close the P&L", key: "s4:finance:pmb" });
}

export function assertFinanceOpen(b: Bundle) {
  if (!(b.lanes.length === 4 && b.lanes.every((l) => !!l.amp_supervisorapproved))) fail("Operational activities must be approved by the supervisor before Finance begins.");
}

export const financeNet = (f?: Rec) => (num(f?.amp_actualrevenue) ?? 0) + (num(f?.amp_sponsorshipamount) ?? 0) - (num(f?.amp_actualcost) ?? 0);
/** Closing Finance also completes stage 4 and opens stage 5, as in the prototype. */
export async function closeFinance(s: Session, ref: Ref, b: Bundle) {
  assertFinanceOpen(b);
  const f = b.rec.finance!;
  if (!(f.amp_instructorpaid && f.amp_vendorpaid && filled(f.amp_paymentproof) && f.amp_pnlclosed))
    fail("Complete Treasury settlements/evidence and close the PMB P&L first");
  const done = { amp_recordstatus: C("recordstatus", "Completed") };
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
    amp_chkvenue: lane("Logistics & Place")?.amp_deliverymode != null,
    amp_chkmaterials: filled(lane("Logistics & Place")?.amp_materials),
    amp_chkattendees: !!lane("Attendees") && laneDone(lane("Attendees")!),
    amp_chksponsor: !!lane("Sponsorships") && laneDone(lane("Sponsorships")!),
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

export const isOverdue = (t: Rec) =>
  !!t.amp_duedate && t.amp_duedate < today() && !["Completed", "Cancelled"].includes(choiceLabel("taskstatus", t.amp_taskstatus));
export { today, nowIso, filled };
