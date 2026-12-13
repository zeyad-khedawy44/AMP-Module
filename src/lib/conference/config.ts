// Conference configuration (CLAUDE.md §3.3, §6.3, §7.3). Entity-neutral tables; this file only holds Conference seed data.
// Everything marked TODO(BIZ) is a placeholder until the business returns roles, approvals and value lists.

export const CPOS = {
  CM: "Conference Manager", // final approver — TODO(BIZ)
  PART: "Partnerships Officer",
  SCI: "Scientific Coordinator",
  SPON: "Sponsorship Officer",
  REG: "Registration Officer",
  VEN: "Venue & Logistics Officer",
  PROD: "Production Officer",
  SCAN: "On-site Scanner",
} as const;

/** Existing Academy Positions that work for both entities (CLAUDE.md §6.3). */
export const SHARED_POSITIONS = ["Finance — PMB", "Finance — Treasury", "Legal", "Marketing Account Manager", "Studio Account Manager"];

export interface ConfPositionSeed { name: string; description: string; modules: string[]; actions: string[] }
const confBase = ["My Work", "Tasks", "Conferences", "Documents", "Reports"];
export const CONF_POSITIONS: ConfPositionSeed[] = [
  { name: CPOS.CM, description: "Final approver for conferences (TODO(BIZ): confirm role and approvals).",
    modules: ["Manager Dashboard", ...confBase, "Board", "Registration & Attendance", "Scanner", "Budget & Costs", "Schedule", "Administration"],
    actions: ["Create conference from a partner Yes", "Complete any conference stage", "Approve venue and partner share", "Approve financial close", "Manage conference positions"] },
  { name: CPOS.PART, description: "Works the Board of potential clients (TODO(BIZ)).",
    modules: [...confBase, "Board"], actions: ["Log partner activities", "Create conference when a partner says Yes", "Upload signed partner contract"] },
  { name: CPOS.SCI, description: "Speakers, scientific program, workshops and accreditation (TODO(BIZ)).",
    modules: [...confBase, "Schedule"], actions: ["Invite and confirm speakers", "Build the agenda", "Define workshops", "Track accreditation"] },
  { name: CPOS.SPON, description: "Sponsors, packages and booth placement (TODO(BIZ)).",
    modules: [...confBase], actions: ["Contact sponsors", "Confirm or decline sponsorships", "Record sponsor amounts"] },
  { name: CPOS.REG, description: "Price list, registrations, badges, survey and certificates (TODO(BIZ)).",
    modules: [...confBase, "Registration & Attendance", "Scanner"], actions: ["Set the price list", "Register attendees", "Print badges", "Send survey and certificates"] },
  { name: CPOS.VEN, description: "Venue, event days, licence, floor plan and guest travel (TODO(BIZ)).",
    modules: [...confBase, "Schedule"], actions: ["Agree the venue", "Set conference days", "Track the licence", "Place sponsors on the floor plan", "Arrange guest travel"] },
  { name: CPOS.PROD, description: "Production items and vendors (TODO(BIZ)).",
    modules: [...confBase, "Budget & Costs"], actions: ["Collect quotations", "Order production items", "Mark production lines done"] },
  { name: CPOS.SCAN, description: "On-site scanning only (limited role for the scanner).",
    modules: ["Scanner"], actions: ["Scan entry, lunch and workshop QR codes"] },
];

