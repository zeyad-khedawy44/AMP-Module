// Marketing CRM and Studio monitoring for a program (Academy and Conference).
// The other apps own this data: creating a program will create the CRM program (lead tracking) and the Studio event.
// The link between the apps is not built yet, so `marketingStudio` is a DEMO source that makes stable sample data
// per program. TODO(DEV): replace `demoSource` with a live source that reads the CRM and Studio records for the program.
import { useQuery } from "@tanstack/react-query";
import type { Rec } from "../model";

export type LeadStatus = "New" | "Contacted" | "Qualified" | "Registered" | "Lost";
export interface Lead { name: string; source: string; status: LeadStatus; createdOn: string; owner: string }
export interface LeadDay { date: string; leads: number; registrations: number }
export interface MarketingSnapshot {
  crmProgramId: string; campaignName: string; status: "Scheduled" | "Live" | "Ended";
  startDate: string; endDate: string; leadTarget: number; registrationTarget: number;
  leads: number; leadsToday: number; qualified: number; registrations: number;
  days: LeadDay[]; sources: { source: string; leads: number }[]; recent: Lead[]; syncedOn: string;
}
export type AssetStatus = "Requested" | "In progress" | "In review" | "Delivered";
export interface StudioAsset { name: string; type: string; quantity: number; status: AssetStatus; dueDate: string; deliveredOn?: string; delayOwner?: "Studio" | "Operations" }
export interface StudioTask { name: string; assignee: string; done: boolean; doneOn?: string }
export type RequestStatus = "Requested" | "Accepted" | "In production" | "Delivered";
export interface StudioSnapshot {
  eventId: string; eventName: string; requestStatus: RequestStatus; requestedOn: string; dueDate: string;
  assets: StudioAsset[]; tasks: StudioTask[]; syncedOn: string;
}
export interface MarketingStudioSource {
  live: boolean;
  marketing(program: Rec): Promise<MarketingSnapshot>;
  studio(program: Rec): Promise<StudioSnapshot>;
}

// ---- Demo source -----------------------------------------------------------------------------------
const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const todayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** Small seeded random generator so each program always shows the same demo figures. */
function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}
const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];
const SOURCES = ["Meta ads", "Google ads", "Website", "WhatsApp", "Referral"];
const FIRST = ["Sara", "Omar", "Nour", "Youssef", "Mariam", "Ahmed", "Layla", "Karim", "Hana", "Mostafa", "Reem", "Tarek"];
const LAST = ["A.", "M.", "S.", "K.", "H.", "N.", "F.", "R."];
const AGENTS = ["Sales agent 1", "Sales agent 2", "Sales agent 3"];

const programId = (p: Rec) => String(p.amp_programid ?? p.amp_programcode ?? "demo");
const programStart = (p: Rec) => (p.amp_startdate ? Date.parse(String(p.amp_startdate).slice(0, 10)) : todayStart() + 30 * DAY);

