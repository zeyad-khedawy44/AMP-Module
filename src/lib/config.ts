// Default configuration from the Academy WMS specification: stages and master data.
// POS holds the business role names used only as the "Responsible" text of each stage; the app does not check roles
// (access is governed by Dataverse security roles assigned by DevOps).

export const POS = {
  AM: "Academy Manager",
  AOS: "Academy Operations Supervisor",
  POE: "Program Operations Executive",
  MBA: "MBA/DBA Program Executive",
  CDM: "Academy Curriculum Development Manager",
  CD: "Curriculum Developer",
  BDH: "Academy BD & Partnerships Head",
  BD: "Business Developer",
  OS_IC: "Operations Specialist — Instructor Coordination",
  OS_LOG: "Operations Specialist — Logistics",
  OS_REG: "Operations Specialist — Registration",
  OS_PS: "Operations Specialist — Partnerships Support",
  PC: "Program Coordinator",
  FIN_PMB: "Finance — PMB",
  FIN_TR: "Finance — Treasury",
  LEGAL: "Legal",
  MKT: "Marketing Account Manager",
  STUDIO: "Studio Account Manager",
  REC: "Recruitment Head",
  SME: "Instructor / SME",
} as const;
export interface StageSeed { seq: number; name: string; short: string; purpose: string; owners: string; requirement: string }
export const STAGES: StageSeed[] = [
  { seq: 1, name: "Request & Greenlight", short: "Planning", purpose: "Capture the program request and obtain the Academy Manager's Greenlight.",
    owners: `${POS.AM} / ${POS.POE}`, requirement: "Complete request; manager Greenlight approval or return" },
  { seq: 2, name: "Curriculum", short: "Curriculum", purpose: "Build, QA and lock the curriculum.",
    owners: `${POS.CD} / ${POS.CDM}`, requirement: "Outline, topic, competences, duration, learning outcomes, structure, assessment blueprint, curriculum pack; 4 QA checks; lock" },
  { seq: 3, name: "Instructor Setup", short: "Instructor", purpose: "Select, contract and onboard the instructor.",
    owners: `${POS.POE} / Curriculum / ${POS.AM} / ${POS.LEGAL} / ${POS.AOS}`, requirement: "Instructor selected; rate per hour, project basis, work schedule, level, assigned groups, source recorded; fee approved; contract signed; onboarding complete" },
  { seq: 4, name: "Launch, Commercial, Operations & Finance", short: "Launch & Ops", purpose: "Plan the launch, sell, run the four operational lanes and close finance controls.",
    owners: "Operations / Marketing / Studio / Commercial / Finance / Academy Manager", requirement: "Manager-approved launch plan; completed commercial routes; four approved operational lanes; PMB and Treasury finance controls closed" },
  { seq: 5, name: "Readiness, Delivery & Assessment", short: "Delivery", purpose: "Confirm readiness, deliver the program and certify participants.",
    owners: `${POS.AOS} / ${POS.AM} / ${POS.PC} / Curriculum`, requirement: "Readiness decision; delivery complete with incidents resolved; valid assessment and certification evidence" },
  { seq: 6, name: "Graduate Outcomes", short: "Outcomes", purpose: "Record graduate placement outcomes.",
    owners: POS.REC, requirement: "Valid outcome counts and evidence, or stage marked N/A" },
  { seq: 7, name: "Reporting & Improvement", short: "Evaluation", purpose: "Report performance and close improvement actions.",
    owners: `${POS.AOS} / ${POS.AM}`, requirement: "Performance report, completed course review, all improvement actions done" },
  { seq: 8, name: "Final Closure", short: "Closeout", purpose: "Close the program operationally and financially.",
    owners: POS.AM, requirement: "All applicable stages closed; operational and financial closure approvals; lessons learned" },
];

export const MASTER_DATA: Record<string, string[]> = {
  "Program Types": ["Certificate Program", "Workshop", "Corporate Program", "Webinar"],
  Regions: ["Egypt", "KSA"],
  "Payment Methods": ["Online Payment", "Bank Transfer", "Corporate Invoice", "Cash"],
  "Visit Types": ["Physical Location", "Online Meeting", "Phone Call", "Event", "Email"],
};

export const THEMES: Record<string, string> = {
  Terracotta: "#B4562F",
  Ocean: "#1F6AA5",
  Forest: "#2F7A4D",
  Plum: "#7B3F7A",
  Midnight: "#2D3A6B",
  Sandstone: "#9A7B3F",
  Rose: "#B0435C",
};

export const DEPARTMENTS = ["Academic Department", "Administration", "IT Department", "Operations", "Marketing", "Human Resources"];
export const EMAIL_DOMAIN = "@andalusia.net";
