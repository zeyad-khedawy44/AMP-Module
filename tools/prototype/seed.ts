// Stakeholder prototype only: builds the demo data the first time the prototype opens (and after "Reset demo data").
// Every conference is created and moved through its stages with the app's own engine (createConference, logActivity,
// completeConfStage, registerAttendee, recordScan, recordSurvey, saveTotals…), so stages, checks and totals behave
// exactly as in the real app. All names, companies and figures are invented sample data.
import { CONF_MASTER_DATA, CONF_STAGES } from "../../src/lib/conference/config";
import * as E from "../../src/lib/conference/engine";
import { MASTER_DATA } from "../../src/lib/config";
import { create, list, update } from "../../src/lib/dv";
import { bind, C, lid, type Rec } from "../../src/lib/model";
import type { Session } from "../../src/lib/session";
import type { Ref } from "../../src/lib/workflow";
import { DEMO_USER_ID, pauseSaving, putRow, saveNow } from "./mock-data";

// ---- Dates relative to the day the prototype is first opened -------------------------------
const T0 = new Date(); T0.setHours(0, 0, 0, 0);
const day = (n: number) => { const d = new Date(T0); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const at = (date: string, hh: number, mm = 0) => new Date(`${date}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00`).toISOString();
const when = (n: number, hh = 11) => at(day(n), hh);

// Deterministic pseudo-random numbers so every visitor gets the same demo
let seedN = 20261216;
const rnd = () => { seedN = (seedN * 1103515245 + 12345) % 2147483648; return seedN / 2147483648; };
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

const s = { userId: DEMO_USER_ID, fullName: "Mona Adel", upn: "conference.manager@demo.local", entities: ["Conference"] } as unknown as Session;
let ref: Ref;
const md: Record<string, Record<string, string>> = {};
const mdId = (cat: string, name: string) => { const id = md[cat]?.[name]; if (!id) throw new Error(`Master data missing: ${cat} / ${name}`); return id; };
const P: Record<string, Rec> = {}; // people by key
const V: Record<string, Rec> = {}; // venues by key

// ---- Reference data ----------------------------------------------------------------------
const COLLEAGUES = [
  [DEMO_USER_ID, "Mona Adel", "Conference Manager"],
  ["7d3c2a10-0000-4000-8000-00000000d002", "Omar Fathy", "Sponsorship Officer"],
  ["7d3c2a10-0000-4000-8000-00000000d003", "Sara Nabil", "Registration Officer"],
  ["7d3c2a10-0000-4000-8000-00000000d004", "Karim Saeed", "Venue & Logistics Officer"],
];
const CUR = { EGP: "7d3c2a10-0000-4000-8000-0000000c0001", SAR: "7d3c2a10-0000-4000-8000-0000000c0002" };

async function reference() {
  for (const [id, name, title] of COLLEAGUES) {
    putRow("systemusers", { systemuserid: id, fullname: name, internalemailaddress: `${name.toLowerCase().replace(" ", ".")}@demo.local`, domainname: `${name.toLowerCase().replace(" ", ".")}@demo.local`, title, isdisabled: false, statecode: 0 });
  }
  putRow("transactioncurrencies", { transactioncurrencyid: CUR.EGP, isocurrencycode: "EGP", currencyname: "Egyptian Pound", currencysymbol: "E£", statecode: 0 });
  putRow("transactioncurrencies", { transactioncurrencyid: CUR.SAR, isocurrencycode: "SAR", currencyname: "Saudi Riyal", currencysymbol: "SAR", statecode: 0 });

  for (const st of CONF_STAGES) {
    await create("stagedefinition", {
      amp_name: st.name, amp_shortname: st.short, amp_sequence: st.seq, amp_purpose: st.purpose, amp_ownerpositions: st.owners, amp_requirement: st.requirement,
      amp_entity: C("entity", "Conference"), amp_gatemode: C("gatemode", "Prerequisites"), amp_isoptional: !!st.optional, amp_isongoing: !!st.ongoing,
      amp_completionrule: st.rule, amp_prerequisites: st.prerequisites.join(","),
    });
  }
  ref = { stages: (await list("stagedefinition")).sort((a, b) => a.amp_sequence - b.amp_sequence) };

  const lists: [string, string[], string][] = [
    ...Object.entries(MASTER_DATA).map(([k, v]) => [k, v, "Shared"] as [string, string[], string]),
    ...Object.entries(CONF_MASTER_DATA).map(([k, v]) => [k, v, "Conference"] as [string, string[], string]),
    ["Specialties", ["Pediatrics", "Cardiology", "Pain Medicine", "Endocrinology", "Dermatology", "Orthopedics", "Neurology", "Oncology"], "Shared"],
  ];
  for (const [cat, values, ent] of lists) {
    md[cat] ??= {};
    let order = 1;
    for (const v of values) {
      if (md[cat][v]) continue;
      const r = await create("masterdata", { amp_name: v, amp_category: C("masterdatacategory", cat), amp_sortorder: order++, amp_entity: C("entity", ent) });
      md[cat][v] = r.amp_masterdataid;
    }
  }
  await create("employeeprofile", {
    amp_name: "Mona Adel", ...bind("userid", "systemuser", DEMO_USER_ID), amp_employeenumber: "DEMO-001", amp_jobtitle: "Conference Manager",
    amp_department: C("department", "Operations"), amp_phone: "+20 100 000 0001", amp_theme: C("theme", "Terracotta"), amp_defaultview: C("module", "Conferences"),
  });
}

// ---- People and venues ----------------------------------------------------------------------
async function person(key: string, name: string, types: string[], o: Rec = {}) {
  const r = await create("person", {
    amp_name: name, amp_persontypes: types.map((t) => C("persontype", t)).join(","),
    amp_title: o.title ?? null, amp_organization: o.org ?? null, amp_email: o.email ?? `${key}@example.com`, amp_phone: o.phone ?? null,
    amp_country: C("country", o.country ?? "Egypt"), amp_city: o.city ?? null, amp_linkedin: o.linkedin ?? null, amp_notes: o.notes ?? null,
    ...(o.specialty ? bind("specialtyid", "masterdata", mdId("Specialties", o.specialty)) : {}),
    ...(o.vendorcat ? bind("vendorcategoryid", "masterdata", mdId("Cost Categories", o.vendorcat)) : {}),
  });
  P[key] = r; return r;
}

const SPEAKERS: [string, string, string, string, string, string][] = [
  // key, name, title, organisation, specialty, city/country
  ["sp1", "Dr. Ahmed Mansour", "Professor of Pediatrics", "Nile University Hospital", "Pediatrics", "Cairo|Egypt"],
  ["sp2", "Dr. Rania El-Sherif", "Consultant Neonatologist", "Delta Children's Hospital", "Pediatrics", "Mansoura|Egypt"],
  ["sp3", "Dr. Youssef Kamal", "Pediatric Intensivist", "Cairo Medical Center", "Pediatrics", "Cairo|Egypt"],
  ["sp4", "Dr. Hala Fawzy", "Associate Professor", "Alexandria Faculty of Medicine", "Pediatrics", "Alexandria|Egypt"],
  ["sp5", "Dr. Tarek Abdelaziz", "Consultant Cardiologist", "Heart Care Institute", "Cardiology", "Cairo|Egypt"],
  ["sp6", "Dr. Nadia Saleh", "Interventional Cardiologist", "Coastal Heart Hospital", "Cardiology", "Alexandria|Egypt"],
  ["sp7", "Dr. Khaled Barakat", "Electrophysiologist", "Gulf Heart Center", "Cardiology", "Riyadh|KSA"],
  ["sp8", "Dr. Mariam Lotfy", "Heart Failure Specialist", "Heart Care Institute", "Cardiology", "Cairo|Egypt"],
  ["sp9", "Dr. Sherif Hamdy", "Professor of Anaesthesia and Pain", "Pyramid University Hospital", "Pain Medicine", "Giza|Egypt"],
  ["sp10", "Dr. Dina Radwan", "Pain Medicine Consultant", "Nile Pain Clinic", "Pain Medicine", "Cairo|Egypt"],
  ["sp11", "Dr. Omar Zaki", "Interventional Pain Specialist", "Delta Spine Center", "Pain Medicine", "Tanta|Egypt"],
  ["sp12", "Dr. Salma Nour", "Palliative Care Consultant", "Hope Oncology Center", "Pain Medicine", "Cairo|Egypt"],
  ["sp13", "Dr. Faisal Al-Harbi", "Consultant Endocrinologist", "Riyadh Diabetes Center", "Endocrinology", "Riyadh|KSA"],
  ["sp14", "Dr. Noura Al-Qahtani", "Diabetologist", "Jeddah Metabolic Clinic", "Endocrinology", "Jeddah|KSA"],
  ["sp15", "Dr. Abdullah Al-Otaibi", "Professor of Medicine", "Red Sea Medical University", "Endocrinology", "Jeddah|KSA"],
  ["sp16", "Dr. Reem Al-Shammari", "Pediatric Endocrinologist", "Riyadh Children's Hospital", "Endocrinology", "Riyadh|KSA"],
  ["sp17", "Dr. Hesham Gaber", "Consultant Dermatologist", "Skin Health Institute", "Dermatology", "Cairo|Egypt"],
  ["sp18", "Dr. Lama Al-Dosari", "Dermatology Consultant", "Jeddah Skin Center", "Dermatology", "Jeddah|KSA"],
  ["sp19", "Dr. Waleed Fahmy", "Orthopedic Surgeon", "Giza Bone & Joint Center", "Orthopedics", "Giza|Egypt"],
  ["sp20", "Dr. Amira Said", "Sports Medicine Consultant", "Giza Bone & Joint Center", "Orthopedics", "Giza|Egypt"],
];
const SPONSORS: [string, string, string][] = [
  ["s1", "Nilecare Pharma", "Egypt"], ["s2", "Delta Medical Supplies", "Egypt"], ["s3", "Horus Biotech", "Egypt"], ["s4", "Red Sea Diagnostics", "Egypt"],
  ["s5", "Al-Noor Devices", "Egypt"], ["s6", "Sinai Health Products", "Egypt"], ["s7", "Riyadh MedTech", "KSA"], ["s8", "Gulf Pharma Labs", "KSA"],
];
const VENDORS: [string, string, string, string][] = [
  ["v1", "PrintHub Cairo", "Production", "Egypt"], ["v2", "StageCraft Events", "Production", "Egypt"], ["v3", "Bright AV Solutions", "Audio-visual (screens, stage, sound)", "Egypt"],
  ["v4", "Giftory Promotions", "Giveaways", "Egypt"], ["v5", "Nile Travel Agency", "Speaker tickets, accommodation, transport and fees", "Egypt"],
  ["v6", "Royal Catering Co.", "Catering and extra coffee breaks", "Egypt"], ["v7", "Pixel Studio Media", "Pre-conference filming and video editing", "Egypt"],
  ["v8", "WebNest Agency", "Conference website", "Egypt"], ["v9", "Najd Events Supplies", "Production", "KSA"], ["v10", "Riyadh AV Rentals", "Audio-visual (screens, stage, sound)", "KSA"],
];

async function peopleAndVenues() {
  for (const [key, name, title, org, spec, place] of SPEAKERS) {
    const [city, country] = place.split("|");
    const types = key === "sp1" || key === "sp9" ? ["Speaker", "Board member", "Doctor"] : key === "sp5" ? ["Speaker", "Chair / Moderator", "Doctor"] : ["Speaker", "Doctor"];
    await person(key, name, types, { title, org, specialty: spec, city, country, linkedin: `https://www.linkedin.com/in/demo-${key}` });
  }
  for (const [key, name, country] of SPONSORS) await person(key, name, ["Sponsor"], { org: name, country, city: country === "KSA" ? "Riyadh" : "Cairo", email: `partnerships@${key}.example.com`, phone: country === "KSA" ? "+966 11 000 0000" : "+20 2 0000 0000" });
  for (const [key, name, cat, country] of VENDORS) await person(key, name, ["Vendor"], { org: name, country, city: country === "KSA" ? "Riyadh" : "Cairo", vendorcat: cat, email: `sales@${key}.example.com` });
  // Partner doctors and venue contacts
  await person("pd1", "Dr. Hany Mostafa", ["Partner", "Doctor"], { title: "Head of Cardiology", org: "Delta Cardiology Group", specialty: "Cardiology", city: "Alexandria" });
  await person("pd2", "Dr. Laila Hassan", ["Partner", "Doctor"], { title: "Consultant Neurologist", org: "Private practice", specialty: "Neurology", city: "Cairo" });
  await person("vc1", "Ayman Rizk", ["Venue contact"], { title: "Events Sales Manager", org: "Nile View Convention Center", city: "Cairo" });
  await person("vc2", "Hoda Samir", ["Venue contact"], { title: "MICE Manager", org: "Alexandria Bay Hotel", city: "Alexandria" });
  await person("vc3", "Mahmoud Adly", ["Venue contact"], { title: "Banqueting Manager", org: "Pyramids Grand Hotel", city: "Giza" });
  await person("vc4", "Fahad Al-Mutairi", ["Venue contact"], { title: "Conference Coordinator", org: "Riyadh Crown Conference Hall", city: "Riyadh", country: "KSA" });
  await person("vc5", "Hind Al-Zahrani", ["Venue contact"], { title: "Events Manager", org: "Jeddah Corniche Hotel", city: "Jeddah", country: "KSA" });

  const sockets = JSON.stringify([[0, 3], [0, 8], [0, 13], [0, 18], [0, 23], [20, 3], [20, 8], [20, 13], [20, 18]]);
  const venue = async (key: string, name: string, type: string, country: string, city: string, contact: string, dims: number[] | null) => {
    V[key] = await create("venue", {
      amp_name: name, amp_venuetype: C("venuetype", type), amp_country: C("country", country), amp_city: city, amp_address: `${city} (demo address)`,
      ...bind("contactpersonid", "person", P[contact].amp_personid), amp_phone: country === "KSA" ? "+966 12 000 0000" : "+20 3 000 0000", amp_email: `events@${key}.example.com`,
      ...(dims ? { amp_hallwidth: dims[0], amp_halldepth: dims[1], amp_expowidth: dims[2], amp_expodepth: dims[3], amp_sockets: sockets, amp_powernotes: "Floor sockets every 5 m along both long walls." } : {}),
    });
  };
  await venue("nv", "Nile View Convention Center", "Venue", "Egypt", "Cairo", "vc1", [30, 40, 20, 30]);
  await venue("ab", "Alexandria Bay Hotel", "Hotel and venue", "Egypt", "Alexandria", "vc2", [25, 35, 20, 25]);
  await venue("pg", "Pyramids Grand Hotel", "Hotel and venue", "Egypt", "Giza", "vc3", [28, 36, 20, 30]);
  await venue("rc", "Riyadh Crown Conference Hall", "Venue", "KSA", "Riyadh", "vc4", [32, 45, 20, 30]);
  await venue("jc", "Jeddah Corniche Hotel", "Hotel and venue", "KSA", "Jeddah", "vc5", [26, 34, 20, 25]);
  await venue("ch", "Cairo Garden Hotel", "Hotel", "Egypt", "Cairo", "vc1", null);
}

// ---- Partners and the Board ------------------------------------------------------------------
async function partner(name: string, type: string, o: Rec) {
  return create("partner", {
    amp_name: name, amp_entity: C("entity", "Conference"), amp_clienttype: C("clienttype", o.retention ? "Retention" : "Acquisition"), amp_isreturning: !!o.retention,
    ...bind("partnertypeid", "masterdata", mdId("Partner Types", type)), ...(o.person ? bind("personid", "person", P[o.person].amp_personid) : {}),
    ...bind("specialtyid", "masterdata", mdId("Specialties", o.specialty)), amp_country: C("country", o.country ?? "Egypt"), amp_city: o.city,
    amp_contactperson: o.contact ?? null, amp_defaultsharetype: C("partnersharetype", "Percentage"), amp_defaultsharepercent: o.share ?? 10,
  });
}
async function partnerActivity(p: Rec, outcome: "Yes" | "No" | "Follow-up", daysAgo: number, text: string, type = "Physical Location", followUpIn?: number) {
  await E.logActivity(undefined, { kind: "partner", id: p.amp_partnerid }, {
    amp_name: text, amp_activityoutcome: C("activityoutcome", outcome), amp_visittype: C("visittype", type), amp_visitdate: when(-daysAgo, 10 + (daysAgo % 6)),
    ...(outcome === "Follow-up" ? { amp_followupdate: day(followUpIn ?? 7) } : {}), amp_notes: null,
  });
}
async function yesOf(p: Rec) {
  const v = await list("visit", { filter: `_amp_partnerid_value eq ${p.amp_partnerid}` });
  return v.filter((x) => x.amp_activityoutcome === C("activityoutcome", "Yes") && !lid(x, "programid")).sort((a, b) => String(b.amp_visitdate).localeCompare(String(a.amp_visitdate)))[0];
}

// ---- Conference building blocks ------------------------------------------------------------------
type Cb = E.ConfBundle;
const reload = (id: string) => E.loadConf(id, ref);
async function complete(id: string, ...seqs: number[]) { for (const seq of seqs) await E.completeConfStage(s, ref, await reload(id), seq); }

async function faculty(cb: Cb, key: string, role: string, outcome: "Yes" | "No" | "Follow-up" | null, o: Rec = {}) {
  const pr = P[key];
  const r = await create("programinstructor", {
    amp_name: pr.amp_name, ...E.childFixed(cb.program), ...bind("personid", "person", pr.amp_personid),
    amp_role: C("facultyrole", role), amp_confirmationstatus: C("confirmationstatus", "Invited"), amp_needstravel: !!o.travel,
    ...(o.workshop ? bind("workshopid", "workshop", o.workshop) : {}), ...(o.fee ? { amp_fee: o.fee } : {}),
  });
  if (outcome) {
    await E.logActivity(cb.program, { kind: "faculty", id: r.amp_programinstructorid }, {
      amp_name: outcome === "Yes" ? "Accepted the invitation to speak" : outcome === "No" ? "Declined: clinic commitments on those dates" : "Interested; will confirm after checking the schedule",
      amp_activityoutcome: C("activityoutcome", outcome), amp_visittype: C("visittype", pick(["Phone Call", "Email", "Online Meeting"])),
      amp_visitdate: when(o.ago ? -o.ago : -20), ...(outcome === "Follow-up" ? { amp_followupdate: day(5) } : {}),
    });
  }
  return r;
}

async function agenda(cb: Cb, speakerIds: string[], halls = ["Main Hall", "Hall B"]) {
  const lectures = ["Latest guidelines and what changed this year", "Case-based review: difficult decisions", "Evidence update: the trials that matter",
    "Practical approach in the clinic", "Complications: prevention and management", "Future directions and new technologies", "Debate: when to refer"];
  const st = (n: string) => mdId("Session Types", n);
  let k = 0;
  for (const [di, d] of cb.eventdays.entries()) {
    const date = String(d.amp_date).slice(0, 10);
    const slots: [number, number, number, number, string, string][] = di === 0
      ? [[9, 0, 9, 30, "Opening", "Opening ceremony and welcome"], [9, 30, 10, 15, "Lecture", ""], [10, 15, 11, 0, "Lecture", ""], [11, 0, 11, 30, "Break", "Coffee break and exhibition"],
        [11, 30, 12, 30, "Panel", "Panel discussion: practice across the region"], [12, 30, 13, 30, "Break", "Lunch"], [13, 30, 14, 15, "Lecture", ""]]
      : [[9, 0, 9, 45, "Lecture", ""], [9, 45, 10, 30, "Lecture", ""], [10, 30, 11, 0, "Break", "Coffee break and exhibition"], [11, 0, 12, 0, "Panel", "Expert panel: questions from the floor"],
        [12, 0, 13, 0, "Break", "Lunch"], [13, 0, 13, 30, "Closing", "Closing remarks and certificates"]];
    for (const [h1, m1, h2, m2, type, title] of slots) {
      const sp = type === "Break" ? undefined : speakerIds[k++ % speakerIds.length];
      await create("deliverysession", {
        amp_name: title || lectures[k % lectures.length], ...bind("programid", "program", cb.program.amp_programid), amp_start: at(date, h1, m1), amp_end: at(date, h2, m2),
        ...bind("sessiontypeid", "masterdata", st(type)), amp_hall: type === "Panel" ? halls[1] ?? halls[0] : halls[0], ...bind("eventdayid", "eventday", d.amp_eventdayid),
        ...(sp ? bind("programinstructorid", "programinstructor", sp) : {}), amp_sessionstatus: C("sessionstatus", E.todayIso() > date ? "Completed" : "Scheduled"),
      });
    }
  }
}

async function workshop(cb: Cb, name: string, dayIdx: number, h: number, desc: string, cap = 25) {
  const d = cb.eventdays[dayIdx]; const date = String(d.amp_date).slice(0, 10);
  return create("workshop", {
    amp_name: name, ...E.childFixed(cb.program), amp_description: desc, amp_topics: "Hands-on stations; case discussions; assessment at the end",
    ...bind("eventdayid", "eventday", d.amp_eventdayid), amp_start: at(date, h), amp_end: at(date, h + 3), amp_hall: `Workshop room ${dayIdx + 1}`, amp_targetcapacity: cap,
  });
}

async function permit(cb: Cb, type: "Accreditation" | "Licence", status: string, o: Rec) {
  const body = type === "Accreditation" ? mdId("Accrediting Bodies", "Accrediting body (to confirm)") : mdId("Licensing Bodies", "Licensing authority (to confirm)");
  const r = await create("permit", {
    amp_name: `${type} · ${cb.program.amp_name}`, ...E.childFixed(cb.program), amp_permittype: C("permittype", type), ...bind("issuingbodyid", "masterdata", body),
    amp_permitstatus: C("permitstatus", status), amp_fee: o.fee, amp_hours: type === "Accreditation" ? o.hours ?? 12 : null, amp_reference: o.ref ?? null,
    amp_submittedon: o.submitted ?? null, amp_paidon: o.paid ?? null, amp_obtainedon: o.obtained ?? null,
  });
  await E.ensurePermitFeeLine(await reload(cb.program.amp_programid), r);
  return r;
}

async function packages(cb: Cb, prices: [number, number, number]) {
  const out: Record<string, Rec> = {};
  const defs: [string, number, number, number, string, number][] = [
    ["Platinum", prices[0], 6, 4, "Largest booth near the main hall entrance; logo on backdrop, bags and website; 10-minute symposium slot", 1],
    ["Gold", prices[1], 4, 3, "Booth in the main exhibition; logo on backdrop and website; 4 delegate passes", 3],
    ["Silver", prices[2], 3, 3, "Standard booth; logo on website; 2 delegate passes", 6],
  ];
  for (const [n, price, w, d, benefits, qty] of defs) out[n] = await create("sponsorpackage", { amp_name: n, ...E.childFixed(cb.program), amp_price: price, amp_boothwidth: w, amp_boothdepth: d, amp_benefits: benefits, amp_quantityavailable: qty });
  return out;
}

/** Make sure a sponsor company has a sponsorship row on this conference (imported ones already exist). */
async function sponsorRow(cb: Cb, key: string) {
  const sp = P[key];
  const have = (await list("sponsorship", { filter: `_amp_programid_value eq ${cb.program.amp_programid} and _amp_sponsorid_value eq ${sp.amp_personid}` }))[0];
  if (have) return have;
  return create("sponsorship", { amp_name: sp.amp_name, ...E.childFixed(cb.program), ...bind("sponsorid", "person", sp.amp_personid), amp_source: C("sponsorshipsource", "New"), amp_sponsorshipstatus: C("sponsorshipstatus", "Not contacted") });
}
async function sponsorActivity(cb: Cb, row: Rec, outcome: "Yes" | "No" | "Follow-up", amount?: number, ago = 15) {
  await E.logActivity(cb.program, { kind: "sponsorship", id: row.amp_sponsorshipid }, {
    amp_name: outcome === "Yes" ? "Signed the sponsorship agreement" : outcome === "No" ? "No budget left this year" : "Reviewing the packages with their marketing team",
    amp_activityoutcome: C("activityoutcome", outcome), amp_visittype: C("visittype", pick(["Physical Location", "Phone Call", "Email"])), amp_visitdate: when(-ago),
    ...(outcome === "Yes" ? { amp_amount: amount } : {}), ...(outcome === "Follow-up" ? { amp_followupdate: day(4) } : {}),
  });
}
async function placeBooths(cb: Cb, pkgs: Record<string, Rec>, rows: [Rec, string, boolean][], leaveLast = false) {
  for (const [i, [row, pkg, power]] of rows.entries()) {
    const p = pkgs[pkg]; const w = p.amp_boothwidth, d = p.amp_boothdepth;
    const place = !(leaveLast && i === rows.length - 1);
    await update("sponsorship", row.amp_sponsorshipid, {
      ...bind("sponsorpackageid", "sponsorpackage", p.amp_sponsorpackageid), amp_boothwidth: w, amp_boothdepth: d, amp_needspower: power,
      ...(place ? { amp_boothx: i % 2 === 0 ? 0.5 : 20 - 0.5 - w, amp_boothy: 1 + Math.floor(i / 2) * 5 } : {}),
    });
  }
}

async function venueOption(cb: Cb, venueKey: string, price: number, outcome: "Yes" | "No" | "Follow-up" | null, ago = 30) {
  const o = await E.createVenueOption({ amp_name: V[venueKey].amp_name, ...E.childFixed(cb.program), ...bind("venueid", "venue", V[venueKey].amp_venueid), amp_price: price, amp_optionstatus: C("venueoptionstatus", "Considering") });
  if (outcome) {
    await E.logActivity(cb.program, { kind: "venueoption", id: o.amp_venueoptionid }, {
      amp_name: outcome === "Yes" ? "Site visit done; venue available on our dates" : outcome === "No" ? "Not available on our dates" : "Waiting for the revised quotation",
      amp_activityoutcome: C("activityoutcome", outcome), amp_visittype: C("visittype", "Physical Location"), amp_visitdate: when(-ago), ...(outcome === "Follow-up" ? { amp_followupdate: day(3) } : {}),
    });
  }
  return o;
}

async function prices(cb: Cb, fees: [number, number, number], workshopFee: number) {
  const cats: [string, number][] = [["Doctor", fees[0]], ["Nurse", fees[1]], ["Student", fees[2]]];
  for (const [cat, fee] of cats) {
    await create("pricelist", { amp_name: `Conference · ${cat}`, ...E.childFixed(cb.program), ...bind("categoryid", "masterdata", mdId("Attendee Categories", cat)), amp_fee: fee,
      amp_groupmin: cat === "Doctor" ? 5 : null, amp_groupdiscount: cat === "Doctor" ? 10 : null, amp_combinedrule: C("combinedrule", "Add fees") });
  }
  for (const w of cb.workshops) await create("pricelist", { amp_name: `${w.amp_name} · all categories`, ...E.childFixed(cb.program), ...bind("workshopid", "workshop", w.amp_workshopid), amp_fee: workshopFee, amp_combinedrule: C("combinedrule", "Add fees") });
}

const FIRST = ["Ahmed", "Mohamed", "Mahmoud", "Mostafa", "Youssef", "Omar", "Ali", "Hassan", "Karim", "Tamer", "Amr", "Islam", "Sherif", "Hany", "Walid", "Fatma", "Nour", "Aya", "Mariam", "Salma", "Yasmin", "Dina", "Heba", "Rana", "Mai", "Nada", "Sara", "Reem", "Abdulrahman", "Faisal", "Saud", "Noura", "Lama", "Hessa"];
const LAST = ["Ibrahim", "Hassan", "Mahmoud", "Ali", "Saleh", "Farouk", "Mostafa", "Nabil", "Adel", "Gamal", "Fouad", "Shawky", "Ragab", "Lotfy", "Zaki", "Helmy", "Ashour", "Badr", "Al-Harbi", "Al-Qahtani", "Al-Otaibi", "Al-Ghamdi", "Al-Zahrani"];
let regN = 0;
async function registrations(cb: Cb, n: number, o: { paidShare: number; workshops?: number; ksa?: boolean }) {
  const cats = ["Doctor", "Doctor", "Doctor", "Doctor", "Doctor", "Doctor", "Doctor", "Nurse", "Nurse", "Student"];
  const sources = ["Marketing CRM", "Marketing CRM", "Marketing CRM", "Manual entry", "Upload", "Walk-in"];
  const methods = ["Online Payment", "Bank Transfer", "Corporate Invoice", "Cash"];
  const out: Rec[] = [];
  for (let i = 0; i < n; i++) {
    regN++;
    const first = pick(FIRST), last = pick(LAST);
    const cat = cats[i % cats.length];
    const src = sources[i % sources.length];
    const ws = cb.workshops.length && o.workshops && i % 3 !== 2 ? [cb.workshops[i % cb.workshops.length].amp_workshopid] : [];
    const due = E.feeFor(cb, mdId("Attendee Categories", cat), null) + ws.reduce((a, w) => a + E.feeFor(cb, mdId("Attendee Categories", cat), w), 0);
    const r = rnd();
    const paid = r < o.paidShare ? due : r < o.paidShare + 0.1 ? Math.round(due / 2) : 0;
    const reg = await E.registerAttendee(s, cb, {
      fullName: `Dr. ${first} ${last}`.replace(/^Dr\. (.*)$/, cat === "Doctor" ? "Dr. $1" : "$1"), email: `${first}.${last}.${regN}@example.com`.toLowerCase().replace(/[^a-z0-9.@-]/g, ""),
      phone: o.ksa ? `+966 5${String(10000000 + regN * 7919).slice(0, 8)}` : `+20 10${String(10000000 + regN * 7919).slice(0, 8)}`,
      categoryId: mdId("Attendee Categories", cat), source: src, crmReference: src === "Marketing CRM" ? `LEAD-${4000 + regN}` : undefined,
      workshopIds: ws, includeConference: true, paymentMethodId: paid > 0 ? mdId("Payment Methods", methods[i % methods.length]) : undefined, amountPaid: paid,
    });
    out.push(reg);
  }
  return out;
}

async function scansAndSurvey(cb: Cb, regs: Rec[], o: { surveyShare: number }) {
  const days = cb.eventdays;
  const attend = regs.filter((_, i) => i % 7 !== 6); // about 85% came
  for (const [i, r] of attend.entries()) {
    for (const [di, d] of days.entries()) {
      const date = String(d.amp_date).slice(0, 10);
      if (di > 0 && i % 4 === 3) continue; // some came on day 1 only
      const dev = i % 2 ? "Desk-1 (phone)" : "Desk-2 (phone)";
      await E.recordScan(s, cb.program, { token: r.amp_qrtoken, point: "Entry", eventDayId: d.amp_eventdayid, deviceId: dev, scannedOn: at(date, 8, 10 + (i % 45)) });
      if (i % 5 !== 4) await E.recordScan(s, cb.program, { token: r.amp_qrtoken, point: "Lunch", eventDayId: d.amp_eventdayid, deviceId: "Lunch-1 (phone)", scannedOn: at(date, 12, 35 + (i % 20)) });
    }
  }
  // Rejections the scanner caught: a second lunch, and a forged code
  const d0 = days[0]; const date0 = String(d0.amp_date).slice(0, 10);
  await E.recordScan(s, cb.program, { token: attend[0].amp_qrtoken, point: "Lunch", eventDayId: d0.amp_eventdayid, deviceId: "Lunch-1 (phone)", scannedOn: at(date0, 13, 5) });
  await E.recordScan(s, cb.program, { token: attend[1].amp_qrtoken, point: "Lunch", eventDayId: d0.amp_eventdayid, deviceId: "Lunch-2 (phone)", scannedOn: at(date0, 13, 9) });
  await E.recordScan(s, cb.program, { token: "FAKE-CODE-0001", point: "Entry", eventDayId: d0.amp_eventdayid, deviceId: "Desk-1 (phone)", scannedOn: at(date0, 8, 40) });
  // Workshop attendance
  const items = await list("registrationitem", { filter: `amp_registrationid/_amp_programid_value eq ${cb.program.amp_programid}` });
  for (const it of items.filter((x) => lid(x, "workshopid"))) {
    const reg = attend.find((r) => r.amp_registrationid === lid(it, "registrationid"));
    const w = cb.workshops.find((x) => x.amp_workshopid === lid(it, "workshopid"));
    if (!reg || !w) continue;
    await E.recordScan(s, cb.program, { token: reg.amp_qrtoken, point: "Workshop", eventDayId: lid(w, "eventdayid")!, workshopId: w.amp_workshopid, deviceId: "Workshop door (phone)", scannedOn: String(w.amp_start) });
  }
  // Badges printed at the desk; confirmation emails
  const came = new Set(attend.map((r) => r.amp_registrationid));
  for (const r of regs) await update("registration", r.amp_registrationid, { amp_confirmationsenton: at(day(-40), 9), ...(came.has(r.amp_registrationid) ? { amp_badgeprintedon: at(date0, 8, 0) } : {}) });
  // Survey and certificates
  const cb2 = await reload(cb.program.amp_programid);
  await E.sendSurvey(cb2);
  const cb3 = await reload(cb.program.amp_programid);
  const comments = ["Excellent speakers and well organised.", "Very practical sessions; please add more workshops.", "Great networking; the hall was a bit cold.", "Useful update, would attend again.", "Lunch queue was long on day 1.", ""];
  for (const [i, r] of cb3.registrations.filter((x) => x.amp_ispresent).entries()) {
    if (i / Math.max(1, attend.length) >= o.surveyShare) break;
    await E.recordSurvey(cb3, r, [5, 4.5, 4, 5, 3.5, 4.5][i % 6], comments[i % comments.length]);
  }
}

const LINES: [string, string, string | null, string | null, number, number][] = [
  // name, cost category, product type, vendor, quantity, unit price (EGP)
  ["Speaker flights", "Speaker tickets, accommodation, transport and fees", null, "v5", 4, 9000],
  ["Speaker hotel nights", "Speaker tickets, accommodation, transport and fees", null, "v5", 8, 3500],
  ["Organising team accommodation", "Organising team tickets and accommodation", null, "v5", 4, 2500],
  ["Coffee breaks and lunch", "Catering and extra coffee breaks", null, "v6", 120, 550],
  ["Gala dinner", "Gala dinner, entertainment and gala transport", null, "v6", 60, 750],
  ["Main hall and break-out rooms", "Venue rent and workshop break-out rooms", null, null, 2, 45000],
  ["LED screens, stage and sound", "Audio-visual (screens, stage, sound)", "LED screen", "v3", 1, 60000],
  ["Main backdrop", "Production", "Backdrop", "v2", 1, 25000],
  ["Roll-up banners", "Production", "Roll-up banner", "v1", 6, 1500],
  ["Badges and lanyards", "Production", "Badges", "v1", 150, 25],
  ["Printed program", "Production", "Printed program", "v1", 150, 40],
  ["Certificates and covers", "Production", "Certificates and covers", "v1", 150, 15],
  ["Conference bags", "Giveaways", "Bags", "v4", 150, 60],
  ["Meta and Google campaign", "Marketing campaign spend", null, null, 1, 38000],
  ["Speaker promo filming", "Pre-conference filming and video editing", null, "v7", 1, 15000],
  ["Conference website", "Conference website", null, "v8", 1, 10000],
  ["Media coverage", "Media coverage", null, "v7", 1, 8000],
];
/** status per line: "Paid" | "Delivered" | "Ordered" | "Contracted" | "Quoted" | "Planned"; pay: fraction paid */
async function budget(cb: Cb, plan: (i: number, name: string) => { status: string; pay: number; actualDelta?: number }, o: { fx?: number; vendorKsa?: boolean; eventOffset: number }) {
  const fx = o.fx ?? 1;
  const lines: Rec[] = [];
  let inv = 100;
  for (const [i, [name, cat, prod, vendor, qty, unit]] of LINES.entries()) {
    const u = Math.round(unit * fx);
    const budgetAmt = qty * u;
    const p = plan(i, name);
    const isDone = ["Contracted", "Ordered", "Delivered", "Paid"].includes(p.status);
    const actual = ["Planned"].includes(p.status) ? null : Math.round(budgetAmt * (1 + (p.actualDelta ?? 0)));
    const vend = vendor ? (o.vendorKsa && ["v1", "v2"].includes(vendor) ? "v9" : o.vendorKsa && vendor === "v3" ? "v10" : vendor) : null;
    const line = await create("budgetline", {
      amp_name: name, ...E.childFixed(cb.program), ...bind("costcategoryid", "masterdata", mdId("Cost Categories", cat)),
      ...(prod ? bind("producttypeid", "masterdata", mdId("Product Types", prod)) : {}), ...(vend ? bind("vendorid", "person", P[vend].amp_personid) : {}),
      amp_quantity: qty, amp_unitprice: u, amp_budgetamount: budgetAmt, amp_actualamount: actual, amp_linestatus: C("linestatus", p.status),
      amp_isdone: isDone, amp_paymentstatus: C("linepaymentstatus", "Unpaid"), amp_duedate: day(o.eventOffset - 10 + (i % 5)),
    });
    lines.push(line);
    if (p.pay > 0 && actual) {
      inv++;
      const full = p.pay >= 1;
      await create("payment", {
        amp_name: `${full ? "Payment" : "Deposit"} · ${name}`, ...E.childFixed(cb.program), amp_direction: C("paymentdirection", "Out"), amp_paymenttype: C("paymenttype", full ? "Full" : "Deposit"),
        ...bind("budgetlineid", "budgetline", line.amp_budgetlineid), amp_amount: Math.round(actual * Math.min(1, p.pay)), amp_duedate: day(o.eventOffset - 20), amp_paiddate: day(Math.min(o.eventOffset - 18 + (i % 7), -1)),
        amp_invoicenumber: `INV-${cb.program.amp_programcode}-${inv}`, amp_ponumber: `PO-${cb.program.amp_programcode}-${inv}`, amp_paymentstatus: C("paymentrecordstatus", "Paid"),
      });
      if (!full) {
        await create("payment", {
          amp_name: `Final · ${name}`, ...E.childFixed(cb.program), amp_direction: C("paymentdirection", "Out"), amp_paymenttype: C("paymenttype", "Final"),
          ...bind("budgetlineid", "budgetline", line.amp_budgetlineid), amp_amount: actual - Math.round(actual * p.pay), amp_duedate: day(Math.max(o.eventOffset + 10, 3)),
          amp_invoicenumber: `INV-${cb.program.amp_programcode}-${inv}B`, amp_paymentstatus: C("paymentrecordstatus", o.eventOffset < 0 ? "Invoiced" : "Scheduled"),
        });
      }
    }
  }
  return lines;
}
async function sponsorPayments(cb: Cb, rows: Rec[], share: number, ago: number) {
  for (const [i, r] of rows.entries()) {
    const amt = Number(r.amp_amount ?? 0); if (!amt) continue;
    const first = Math.round(amt * Math.min(1, share));
    await create("payment", {
      amp_name: `Sponsorship · ${r.amp_name}`, ...E.childFixed(cb.program), amp_direction: C("paymentdirection", "In"), amp_paymenttype: C("paymenttype", share >= 1 ? "Full" : "Instalment"),
      ...bind("sponsorshipid", "sponsorship", r.amp_sponsorshipid), amp_amount: first, amp_duedate: day(-ago - 5), amp_paiddate: day(-ago + i), amp_invoicenumber: `SP-${cb.program.amp_programcode}-${i + 1}`,
      amp_paymentstatus: C("paymentrecordstatus", "Paid"),
    });
    if (share < 1) await create("payment", {
      amp_name: `Sponsorship balance · ${r.amp_name}`, ...E.childFixed(cb.program), amp_direction: C("paymentdirection", "In"), amp_paymenttype: C("paymenttype", "Final"),
      ...bind("sponsorshipid", "sponsorship", r.amp_sponsorshipid), amp_amount: amt - first, amp_duedate: day(10 + i), amp_invoicenumber: `SP-${cb.program.amp_programcode}-${i + 1}B`,
      amp_paymentstatus: C("paymentrecordstatus", "Invoiced"),
    });
  }
}
async function guests(cb: Cb, list2: [string, string, string, number, number, string, string][]) {
  // [person key or full name, role, from, arrival offset, departure offset, ticket status, hotel venue key]
  for (const [who, role, from, a, d, ticket, hotel] of list2) {
    const pr = P[who];
    await create("guest", {
      amp_name: pr ? pr.amp_name : who, ...bind("programid", "program", cb.program.amp_programid), ...(pr ? bind("personid", "person", pr.amp_personid) : {}),
      amp_email: pr ? pr.amp_email : `${who.toLowerCase().replace(/[^a-z]+/g, ".")}@demo.local`, amp_phone: "+20 100 000 0000", amp_role: C("guestrole", role), amp_from: from,
      amp_arrival: day(a), amp_departure: day(d), ...bind("transporttypeid", "masterdata", mdId("Transport Types", from === "Cairo" ? "Ground transport" : "Flight")),
      amp_transportdetails: from === "Cairo" ? "Car pick-up from home" : `Flight from ${from}, arrives 14:30`, amp_ticketstatus: C("ticketstatus", ticket),
      ...bind("hotelid", "venue", V[hotel].amp_venueid), ...bind("roomtypeid", "masterdata", mdId("Room Types", role === "Organising team" ? "Double" : "Single")), amp_nights: d - a,
    });
  }
}
async function doc(cb: Cb, name: string, type: string, extra: Rec = {}, notes = "Demo document (no file attached in the prototype)") {
  await create("document", { amp_name: name, ...bind("programid", "program", cb.program.amp_programid), amp_documenttype: C("documenttype", type), amp_notes: notes, ...extra });
}
async function marketing(cb: Cb, o: Rec) {
  await update("program", cb.program.amp_programid, {
    amp_campaignname: cb.program.amp_name, amp_marketingbudget: o.budget, amp_leadtarget: o.leads, amp_registrationtarget: o.regs, amp_campaignstartdate: day(o.start),
    amp_campaigndurationdays: o.days, amp_marketingspend: o.spend ?? null, amp_leadsactual: o.leadsActual ?? null, amp_registrationsactual: o.regsActual ?? null,
    amp_unlinkedleads: o.unlinked ?? null, amp_marketingactualson: o.spend != null ? day(-1) : null, amp_targetrevenue: o.targetRevenue ?? null,
  });
}

// ---- The six demo conferences --------------------------------------------------------------------
async function conferences() {
  // Board partners
  const pA = await partner("Nile Pediatric Board", "Board", { specialty: "Pediatrics", city: "Cairo", contact: "Dr. Ahmed Mansour (board chair)", retention: true, share: 10 });
  const pB = await partner("Delta Cardiology Group", "Individual doctor", { person: "pd1", specialty: "Cardiology", city: "Alexandria", contact: "Dr. Hany Mostafa", share: 15 });
  const pC = await partner("Pyramid Pain Society", "Society", { specialty: "Pain Medicine", city: "Cairo", contact: "Dr. Sherif Hamdy (president)", retention: true, share: 12 });
  const pD = await partner("Arabian Diabetes Forum", "Association", { specialty: "Endocrinology", city: "Riyadh", country: "KSA", contact: "Dr. Faisal Al-Harbi", share: 10 });
  const pE = await partner("Red Sea Medical University", "University", { specialty: "Dermatology", city: "Jeddah", country: "KSA", contact: "Dean's office", share: 8 });
  const pF = await partner("Giza Orthopedic Board", "Board", { specialty: "Orthopedics", city: "Giza", contact: "Dr. Waleed Fahmy", share: 10 });
  const pG = await partner("Dr. Laila Hassan", "Individual doctor", { person: "pd2", specialty: "Neurology", city: "Cairo", contact: "Dr. Laila Hassan", share: 15 });
  const pH = await partner("Egyptian Neuro Society", "Society", { specialty: "Neurology", city: "Cairo", contact: "Society secretary" });
  const pI = await partner("Gulf Oncology Group", "Association", { specialty: "Oncology", city: "Dammam", country: "KSA", contact: "Board office" });
  const pJ = await partner("Nile Medical College", "University", { specialty: "Cardiology", city: "Cairo", contact: "Continuing education office" });

  await partnerActivity(pA, "Follow-up", 170, "Proposed the 2026 update conference", "Physical Location", -160);
  await partnerActivity(pA, "Yes", 160, "Board approved the conference and the share");
  await partnerActivity(pB, "Follow-up", 120, "First meeting with Dr. Hany: interested in a summit", "Physical Location", -110);
  await partnerActivity(pB, "Yes", 110, "Agreed dates and the 15% share", "Online Meeting");
  await partnerActivity(pC, "Yes", 95, "Society renewed for a second edition with workshops");
  await partnerActivity(pD, "Follow-up", 60, "Introductory call with the forum", "Phone Call", -50);
  await partnerActivity(pD, "Yes", 45, "Forum confirmed a spring symposium in Riyadh", "Online Meeting");
  await partnerActivity(pE, "Yes", 8, "University asked us to organise a dermatology forum", "Online Meeting");
  await partnerActivity(pF, "Yes", 70, "Board agreed to a one-day orthopedic meeting");
  await partnerActivity(pG, "Follow-up", 20, "Discussed a neurology masterclass", "Phone Call", -10);
  await partnerActivity(pG, "Yes", 3, "Dr. Laila confirmed; waiting for us to set the dates", "Physical Location");
  await partnerActivity(pH, "Follow-up", 12, "Sent the proposal; society meets next week", "Email", 6);
  await partnerActivity(pI, "No", 25, "They already have an organiser this year", "Online Meeting");
  await partnerActivity(pJ, "Follow-up", 4, "Presented our services to the education office", "Physical Location", 9);

  // ===== A. Pediatric Update Conference: completed and financially closed =====
  const A = await E.createConference(s, ref, pA, await yesOf(pA), { name: "Pediatric Update Conference", country: "Egypt", city: "Cairo", specialtyId: mdId("Specialties", "Pediatrics"), days: [day(-75), day(-74)], targetcapacity: 50 });
  await buildDone(A, { ago: 75, venue: "nv", hotel: "ch", speakers: ["sp1", "sp2", "sp3", "sp4"], board: "sp16", declined: "sp8", sponsors: [["s1", "Platinum"], ["s2", "Gold"], ["s3", "Silver"]], declinedSponsor: "s4",
    workshops: [["Neonatal resuscitation hands-on", 0, 14], ["Pediatric airway management", 1, 14]], regs: 40, close: true, mkt: { budget: 40000, leads: 600, regs: 50, start: -125, days: 48, spend: 38500, leadsActual: 640, regsActual: 52, unlinked: 14, targetRevenue: 900000 } });

  // ===== B. Cardiology Summit: event just happened, financial close in progress =====
  const B = await E.createConference(s, ref, pB, await yesOf(pB), { name: "Alexandria Cardiology Summit", country: "Egypt", city: "Alexandria", specialtyId: mdId("Specialties", "Cardiology"), days: [day(-6), day(-5)], targetcapacity: 60 });
  await buildDone(B, { ago: 6, venue: "ab", hotel: "ab", speakers: ["sp5", "sp6", "sp7", "sp8"], declined: "sp3", sponsors: [["s1", "Gold"], ["s5", "Platinum"], ["s6", "Silver"], ["s3", "Gold"]], declinedSponsor: "s2",
    workshops: [], regs: 45, close: false, mkt: { budget: 35000, leads: 500, regs: 60, start: -50, days: 44, spend: 33200, leadsActual: 470, regsActual: 45, unlinked: 9, targetRevenue: 750000 } });

  // ===== C. Pain Medicine Conference: two weeks away, four workshops =====
  const Cid = await E.createConference(s, ref, pC, await yesOf(pC), { name: "Pain Medicine Conference", country: "Egypt", city: "Giza", specialtyId: mdId("Specialties", "Pain Medicine"), days: [day(14), day(15)], targetcapacity: 120 });
  await buildUpcoming(Cid);

  // ===== D. Diabetes Spring Symposium (KSA, SAR): early stage =====
  const D = await E.createConference(s, ref, pD, await yesOf(pD), { name: "Diabetes Spring Symposium", country: "KSA", city: "Riyadh", specialtyId: mdId("Specialties", "Endocrinology"), days: [day(55), day(56)], targetcapacity: 80, currency: "SAR" });
  await buildEarly(D);

  // ===== E. Dermatology Forum (KSA): just created from the university's Yes =====
  const Eid = await E.createConference(s, ref, pE, await yesOf(pE), { name: "Red Sea Dermatology Forum", country: "KSA", city: "Jeddah", specialtyId: mdId("Specialties", "Dermatology"), days: [day(95), day(96), day(98)], targetcapacity: 70, currency: "SAR" });
  { const cb = await reload(Eid); await doc(cb, "Partner agreement — Red Sea Medical University", "Partner contract", bind("partnerid", "partner", pE.amp_partnerid)); await marketing(cb, { budget: 4000, leads: 350, regs: 40, start: 20, days: 60 }); }

  // ===== F. Orthopedic Day: postponed =====
  const F = await E.createConference(s, ref, pF, await yesOf(pF), { name: "Giza Orthopedic Day", country: "Egypt", city: "Giza", specialtyId: mdId("Specialties", "Orthopedics"), days: [day(40)], targetcapacity: 40 });
  {
    let cb = await reload(F);
    await doc(cb, "Partner agreement — Giza Orthopedic Board", "Partner contract", bind("partnerid", "partner", pF.amp_partnerid));
    const f1 = await faculty(cb, "sp19", "Speaker", "Yes", { ago: 50 });
    await faculty(cb, "sp20", "Speaker", "Yes", { ago: 48 });
    await faculty(cb, "sp9", "Chair", "Yes", { ago: 47 });
    await complete(F, 2);
    cb = await reload(F);
    await agenda(cb, [f1.amp_programinstructorid]);
    await venueOption(cb, "pg", 95000, "Follow-up", 20);
    cb = await reload(F);
    await E.cancelOrPostpone(s, cb, "Postponed", "The partner board's annual meeting moved to the same week; the board asked for a new date.", day(120));
  }
  return { A, B, C: Cid, D, E: Eid, F, partners: { pG } };
}

/** A conference whose event has taken place (A: closed; B: close in progress). */
async function buildDone(id: string, o: Rec) {
  const ago: number = o.ago;
  let cb = await reload(id);
  const name = cb.program.amp_name;
  await doc(cb, `Partner agreement — ${cb.partner?.amp_name}`, "Partner contract", bind("partnerid", "partner", lid(cb.program, "partnerid")!));
  // 2 Speakers
  const fac: Rec[] = [];
  for (const [i, k] of (o.speakers as string[]).entries()) fac.push(await faculty(cb, k, i === 0 ? "Chair" : "Speaker", "Yes", { ago: ago + 80 - i, travel: k === "sp7" || i === 1, fee: i === 2 ? 15000 : undefined }));
  if (o.board) await faculty(cb, o.board, "Board member", "Yes", { ago: ago + 85 });
  if (o.declined) await faculty(cb, o.declined, "Speaker", "No", { ago: ago + 78 });
  await complete(id, 2);
  // 3 Program
  cb = await reload(id);
  await agenda(cb, fac.map((f) => f.amp_programinstructorid));
  await complete(id, 3);
  // 4 Workshops
  for (const [wn, di, h] of o.workshops as [string, number, number][]) await workshop(cb, wn, di, h, `Hands-on ${wn.toLowerCase()} in small groups with simulators. Limited places.`, 20);
  if (!(o.workshops as unknown[]).length) await update("program", id, { amp_noworkshops: true });
  cb = await reload(id);
  for (const [i, w] of cb.workshops.entries()) await update("programinstructor", fac[i + 1].amp_programinstructorid, bind("workshopid", "workshop", w.amp_workshopid));
  await complete(id, 4);
  // 5 Accreditation
  cb = await reload(id);
  await permit(cb, "Accreditation", "Obtained", { fee: 15000, hours: 12, ref: `CME-${cb.program.amp_programcode}`, submitted: day(-ago - 60), paid: day(-ago - 55), obtained: day(-ago - 30) });
  await complete(id, 5);
  // 6 Sponsors
  cb = await reload(id);
  const pkgs = await packages(cb, [250000, 150000, 80000]);
  const confirmed: [Rec, string, boolean][] = [];
  for (const [k, pkg] of o.sponsors as [string, string][]) {
    const row = await sponsorRow(cb, k);
    await sponsorActivity(cb, row, "Yes", pkgs[pkg].amp_price, ago + 40);
    confirmed.push([row, pkg, pkg !== "Silver"]);
  }
  for (const row of (await reload(id)).sponsorships.filter((x) => x.amp_sponsorshipstatus === C("sponsorshipstatus", "Not contacted"))) await sponsorActivity(cb, row, "No", undefined, ago + 35);
  if (o.declinedSponsor) { const row = await sponsorRow(cb, o.declinedSponsor); if (row.amp_sponsorshipstatus !== C("sponsorshipstatus", "Declined")) await sponsorActivity(cb, row, "No", undefined, ago + 38); }
  await complete(id, 6);
  for (const [row] of confirmed) await update("sponsorship", row.amp_sponsorshipid, { amp_confirmedon: day(-ago - 40 + confirmed.findIndex((c) => c[0] === row) * 3) });
  // 7 Registration (price list)
  cb = await reload(id);
  await prices(cb, [4500, 2000, 1000], 1500);
  await complete(id, 7);
  // 8 Venue
  cb = await reload(id);
  const alt = o.venue === "nv" ? "pg" : "nv";
  await venueOption(cb, alt, 140000, "No", ago + 70);
  const vo = await venueOption(cb, o.venue, 150000, "Yes", ago + 65);
  await E.agreeVenue(s, await reload(id), (await reload(id)).venueoptions.find((x) => x.amp_venueoptionid === vo.amp_venueoptionid)!);
  await complete(id, 8);
  // 9 Licence
  cb = await reload(id);
  await permit(cb, "Licence", "Obtained", { fee: 8000, ref: `LIC-${cb.program.amp_programcode}`, submitted: day(-ago - 40), paid: day(-ago - 38), obtained: day(-ago - 20) });
  await complete(id, 9);
  // 10 Production + all costs
  cb = await reload(id);
  const closing = !!o.close;
  await budget(cb, (i) => ({ status: "Delivered", pay: closing ? 1 : i % 4 === 0 ? 0.5 : i % 5 === 1 ? 0 : 1, actualDelta: [0, 0.05, -0.04, 0.1, 0, -0.08][i % 6] }), { eventOffset: -ago });
  cb = await reload(id);
  for (const l of cb.budgetlines.filter((x) => /fee$/.test(x.amp_name))) {
    await update("budgetline", l.amp_budgetlineid, { amp_linestatus: C("linestatus", "Paid"), amp_actualamount: l.amp_budgetamount, amp_isdone: true });
    await create("payment", { amp_name: `Payment · ${l.amp_name}`, ...E.childFixed(cb.program), amp_direction: C("paymentdirection", "Out"), amp_paymenttype: C("paymenttype", "Full"),
      ...bind("budgetlineid", "budgetline", l.amp_budgetlineid), amp_amount: l.amp_budgetamount, amp_paiddate: day(-ago - 50), amp_paymentstatus: C("paymentrecordstatus", "Paid") });
  }
  for (const w of cb.workshops) {
    for (const [ln, cat, amt] of [["Workshop simulators and materials", "Workshop materials", 18000], ["Workshop ushers", "Workshop volunteers and ushers", 4000]] as [string, string, number][]) {
      const l = await create("budgetline", { amp_name: `${ln} — ${w.amp_name}`, ...E.childFixed(cb.program), ...bind("workshopid", "workshop", w.amp_workshopid), ...bind("costcategoryid", "masterdata", mdId("Cost Categories", cat)),
        amp_quantity: 1, amp_unitprice: amt, amp_budgetamount: amt, amp_actualamount: amt, amp_linestatus: C("linestatus", "Delivered"), amp_isdone: true, amp_paymentstatus: C("linepaymentstatus", "Unpaid") });
      await create("payment", { amp_name: `Payment · ${ln}`, ...E.childFixed(cb.program), amp_direction: C("paymentdirection", "Out"), amp_paymenttype: C("paymenttype", "Full"),
        ...bind("budgetlineid", "budgetline", l.amp_budgetlineid), amp_amount: amt, amp_paiddate: day(-ago - 3), amp_paymentstatus: C("paymentrecordstatus", "Paid") });
    }
  }
  await complete(id, 10);
  // 11 Logistics: floor plan and guests
  cb = await reload(id);
  await placeBooths(cb, pkgs, confirmed);
  const travellers = (o.speakers as string[]).slice(0, 3);
  await guests(cb, [
    [travellers[0], "Speaker", "Cairo", -ago - 1, -ago + 2, "Not needed", o.hotel],
    [travellers[1], "Speaker", travellers[1] === "sp7" ? "Riyadh" : "Aswan", -ago - 1, -ago + 2, "Booked", o.hotel],
    [travellers[2], "Speaker", "Dubai", -ago, -ago + 2, "Booked", o.hotel],
    ["Nada Ashour", "Organising team", "Cairo", -ago - 2, -ago + 2, "Booked", o.hotel],
    ["Tamer Helmy", "Organising team", "Cairo", -ago - 2, -ago + 2, "Booked", o.hotel],
  ]);
  await doc(cb, `Floor plan — ${name}`, "Floor plan");
  await complete(id, 11);
  // 12 Marketing & Studio
  cb = await reload(id);
  await marketing(cb, o.mkt);
  await complete(id, 12);
  // Registrations, scans, survey, certificates
  cb = await reload(id);
  const regs = await registrations(cb, o.regs, { paidShare: 0.82, workshops: cb.workshops.length });
  await scansAndSurvey(await reload(id), regs, { surveyShare: closing ? 0.85 : 0.55 });
  // Money in
  cb = await reload(id);
  await sponsorPayments(cb, cb.sponsorships.filter((x) => x.amp_sponsorshipstatus === C("sponsorshipstatus", "Confirmed")), closing ? 1 : 0.85, ago + 20);
  for (const sp of cb.sponsorships.filter((x) => x.amp_sponsorshipstatus === C("sponsorshipstatus", "Confirmed"))) await doc(cb, `Sponsor contract — ${sp.amp_name}`, "Sponsor contract", bind("sponsorshipid", "sponsorship", sp.amp_sponsorshipid));
  await doc(cb, `Accreditation certificate — ${name}`, "Accreditation certificate");
  await E.saveTotals(await reload(id));
  if (closing) {
    cb = await reload(id);
    const share = Number(cb.program.amp_partnershareamount ?? 0);
    await create("payment", { amp_name: `Partner share · ${cb.partner?.amp_name}`, ...E.childFixed(cb.program), amp_direction: C("paymentdirection", "Out"), amp_paymenttype: C("paymenttype", "Full"),
      ...bind("partnerid", "partner", lid(cb.program, "partnerid")!), amp_amount: share, amp_duedate: day(-ago + 30), amp_paiddate: day(-ago + 35), amp_invoicenumber: `PS-${cb.program.amp_programcode}`, amp_paymentstatus: C("paymentrecordstatus", "Paid") });
    await doc(cb, `Closing report — ${name}`, "Closing report", {}, "Registered vs attended, revenue vs target, cost vs budget, net result and sponsors (demo).");
    await E.saveTotals(await reload(id));
    await complete(id, 13);
  }
}

/** C: two weeks before the event; four workshops with their own fees, speakers and costs. */
async function buildUpcoming(id: string) {
  let cb = await reload(id);
  await doc(cb, `Partner agreement — ${cb.partner?.amp_name}`, "Partner contract", bind("partnerid", "partner", lid(cb.program, "partnerid")!));
  const fac: Rec[] = [];
  for (const [i, k] of ["sp9", "sp10", "sp11", "sp12", "sp1"].entries()) fac.push(await faculty(cb, k, i === 0 ? "Chair" : i === 4 ? "Moderator" : "Speaker", "Yes", { ago: 70 - i, travel: k === "sp11" }));
  await faculty(cb, "sp6", "Panelist", "No", { ago: 66 });
  await complete(id, 2);
  cb = await reload(id);
  await agenda(cb, fac.map((f) => f.amp_programinstructorid), ["Pharaoh Hall", "Lotus Hall"]);
  await complete(id, 3);
  const ws: [string, number, number, string][] = [
    ["Ultrasound-guided nerve blocks", 0, 14, "Scan and needle on models with expert faculty. Bring your own probe experience; all levels welcome."],
    ["Interventional spine procedures", 0, 14, "Fluoroscopy-guided spine procedures step by step, with live demonstrations."],
    ["Cancer pain management", 1, 13, "Case-based workshop on opioid rotation, adjuvants and interventional options."],
    ["Regional anaesthesia for chronic pain", 1, 13, "Practical regional techniques for chronic pain clinics, with simulation."],
  ];
  for (const [n, d, h, desc] of ws) await workshop(cb, n, d, h, desc, 25);
  cb = await reload(id);
  // Each workshop is led by one of the confirmed speakers
  for (const [i, w] of cb.workshops.entries()) await update("programinstructor", fac[[1, 2, 3, 0][i]].amp_programinstructorid, bind("workshopid", "workshop", w.amp_workshopid));
  await complete(id, 4);
  cb = await reload(id);
  await permit(cb, "Accreditation", "Obtained", { fee: 18000, hours: 14, ref: `CME-${cb.program.amp_programcode}`, submitted: day(-50), paid: day(-45), obtained: day(-12) });
  await complete(id, 5);
  cb = await reload(id);
  const pkgs = await packages(cb, [260000, 160000, 85000]);
  const confirmed: [Rec, string, boolean][] = [];
  for (const [k, pkg, ago] of [["s1", "Platinum", 40], ["s3", "Gold", 33], ["s5", "Gold", 27], ["s6", "Silver", 21]] as [string, string, number][]) {
    const row = await sponsorRow(cb, k);
    await sponsorActivity(cb, row, "Follow-up", undefined, ago + 10);
    await sponsorActivity(cb, row, "Yes", pkgs[pkg].amp_price, ago);
    confirmed.push([row, pkg, pkg !== "Silver"]);
  }
  for (const row of (await reload(id)).sponsorships.filter((x) => [C("sponsorshipstatus", "Not contacted"), C("sponsorshipstatus", "In discussion")].includes(x.amp_sponsorshipstatus))) await sponsorActivity(cb, row, "No", undefined, 25);
  await complete(id, 6);
  for (const [i, [row]] of confirmed.entries()) await update("sponsorship", row.amp_sponsorshipid, { amp_confirmedon: day(-40 + i * 6) });
  cb = await reload(id);
  await prices(cb, [4800, 2000, 1000], 1800);
  await complete(id, 7);
  cb = await reload(id);
  await venueOption(cb, "nv", 165000, "Follow-up", 60);
  const vo = await venueOption(cb, "pg", 155000, "Yes", 55);
  await E.agreeVenue(s, await reload(id), (await reload(id)).venueoptions.find((x) => x.amp_venueoptionid === vo.amp_venueoptionid)!);
  await complete(id, 8);
  cb = await reload(id);
  await permit(cb, "Licence", "Obtained", { fee: 9000, ref: `LIC-${cb.program.amp_programcode}`, submitted: day(-30), paid: day(-28), obtained: day(-9) });
  await complete(id, 9);
  // 10 Production: in progress — some lines still Planned or Quoted
  cb = await reload(id);
  const statuses = ["Contracted", "Contracted", "Contracted", "Contracted", "Contracted", "Contracted", "Quoted", "Ordered", "Delivered", "Ordered", "Planned", "Contracted", "Quoted", "Contracted", "Delivered", "Paid", "Ordered"];
  const lines = await budget(cb, (i) => ({ status: statuses[i], pay: statuses[i] === "Paid" ? 1 : ["Contracted", "Ordered", "Delivered"].includes(statuses[i]) && i % 3 === 0 ? 0.5 : 0 }), { eventOffset: 14 });
  for (const w of (await reload(id)).workshops) {
    await create("budgetline", { amp_name: `Workshop materials — ${w.amp_name}`, ...E.childFixed(cb.program), ...bind("workshopid", "workshop", w.amp_workshopid), ...bind("costcategoryid", "masterdata", mdId("Cost Categories", "Workshop materials")),
      amp_quantity: 25, amp_unitprice: 700, amp_budgetamount: 17500, amp_actualamount: 16800, amp_linestatus: C("linestatus", "Ordered"), amp_isdone: true, amp_paymentstatus: C("linepaymentstatus", "Unpaid"), amp_duedate: day(7) });
    await create("budgetline", { amp_name: `Workshop ushers — ${w.amp_name}`, ...E.childFixed(cb.program), ...bind("workshopid", "workshop", w.amp_workshopid), ...bind("costcategoryid", "masterdata", mdId("Cost Categories", "Workshop volunteers and ushers")),
      amp_quantity: 4, amp_unitprice: 1000, amp_budgetamount: 4000, amp_linestatus: C("linestatus", "Planned"), amp_isdone: false, amp_paymentstatus: C("linepaymentstatus", "Unpaid"), amp_duedate: day(12) });
  }
  // Quotations compared on two lines; one awarded
  for (const [li, vendors] of [[6, [["v3", 88000], ["v10", 91000], ["v2", 84500]]], [12, [["v4", 17500], ["v1", 19800]]]] as [number, [string, number][]][]) {
    const line = lines[li]; const qs: Rec[] = [];
    for (const [vk, amt] of vendors) qs.push(await create("quotation", { amp_name: `${P[vk].amp_name} — ${line.amp_name}`, ...bind("budgetlineid", "budgetline", line.amp_budgetlineid), ...bind("vendorid", "person", P[vk].amp_personid),
      ...E.currencyBind(cb.program), amp_amount: amt, amp_validuntil: day(10), amp_awarded: false, amp_notes: "Includes delivery and installation" }));
    if (li === 6) await E.awardQuotation(qs, qs[2], line);
  }
  // 11 Logistics: one sponsor not placed yet, one guest still requested
  cb = await reload(id);
  await placeBooths(cb, pkgs, confirmed, true);
  await guests(cb, [
    ["sp11", "Speaker", "Tanta", 13, 16, "Booked", "pg"], ["sp7", "Speaker", "Riyadh", 13, 16, "Requested", "pg"], ["sp12", "Speaker", "Cairo", 14, 15, "Not needed", "pg"],
    ["Nada Ashour", "Organising team", "Cairo", 12, 16, "Booked", "pg"],
  ]);
  // 12 Marketing running
  await marketing(cb, { budget: 45000, leads: 700, regs: 100, start: -30, days: 44, spend: 21000, leadsActual: 410, regsActual: 62, unlinked: 11, targetRevenue: 1200000 });
  // Registrations so far (no scans yet)
  cb = await reload(id);
  const regs = await registrations(cb, 62, { paidShare: 0.65, workshops: 4 });
  for (const r of regs.slice(0, 50)) await update("registration", r.amp_registrationid, { amp_confirmationsenton: when(-3, 9) });
  cb = await reload(id);
  await sponsorPayments(cb, cb.sponsorships.filter((x) => x.amp_sponsorshipstatus === C("sponsorshipstatus", "Confirmed")), 0.5, 15);
  await doc(cb, "Exhibition floor plan (draft)", "Floor plan");
  await E.saveTotals(await reload(id));
}

/** D: KSA, about eight weeks out; speakers and sponsors still being worked. */
async function buildEarly(id: string) {
  let cb = await reload(id);
  await doc(cb, `Partner agreement — ${cb.partner?.amp_name}`, "Partner contract", bind("partnerid", "partner", lid(cb.program, "partnerid")!));
  await faculty(cb, "sp13", "Chair", "Yes", { ago: 30 });
  await faculty(cb, "sp14", "Speaker", "Yes", { ago: 26, travel: true });
  await faculty(cb, "sp15", "Speaker", "Follow-up", { ago: 12 });
  await faculty(cb, "sp16", "Speaker", "Follow-up", { ago: 9 });
  await faculty(cb, "sp7", "Panelist", null, {});
  const pkgs = await packages(cb, [60000, 35000, 18000]);
  const s7 = await sponsorRow(cb, "s7"); await sponsorActivity(cb, s7, "Yes", pkgs.Gold.amp_price, 10);
  const s8 = await sponsorRow(cb, "s8"); await sponsorActivity(cb, s8, "Follow-up", undefined, 6);
  const s1 = await sponsorRow(cb, "s1"); await sponsorActivity(cb, s1, "Follow-up", undefined, 4);
  await update("sponsorship", s7.amp_sponsorshipid, { amp_confirmedon: day(-10) });
  cb = await reload(id);
  await prices(cb, [1200, 500, 250], 400);
  await complete(id, 7);
  cb = await reload(id);
  await venueOption(cb, "rc", 48000, "Yes", 15);
  await venueOption(cb, "jc", 39000, "No", 18);
  await permit(cb, "Accreditation", "Submitted", { fee: 4500, hours: 10, submitted: day(-6) });
  await marketing(cb, { budget: 3000, leads: 300, regs: 30, start: -10, days: 30, spend: 1100, leadsActual: 96, regsActual: 8, unlinked: 5, targetRevenue: 150000 });
  cb = await reload(id);
  await registrations(cb, 8, { paidShare: 0.6, ksa: true });
  await E.saveTotals(await reload(id));
}

async function personalTasks(ids: Rec) {
  const t = async (name: string, programId: string | null, due: number, status: string, priority: string) => create("task", {
    amp_name: name, ...(programId ? bind("programid", "program", programId) : {}), amp_tasktype: C("tasktype", "Personal"), amp_project: C("taskproject", "Operations"),
    amp_priority: C("priority", priority), amp_taskstatus: C("taskstatus", status), amp_startdate: day(due - 5), amp_duedate: day(due), amp_progress: status === "Completed" ? 100 : status === "In Progress" ? 40 : 0,
    amp_entity: C("entity", "Conference"), ...(status === "Completed" ? { amp_completedon: when(due) } : {}),
  });
  await t("Send the final agenda to the printer", ids.C, 4, "In Progress", "High");
  await t("Confirm the gala dinner menu with Royal Catering", ids.C, 7, "Not Started", "Medium");
  await t("Chase Gulf Pharma Labs for a decision", ids.D, 2, "Not Started", "High");
  await t("Prepare the sponsor thank-you letters", ids.B, -1, "In Progress", "Medium");
  await t("Book the site visit at Riyadh Crown Conference Hall", ids.D, 9, "Not Started", "Low");
  await t("Archive the closing report", ids.A, -20, "Completed", "Low");
  const n = async (title: string, msg: string, programId: string, type: string) => create("notification", { amp_name: title, amp_message: msg, amp_type: C("notificationtype", type), amp_isread: false,
    ...bind("recipientid", "systemuser", DEMO_USER_ID), ...bind("programid", "program", programId) });
  await n("Sponsor confirmed", "Riyadh MedTech confirmed a Gold package for the Diabetes Spring Symposium.", ids.D, "Info");
  await n("Speaker still pending", "Two speakers of the Diabetes Spring Symposium have not answered yet.", ids.D, "Overdue");
  await n("Production line quoted", "Three quotations received for LED screens, stage and sound (Pain Medicine Conference).", ids.C, "Assignment");
}

/** Builds the whole demo. Returns when the data is ready. */
export async function seedDemo(onProgress?: (msg: string) => void) {
  pauseSaving(true);
  try {
    onProgress?.("Preparing reference data…"); await reference();
    onProgress?.("Adding people and venues…"); await peopleAndVenues();
    onProgress?.("Running six conferences through their stages…"); const ids = await conferences();
    onProgress?.("Adding tasks and notifications…"); await personalTasks(ids);
    // Creation dates follow each partner's Yes. Registration, Scanner and Budget open on the newest open conference,
    // so the Pain Medicine Conference (the richest example) is dated last.
    for (const [id, ago] of [[ids.A, 160], [ids.B, 110], [ids.F, 70], [ids.D, 45], [ids.E, 8], [ids.C, 1]] as [string, number][]) await update("program", id, { createdon: when(-ago, 10) });
  } finally { pauseSaving(false); saveNow(); }
}