export interface ConfStageSeed {
  seq: number; name: string; short: string; purpose: string; owners: string; requirement: string;
  prerequisites: number[]; rule: string; optional?: boolean; ongoing?: boolean;
}
/** The 12-step conference flow + proposed step 13 (TODO(BIZ) confirm). Gate mode: Prerequisites. */
export const CONF_STAGES: ConfStageSeed[] = [
  { seq: 1, name: "Board (potential client)", short: "Board", purpose: "Work the partner until they say Yes; the conference is created from that Yes.",
    owners: `${CPOS.PART} / ${CPOS.CM}`, requirement: "Conference created from a partner's Yes; signed partner contract uploaded", prerequisites: [], rule: "conf.board" },
  { seq: 2, name: "Speakers", short: "Speakers", purpose: "Invite speakers and board members until each says Yes or No.",
    owners: CPOS.SCI, requirement: "At least one speaker confirmed and none still pending", prerequisites: [1], rule: "conf.speakers" },
  { seq: 3, name: "Program", short: "Program", purpose: "Build the detailed agenda: day, time, session, type, hall, speaker.",
    owners: CPOS.SCI, requirement: "At least one session in the agenda", prerequisites: [2], rule: "conf.program" },
  { seq: 4, name: "Workshops", short: "Workshops", purpose: "Define the workshops, each with its own speakers, fee, capacity, costs and result.",
    owners: CPOS.SCI, requirement: "Workshop list defined, or marked 'no workshops'", prerequisites: [3], rule: "conf.workshops", optional: true },
  { seq: 5, name: "Accreditation", short: "Accreditation", purpose: "Obtain the CME accreditation (manual entry, no integration).",
    owners: CPOS.SCI, requirement: "Accreditation permit status = Obtained", prerequisites: [2], rule: "conf.accreditation" },
  { seq: 6, name: "Sponsors", short: "Sponsors", purpose: "Contact every sponsor until Confirmed (with amount) or Declined.",
    owners: CPOS.SPON, requirement: "Every sponsor closed as Confirmed (with amount) or Declined", prerequisites: [1], rule: "conf.sponsors" },
  { seq: 7, name: "Registration & attendance", short: "Registration", purpose: "Price list, registrations, QR attendance, badges, survey and certificates.",
    owners: CPOS.REG, requirement: "Price list set (the stage stays open until after the event)", prerequisites: [1], rule: "conf.registration", ongoing: true },
  { seq: 8, name: "Venue", short: "Venue", purpose: "Agree the venue, the conference days and the hall and exhibition dimensions.",
    owners: CPOS.VEN, requirement: "Venue agreed, conference days set, hall and exhibition dimensions entered", prerequisites: [1], rule: "conf.venue" },
  { seq: 9, name: "Licence", short: "Licence", purpose: "Obtain the exhibitions and conferences licence (manual entry).",
    owners: CPOS.VEN, requirement: "Licence permit status = Obtained", prerequisites: [8], rule: "conf.licence" },
  { seq: 10, name: "Production", short: "Production", purpose: "Order and receive every production item.",
    owners: CPOS.PROD, requirement: "Every production budget line marked done", prerequisites: [8], rule: "conf.production" },
  { seq: 11, name: "Logistics & operations", short: "Logistics", purpose: "Floor plan, guest accommodation and transport.",
    owners: CPOS.VEN, requirement: "Every confirmed sponsor placed on the floor plan; guest travel complete", prerequisites: [6, 8], rule: "conf.logistics" },
  { seq: 12, name: "Marketing & Studio", short: "Marketing", purpose: "Campaign in the Marketing CRM and event in Venture Studio Management, from creation until the event.",
    owners: "Marketing Account Manager / Studio Account Manager", requirement: "Runs from creation until the event", prerequisites: [1], rule: "conf.marketing", ongoing: true },
  { seq: 13, name: "Financial close", short: "Close", purpose: "Pay every line, settle the partner share and issue the closing report. (Proposed — TODO(BIZ) confirm.)",
    owners: `Finance — PMB / ${CPOS.CM}`, requirement: "All lines paid, partner share settled, closing report issued",
    prerequisites: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], rule: "conf.close" },
];

/** Master data seed (CLAUDE.md §7.3). Real values from the business, then placeholders. */
export const CONF_MASTER_DATA: Record<string, string[]> = {
  "Cost Categories": [
    "Accreditation and CME hours", "Speaker tickets, accommodation, transport and fees", "Organising team tickets and accommodation",
    "Catering and extra coffee breaks", "Gala dinner, entertainment and gala transport", "Venue rent and workshop break-out rooms",
    "Audio-visual (screens, stage, sound)", "Production", "Giveaways", "Marketing campaign spend", "Pre-conference filming and video editing",
    "Conference website", "Media coverage", "Workshop volunteers and ushers", "Workshop materials", "Exhibitions and conferences licence fee",
  ],
  "Product Types": [
    "Backdrop", "2D mock-up", "3D mock-up", "Podium branding", "TV box", "Certificates and covers", "Flags", "Trophies", "Bags", "Lanyards",
    "Folders", "Badges", "LED screen", "Projector", "Sound system", "Roll-up banner", "Banner", "Printed program", "Stage setup",
    "Booth construction", "Photography / video", "Other",
  ],
  "Partner Types": ["Individual doctor", "Board", "Society", "Association", "University"],
  // ---- Placeholders: TODO(BIZ) replace when the business returns section 3 of the minutes ----
  "Attendee Categories": ["Doctor", "Nurse", "Student"],
  "Session Types": ["Opening", "Lecture", "Panel", "Workshop", "Break", "Closing"],
  "Room Types": ["Single", "Double", "Suite"],
  "Transport Types": ["Flight", "Ground transport"],
  "Accrediting Bodies": ["Accrediting body (to confirm)"],
  "Licensing Bodies": ["Licensing authority (to confirm)"],
  "Sponsor Package Templates": ["Platinum", "Gold", "Silver"],
};

/** Cost categories whose lines are production items (stage 10). TODO(BIZ): confirm. */
export const PRODUCTION_CATEGORIES = ["Production", "Giveaways", "Audio-visual (screens, stage, sound)"];

export const COUNTRY_CURRENCY: Record<string, string> = { Egypt: "EGP", KSA: "SAR" };
