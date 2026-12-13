// First-run configuration and automatic employee provisioning.
import { MASTER_DATA, POSITIONS, STAGES, POS, OPERATIONS_GROUP, CAN_CREATE_PROGRAM } from "./config";
import { SHARED_POSITIONS } from "./conference/config";
import { create, get, list, update } from "./dv";
import { bind, C, choiceLabel, choiceValue, lid, v, type Rec } from "./model";
import { notifyUser } from "./workflow";

export async function seedConfiguration(onProgress?: (msg: string) => void) {
  const say = (m: string) => onProgress?.(m);
  const existingStages = (await list("stagedefinition")).filter((d) => choiceLabel("entity", d.amp_entity) !== "Conference");
  if (existingStages.length === 0) {
    say("Creating the 8 lifecycle stages…");
    const created: Rec[] = [];
    for (const st of STAGES) {
      created.push(await create("stagedefinition", {
        amp_name: st.name, amp_shortname: st.short, amp_sequence: st.seq, amp_purpose: st.purpose, amp_ownerpositions: st.owners, amp_requirement: st.requirement,
        amp_entity: C("entity", "Academy"), amp_gatemode: C("gatemode", "Sequential"),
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
      amp_entity: C("entity", SHARED_POSITIONS.includes(p.name) ? "Shared" : "Academy"),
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
      if (!have.has(key(c, val))) await create("masterdata", { amp_name: val, amp_category: c, amp_sortorder: order, amp_entity: C("entity", "Shared") });
      order++;
    }
  }
  say("Configuration ready.");
}

// ---- Automatic employee provisioning ---------------------------------------
// Users sign in with their Microsoft (Entra ID) account through Power Apps; there is no separate registration.
// On first sign-in the employee profile is created from the Dataverse user record. The Academy Manager then
// assigns Positions in Administration -> Employee Registry. While nobody holds the Academy Manager Position,
// the first person to sign in receives it, so the app always has someone who can administer it.

export interface SignedInUser { userId: string; fullName: string; upn: string }

export async function provisionEmployee(u: SignedInUser, positions: Rec[]): Promise<Rec> {
  const su: Rec = await get("systemuser", u.userId).catch(() => ({}));
  const fullName = String(su.fullname || u.fullName || u.upn || "Employee").trim();
  // Employee ID must be unique (alternate key). Use the HR employee ID from Entra ID when it is set; otherwise the
  // sign-in name, which is unique in the tenant. It can be corrected later in Profile.
  const employeeNumber = String(su.employeeid || u.upn || su.internalemailaddress || u.userId).trim().slice(0, 100);
  const profile = await create("employeeprofile", {
    amp_name: fullName,
    ...bind("userid", "systemuser", u.userId),
    amp_employeenumber: employeeNumber,
    amp_jobtitle: su.title || null,
    amp_phone: su.mobilephone || su.address1_telephone1 || null,
    amp_theme: C("theme", "Terracotta"),
    amp_defaultview: null,
  });

  const managerPos = positions.find((p) => v(p, "name") === POS.AM);
  const managers = managerPos
    ? await list("employeeposition", { filter: `_amp_positionid_value eq ${managerPos.amp_positionid} and amp_isactive eq true and statecode eq 0` })
    : [];
  if (managerPos && managers.length === 0) {
    await create("employeeposition", {
      amp_name: `${fullName} · primary`,
      ...bind("userid", "systemuser", u.userId),
      ...bind("positionid", "position", managerPos.amp_positionid),
      amp_isprimary: true,
      amp_isactive: true,
    });
  } else {
    const ids = [...new Set(managers.map((m) => lid(m, "userid")).filter(Boolean) as string[])];
    await Promise.all(ids.map((id) => notifyUser(id, `New employee: ${fullName}`,
      `${fullName} signed in to the Academy WMS for the first time and has no Position yet. Assign one in Administration → Employee Registry.`,
    ).catch(() => undefined)));
  }
  return profile;
}
