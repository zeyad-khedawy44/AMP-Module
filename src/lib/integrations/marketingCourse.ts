// Marketing & Recruitment course link (one course per Academy run and per conference).
//
// The app only REQUESTS the course: it saves the name and owners on the program and sets
// Marketing Course Status = Requested. The Power Automate flow "AMP – Create marketing course"
// (docs/Flow-Create-Marketing-Course.md) checks the name again, creates the row in both
// Course Owners tables, writes the two lookups back and sends the emails.
//
// The course name is the identifier the Marketing & Recruitment app and its Landingi
// integration match on, so it must be unique (case and spaces ignored) across both course
// tables and every other program, and at most 50 characters (cre75_actions.cre75_coursename).
import { useQuery } from "@tanstack/react-query";
import { list, update } from "../dv";
import { C, bind, choiceLabel, entityOf, type Rec } from "../model";
import { RuleError } from "../workflow";

export const COURSE_NAME_MAX = 50;
export type CourseStatus = "Not requested" | "Requested" | "Created" | "Failed";

/** Same name for the M&R app: trimmed, single spaces, case ignored. */
export const normName = (s: unknown) => String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
/** Near-match: letters and digits only ("Power Apps" ~ "POWER-APPS" ~ "powerapps"). */
export const nearKey = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, "");
/** Clean the name the way it is stored. */
export const cleanName = (s: unknown) => String(s ?? "").trim().replace(/\s+/g, " ");
const odataStr = (s: string) => s.replace(/'/g, "''");

export const courseStatus = (p: Rec | undefined): CourseStatus =>
  (choiceLabel("coursestatus", p?.amp_coursestatus) as CourseStatus) || "Not requested";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Suggested course name. Academy: "<program> – <Mon YYYY>" from the run's start date; Conference: its name. */
export function suggestCourseName(p: Rec | undefined): string {
  const name = cleanName(p?.amp_name);
  let out = name;
  if (entityOf(p) !== "Conference") {
    const d = p?.amp_startdate ? new Date(String(p.amp_startdate).slice(0, 10) + "T00:00:00") : null;
    const tag = d && !isNaN(+d) ? ` – ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : "";
    out = name.length + tag.length > COURSE_NAME_MAX ? name.slice(0, COURSE_NAME_MAX - tag.length).trim() + tag : name + tag;
  }
  return out.slice(0, COURSE_NAME_MAX).trim();
}

export interface NameCheck { ok: boolean; errors: string[]; warnings: string[] }

/** Rows already in the M&R app and on other programs, used for the duplicate check. */
export interface ExistingCourses { marketing: string[]; recruitment: string[]; programs: { id: string; code: string; name: string; course: string }[]; jobFamilies: string[] }

export async function loadExistingCourses(): Promise<ExistingCourses> {
  const [mk, rc, pr] = await Promise.all([
    list("cre75_courseowners", { select: ["cre75_name"] }).catch(() => [] as Rec[]),
    list("cre75_courseownersrecruitment", { select: ["cre75_name", "cre75_jobfamily"] }).catch(() => [] as Rec[]),
    list("program", { select: ["amp_programid", "amp_programcode", "amp_name", "amp_coursename"], filter: "amp_coursename ne null" }),
  ]);
  const fam = new Map<string, string>();
  rc.forEach((r) => { const j = cleanName(r.cre75_jobfamily); if (j && !/job family/i.test(j)) fam.set(j.toLowerCase(), fam.get(j.toLowerCase()) ?? j); });
  return {
    marketing: mk.map((r) => String(r.cre75_name ?? "")),
    recruitment: rc.map((r) => String(r.cre75_name ?? "")),
    programs: pr.map((r) => ({ id: r.amp_programid, code: r.amp_programcode ?? "", name: r.amp_name ?? "", course: r.amp_coursename ?? "" })),
    jobFamilies: [...fam.values()].sort((a, b) => a.localeCompare(b)),
  };
}

export function useExistingCourses(enabled = true) {
  return useQuery({ queryKey: ["mr", "courses"], queryFn: loadExistingCourses, enabled, staleTime: 15_000 });
}

/** Block exact duplicates (case and spaces ignored) and names over 50 characters; warn on near-matches. */
export function checkCourseName(name: string, programId: string, ex: ExistingCourses | undefined): NameCheck {
  const errors: string[] = [], warnings: string[] = [];
  const n = cleanName(name);
  if (!n) errors.push("Enter the course name.");
  if (n.length > COURSE_NAME_MAX) errors.push(`Shorten the course name to ${COURSE_NAME_MAX} characters or fewer (now ${n.length}); the Marketing & Recruitment leads table holds no more.`);
  if (!ex || !n) return { ok: !errors.length, errors, warnings };
  const key = normName(n), near = nearKey(n);
  const hitMk = ex.marketing.find((x) => normName(x) === key);
  const hitRc = ex.recruitment.find((x) => normName(x) === key);
  const hitPr = ex.programs.find((x) => x.id !== programId && normName(x.course) === key);
  if (hitMk) errors.push(`"${hitMk}" already exists in Course Owners in Marketing & Recruitment. Choose a different course name.`);
  if (hitRc) errors.push(`"${hitRc}" already exists in Course Owners Recruitment in Marketing & Recruitment. Choose a different course name.`);
  if (hitPr) errors.push(`${hitPr.code || hitPr.name} already uses the course name "${hitPr.course}". Choose a different course name.`);
  if (!errors.length && near) {
    const similar = [...ex.marketing, ...ex.recruitment, ...ex.programs.filter((x) => x.id !== programId).map((x) => x.course)]
      .filter((x) => nearKey(x) === near && normName(x) !== key);
    if (similar.length) warnings.push(`Very close to an existing course: ${[...new Set(similar)].map((x) => `"${x}"`).join(", ")}. Make sure this is a different course before you request it.`);
  }
  return { ok: !errors.length, errors, warnings };
}

export interface CourseRequest { name: string; marketingOwnerId: string; recruitmentOwnerId: string; jobFamily: string }

/** Save the request on the program. The flow picks it up from Marketing Course Status = Requested. */
export async function requestCourse(userId: string, program: Rec, req: CourseRequest, ex?: ExistingCourses) {
  const st = courseStatus(program);
  if (st === "Created") throw new RuleError("The marketing course already exists for this program.");
  if (st === "Requested") throw new RuleError("The marketing course has already been requested; wait for the flow to create it.");
  const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!GUID.test(String(req.marketingOwnerId ?? ""))) throw new RuleError("Select the marketing lead owner from the list.");
  if (!GUID.test(String(req.recruitmentOwnerId ?? ""))) throw new RuleError("Select the recruitment lead owner from the list.");
  if (!cleanName(req.jobFamily)) throw new RuleError("Enter the job family for the recruitment course.");
  // Check against the latest data, not what the screen loaded earlier.
  const fresh = ex ?? (await loadExistingCourses());
  const chk = checkCourseName(req.name, program.amp_programid, fresh);
  if (!chk.ok) throw new RuleError(chk.errors[0]);
  await update("program", program.amp_programid, {
    amp_coursename: cleanName(req.name),
    amp_coursejobfamily: cleanName(req.jobFamily),
    ...bind("coursemarketingownerid", "systemuser", req.marketingOwnerId),
    ...bind("courserecruitmentownerid", "systemuser", req.recruitmentOwnerId),
    ...bind("courserequestedbyid", "systemuser", userId),
    amp_courserequestedon: new Date().toISOString(),
    amp_courseerror: null,
    amp_coursestatus: C("coursestatus", "Requested"),
  });
}

/** Withdraw a request the flow has not picked up yet, or clear a failure so it can be changed and sent again. */
export async function resetCourseRequest(program: Rec) {
  if (courseStatus(program) === "Created") throw new RuleError("The course already exists in Marketing & Recruitment; it cannot be withdrawn from here.");
  await update("program", program.amp_programid, { amp_coursestatus: C("coursestatus", "Not requested") });
}

// ---- Lead monitoring from the Marketing & Recruitment leads table (cre75_actions) --------
const BOOKED = 431350000; // cre75_booked = Booked
const FV = "@OData.Community.Display.V1.FormattedValue";
const DAY = 86_400_000;
/** Calendar day in the user's own time zone (not UTC), so "today" matches what the user sees. */
const dayIso = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export interface CourseLead { id: string; name: string; source: string; call: string; booked: boolean; enrolled: boolean; owner: string; createdOn: string; linked: boolean }
export interface CourseLeads {
  total: number; today: number; reached: number; notReached: number; notCalled: number; booked: number; enrolled: number;
  linked: number; byNameOnly: number; lastLeadOn?: string;
  days: { date: string; leads: number }[]; sources: { source: string; leads: number }[]; recent: CourseLead[];
}

/**
 * Leads of the program's course in the Marketing & Recruitment leads table (cre75_actions).
 * A lead belongs to the course through the lookup amp_marketingcourseid (added 23 Dec 2026) or, for older leads
 * that only carry the text, through cre75_coursename = the course name.
 */
export async function loadCourseLeads(program: Rec): Promise<CourseLeads> {
  const courseId: string | undefined = program._amp_marketingcourseid_value ?? undefined;
  const name = cleanName(program.amp_coursename);
  const parts = [courseId ? `_amp_marketingcourseid_value eq ${courseId}` : "", name ? `cre75_coursename eq '${odataStr(name)}'` : ""].filter(Boolean);
  const rows = parts.length ? await list("cre75_actions", {
    select: ["cre75_actionsid", "cre75_name", "createdon", "cre75_lastcallstatus", "cre75_booked", "cre75_isenrolled", "cre75_leadsource", "cre75_leadsoursekind", "_cre75_leadownermarketing_value", "_amp_marketingcourseid_value"],
    filter: parts.length > 1 ? `(${parts.join(" or ")})` : parts[0],
    orderBy: ["createdon desc"],
  }) : [];
  const leads: CourseLead[] = rows.map((r) => ({
    id: r.cre75_actionsid,
    name: r.cre75_name ?? "",
    source: String(r[`cre75_leadsoursekind${FV}`] ?? r.cre75_leadsource ?? "").trim() || "Not set",
    call: String(r[`cre75_lastcallstatus${FV}`] ?? ""),
    booked: Number(r.cre75_booked) === BOOKED,
    enrolled: r.cre75_isenrolled === true,
    owner: r[`_cre75_leadownermarketing_value${FV}`] ?? "",
    createdOn: String(r.createdon ?? ""),
    linked: !!courseId && r._amp_marketingcourseid_value === courseId,
  }));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const t0 = today.getTime();
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = dayIso(t0 - (13 - i) * DAY);
    return { date: d, leads: leads.filter((l) => l.createdOn && dayIso(Date.parse(l.createdOn)) === d).length };
  });
  const bySource = new Map<string, number>();
  leads.forEach((l) => bySource.set(l.source, (bySource.get(l.source) ?? 0) + 1));
  return {
    total: leads.length,
    today: leads.filter((l) => l.createdOn && Date.parse(l.createdOn) >= t0).length,
    reached: leads.filter((l) => /^reached$/i.test(l.call)).length,
    notReached: leads.filter((l) => /not reached/i.test(l.call)).length,
    notCalled: leads.filter((l) => !l.call).length,
    booked: leads.filter((l) => l.booked).length,
    enrolled: leads.filter((l) => l.enrolled).length,
    linked: leads.filter((l) => l.linked).length,
    byNameOnly: leads.filter((l) => !l.linked).length,
    lastLeadOn: leads[0]?.createdOn || undefined,
    days,
    sources: [...bySource].map(([source, n]) => ({ source, leads: n })).sort((a, b) => b.leads - a.leads),
    recent: leads.slice(0, 10),
  };
}

export function useCourseLeads(program: Rec | undefined) {
  const on = !!program && courseStatus(program) === "Created";
  return useQuery({
    queryKey: ["mr", "leads", program?.amp_programid, program?._amp_marketingcourseid_value, program?.amp_coursename],
    queryFn: () => loadCourseLeads(program!), enabled: on, staleTime: 60_000,
  });
}

/** Lead pacing against the program's lead target over the campaign window (program columns). */
export function leadPacing(program: Rec, leads: number) {
  const target = Number(program.amp_leadtarget) || 0;
  if (!target) return null;
  const startIso = program.amp_campaignstartdate ?? program.amp_courserequestedon ?? program.amp_coursecreatedon;
  const start = startIso ? Date.parse(String(startIso).slice(0, 10) + "T00:00:00") : NaN;
  const duration = Number(program.amp_campaigndurationdays) || 0;
  if (isNaN(start) || !duration) return { target, toDate: target, elapsed: 0, duration: 0, behind: leads < target, start: undefined as string | undefined, end: undefined as string | undefined };
  const elapsed = Math.max(0, Math.min(duration, Math.round((Date.now() - start) / DAY)));
  const toDate = Math.round((target * elapsed) / duration);
  return { target, toDate, elapsed, duration, behind: leads < toDate, start: dayIso(start), end: dayIso(start + duration * DAY) };
}

// ---- Payments of the program's registrations (amp_registration) -------------------------------
export interface PaymentGroup { count: number; due: number; paid: number; remaining: number }
export interface PaymentSummary {
  registrations: number; expected: number; collected: number; outstanding: number; collectedPct: number;
  paid: PaymentGroup; partly: PaymentGroup; unpaid: PaymentGroup; complimentary: PaymentGroup; refunded: PaymentGroup;
  partlyRows: { id: string; name: string; due: number; paid: number; remaining: number; status: string }[];
}
const n0 = (x: unknown) => (x == null || x === "" ? 0 : Number(x) || 0);

/** Due = amount due, else course price − discount. Remaining = stored remaining, else due − paid. */
export function paymentSummary(regs: Rec[]): PaymentSummary {
  const g = (): PaymentGroup => ({ count: 0, due: 0, paid: 0, remaining: 0 });
  const out = { paid: g(), partly: g(), unpaid: g(), complimentary: g(), refunded: g() };
  const partlyRows: PaymentSummary["partlyRows"] = [];
  for (const r of regs) {
    const due = r.amp_amountdue != null ? n0(r.amp_amountdue) : Math.max(0, n0(r.amp_coursefee) - n0(r.amp_discountamount));
    const paid = n0(r.amp_amountpaid);
    const remaining = r.amp_remaining != null ? Math.max(0, n0(r.amp_remaining)) : Math.max(0, due - paid);
    let status = choiceLabel("registrationpaymentstatus", r.amp_paymentstatus);
    if (!status) status = due > 0 && paid >= due ? "Paid" : paid > 0 ? "Partly paid" : "Unpaid";
    const key = status === "Paid" ? "paid" : status === "Partly paid" ? "partly" : status === "Complimentary" ? "complimentary" : status === "Refunded" ? "refunded" : "unpaid";
    const grp = out[key];
    grp.count++; grp.due += due; grp.paid += paid; grp.remaining += key === "complimentary" || key === "refunded" ? 0 : remaining;
    if (key === "partly") partlyRows.push({ id: r.amp_registrationid, name: r.amp_name ?? "", due, paid, remaining, status });
  }
  const live = [out.paid, out.partly, out.unpaid];
  const expected = live.reduce((t, x) => t + x.due, 0);
  const collected = live.reduce((t, x) => t + x.paid, 0);
  const outstanding = live.reduce((t, x) => t + x.remaining, 0);
  return {
    registrations: regs.length, expected, collected, outstanding,
    collectedPct: expected > 0 ? Math.round((collected / expected) * 100) : 0,
    ...out, partlyRows: partlyRows.sort((a, b) => b.remaining - a.remaining),
  };
}

export function useProgramRegistrations(programId: string | undefined) {
  return useQuery({
    queryKey: ["dv", "registration", "payments", programId],
    queryFn: () => list("registration", {
      filter: `_amp_programid_value eq ${programId} and statecode eq 0`,
      select: ["amp_registrationid", "amp_name", "amp_amountdue", "amp_amountpaid", "amp_remaining", "amp_coursefee", "amp_discountamount", "amp_paymentstatus", "amp_source"],
    }),
    enabled: !!programId, staleTime: 30_000,
  });
}
