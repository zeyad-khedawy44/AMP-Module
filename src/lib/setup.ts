// First-run configuration and automatic employee provisioning.
import { MASTER_DATA, STAGES } from "./config";
import { create, get, list, update } from "./dv";
import { bind, C, choiceLabel, type Rec } from "./model";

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
// On first sign-in the employee profile is created from the Dataverse user record. What each user may see and do
// is controlled by Dataverse security roles, assigned by DevOps, not by the app.

export interface SignedInUser { userId: string; fullName: string; upn: string }

export async function provisionEmployee(u: SignedInUser): Promise<Rec> {
  const su: Rec = await get("systemuser", u.userId).catch(() => ({}));
  const fullName = String(su.fullname || u.fullName || u.upn || "Employee").trim();
  // Employee ID must be unique (alternate key). Use the HR employee ID from Entra ID when it is set; otherwise the
  // sign-in name, which is unique in the tenant. It can be corrected later in Profile.
  const employeeNumber = String(su.employeeid || u.upn || su.internalemailaddress || u.userId).trim().slice(0, 100);
  return create("employeeprofile", {
    amp_name: fullName,
    ...bind("userid", "systemuser", u.userId),
    amp_employeenumber: employeeNumber,
    amp_jobtitle: su.title || null,
    amp_phone: su.mobilephone || su.address1_telephone1 || null,
    amp_theme: C("theme", "Terracotta"),
    amp_defaultview: null,
  });
}
