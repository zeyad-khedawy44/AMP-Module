// First-run configuration and employee registration.
import { MASTER_DATA, POSITIONS, STAGES, POS, OPERATIONS_GROUP, CAN_CREATE_PROGRAM } from "./config";
import { create, list, update } from "./dv";
import { bind, C, choiceValue, v, type Rec } from "./model";

export async function seedConfiguration(onProgress?: (msg: string) => void) {
  const say = (m: string) => onProgress?.(m);
  const existingStages = await list("stagedefinition");
  if (existingStages.length === 0) {
    say("Creating the 8 lifecycle stages…");
    const created: Rec[] = [];
    for (const st of STAGES) {
      created.push(await create("stagedefinition", {
        amp_name: st.name, amp_shortname: st.short, amp_sequence: st.seq, amp_purpose: st.purpose, amp_ownerpositions: st.owners, amp_requirement: st.requirement,
      }));
    }
    for (let i = 0; i < created.length - 1; i++) {
      await update("stagedefinition", created[i].amp_stagedefinitionid, bind("nextstageid", "stagedefinition", created[i + 1].amp_stagedefinitionid));
    }
  }
  const existingPos = new Set((await list("position")).map((p) => v(p, "name")));
  say("Creating the 20 Positions…");
  for (const p of POSITIONS) {
    if (existingPos.has(p.name)) continue;
    await create("position", {
      amp_name: p.name,
      amp_description: p.description,
      amp_visiblemodules: p.modules.map((m) => choiceValue("module", m)).join(","),
      amp_coreactions: p.actions.join("\n"),
      amp_cancreateprogram: CAN_CREATE_PROGRAM.includes(p.name),
      amp_isoperations: OPERATIONS_GROUP.includes(p.name),
      amp_ismanager: p.name === POS.AM,
      amp_hasoverride: false,
    });
  }
  say("Loading master data…");
  const md = await list("masterdata");
  const key = (cat: number, name: string) => `${cat}|${name.toLowerCase()}`;
  const have = new Set(md.map((m) => key(m.amp_category, m.amp_name)));
  for (const [cat, values] of Object.entries(MASTER_DATA)) {
    const c = C("masterdatacategory", cat);
    let order = 1;
    for (const val of values) {
      if (!have.has(key(c, val))) await create("masterdata", { amp_name: val, amp_category: c, amp_sortorder: order });
      order++;
    }
  }
  say("Configuration ready.");
}

export interface Registration {
  fullName: string;
  emailUser: string;
  employeeId: string;
  department: number;
  primaryPositionId: string;
  jobTitle?: string;
  phone?: string;
  theme?: number;
}

export const EMAIL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,61}[A-Za-z0-9])?$/;

export async function registerEmployee(userId: string, r: Registration) {
  if (!r.fullName.trim() || !r.emailUser.trim() || !r.employeeId.trim() || !r.department || !r.primaryPositionId)
    throw new Error("Full Name, Academy Email, Employee ID, Department and Primary Position are required");
  if (!EMAIL_RE.test(r.emailUser) || r.emailUser.length < 2 || r.emailUser.length > 63) throw new Error("Enter a valid Andalusia email username");
  const dup = await list("employeeprofile", { filter: `amp_employeenumber eq '${r.employeeId.replace(/'/g, "''")}'` });
  if (dup.length) throw new Error("This Employee ID is already registered");
  await create("employeeprofile", {
    amp_name: r.fullName.trim(),
    ...bind("userid", "systemuser", userId),
    amp_employeenumber: r.employeeId.trim(),
    amp_department: r.department,
    amp_jobtitle: r.jobTitle || null,
    amp_phone: r.phone || null,
    amp_theme: r.theme ?? C("theme", "Terracotta"),
    amp_defaultview: null,
  });
  await create("employeeposition", {
    amp_name: `${r.fullName.trim()} · primary`,
    ...bind("userid", "systemuser", userId),
    ...bind("positionid", "position", r.primaryPositionId),
    amp_isprimary: true,
    amp_isactive: true,
  });
}
