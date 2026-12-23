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

// ---- Lead numbers from the Marketing & Recruitment leads table (cre75_actions) ----------
const BOOKED = 431350000; // cre75_booked = Booked
export interface LeadStats { total: number; reached: number; notReached: number; booked: number; enrolled: number; lastLeadOn?: string }

export async function leadStats(courseName: string): Promise<LeadStats> {
  const rows = await list("cre75_actions", {
    select: ["cre75_lastcallstatus", "cre75_booked", "cre75_isenrolled", "createdon"],
    filter: `cre75_coursename eq '${odataStr(courseName)}'`,
  });
  const callLabel = (r: Rec) => String(r["cre75_lastcallstatus@OData.Community.Display.V1.FormattedValue"] ?? r.cre75_lastcallstatus ?? "");
  const last = rows.map((r) => String(r.createdon ?? "")).filter(Boolean).sort().pop();
  return {
    total: rows.length,
    reached: rows.filter((r) => /^reached$/i.test(callLabel(r))).length,
    notReached: rows.filter((r) => /not reached/i.test(callLabel(r))).length,
    booked: rows.filter((r) => Number(r.cre75_booked) === BOOKED).length,
    enrolled: rows.filter((r) => r.cre75_isenrolled === true).length,
    lastLeadOn: last,
  };
}

export function useLeadStats(courseName: string | undefined, enabled: boolean) {
  return useQuery({ queryKey: ["mr", "leads", courseName], queryFn: () => leadStats(courseName!), enabled: enabled && !!courseName, staleTime: 60_000 });
}
