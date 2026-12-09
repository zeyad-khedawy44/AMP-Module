// Default configuration from the Academy WMS specification: stages, Positions, master data.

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
export type PositionName = (typeof POS)[keyof typeof POS];

export const CAN_CREATE_PROGRAM: string[] = [POS.AM, POS.POE, POS.MBA, POS.BDH, POS.AOS];
export const OPERATIONS_GROUP: string[] = [POS.AM, POS.AOS, POS.PC, POS.OS_IC, POS.OS_LOG, POS.OS_REG, POS.OS_PS];

export interface PositionSeed { name: string; description: string; modules: string[]; actions: string[] }

const base = ["My Work", "Tasks", "Programs", "Reports"];
export const POSITIONS: PositionSeed[] = [
  { name: POS.AM, description: "Highest Academy authority. Approves every lifecycle gate and completes every stage.",
    modules: ["Manager Dashboard", "My Work", "Planner", "Programs", "Approvals", "Readiness", "Operations", "Finance", "Schedule", "Reports", "Team Members"],
    actions: ["Create program request", "Override/fill any lifecycle work", "Complete any stage", "Approve Greenlight", "Launch Planning Go/No-Go", "Readiness Go/Conditional Go/No-Go", "Approve Final Closure", "Review all team workload"] },
  { name: POS.AOS, description: "Supervises operational delivery across programs.",
    modules: ["My Work", "Tasks", "Planner", "Programs", "Operations", "Readiness", "Finance", "Schedule", "Reports"],
    actions: ["Assign operational owners", "Review operational work", "Return incomplete work", "Prepare readiness", "Complete course review"] },
  { name: POS.POE, description: "Owns program requests and coordinates instructor setup and launch planning.",
    modules: [...base, "Planner"], actions: ["Create program request", "Submit Greenlight", "Prepare instructor setup", "Coordinate launch planning"] },
  { name: POS.MBA, description: "Runs MBA/DBA program records.",
    modules: [...base, "Planner"], actions: ["Create applicable requests", "Maintain program records", "Coordinate assigned work"] },
  { name: POS.CDM, description: "Owns curriculum quality, QA, lock and assessment validation.",
    modules: [...base, "Curriculum", "Assessment"], actions: ["Build curriculum", "Complete QA", "Lock curriculum", "Validate assessment", "Manage certificates"] },
  { name: POS.CD, description: "Builds curriculum content for QA.",
    modules: [...base, "Curriculum"], actions: ["Build outline", "Record topics and competences", "Set duration", "Prepare pack for QA"] },
  { name: POS.BDH, description: "Leads B2B opportunities and partnerships.",
    modules: [...base, "Commercial"], actions: ["Create eligible requests", "Manage B2B opportunity", "Review proposals", "Oversee partnerships"] },
  { name: POS.BD, description: "Runs commercial follow-up.",
    modules: [...base, "Commercial"], actions: ["Update opportunity stage", "Prepare proposal", "Record commercial follow-up"] },
  { name: POS.OS_IC, description: "Coordinates instructors for programs.",
    modules: [...base, "Operations"], actions: ["Coordinate instructor", "Log interactions and follow-ups", "Complete Instructors activity"] },
  { name: POS.OS_LOG, description: "Owns venue and materials.",
    modules: [...base, "Operations"], actions: ["Confirm venue", "Prepare materials", "Complete Logistics activity"] },
  { name: POS.OS_REG, description: "Owns attendee registration.",
    modules: [...base, "Operations"], actions: ["Maintain attendee list", "Confirm expected count", "Complete Attendees activity"] },
  { name: POS.OS_PS, description: "Supports sponsorships and partners.",
    modules: [...base, "Operations"], actions: ["Coordinate sponsor", "Record meetings and follow-ups", "Complete Sponsorships activity"] },
  { name: POS.PC, description: "Runs program delivery day to day.",
    modules: ["My Work", "Tasks", "Planner", "Programs", "Operations", "Delivery", "Schedule", "Reports"],
    actions: ["Prepare delivery", "Update sessions", "Record attendance and incidents", "Upload execution evidence"] },
  { name: POS.FIN_PMB, description: "Program finance: actuals and P&L.",
    modules: ["My Work", "Tasks", "Planner", "Programs", "Finance", "Schedule", "Reports"], actions: ["Record actual revenue and cost", "Review financial performance", "Close P&L"] },
  { name: POS.FIN_TR, description: "Treasury: collections and settlements.",
    modules: ["My Work", "Tasks", "Planner", "Programs", "Finance", "Schedule", "Reports"], actions: ["Confirm sponsorship collection", "Settle instructor and vendor payments"] },
  { name: POS.LEGAL, description: "Contract review.", modules: base, actions: ["Review contract", "Confirm signed agreement"] },
  { name: POS.MKT, description: "Marketing launch assets.", modules: base, actions: ["Prepare marketing brief", "Confirm campaign readiness", "Complete launch assets"] },
  { name: POS.STUDIO, description: "Studio production.", modules: base, actions: ["Receive studio request", "Update production status", "Confirm output readiness"] },
  { name: POS.REC, description: "Graduate outcomes and placements.", modules: base, actions: ["Review eligible graduates", "Record placements", "Upload evidence", "Close Graduate Outcomes"] },
  { name: POS.SME, description: "Instructor or subject-matter expert.", modules: ["My Work", "Tasks", "Programs", "Profile"], actions: ["View assigned programs", "Complete assigned actions", "Review academic material"] },
];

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
