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


export interface ConfStageSeed {
  seq: number; name: string; short: string; purpose: string; owners: string; requirement: string;
  prerequisites: number[]; rule: string; optional?: boolean; ongoing?: boolean;
  /** Stays editable after it is completed (Speakers, Program and Workshops run side by side, R5/R7). */
  editableAfterComplete?: boolean;
}
/** The 12-step conference flow + proposed step 13 (TODO(BIZ) confirm). Gate mode: Prerequisites. */
export const CONF_STAGES: ConfStageSeed[] = [
  { seq: 1, name: "Board (potential client)", short: "Board", purpose: "Work the partner until they say Yes; the conference is created from that Yes with the primary board member (the person the contract is made with). Secondary board members are added here afterwards.",
    owners: `${CPOS.PART} / ${CPOS.CM}`, requirement: "Conference created from a partner's Yes with a primary board member; signed partner contract uploaded", prerequisites: [], rule: "conf.board" },
  { seq: 2, name: "Speakers", short: "Speakers", purpose: "Invite speakers from People (or add a new one) until each says Yes or No. Runs side by side with Program and Workshops.",
    owners: CPOS.SCI, requirement: "At least one speaker confirmed and none still pending", prerequisites: [1], rule: "conf.speakers", editableAfterComplete: true },
  { seq: 3, name: "Program", short: "Program", purpose: "Build the detailed agenda: day, time, session, type, hall, speaker. Runs side by side with Speakers, so marketing can start from the topics already set.",
    owners: CPOS.SCI, requirement: "At least one session in the agenda", prerequisites: [1], rule: "conf.program", editableAfterComplete: true },
  { seq: 4, name: "Workshops", short: "Workshops", purpose: "Optional. Define the workshops, each with its own speakers, program, place, target capacity, topics and selling points, or close the stage as 'No workshop needed'.",
    owners: CPOS.SCI, requirement: "Workshop list defined, or 'No workshop needed'", prerequisites: [1], rule: "conf.workshops", optional: true, editableAfterComplete: true },
  { seq: 5, name: "Accreditation", short: "Accreditation", purpose: "Obtain the CME accreditation (manual entry, no integration).",
    owners: CPOS.SCI, requirement: "Accreditation permit status = Obtained", prerequisites: [2], rule: "conf.accreditation" },
  { seq: 6, name: "Sponsors", short: "Sponsors", purpose: "Contact every sponsor until Confirmed (with amount) or Declined.",
    owners: CPOS.SPON, requirement: "Every sponsor closed as Confirmed (with amount) or Declined", prerequisites: [1], rule: "conf.sponsors" },
  { seq: 7, name: "Registration & attendance", short: "Registration", purpose: "Price list, registrations, QR attendance, badges, survey and certificates.",
    owners: CPOS.REG, requirement: "Price list set (the stage stays open until after the event)", prerequisites: [1], rule: "conf.registration", ongoing: true },
  { seq: 8, name: "Venue", short: "Venue", purpose: "Agree the venue and the hall and exhibition dimensions. Conference days are picked when the conference is created (Overview).",
    owners: CPOS.VEN, requirement: "Venue agreed, hall and exhibition dimensions entered", prerequisites: [1], rule: "conf.venue" },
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
  "Accreditation Types": ["CME", "CPD"], // R8 placeholders — TODO(BIZ) D1
  "Licensing Bodies": ["Licensing authority (to confirm)"],
  "Sponsor Package Templates": ["Platinum", "Gold", "Silver"],
};

/** Default document types offered on each conference stage (R6). The stage definition's "Allowed Document Types"
 *  (set in Master data → Document types per stage) replaces the default. TODO(BIZ) D1: confirm the lists. */
export const STAGE_DOC_TYPES: Record<number, string[]> = {
  1: ["Partner contract", "Board agreement", "Other"],
  2: ["Speaker contract", "Speaker CV", "Other"],
  3: ["Agenda", "Other"],
  4: ["Workshop materials", "Agenda", "Other"],
  5: ["Accreditation documents", "Accreditation certificate", "Invoice", "Payment receipt", "Other"],
  6: ["Sponsor contract", "Sponsorship confirmation", "Invoice", "Payment receipt", "Other"],
  7: ["Badge template", "Certificate template", "Attendance List", "Other"],
  8: ["Vendor contract", "Quotation", "Other"],
  9: ["Licence", "Invoice", "Payment receipt", "Other"],
  10: ["Quotation", "Purchase order", "Invoice", "Other"],
  11: ["Floor plan", "Other"],
  12: ["Marketing Brief", "Other"],
  13: ["Closing report", "Invoice", "Payment receipt", "Other"],
};

/** Cost categories whose lines are production items (stage 10). TODO(BIZ): confirm. */
export const PRODUCTION_CATEGORIES = ["Production", "Giveaways", "Audio-visual (screens, stage, sound)"];

export const COUNTRY_CURRENCY: Record<string, string> = { Egypt: "EGP", KSA: "SAR" };
