# CLAUDE.md — Andalusia Academy & Conference Work Management System

This file tells Claude Code how to extend the existing **Academy Work Management System** so the same application and the same Dataverse model also run **Conferences**.

Read this file first, then read the companion reference:

- `docs/Academy-WMS-Application-and-Dataverse-Model.md`: the Academy application (screens, Positions, 8-stage lifecycle, rules and messages) and the Academy Dataverse model (29 `aca_` tables, columns, choices, security, automation). **Everything in that file still applies.** This file only adds to it.

Sources behind this file:
- Conference meeting minutes (3 Dec 2026): the 12-step conference flow.
- Business response to the minutes (8 Dec 2026): corrections (partner rule, target capacity, multiple workshops), the financial layer, and registration → QR attendance → badge → survey → certificate.

---

## 0. Facts for this repository (read before §1)

These override the generic names used in the rest of this file.

- **Environment:** everything lives in **DT New** (`https://org319b4ea9.crm4.dynamics.com`). There is no other environment.
- **Never publish customizations in Dataverse.** Create and modify tables, columns, choices, keys and relationships only. Do not call `PublishXml` / `PublishAllXml` (other teams work in the same environment). Pushing the code app (`pac code push`) only after the user agrees.
- **Prefix:** the publisher prefix is **`amp_`**, not `aca_`. Read every `aca_` name in this file as `amp_` (for example `aca_program` → `amp_program`, `aca_FeatureFinance` → `amp_FeatureFinance`).
- **Choice values** start at **749320000** (publisher option prefix 74932), not 100000000. In code, use `C("set", "Label")` from `src/lib/model.ts`; never hard-code integers.
- **Solution:** unique name **`AMPModule`** (display name AMP-Module). Every new component is created with the header `MSCRM.SolutionUniqueName: AMPModule`.
- **Schema source of truth:** `src/lib/schemaDef.ts`. The script `tools/dataverse/build.mjs` creates whatever in that file is missing from Dataverse (tables, columns, choices, lookups, keys). Change the schema there first, then run the script.
- **Name clash:** `amp_visit.amp_outcome` already exists as the Academy "Outcome / Comment" text column, so the activity outcome choice in §6.6 is **`amp_activityoutcome`**.
- **Rollup and calculated columns** (totals, counts, Done, Nights, Present) are plain columns kept up to date by the app (later by flows or plug-ins), the same way the Academy model works.
- **Marketing data is on the program, not in separate tables** (decision 14 Dec 2026): `aca_marketingplan` and `aca_marketingdaily` (§7.1 #17–18) are **not** built. Campaign name, marketing budget, lead and registration targets, campaign start date and duration, and the "to date" actuals (spend, leads, registrations, unlinked leads, updated on) are columns on `amp_program`. The Marketing and Studio apps link their own campaign / event records to `amp_program` with a lookup column on their tables; a Power Automate flow creates those records when a program is approved to start. This app only reads them.
- **Positions** live in `src/lib/config.ts`; the lifecycle engine for the Academy is `src/lib/workflow.ts`; conference logic goes in its own module and must not change Academy behaviour.

---

## 1. Golden rules

1. **One application, one data model, two entities.** Academy and Conference share every table. Do **not** create conference-only copies of existing tables (no `aca_conference`, no `aca_conferencesponsor`, etc.). A conference **is** an `aca_program` row with `aca_entity = Conference`.
2. **New tables are entity-neutral.** When Conference needs something the Academy model lacks (budget lines, registrations, scans, workshops…), add one shared table that either entity can use. Name and design it without the word "conference".
3. **Entity-aware everywhere.** Every screen, query, view, flow and plug-in filters or branches on `aca_entity`. Academy behaviour must not change: Academy stages stay strictly sequential, Academy Positions and rules stay as documented.
4. **Business data is not known yet. Build with placeholders.**
   - Lists the business will supply (categories, packages, product types, roles…) go in **`aca_masterdata`** (configurable, no deployment needed to change), not in hard-coded choices.
   - Use Dataverse **choices** only for system-controlled statuses the code depends on.
   - Mark every placeholder value in code and seed data with `TODO(BIZ): <what is needed>` so it can be found and replaced later.
5. **Rules are enforced on the server.** Stage gates, duplicate-scan rejection, currency rules and approvals are enforced in plug-ins / Power Automate, not only in the UI. The UI mirrors them and shows the message.
6. **Money is always in the program's currency.** Currency (EGP or SAR) is set on the program and inherited by every money column of every child record. Never sum across currencies; reports group by currency.
7. **Open business decisions are configuration, not code.** Where the business has not decided (see §11), implement a setting with a sensible default rather than hard-wiring one answer.
8. **Keep the Academy regression-safe.** Any change to a shared table must keep existing Academy columns, choices, keys and rules working. Add columns; do not rename or repurpose existing ones.

---

## 2. Stack and conventions

> **Assumed stack — confirm before starting:** Power Apps Code App (React + TypeScript + Vite) using the `@microsoft/power-apps` SDK and generated Dataverse services; Dataverse as the only data store; Power Automate for flows and approvals; C# plug-ins for server-side gates; SharePoint document libraries for files.

- Publisher prefix: `aca_` (same as the Academy model; replace globally if the publisher prefix differs).
- Solution: extend the existing **Andalusia Academy WMS** solution; do not create a second solution for Conference.
- Logical names lower case, no spaces; display names in English sentence case.
- All new money columns: type **Currency**, tied to the record's `transactioncurrencyid` (copied from the parent program on create).
- All user-facing messages: plain English, one sentence, stating what to do (same style as the Academy messages).
- Placeholder marker in code, seed data and comments: `TODO(BIZ)`.

---

## 3. What changes in the application

### 3.1 Entity switch
- Add an entity selector in the app shell (Academy / Conference). A user sees only the entities their Positions belong to.
- Navigation, dashboards and lists filter by the selected entity.
- Shared modules (Tasks, Documents, Schedule, Reports, History, Administration, Profile) work for both, filtered by entity.

### 3.2 Conference modules to add
| Module | Purpose |
|---|---|
| Board (potential clients) | Partner list, activity log, "create conference" when a partner says Yes |
| Conferences | List and the conference workspace with the 12-step rail (+ proposed step 13) |
| Registration & attendance | Price list, registrations, QR codes, check-in, badges, survey, certificates |
| Scanner (mobile, offline) | Scan entry / lunch / workshop QR codes at the venue |
| Budget & costs | Target budget per line, actuals, payments, vendors, quotations, partner share, net result |
| Reports | By doctor, by conference, closing report |

### 3.3 Conference lifecycle (Stage Definitions for `aca_entity = Conference`)
Unlike the Academy, Conference stages run **in parallel where allowed**, gated by prerequisites (see §6.2, `aca_stagedefinition` changes).

| # | Stage | Completed when | Requires | Notes |
|---|---|---|---|---|
| 1 | Board (potential client) | Conference created from a partner's Yes | — | The **only** way to create a conference. Partner may be an individual doctor. Upload signed partner contract. |
| 2 | Speakers | ≥1 speaker confirmed and none still pending | 1 | Activities per speaker until Yes (confirmed) / No (declined) |
| 3 | Program | ≥1 session in the agenda | 2 (a confirmed speaker) | Detailed timeline: day, time, session, type, hall, speaker |
| 4 | Workshops | Workshop list defined, or marked "no workshops" | 3 | **Repeating list**, each with its own speakers, fee, target capacity, costs, result |
| 5 | Accreditation | Permit status = Obtained | 2 | Manual entry, no integration |
| 6 | Sponsors | Every sponsor closed as Confirmed (with amount) or Declined | 1 | Booth area entry depends on venue exhibition area (setting, §11) |
| 7 | Registration & attendance | Price list set (stays open until after the event) | 1 | QR, check-in, badges, survey, certificates |
| 8 | Venue | Venue agreed, conference days set, hall and exhibition dimensions entered | 1 | Days are specific dates, not a range. No capacity limit — Target Capacity instead |
| 9 | Licence | Permit status = Obtained | 8 | Manual entry, no integration |
| 10 | Production | Every production budget line marked done | 8 | Items are budget lines in production categories |
| 11 | Logistics & operations | Every confirmed sponsor placed on the floor plan; guest travel complete | 6 and 8 | Floor plan, guest accommodation and transport |
| 12 | Marketing & Studio | Runs from creation until the event | 1 | Campaign in Marketing CRM, event in Venture Studio Management |
| 13 | Financial close *(proposed — TODO(BIZ) confirm)* | All lines paid, partner share settled, closing report issued | all | Added because the response requires a closing report and financial position |

Program status gains **Cancelled** and **Postponed** (both entities).

---

## 4. Feature specifications (Conference)

### 4.1 Board (potential clients)
- Partners: individual doctors, boards, societies, associations, universities (Egypt and KSA).
- Every contact is an activity (date, type, purpose, outcome Yes / No / Follow-up, next follow-up date, done by).
- A partner whose latest activity is **Yes** and has no conference for it shows **Create conference**. Creating it:
  1. creates `aca_program` (`aca_entity = Conference`, currency from country: Egypt → EGP, KSA → SAR, editable);
  2. creates the 13 `aca_programstage` rows from Conference stage definitions; stage 1 = Completed;
  3. copies the partner's default commercial share onto the program;
  4. loads every sponsor company from earlier conferences into `aca_sponsorship` with status Not contacted;
  5. triggers the Marketing CRM campaign and the Venture Studio event (§9).
- The signed partner contract is uploaded as an `aca_document` (type Partner contract) linked to the program and partner.
- Report: partners this year, kept from before, new.

### 4.2 Speakers and board
- Speakers and board members are people in `aca_instructor` (display name becomes **Instructor / Speaker**), linked to the program through `aca_programinstructor` with a **Role** (Instructor, Speaker, Chair, Moderator, Panelist, Board member) and a **Confirmation status**.
- Activities logged per speaker; outcome Yes → Confirmed, No → Declined, Follow-up → In discussion.
- Name entry suggests existing people so no one is entered twice.

### 4.3 Program (agenda)
- Sessions in `aca_deliverysession` (shared with Academy). Only confirmed speakers can be selected.
- Grouped by conference day; sorted by start time.

### 4.4 Workshops
- `aca_workshop`, many per program. Each: name, sales description (visible to Marketing and Studio), topics, day, start/end, hall, target capacity, its own speakers, its own price list, its own budget lines and net result.
- Stage 4 can be closed as "No workshops".

### 4.5 Accreditation and licence
- One shared table `aca_permit` with type Accreditation or Licence.
- Status chain is configuration (default *Submitted → Paid → Obtained*, TODO(BIZ) confirm). Each status change stamps its date.
- Accreditation stores hours. Evidence document optional per status (TODO(BIZ): which documents are mandatory).

### 4.6 Sponsors and floor plan
- `aca_sponsorship` per program and sponsor company (`account`).
- Activities until Confirmed (amount required) or Declined. Totals by day and by week.
- Package (`aca_sponsorpackage`) sells a **booth area**, not a position.
- Sponsor contract, instalment schedule and invoices: `aca_document` + `aca_payment` (direction In).
- Floor plan: confirmed sponsorships are placed on the venue's exhibition area (x, y in metres, width × depth). Server rejects overlaps and out-of-bounds placement; warn when a booth that needs power is not next to a socket.

### 4.7 Registration, QR attendance, badges, survey, certificates
1. **Price list** (`aca_pricelist`): fee per attendee category for the conference and for each workshop; group offer (minimum people, discount %).
2. **Registration** (`aca_registration`): every attendee exists in the system, from the Marketing CRM, manual entry, CSV upload or walk-in at the desk. One registration per person per program; items booked = conference and/or one or more workshops (`aca_registrationitem`).
3. **Registered vs paid** tracked separately (amount due, amount paid, payment status).
4. **Confirmation email** with a QR code unique to that registration. The QR encodes only an opaque random token (`aca_qrtoken`), never personal data.
5. **Entry scan** on an ordinary phone records the attendee as present.
6. **Badge** printed at the desk from the program's badge template, merged with the attendee's name (TODO(BIZ): pre-print for pre-registered, on-demand for walk-ins).
7. **Lunch scan** once per attendee per conference day; a second scan the same day is rejected.
8. **Workshop scan** (setting, TODO(BIZ)): if on, only attendees who booked that workshop are admitted.
9. **Survey** emailed after the event to everyone recorded as present.
10. **Certificate** generated and emailed automatically when the survey is submitted. Eligibility rule is a program setting (survey only, or survey + entry scan; TODO(BIZ)). Optionally prints CME hours.
11. Reported against **Target Capacity** (conference and each workshop): registrations %, attendance %.

**Scanner requirements (must be designed in from the start):**
- Works **offline**. Before the event, the device downloads the program's valid tokens and today's already-used scans. Scans are queued locally and synced when connectivity returns.
- Uniqueness is enforced **centrally**: `aca_attendancescan` has an alternate key that makes a second accepted scan for the same registration + point + day (+ workshop) impossible. On sync, a duplicate is stored as Rejected, and the device that scanned second is told.
- Each scan stores device id, scanned by, scanned on (device time) and synced on.
- Suggested build: a separate mobile scanner (Power Apps canvas app with a Dataverse offline profile, or a PWA with IndexedDB queue calling the Dataverse Web API). TODO(DEV): confirm approach (business open point F1).

### 4.8 Venue
- Conference days: specific dates in `aca_eventday` (one or more, not a range).
- Venue options (`aca_venueoption`): venue, contact person, price, hall dimensions, exhibition area dimensions, power socket notes; activities with the contact person until one is agreed.
- **No capacity limit.** Program and workshops carry **Target Capacity**, used for catering, badges, giveaways and production quantities. It never blocks a registration.

### 4.9 Budget, costs, payments, vendors (the financial layer)
- **Target budget** set before the event: one `aca_budgetline` per cost item with a budgeted amount.
- As the event runs, each line is marked **done** (contracted / ordered / paid) and carries its actual amount. Done lines must look visibly different from plan-only lines.
- Lines can belong to the program or to a workshop.
- Cost categories (seeded from the business's costing sheets — real values, see §7.3).
- Production items are budget lines in production categories, with product type, quantity, unit price and vendor.
- **Vendors** are `account` records with relationship type Vendor. **Quotations** (`aca_quotation`) are compared before a line is awarded.
- **Payments** (`aca_payment`): deposits, instalments, final payments, with invoice number, purchase order number, amount, due date, paid date and document. Direction Out (to vendors, partner) or In (from sponsors).
- **Revenue**: paid registrations + workshop fees + sponsorship received.
- **Partner share** (percentage or fixed amount per program; TODO(BIZ) open point F5).
- **Position**: total revenue, total actual cost, partner share and net result, each against target — for the program and for each workshop.
- **Closing report** produced by the system: registered vs attended, revenue vs target, cost vs budget, net result, sponsor list.

### 4.10 Logistics (guests)
- `aca_guest`: external guests needing travel and accommodation (speakers, board, organising team): arrival, departure, transport and ticket, hotel, room, nights. Each guest's costs link to budget lines.

### 4.11 Marketing and Studio
- On conference creation: create the Marketing CRM campaign and the Venture Studio Management event; store their ids on `aca_marketingplan`. Campaign name and category must match the program so leads attach.
- Marketing plan: budget, lead target, registration target, start date, duration in days. Targets are spread evenly by day; "target to date" = target × days elapsed / duration.
- Daily actuals (`aca_marketingdaily`): spend from Meta, leads and registrations from the Marketing CRM.
- Studio deliverables come from Venture Studio Management (read via integration). Alert one day before a due date if not delivered, showing whether the delay is on Studio or Operations.

### 4.12 Reports
- By doctor: conferences worked on (as speaker or board) this year and all time; and the reverse, people per conference.
- Partners: worked with this year, kept, new.
- Sponsorship totals by day / week. Marketing pacing. Closing report (§4.9).
- Repeated conferences: grouping still open (TODO(BIZ)); implement filters by doctor, partner and program name now; add optional `aca_series` text column for later grouping.

---

## 5. Dataverse: entity discriminator

Add a global choice **`aca_entity`** with values:

| Value | Label |
|---|---|
| 100000000 | Academy |
| 100000001 | Conference |
| 100000002 | Shared |

Add a required column `aca_entity` (Choice: `aca_entity`) to:

| Table | Default | Allowed values |
|---|---|---|
| `aca_program` | Academy | Academy, Conference |
| `aca_stagedefinition` | Academy | Academy, Conference |
| `aca_position` | Academy | Academy, Conference, Shared |
| `aca_masterdata` | Shared | Academy, Conference, Shared |
| `aca_task` | from program, else Academy | Academy, Conference |
| `aca_assignment` | from program | Academy, Conference |

Back-fill all existing rows with **Academy** (Master Data with **Shared**) before making the column required.

**Row security:** create two business units under the Andalusia root, **Academy** and **Conference**, and own each program (and its child records, via cascading ownership) by a team in the matching business unit. Shared roles (Finance, Legal, Marketing, Studio) get read/write at the parent business unit level.

---

## 6. Dataverse: changes to existing Academy tables

### 6.1 `aca_program`
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Entity | `aca_entity` | Choice: aca_entity | §5 |
| Partner | `aca_partnerid` | Lookup → aca_partner | Required for Conference |
| Partner share type | `aca_partnersharetype` | Choice: Percentage, Fixed amount | TODO(BIZ) F5 |
| Partner share % | `aca_partnersharepercent` | Decimal (0–100) | |
| Partner share amount | `aca_partnershareamount` | Currency | Calculated or entered |
| Target capacity | `aca_targetcapacity` | Whole number | Never blocks registration |
| Agreed venue | `aca_agreedvenueoptionid` | Lookup → aca_venueoption | |
| Country | `aca_country` | Choice: Egypt, KSA | Drives default currency |
| City | `aca_city` | Text | |
| Category / specialty | `aca_specialtyid` | Lookup → aca_masterdata | Existing column reused |
| Currency | `transactioncurrencyid` | Currency lookup | Required; inherited by children |
| Badge template | `aca_badgetemplate` | File | Word or HTML template |
| Certificate template | `aca_certificatetemplate` | File | |
| Certificate rule | `aca_certificaterule` | Choice: Survey only, Survey + entry scan | TODO(BIZ) F4 |
| Print CME hours on certificate | `aca_printcmehours` | Yes/No | TODO(BIZ) F4 |
| Workshop scan control | `aca_workshopscancontrol` | Yes/No | TODO(BIZ) F3 |
| No workshops | `aca_noworkshops` | Yes/No | Closes stage 4 |
| Series | `aca_series` | Text | Optional, for repeated conferences |
| Status reason note | `aca_statusnote` | Multiline text | Reason for Cancelled / Postponed |
| Postponed to | `aca_postponedto` | Date only | |
| Target revenue | `aca_targetrevenue` | Currency | |
| Total budget | `aca_totalbudget` | Currency | Rollup of budget lines |
| Total actual cost | `aca_totalactualcost` | Currency | Rollup of done lines |
| Total revenue received | `aca_totalrevenue` | Currency | Flow-calculated |
| Net result | `aca_netresult` | Currency | Revenue − cost − partner share |
| Registered count | `aca_registeredcount` | Whole number | Rollup |
| Attended count | `aca_attendedcount` | Whole number | Rollup of entry scans |

Extend choice **Program Status** with **Cancelled** and **Postponed**.

### 6.2 `aca_stagedefinition`
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Entity | `aca_entity` | Choice | §5 |
| Gate mode | `aca_gatemode` | Choice: Sequential, Prerequisites | Academy = Sequential (unchanged); Conference = Prerequisites |
| Optional | `aca_isoptional` | Yes/No | e.g. Workshops |
| Ongoing | `aca_isongoing` | Yes/No | e.g. Marketing & Studio, Registration |
| Completion rule key | `aca_completionrule` | Text | Key the plug-in uses (e.g. `conf.speakers`) |

New N:N relationship **`aca_stagedefinition_prerequisite`** (self-referencing): a stage opens only when all its prerequisite stages are Completed. Seed it from the "Requires" column in §3.3.

Remove the alternate key on `aca_sequence` alone; replace it with **Entity + Sequence**.

### 6.3 `aca_position`
- Add `aca_entity` (Academy, Conference, Shared).
- Mark existing Finance — PMB, Finance — Treasury, Legal, Marketing Account Manager and Studio Account Manager as **Shared**.
- Add placeholder Conference Positions (all TODO(BIZ): the business will return roles and approvals):
  - Conference Manager (final approver)
  - Partnerships Officer
  - Scientific Coordinator
  - Sponsorship Officer
  - Registration Officer
  - Venue & Logistics Officer
  - Production Officer
  - On-site Scanner (limited role used by the scanner app)

### 6.4 `aca_programinstructor` (now "Program faculty")
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Role | `aca_role` | Choice: Instructor, Speaker, Chair, Moderator, Panelist, Board member | New |
| Confirmation status | `aca_confirmationstatus` | Choice: Invited, In discussion, Confirmed, Declined | New (Academy keeps using Selection Status) |
| Workshop | `aca_workshopid` | Lookup → aca_workshop | When the person speaks in a workshop |
| Needs travel | `aca_needstravel` | Yes/No | Creates an `aca_guest` row |
| Fee | `aca_fee` | Currency | Speaker fee, if any (TODO(BIZ)) |

Change display name of `aca_instructor` to **Instructor / Speaker**. Add `aca_title` (Text) and `aca_organization` (Text) if not present.

### 6.5 `aca_deliverysession`
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Session type | `aca_sessiontype` | Lookup → aca_masterdata (Session Types) | Opening, Lecture, Panel, Workshop, Break, Closing (placeholder) |
| Hall | `aca_hall` | Text | |
| Event day | `aca_eventdayid` | Lookup → aca_eventday | |
| Workshop | `aca_workshopid` | Lookup → aca_workshop | |
| Speaker | `aca_programinstructorid` | Lookup → aca_programinstructor | Confirmed only (validated) |

### 6.6 `aca_visit` (Visit / Interaction): one activity log for everything
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Outcome | `aca_outcome` | Choice: Follow-up, Yes, No | New |
| Partner | `aca_partnerid` | Lookup → aca_partner | |
| Program faculty | `aca_programinstructorid` | Lookup → aca_programinstructor | Speaker activities |
| Sponsorship | `aca_sponsorshipid` | Lookup → aca_sponsorship | |
| Venue option | `aca_venueoptionid` | Lookup → aca_venueoption | |
| Amount | `aca_amount` | Currency | Required when a sponsorship activity closes Yes |

Exactly one "regarding" lookup (Activity, Partner, Program faculty, Sponsorship or Venue option) must be set (plug-in validation). Outcome side effects run in a plug-in (§8).

### 6.7 `aca_document`
Add lookups `aca_partnerid`, `aca_sponsorshipid`, `aca_vendorid` (→ account), `aca_paymentid`, `aca_budgetlineid`, `aca_permitid`, `aca_workshopid`. Extend **Document Type** with: Partner contract, Sponsor contract, Vendor contract, Quotation, Invoice, Purchase order, Payment receipt, Accreditation certificate, Licence, Badge template, Certificate template, Floor plan, Closing report. Enable SharePoint document management on `aca_program` so files sit in one folder per program.

### 6.8 `aca_operationalactivity`
No structural change. For Conference programs this table is **not used**; sponsors, venue and attendees are handled by the new tables. (Academy keeps its four lanes.)

### 6.9 `aca_masterdata`
- Add `aca_entity` (§5).
- New categories (values in §7.3): Partner Types, Session Types, Cost Categories, Product Types, Attendee Categories, Room Types, Transport Types, Accrediting Bodies, Licensing Bodies, Sponsor Package Templates.

### 6.10 `account` (standard)
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Relationship types | `aca_relationshiptypes` | Choices (multi): Partner organization, Sponsor, Vendor, Venue | |
| Vendor category | `aca_vendorcategoryid` | Lookup → aca_masterdata (Cost Categories) | |
| Has power sockets map | `aca_powernotes` | Multiline text | For venues |

Migrate the Academy **Sponsors** and **Venues** master-data values into `account` rows (keep master data rows inactive for history).

---

## 7. Dataverse: new shared tables

Every table below has: `aca_name` (primary name), owner, status, created/modified, and — where it holds money — `transactioncurrencyid` copied from the program on create.

### 7.1 Table catalogue
| # | Table | Logical name | Parent | Purpose |
|---|---|---|---|---|
| 1 | Partner | `aca_partner` | — | Potential clients: doctor, board, society, association, university |
| 2 | Workshop | `aca_workshop` | Program 1:N | Repeating workshops with own economics |
| 3 | Event day | `aca_eventday` | Program 1:N | Specific event dates |
| 4 | Permit | `aca_permit` | Program 1:N | Accreditation and licence tracking |
| 5 | Sponsorship | `aca_sponsorship` | Program 1:N | A sponsor company for one program |
| 6 | Sponsor package | `aca_sponsorpackage` | Program 1:N | Packages with price and booth area |
| 7 | Venue option | `aca_venueoption` | Program 1:N | Venues considered, with dimensions |
| 8 | Price list | `aca_pricelist` | Program 1:N | Fee per category for program or workshop |
| 9 | Registration | `aca_registration` | Program 1:N | One per attendee per program |
| 10 | Registration item | `aca_registrationitem` | Registration 1:N | Conference and/or workshops booked |
| 11 | Attendance scan | `aca_attendancescan` | Registration 1:N | Entry, lunch, workshop scans |
| 12 | Survey response | `aca_surveyresponse` | Registration 1:1 | Post-event survey |
| 13 | Budget line | `aca_budgetline` | Program (or Workshop) 1:N | Target vs actual cost lines, incl. production |
| 14 | Quotation | `aca_quotation` | Budget line 1:N | Vendor offers compared before award |
| 15 | Payment | `aca_payment` | Program 1:N | Deposits, instalments, invoices; in and out |
| 16 | Guest | `aca_guest` | Program 1:N | Travel and accommodation |
| 17 | Marketing plan | `aca_marketingplan` | Program 1:1 | Campaign link and targets |
| 18 | Marketing daily | `aca_marketingdaily` | Marketing plan 1:N | Daily spend, leads, registrations |

### 7.2 Columns

**`aca_partner`**
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Name ★ | `aca_name` | Text | |
| Partner type | `aca_partnertypeid` | Lookup → aca_masterdata (Partner Types) | Must allow Individual doctor |
| Doctor | `aca_contactid` | Lookup → contact | When the partner is a person |
| Organization | `aca_accountid` | Lookup → account | When the partner is an organization |
| Specialty | `aca_specialtyid` | Lookup → aca_masterdata | |
| Country / City | `aca_country`, `aca_city` | Choice, Text | |
| Contact person | `aca_contactperson` | Text | |
| Returning | `aca_isreturning` | Yes/No | Worked with us before |
| Default share type / % | `aca_defaultsharetype`, `aca_defaultsharepercent` | Choice, Decimal | Copied to program |
| Entity | `aca_entity` | Choice | Default Conference |

**`aca_workshop`**
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Name ★ | `aca_name` | Text | |
| Program | `aca_programid` | Lookup, parental | |
| Sales description | `aca_description` | Multiline | Visible to Marketing and Studio |
| Topics | `aca_topics` | Multiline | |
| Event day | `aca_eventdayid` | Lookup → aca_eventday | |
| Start / End | `aca_start`, `aca_end` | Date and time | |
| Hall / room | `aca_hall` | Text | |
| Target capacity | `aca_targetcapacity` | Whole number | |
| Budget / Actual cost / Revenue / Net | `aca_totalbudget`, `aca_totalactualcost`, `aca_totalrevenue`, `aca_netresult` | Currency | Rollups / flow |
| Registered / Attended | `aca_registeredcount`, `aca_attendedcount` | Whole number | Rollups |

**`aca_eventday`**: `aca_programid` (parental), `aca_date` (Date only, alternate key Program + Date), `aca_label` (Text, e.g. "Day 1").

**`aca_permit`**
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Program | `aca_programid` | Lookup, parental | |
| Permit type | `aca_permittype` | Choice: Accreditation, Licence | Alternate key Program + Type |
| Issuing body | `aca_issuingbodyid` | Lookup → aca_masterdata | Accrediting / Licensing Bodies |
| Permit status | `aca_permitstatus` | Choice: Not started, Submitted, Paid, Obtained, Rejected | Chain TODO(BIZ) F6/F7 |
| Submitted on / Paid on / Obtained on | `aca_submittedon`, `aca_paidon`, `aca_obtainedon` | Date only | Stamped on status change |
| Hours | `aca_hours` | Decimal | Accreditation only |
| Fee | `aca_fee` | Currency | Also creates a budget line |
| Reference number | `aca_reference` | Text | |

**`aca_sponsorship`**
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Program | `aca_programid` | Lookup, parental | |
| Sponsor | `aca_accountid` | Lookup → account | Alternate key Program + Sponsor |
| Source | `aca_source` | Choice: Earlier events, New | |
| Sponsorship status | `aca_sponsorshipstatus` | Choice: Not contacted, In discussion, Confirmed, Declined | |
| Package | `aca_sponsorpackageid` | Lookup → aca_sponsorpackage | |
| Amount | `aca_amount` | Currency | Required when Confirmed |
| Confirmed on | `aca_confirmedon` | Date only | Daily / weekly totals |
| Amount received | `aca_amountreceived` | Currency | Rollup of payments In |
| Booth width / depth (m) | `aca_boothwidth`, `aca_boothdepth` | Decimal | Locked until venue area exists (setting) |
| Needs power | `aca_needspower` | Yes/No | |
| Booth x / y (m) | `aca_boothx`, `aca_boothy` | Decimal | Set on the floor plan |

**`aca_sponsorpackage`**: `aca_programid`, `aca_name`, `aca_price` (Currency), `aca_boothwidth`, `aca_boothdepth`, `aca_benefits` (Multiline), `aca_quantityavailable` (Whole number). Packages are TODO(BIZ).

**`aca_venueoption`**
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Program | `aca_programid` | Lookup, parental | |
| Venue | `aca_accountid` | Lookup → account (Venue) | |
| Contact person | `aca_contactid` | Lookup → contact | Activities are logged against this option |
| Price | `aca_price` | Currency | |
| Hall width / depth (m) | `aca_hallwidth`, `aca_halldepth` | Decimal | |
| Exhibition width / depth (m) | `aca_expowidth`, `aca_expodepth` | Decimal | Required to agree |
| Power socket positions | `aca_sockets` | Multiline (JSON array of [x,y]) | For the floor plan |
| Option status | `aca_optionstatus` | Choice: Considering, Yes from contact, Agreed, Rejected | |

**`aca_pricelist`**
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Program | `aca_programid` | Lookup, parental | |
| Workshop | `aca_workshopid` | Lookup → aca_workshop | Blank = conference fee |
| Attendee category | `aca_categoryid` | Lookup → aca_masterdata (Attendee Categories) | Alternate key Program + Workshop + Category |
| Fee | `aca_fee` | Currency | |
| Group minimum / Group discount % | `aca_groupmin`, `aca_groupdiscount` | Whole number, Decimal | |
| Combined-booking rule | `aca_combinedrule` | Choice: Add fees, Bundle price | TODO(BIZ) |

**`aca_registration`**
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Name ★ | `aca_name` | Text | |
| Program | `aca_programid` | Lookup, parental | |
| Person | `aca_contactid` | Lookup → contact | Created or matched on email |
| Email / Phone | `aca_email`, `aca_phone` | Email, Phone | Required: email |
| Category | `aca_categoryid` | Lookup → aca_masterdata | |
| Source | `aca_source` | Choice: Marketing CRM, Manual entry, Upload, Walk-in | |
| CRM reference | `aca_crmreference` | Text | Alternate key when source = CRM |
| Amount due / Amount paid | `aca_amountdue`, `aca_amountpaid` | Currency | |
| Payment status | `aca_paymentstatus` | Choice: Unpaid, Partly paid, Paid, Refunded, Complimentary | |
| Payment method | `aca_paymentmethodid` | Lookup → aca_masterdata | |
| QR token | `aca_qrtoken` | Text (64) | Random, unguessable; alternate key |
| Confirmation sent on | `aca_confirmationsenton` | Date and time | |
| Present | `aca_ispresent` | Yes/No | Set by first entry scan |
| Badge printed on | `aca_badgeprintedon` | Date and time | |
| Survey status | `aca_surveystatus` | Choice: Not sent, Sent, Completed | |
| Certificate issued on | `aca_certificateissuedon` | Date and time | |
| Certificate file | `aca_certificatefile` | File | |

Alternate key **Program + Contact** (one registration per person per program).

**`aca_registrationitem`**: `aca_registrationid` (parental), `aca_itemtype` (Choice: Conference, Workshop), `aca_workshopid`, `aca_fee` (Currency). Alternate key Registration + Item type + Workshop.

**`aca_attendancescan`**
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Registration | `aca_registrationid` | Lookup | |
| Program | `aca_programid` | Lookup | For offline download |
| Scan point | `aca_scanpoint` | Choice: Entry, Lunch, Workshop | |
| Event day | `aca_eventdayid` | Lookup → aca_eventday | |
| Workshop | `aca_workshopid` | Lookup | Workshop scans only |
| Result | `aca_result` | Choice: Accepted, Rejected – already used, Rejected – not booked, Rejected – invalid | |
| Scanned on (device) | `aca_scannedon` | Date and time | |
| Synced on | `aca_syncedon` | Date and time | |
| Device id / Scanned by | `aca_deviceid`, `aca_scannedbyid` | Text, Lookup systemuser | |
| Uniqueness key | `aca_uniquekey` | Text | `{registration}|{point}|{day}|{workshop}` for Accepted rows only; alternate key |

**`aca_surveyresponse`**: `aca_registrationid` (1:1), `aca_submittedon`, `aca_overallscore` (Decimal 0–5), `aca_responselink` (URL), `aca_comments` (Multiline). Survey tool TODO(BIZ) (Microsoft Forms or Customer Voice).

**`aca_budgetline`**
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Item ★ | `aca_name` | Text | |
| Program | `aca_programid` | Lookup, parental | |
| Workshop | `aca_workshopid` | Lookup | Blank = conference-level |
| Cost category | `aca_costcategoryid` | Lookup → aca_masterdata (Cost Categories) | |
| Product type | `aca_producttypeid` | Lookup → aca_masterdata (Product Types) | Production lines |
| Vendor | `aca_vendorid` | Lookup → account (Vendor) | |
| Quantity | `aca_quantity` | Decimal | |
| Unit price | `aca_unitprice` | Currency | |
| Budgeted amount | `aca_budgetamount` | Currency | Target, set before the event |
| Actual amount | `aca_actualamount` | Currency | |
| Line status | `aca_linestatus` | Choice: Planned, Quoted, Contracted, Ordered, Delivered, Paid | "Done" = Contracted or later |
| Done | `aca_isdone` | Yes/No (calculated) | Drives the visual difference |
| Payment status | `aca_paymentstatus` | Choice: Unpaid, Deposit paid, Partly paid, Paid | Rollup from payments |
| Last payment date | `aca_lastpaymentdate` | Date only | |
| Due / delivery date | `aca_duedate` | Date only | |
| Guest | `aca_guestid` | Lookup → aca_guest | Travel and hotel lines |

**`aca_quotation`**: `aca_budgetlineid`, `aca_vendorid` (account), `aca_amount` (Currency), `aca_validuntil` (Date), `aca_awarded` (Yes/No; only one per line), `aca_notes`. Awarding copies vendor and amount to the budget line.

**`aca_payment`**
| Column | Logical name | Type | Notes |
|---|---|---|---|
| Program | `aca_programid` | Lookup | |
| Direction | `aca_direction` | Choice: Out, In | |
| Payment type | `aca_paymenttype` | Choice: Deposit, Instalment, Final, Full, Refund | |
| Budget line | `aca_budgetlineid` | Lookup | Out payments |
| Sponsorship | `aca_sponsorshipid` | Lookup | In payments |
| Partner | `aca_partnerid` | Lookup | Partner share payments |
| Amount | `aca_amount` | Currency | |
| Due date / Paid date | `aca_duedate`, `aca_paiddate` | Date only | A deposit can be months before the event |
| Invoice number / PO number | `aca_invoicenumber`, `aca_ponumber` | Text | |
| Payment status | `aca_paymentstatus` | Choice: Scheduled, Invoiced, Paid, Cancelled | |

**`aca_guest`**: `aca_programid`, `aca_contactid`, `aca_role` (Choice: Speaker, Board, Organising team, Sponsor guest, Other), `aca_from` (Text), `aca_arrival`, `aca_departure` (Date), `aca_transportdetails` (Text), `aca_transporttypeid` (master data), `aca_ticketstatus` (Choice: Requested, Booked, Not needed), `aca_hotelid` (account), `aca_roomtypeid` (master data), `aca_nights` (Whole number, calculated).

**`aca_marketingplan`**: `aca_programid` (1:1), `aca_campaignname`, `aca_crmcampaignid`, `aca_studioeventid`, `aca_budget` (Currency), `aca_leadtarget`, `aca_registrationtarget` (Whole number), `aca_startdate` (Date), `aca_durationdays` (Whole number), `aca_unlinkedleads` (Whole number).

**`aca_marketingdaily`**: `aca_marketingplanid`, `aca_date` (alternate key Plan + Date), `aca_spend` (Currency), `aca_leads`, `aca_registrations` (Whole number), `aca_source` (Choice: Meta, Marketing CRM, Manual).

### 7.3 Value lists (Master Data seed)

**Real values from the business (seed as given):**
- Cost Categories (business costing sheets): Accreditation and CME hours; Speaker tickets, accommodation, transport and fees; Organising team tickets and accommodation; Catering and extra coffee breaks; Gala dinner, entertainment and gala transport; Venue rent and workshop break-out rooms; Audio-visual (screens, stage, sound); Production; Giveaways; Marketing campaign spend; Pre-conference filming and video editing; Conference website; Media coverage; Workshop volunteers and ushers; Workshop materials; Exhibitions and conferences licence fee.
- Product Types (production): Backdrop; 2D mock-up; 3D mock-up; Podium branding; TV box; Certificates and covers; Flags; Trophies; Bags; Lanyards; Folders; Badges; LED screen; Projector; Sound system; Roll-up banner; Banner; Printed program; Stage setup; Booth construction; Photography / video; Other.
- Partner Types: Individual doctor; Board; Society; Association; University.
- Countries / currencies: Egypt → EGP; KSA → SAR.

**Placeholders (TODO(BIZ) — replace when the business returns section 3 of the minutes):**
- Attendee Categories: Doctor, Nurse, Student.
- Session Types: Opening, Lecture, Panel, Workshop, Break, Closing.
- Room Types: Single, Double, Suite.
- Transport Types: Flight, Ground transport.
- Accrediting Bodies: "Accrediting body (to confirm)".
- Licensing Bodies: "Licensing authority (to confirm)".
- Sponsor Package Templates: Platinum, Gold, Silver (prices and booth sizes TBD).

---

## 8. Automation and server-side rules

| # | Rule | Where | Implementation |
|---|---|---|---|
| 1 | Conference can only be created from a partner activity with outcome Yes | aca_program create (Conference) | Plug-in: requires `aca_partnerid` and a Yes activity not yet linked to a program |
| 2 | On create: stages, currency, partner share, sponsor import, marketing plan, CRM campaign, Studio event | aca_program | Flow (post-create) |
| 3 | Stage opens only when its prerequisites are Completed (Conference); strict order (Academy, unchanged) | aca_programstage | Plug-in using `aca_gatemode` and the prerequisite N:N |
| 4 | Stage completion rules per `aca_completionrule` (§3.3) | aca_programstage → Completed | Plug-in |
| 5 | Activity outcome side effects: speaker → Confirmed/Declined/In discussion; sponsorship → Confirmed (amount required)/Declined; venue option → Yes from contact | aca_visit create | Plug-in |
| 6 | Only confirmed speakers in sessions and workshops | aca_deliverysession, aca_programinstructor | Plug-in |
| 7 | Booth area entry locked until the agreed venue has exhibition dimensions (if setting on) | aca_sponsorship | Plug-in + form rule |
| 8 | Floor plan: inside area, no overlap; warn if power needed and no socket within 1 m | aca_sponsorship booth x/y | Plug-in (reject) + UI warning |
| 9 | Currency: child money records use the program currency; cross-currency totals refused | all money tables | Plug-in on create; reports group by currency |
| 10 | Registration: one per person per program; QR token generated; confirmation email with QR | aca_registration | Plug-in (token) + flow (email) |
| 11 | Scan: accept once per registration + point + day (+ workshop); reject duplicates; workshop scan only if booked (setting) | aca_attendancescan | Alternate key + plug-in on create/sync |
| 12 | First accepted entry scan sets Present | aca_attendancescan | Plug-in |
| 13 | After the last event day: send survey to everyone present | aca_program | Scheduled flow |
| 14 | Survey submitted (+ eligibility rule) → merge certificate template → PDF → email → store file | aca_surveyresponse | Flow |
| 15 | Badge: merge badge template with attendee name for printing | aca_registration | Flow or client-side render |
| 16 | Budget line "done" visual state and totals; payment status rolled up from payments | aca_budgetline, aca_payment | Calculated / rollup columns |
| 17 | Program and workshop totals: budget, actual cost, revenue, partner share, net | aca_program, aca_workshop | Flow on change of lines, payments, registrations |
| 18 | Accepting a quotation copies vendor and amount; only one awarded per line | aca_quotation | Plug-in |
| 19 | Permit status change stamps its date; fee creates a budget line | aca_permit | Plug-in |
| 20 | Studio deadline alert one day before due if not delivered (with delay owner) | Venture Studio data | Scheduled flow → notification |
| 21 | Cancelled / Postponed: requires a reason; Postponed requires a new date; open assignments cancelled | aca_program | Plug-in + flow |
| 22 | Closing report generated at Financial close | aca_program | Flow → PDF → aca_document |

---

## 9. Integrations

| System | Direction | What | Status |
|---|---|---|---|
| Marketing CRM (Power App) | Out on create; In daily | Create campaign (name + category); read registrations and leads | TODO(DEV): API / tables of the Marketing CRM |
| Meta ad account | In daily | Spend per campaign | TODO(DEV): access (minutes action item 7) |
| Venture Studio Management | Out on create; In | Create event; read deliverables, due dates, status, delay owner | TODO(DEV): API / tables |
| SharePoint | Both | Program folder per program; contracts, templates, certificates, closing report | Use Dataverse SharePoint document management |
| Email (Outlook / Dataverse email) | Out | Registration confirmation with QR, survey, certificate | Use a shared mailbox |
| Adobe Acrobat Sign *(optional)* | Out / In | Partner, sponsor, vendor and instructor contracts for e-signature; signed PDF back to SharePoint | Needs an Acrobat Sign plan |

Build each integration behind an interface with a **stub implementation** so development and testing work before access is granted.

---

## 10. Security (summary)

- Business units: Academy and Conference under the root (§5). Shared roles at root level.
- Security roles: reuse the Academy roles; add **Conference Manager**, **Conference Staff** (create/write within the Conference BU), **Scanner** (create `aca_attendancescan`, read `aca_registration` minimal columns only), and a **Finance** role covering budget lines, payments, quotations and partner share for both entities.
- Field security profiles: partner share, net result, actual costs and payments readable only by Finance, Conference Manager and Academy Manager (TODO(BIZ): confirm who else may see money).
- Roles, responsibilities and approvals for Conference are still to be returned by the business (minutes section 4). Keep role checks data-driven from `aca_position` so they can be changed without code.

---

## 11. Open decisions: implement as settings

| # | Open point | Default to implement | Where |
|---|---|---|---|
| F1 | Offline scanning approach | Offline queue + central uniqueness (§4.7) | Scanner app |
| F2 | Badge printing: pre-print vs on demand | Both: batch print for pre-registered, single print for walk-ins | Registration module |
| F3 | Workshop entry by QR | Off | `aca_program.aca_workshopscancontrol` |
| F4 | Certificate eligibility; CME hours on certificate | Survey + entry scan; print hours = Yes | `aca_certificaterule`, `aca_printcmehours` |
| F5 | Partner share fixed or per conference | Per conference, percentage, defaulted from partner | `aca_partnersharetype` |
| F6/F7 | Accreditation / licence status chain | Submitted → Paid → Obtained | Permit status choice (labels editable) |
| F8 | Offline registration upload tool | CSV upload in the app | Registration module |
| F9 | Booth area vs venue area order | Booth area locked until venue area exists | Environment variable `aca_BoothNeedsVenueArea` = true |
| F10 | Financial layer in phase 1 or 2 | Build the tables in phase 1; screens behind feature flag `aca_FeatureFinance` | Environment variable |
| — | Combined conference + workshop pricing | Add fees | `aca_pricelist.aca_combinedrule` |
| — | Repeated-conference grouping | Filters + optional `aca_series` | Reports |
| — | Proposed stage 13 Financial close | Seeded but can be deactivated | Stage definition |

Store feature flags and settings as **Dataverse environment variables** (`aca_FeatureFinance`, `aca_FeatureQrScanning`, `aca_BoothNeedsVenueArea`, `aca_CertificateDefaultRule`).

---

## 12. Build order

1. **Model foundation:** `aca_entity` columns and back-fill; business units; stage definition changes and prerequisite N:N; Conference stage seed; placeholder Positions; master data seed (§7.3).
2. **Board → conference creation:** `aca_partner`, activity outcomes on `aca_visit`, create-conference flow (stages, sponsor import, marketing plan, integration stubs).
3. **Speakers, program, workshops:** `aca_programinstructor` changes, sessions, `aca_workshop`, `aca_eventday`.
4. **Permits, venue, sponsors, floor plan:** `aca_permit`, `aca_venueoption`, `aca_sponsorship`, `aca_sponsorpackage`, floor-plan screen and rules.
5. **Registration and price list:** `aca_pricelist`, `aca_registration`, `aca_registrationitem`, CRM import, manual/CSV/walk-in, QR token and confirmation email.
6. **Scanner app (offline) and attendance:** `aca_attendancescan`, sync and duplicate handling, badge printing.
7. **Survey and certificates.**
8. **Financial layer** (behind `aca_FeatureFinance`): budget lines, quotations, payments, guests, partner share, totals, closing report.
9. **Marketing and Studio:** marketing plan, daily actuals, pacing, Studio alerts (stubs until access).
10. **Reports, cancellation/postponement, security hardening.**

**Definition of done for each step:**
- Academy screens and rules still behave exactly as documented.
- Every new rule is enforced server-side, with the user-facing message.
- Placeholders are marked `TODO(BIZ)`.
- Sample data exists for one Egypt (EGP) conference and one KSA (SAR) conference.
- A short smoke test walks one conference from partner Yes to certificate.

---

## 13. Sample data for development

Seed with `aca_istest = Yes` (existing Academy column):
- **Pediatric Update Conference 2027:** Egypt, EGP, two days, partner Egyptian Pediatric Board. Five speakers (one pending). Two workshops. Venue agreed (exhibition area 20 × 30 m). Three confirmed sponsors. About 40 registrations. Budget lines across the cost categories.
- **Diabetes Spring Symposium 2027:** KSA, SAR, early stage. Marketing plan 3,000 SAR budget, 300 leads, 30 registrations over 30 days.
- **Pain Medicine Conference:** four workshops, each with its own fee, speakers, cost lines and net result (mirrors the business's example).

All names and figures are sample data; do not use real attendee or doctor data in development.