export const demoSource: MarketingStudioSource = {
  live: false,
  async marketing(p) {
    const r = rng(programId(p) + ":crm");
    const event = programStart(p);
    const duration = Number(p.amp_campaigndurationdays) || 30;
    const start = p.amp_campaignstartdate ? Date.parse(String(p.amp_campaignstartdate).slice(0, 10)) : Math.min(event - duration * DAY, todayStart() - 12 * DAY);
    const end = start + duration * DAY;
    const today = todayStart();
    const leadTarget = Number(p.amp_leadtarget) || 150 + Math.round(r() * 250);
    const registrationTarget = Number(p.amp_registrationtarget) || Number(p.amp_targetcapacity) || Number(p.amp_expectedattendees) || Math.round(leadTarget / 5);
    const elapsed = Math.max(0, Math.min(duration, Math.round((today - start) / DAY) + 1));
    const daily = (leadTarget / duration) * (0.7 + r() * 0.6);
    const days: LeadDay[] = [];
    // Last 14 days of the campaign up to today (an ended campaign shows its final 14 days).
    const windowEnd = Math.max(Math.min(today, end), start + 13 * DAY);
    for (let i = 13; i >= 0; i--) {
      const t = windowEnd - i * DAY;
      const live = t >= start && t <= end;
      const leads = live ? Math.max(0, Math.round(daily * (0.4 + r() * 1.2))) : 0;
      days.push({ date: iso(t), leads, registrations: live ? Math.round(leads * (0.1 + r() * 0.2)) : 0 });
    }
    const leads = Math.round(daily * elapsed);
    const registrations = Math.min(leads, Math.round(leads * (0.12 + r() * 0.12)));
    const qualified = Math.min(leads, registrations + Math.round(leads * (0.15 + r() * 0.15)));
    const weights = SOURCES.map(() => 0.3 + r());
    const sum = weights.reduce((a, b) => a + b, 0);
    const sources = SOURCES.map((source, i) => ({ source, leads: Math.round((leads * weights[i]) / sum) })).sort((a, b) => b.leads - a.leads);
    const statuses: LeadStatus[] = ["New", "New", "Contacted", "Contacted", "Qualified", "Registered", "Lost"];
    const recent: Lead[] = Array.from({ length: Math.min(8, leads) }, (_, i) => ({
      name: `${pick(r, FIRST)} ${pick(r, LAST)}`, source: pick(r, SOURCES), status: pick(r, statuses),
      createdOn: new Date(Date.now() - (i * 5 + Math.round(r() * 4)) * 3_600_000).toISOString(), owner: pick(r, AGENTS),
    }));
    return {
      crmProgramId: `CRM-${String(p.amp_programcode ?? "PRG").replace(/\D/g, "") || "0000"}`,
      campaignName: p.amp_campaignname || `${p.amp_name ?? "Program"} campaign`,
      status: today < start ? "Scheduled" : today > end ? "Ended" : "Live",
      startDate: iso(start), endDate: iso(end), leadTarget, registrationTarget,
      leads, leadsToday: today >= start && today <= end ? days[days.length - 1].leads : 0, qualified, registrations, days, sources, recent,
      syncedOn: new Date(Date.now() - Math.round(r() * 50) * 60_000).toISOString(),
    };
  },
  async studio(p) {
    const r = rng(programId(p) + ":studio");
    const event = programStart(p);
    const today = todayStart();
    const requestedOn = Math.min(today - 10 * DAY, event - 40 * DAY);
    const dueDate = event - 7 * DAY;
    const plan: [string, string, number][] = [
      ["Event poster", "Design", 1], ["Social media posts", "Design", 6], ["Promo reel", "Video", 1],
      ["Instructor / speaker shooting", "Video", 1], ["Landing page banner", "Design", 2], ["Certificate design", "Design", 1],
    ];
    const order: AssetStatus[] = ["Requested", "In progress", "In review", "Delivered"];
    const assets: StudioAsset[] = plan.map(([name, type, quantity], i) => {
      const due = requestedOn + (8 + i * 4 + Math.round(r() * 4)) * DAY;
      // Older due dates are further along; one asset is usually late so the alert shows.
      const ahead = Math.max(0, Math.min(3, Math.round((today - due) / (4 * DAY)) + 2 + Math.round(r() * 1.4 - 0.7)));
      const status = order[ahead];
      const late = status !== "Delivered" && due <= today + DAY;
      return {
        name, type, quantity, status, dueDate: iso(due),
        ...(status === "Delivered" ? { deliveredOn: iso(Math.min(today, due - Math.round(r() * 2) * DAY)) } : {}),
        ...(late ? { delayOwner: r() < 0.6 ? "Studio" as const : "Operations" as const } : {}),
      };
    });
    const taskNames: [string, string][] = [
      ["Brief received and accepted", "Studio lead"], ["Content and copy approved by Operations", "Program operations"],
      ["Shooting scheduled", "Studio producer"], ["Shooting completed", "Studio producer"], ["Design drafts shared", "Studio designer"],
      ["Final assets approved", "Program operations"], ["Assets handed over to Marketing", "Studio lead"],
    ];
    const doneCount = Math.min(taskNames.length, Math.round((assets.filter((a) => a.status === "Delivered").length / assets.length) * taskNames.length) + 1);
    const tasks: StudioTask[] = taskNames.map(([name, assignee], i) => ({ name, assignee, done: i < doneCount, ...(i < doneCount ? { doneOn: iso(requestedOn + (i * 3 + 1) * DAY) } : {}) }));
    const delivered = assets.every((a) => a.status === "Delivered");
    const started = assets.some((a) => a.status !== "Requested");
    return {
      eventId: `STU-${String(p.amp_programcode ?? "PRG").replace(/\D/g, "") || "0000"}`,
      eventName: String(p.amp_name ?? "Program event"),
      requestStatus: delivered ? "Delivered" : started ? "In production" : doneCount > 0 ? "Accepted" : "Requested",
      requestedOn: iso(requestedOn), dueDate: iso(dueDate), assets, tasks,
      syncedOn: new Date(Date.now() - Math.round(r() * 50) * 60_000).toISOString(),
    };
  },
};

/** Request sent to the Marketing and Studio teams when the Academy Manager approves a non-internal program (R4, R5, R11):
 *  the program and the assets it needs (Instructor video shooting, content, script, PDF, media buying, posts, commitment…).
 *  TODO(DEV): the Marketing and Studio apps create their campaign / event from a Power Automate flow on the program
 *  (trigger: Greenlight Approved and Delivery Type is not Fully Internal). Until that flow exists this is a no-op; the app
 *  records the time of the request on the program (amp_launchrequestedon). Template of the brief: TODO(BIZ) from Eng. Eslam. */
export async function requestLaunchSupport(program: Rec, assets: string[]): Promise<void> {
  void program; void assets;
}

/** Instructor contract approval chain (R19): operations owner submits → Dr. Hossam → Eng. Saif → instructor, operations owner in CC.
 *  TODO(DEV): Power Automate email flow; TODO(BIZ): confirm whether Sara is a step. No-op until the flow exists. */
export async function submitContractForApproval(programInstructor: Rec): Promise<void> {
  void programInstructor;
}

/** The source the app reads. TODO(DEV): point this at the live Marketing CRM / Studio source. */
export const marketingStudio: MarketingStudioSource = demoSource;

export function useMarketingStudio(program?: Rec) {
  const id = program?.amp_programid;
  const m = useQuery({ queryKey: ["mkt", id], queryFn: () => marketingStudio.marketing(program!), enabled: !!id, staleTime: 60_000 });
  const s = useQuery({ queryKey: ["studio", id], queryFn: () => marketingStudio.studio(program!), enabled: !!id, staleTime: 60_000 });
  return { marketing: m.data, studio: s.data, isLoading: m.isLoading || s.isLoading, live: marketingStudio.live };
}

/** One number for the stage card: half leads against the program's lead target (live), half Studio tasks done. */
export function monitorProgress(leads: number | undefined, leadTarget: number, s?: StudioSnapshot): number {
  if (leads == null || !s) return 0;
  const leadPct = leadTarget > 0 ? Math.min(1, leads / leadTarget) : 0;
  const taskPct = s.tasks.filter((t) => t.done).length / Math.max(1, s.tasks.length);
  return Math.round(((leadPct + taskPct) / 2) * 100);
}
