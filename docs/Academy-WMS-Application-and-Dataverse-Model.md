# Andalusia Academy Work Management System — Application & Dataverse Model

Prepared 8 December 2026. Based on the Academy WMS prototype (Prototype V5, Revision 19.1) reviewed on 2 December 2026.

This file has two parts:

1. **[The application](#part-1--the-application)** — screens, roles and permissions, forms and fields, the 8-stage lifecycle, and every business rule and restriction.
2. **[The Dataverse data model](#part-2--dataverse-data-model)** — tables, columns, relationships, choices, security model and automation needed to build it on Dataverse.

---

# Part 1 — The application

## Overview

The Andalusia Academy Work Management System is a single-page prototype (Prototype V5, Revision 19.1 "Pixel-Matched Executive UI") that runs Academy programs through an 8-stage lifecycle and manages team tasks, visits, instructors, documents and reports. Access is governed by the employee's **Position** (20 Positions), not by user accounts.

- **Demo reviewed:** https://aquamarine-goose-373798.hostingersite.com/ — signed in as employee "test", Academic Department, Primary Position **Academy Manager** (the highest authority).
- **Sample data at review:** 3 programs (PRG-0001 Clinical Leadership Certificate, PRG-0002 Academy Workflow Test Program, PRG-0003 Academy Stage 2–8 Test Program), 15 tasks, 8 team members.
- **How it was documented:** each screen was opened in the live demo, and roles, stage rules and validation messages were read from the app's own configuration (Position Rules, Workflow Rules, Master Data) and its on-screen error messages.
- **Prototype boundary (stated in Administration → System):** primary database SQLite, readable backup store.json, a personal Excel mirror, API contract `/api/store` + exports. Authentication, multi-user authorization, SharePoint document storage, Power Automate approvals and Dataverse/PostgreSQL are *not* live; the target production path is REST / SharePoint / Power Platform.
- **Calendar:** working week Sunday–Thursday.

## Navigation and layout

The left sidebar holds 16 entries; the top bar has notifications, a Today's Tasks shortcut, a quick-add (+) button and global search. The sidebar can be hidden, the theme switched (7 themes: Terracotta, Ocean, Forest, Plum, Midnight, Sandstone, Rose), and on mobile a bottom bar shows Dashboard, Tasks, Programs, Profile and **More** (the rest).

| # | Menu item | What it shows |
| --- | --- | --- |
| 1 | Manager Dashboard | Executive KPIs (Program Completion, Task Performance, Team Utilization, Delivery This Month, Budget Utilization, Financial Health), counters (Active / At-Risk Programs, Overdue / Blocked Tasks, Team Members, Open Approvals), Performance Summary, Attention Required, Recent Activity, Quick Actions. **Academy Manager only.** |
| 2 | My Tasks / Tasks Manager | Team Workload, Task Status Distribution, Overdue & Blocked Alerts, All Team Tasks; filters: Team Member/Position, Project, Status, Priority, Due (Today / This Week / Overdue). |
| 3 | Plan | Operational activities across programs (In progress / Upcoming); filter by Program and Activity lane; "Plan a visit". |
| 4 | Visits | Contact directory and visit records; Add contact, Add visit. |
| 5 | Planner | Weekly / Monthly / Quarterly task views with Previous / Current / Next and Export Weekly Report. |
| 6 | Programs | Program list (filter by Status and Stage), New Program, and the Program Workspace (lifecycle bar + tabs Overview, Tasks, Requirements, Documents, Activity). |
| 7 | Instructors | Instructor Status, Expertise Distribution, Readiness Overview, Needs Attention, Instructor Directory; Add Instructor, Excel import, Load Test Instructors. |
| 8 | Operations | Operational Activities for a selected program (four lanes). |
| 9 | Finance | Revenue & Cost by Program, Cash Flow Summary, Outstanding Settlements, Revenue Mix, Program Profitability, Settlement & Closure, Program Finance Records. |
| 10 | Schedule | Today's Schedule and Upcoming Sessions; Calendar or Agenda view. |
| 11 | Documents | Program document records; filter by Program, Stage, Type; Add Document. |
| 12 | Reports | Weekly, Monthly, Quarterly, Program Report, Management Summary; Export PDF / Excel. |
| 13 | History | Completed Tasks, Program Audit, System Audit. |
| 14 | Training | Guided 8-step lifecycle walkthrough (Previous / Complete Step / Restart Training). |
| 15 | Administration | Position Rules, Workflow Rules, Master Data, Employee Registry, System. **Academy Manager only.** |
| 16 | Profile | Employee information, Positions, default view, theme, data backup/import and test-data loaders. |

## Roles and permissions

Each employee has one Primary Position plus optional Additional Positions; permissions are the union of their active Positions. The Academy Manager can do everything; every other Position can only complete work assigned to it. All registered Positions can *view* every program summary.

**Cross-cutting permission groups**

- **Can create a program request:** Academy Manager, Program Operations Executive, MBA/DBA Program Executive, Academy BD & Partnerships Head, Academy Operations Supervisor.
- **Operations group (can work in Operations):** Academy Manager, Academy Operations Supervisor, Program Coordinator, and the four Operations Specialists.
- **Academy Manager only:** Manager Dashboard, Administration, team management, assigning tasks to other team members, managing the instructor directory, loading test instructors, all Go/No-Go decisions and stage completions.

| Position | Visible modules | Core actions |
| --- | --- | --- |
| Academy Manager | Manager Dashboard, My Work, Planner, Programs, Approvals, Readiness, Operations, Finance, Schedule, Reports, Team Members | Create program request; override/fill any lifecycle work; complete any stage; approve Greenlight; Launch Planning Go/No-Go; Readiness Go/Conditional Go/No-Go; approve Final Closure; review all team workload |
| Academy Operations Supervisor | My Work, Tasks, Planner, Programs, Operations, Readiness, Finance, Schedule, Reports | Assign operational owners; review operational work; return incomplete work; prepare readiness; complete course review |
| Program Operations Executive | My Work, Tasks, Programs, Planner, Reports | Create program request; submit Greenlight; prepare instructor setup; coordinate launch planning |
| MBA/DBA Program Executive | My Work, Tasks, Programs, Planner, Reports | Create applicable requests; maintain program records; coordinate assigned work |
| Academy Curriculum Development Manager | My Work, Tasks, Programs, Curriculum, Assessment, Reports | Build curriculum; complete QA; lock curriculum; validate assessment; manage certificates |
| Curriculum Developer | My Work, Tasks, Programs, Curriculum, Reports | Build outline; record topics and competences; set duration; prepare pack for QA |
| Academy BD & Partnerships Head | My Work, Tasks, Programs, Commercial, Reports | Create eligible requests; manage B2B opportunity; review proposals; oversee partnerships |
| Business Developer | My Work, Tasks, Programs, Commercial, Reports | Update opportunity stage; prepare proposal; record commercial follow-up |
| Operations Specialist — Instructor Coordination | My Work, Tasks, Programs, Operations, Reports | Coordinate instructor; log interactions and follow-ups; complete Instructors activity |
| Operations Specialist — Logistics | My Work, Tasks, Programs, Operations, Reports | Confirm venue; prepare materials; complete Logistics activity |
| Operations Specialist — Registration | My Work, Tasks, Programs, Operations, Reports | Maintain attendee list; confirm expected count; complete Attendees activity |
| Operations Specialist — Partnerships Support | My Work, Tasks, Programs, Operations, Reports | Coordinate sponsor; record meetings and follow-ups; complete Sponsorships activity |
| Program Coordinator | My Work, Tasks, Planner, Programs, Operations, Delivery, Schedule, Reports | Prepare delivery; update sessions; record attendance and incidents; upload execution evidence |
| Finance — PMB | My Work, Tasks, Planner, Programs, Finance, Schedule, Reports | Record actual revenue and cost; review financial performance; close P&L |
| Finance — Treasury | My Work, Tasks, Planner, Programs, Finance, Schedule, Reports | Confirm sponsorship collection; settle instructor and vendor payments |
| Legal | My Work, Tasks, Programs, Reports | Review contract; confirm signed agreement |
| Marketing Account Manager | My Work, Tasks, Programs, Reports | Prepare marketing brief; confirm campaign readiness; complete launch assets |
| Studio Account Manager | My Work, Tasks, Programs, Reports | Receive studio request; update production status; confirm output readiness |
| Recruitment Head | My Work, Tasks, Programs, Reports | Review eligible graduates; record placements; upload evidence; close Graduate Outcomes |
| Instructor / SME | My Work, Tasks, Programs, Profile | View assigned programs; complete assigned actions; review academic material |

Position Rules (description, visible modules, core actions) are editable by the Academy Manager in Administration → Position Rules, with Save Position Rule and Reset Override.

## Modules and features

Required fields are marked with \*. Dropdown values come from Master Data unless listed.

### Registration and Profile

- **Register Employee Information** (first launch gate): Full Name\*, Academy Email\* (username only; domain fixed to @andalusia.net), Employee ID\*, Department\* (Academic Department, Administration, IT Department, Operations, Marketing, Human Resources), Primary Position\*, Job Title, Phone, Application Theme. Creates an empty workspace — no tasks or programs.
- **Profile**: same fields plus Additional Positions, Default View, Working Week, profile photo (under 8 MB), Excel Import Mode (Replace or Merge current tasks).
- **Data tools:** Download Excel Workbook, Download Plain-Text Backup, Download Import Template, import backup/Excel; test loaders (Sample Tasks, Test Tasks, Sample Program, Workflow Test Program, Late-Stage Test Program, Stage 2–8 Test Program); **Clear All Local Data** (with confirmation).

### Tasks

**Add New Task:** Task Title\*, Project (Academic, Administration, IT, Marketing, Operations, Strategic, plus each program), Task Category (Curriculum Design, Content Development, Proposal & Documentation, Slide & Material Production, Video Recording & Editing, Assessment Design, Review & Quality Check), Priority (High / Medium / Low), Status (Not Started, In Progress, Completed, On Hold, Cancelled), Deliverable Type (Course Outline, Session Plan, Slide Deck, Lab / Exercise, Assessment, Proposal, Recorded Video), Progress %, Start Date\*, Due Date\*, Estimated Hours, Actual Hours, Recurrence (None, Daily, Weekly, Monthly, Quarterly), Task Link, Notes.

Tasks support inline progress updates, Mark Complete and Delete (with confirmation). Lifecycle work creates **assignment tasks** linked to a program, stage and Position.

### Programs

**New Program:** Program Name\*, Program Type (Certificate Program, Workshop, Corporate Program, Webinar), Route (B2C, B2B, Mixed), Specialty, Region (Egypt, KSA), Start Date\*, End Date\*, Expected Attendees, Preliminary Budget, Objective.

Program statuses: Planned, Preparing, Ready, On Hold, Delivered, Completed. The **Program Workspace** shows the 8-stage lifecycle bar with progress per stage, overall readiness %, and tabs: Overview (program overview, key metrics, budget snapshot, top blockers, team), Tasks, Requirements (stage form and completion control), Documents, Activity (audit).

### Operations (four operational lanes per program)

| Lane | Owner Position | Key fields |
| --- | --- | --- |
| Instructors | Operations Specialist — Instructor Coordination | Instructor type, fee, agenda |
| Logistics & Place | Operations Specialist — Logistics | Venue, materials, budget |
| Attendees | Operations Specialist — Registration | Attendee type and subtype, fee, payment method, expected count, attendee list |
| Sponsorships | Operations Specialist — Partnerships Support | Sponsor, amount |

Each lane has status, progress, comment and logged interactions (**Log Visit / Interaction**: Target\*, Date\*, Interaction Type, Follow-Up Date, Objective\*, Outcome / Comment\*, Evidence).

### Plan and Visits (networking)

- **Add contact:** Contact person\*, Organization, Role, Email, Phone, Relationship notes.
- **Add visit:** Contact person\*, Program, Activity\*, Visit date\*, Time, Status (Upcoming, In Progress, Completed, Cancelled), Visit type (Physical Location, Online Meeting, Phone Call, Event, Email), Location / reference, Purpose\*, Outcome (required when Completed), Follow-up date, Follow-up completed, Next steps, Notes.

### Instructors

**Add Instructor:** Full Name\*, Email, Phone, Specialty, Level (Senior, Consultant, Specialist, Associate), Source (External / Internal), Work Schedule (Project Based, Part Time, Full Time, Hourly), Availability (Available, Limited, Unavailable), Region, Notes. Bulk Excel import with a review screen (added / updated / skipped).

### Documents

**Add Document Record:** Program\*, Stage\*, Activity (Program/Stage level or a lane), Document Type\*, Document Name\*, Reference / URL\*, Notes. Types: Curriculum, Curriculum QA, Instructor Evaluation, Instructor Contract, Instructor Onboarding, Agenda, Marketing Brief, Proposal, Signed Contract, Attendance List, Delivery Evidence, Results, Certificates, Payment Evidence, Performance Report, Recruitment Evidence, Other. Documents are references (links), not uploaded files.

### Delivery incidents and improvements

- **Add Delivery Incident:** Category (Instructor, Venue, Materials, Attendee, Technology, Safety, Other), Severity (Low, Medium, High, Critical), Description\*, Owner Position, Due Date — creates an assignment.
- **Add Improvement Action:** Improvement Action\*, Owner Position\*, Due Date\*.

### Finance, Schedule, Reports, History, Training

- **Finance:** actual revenue/cost, sponsorship collected, instructor and vendor paid, payment proof, P&L closed, per program.
- **Schedule:** delivery sessions in Calendar or Agenda view.
- **Reports:** Weekly, Monthly, Quarterly, Program Report, Management Summary (restricted); filters Period, Project, Status, Priority; Export PDF / Excel.
- **History:** Completed & archived tasks, Program Audit, System Audit.
- **Training:** 8-step guided walkthrough showing for each stage the owner, inputs, completion checks and next stage.

### Administration (Academy Manager only)

- **Position Rules:** edit description, visible modules and core actions per Position.
- **Workflow Rules:** read-only table of stage owners, completion requirement and next stage.
- **Master Data:** add or deactivate records in 10 categories: Program Types, Specialties, Regions, Venues, Materials, Sponsors, Instructors, Attendee Subtypes (15 values), Payment Methods (Online Payment, Bank Transfer, Corporate Invoice, Cash), Visit Types.
- **Employee Registry:** local list of registered employees.
- **System:** architecture and production boundary.

## Workflows and statuses

Every program moves through 8 stages in strict order; a stage opens only when the previous one is completed, and the Academy Manager performs the final completion of each stage. Stage statuses are Upcoming → Active → Completed, each with a progress %.

| # | Stage (short name) | Owners | Completion requirement | Next |
| --- | --- | --- | --- | --- |
| 1 | Request & Greenlight (Planning) | Academy Manager / Program Operations Executive | Complete request; manager Greenlight approval or return | Curriculum |
| 2 | Curriculum | Curriculum Developer / Curriculum Development Manager | Outline, topic, competences, duration, learning outcomes, structure, assessment blueprint, curriculum pack; 4 QA checks; lock | Instructor Setup |
| 3 | Instructor Setup (Instructor) | Program Operations / Curriculum / Academy Manager / Legal / Operations Supervisor | Instructor selected; rate per hour, project basis, work schedule, level, assigned groups, source recorded; fee approved; contract signed; onboarding complete | Launch, Commercial, Operations & Finance |
| 4 | Launch, Commercial, Operations & Finance (Launch & Ops) | Operations / Marketing / Studio / Commercial / Finance / Academy Manager | Manager-approved launch plan; completed commercial routes; four approved operational lanes; PMB and Treasury finance controls closed | Readiness, Delivery & Assessment |
| 5 | Readiness, Delivery & Assessment (Delivery) | Operations Supervisor / Academy Manager / Program Coordinator / Curriculum | Readiness decision; delivery complete with incidents resolved; valid assessment and certification evidence | Graduate Outcomes |
| 6 | Graduate Outcomes (Outcomes) | Recruitment Head | Valid outcome counts and evidence, or stage marked N/A | Reporting & Improvement |
| 7 | Reporting & Improvement (Evaluation) | Academy Operations Supervisor / Academy Manager | Performance report, completed course review, all improvement actions done | Final Closure |
| 8 | Final Closure (Closeout) | Academy Manager | All applicable stages closed; operational and financial closure approvals; lessons learned | Completed |

**Order of work inside Stage 4**

1. Launch Planning: workshop plan, fee/price, minimum participants and capacity, research, marketing brief, reference link, P&L inputs (budget, expected revenue), schedule confirmed, studio request and instructor shooting. Submitted to the Academy Manager.
2. Academy Manager decision: **Go** creates the Commercial work; **No-Go** requires a reason and creates corrective work.
3. Commercial: B2C route (fee, payment method, leads, registered, paid, waitlist) and/or B2B route (account, opportunity stage, proposal, contract, value, participants) depending on the program Route. Completion activates Operational Activities.
4. Operational Activities: the four lanes are completed by their owners, then approved by the Academy Operations Supervisor (or Manager). Approval activates Finance.
5. Finance: Treasury settlements and evidence, PMB P&L close. Then the Manager completes Stage 4.

**Order of work inside Stage 5**

1. Readiness checklist (8 items): agenda, instructor contract, venue, materials, attendees communicated, sponsor confirmed, finance clearance, AV test. Can be refreshed from program evidence.
2. Manager readiness decision: **Go** or **Conditional Go** activates Delivery; **No-Go** puts the program On Hold.
3. Delivery: instructor check-in, all sessions completed, attendance, execution evidence, incidents resolved.
4. Assessment & Certification: assessment completed, pass count, feedback score, results evidence, certificates issued and evidence.

**Assignments and notifications.** Each stage action creates an assignment for the owning Position, which appears as a task in that person's My Work and as a notification. Every action is written to the program audit (History → Program Audit).

## Business rules, validations and restrictions

The app blocks an action and shows the quoted message when a rule is broken. Messages below are taken from the application as it stands.

| Area | Rule / restriction | Message shown |
| --- | --- | --- |
| Access | Manager Dashboard only for Academy Manager | "Manager Dashboard is restricted to the Academy Manager" |
| Access | Administration only for Academy Manager | "Administration is restricted to the Academy Manager Position in this prototype" |
| Access | Team management / member profiles only for Academy Manager | "Team management is restricted to the Academy Manager" |
| Access | Only the Manager can assign tasks to others | "Assigning tasks to other team members is restricted to the Academy Manager" |
| Access | Users complete only their own Position's work | "You can complete only work assigned to your active Position" / "This activity belongs to another Position" |
| Access | Program creation limited to 5 Positions | "Your current Position cannot create a Program in Prototype V5" |
| Access | Instructor directory and test instructors — Manager only | "Only the Academy Manager can manage the instructor directory" |
| Access | Management Summary report is restricted | "Management Summary — Restricted" |
| Registration | Email username: letters/digits, may include . \_ -, 2–63 chars, domain @andalusia.net | "Enter a valid Andalusia email username" |
| Profile | Profile photo under 8 MB | "Profile image must be smaller than 8 MB." |
| Tasks | Start and due dates required; due not before start | "Start and due dates are required" / "Due date cannot be before start date" |
| Tasks | A task is **Overdue** when due date is past and status is not Completed or Cancelled | (status badge) |
| Assignments | Task, assigned Position and due date required | "Task, assigned Position, and due date are required" |
| Programs | End date not before start date | "Program end date cannot be before start date" |
| Stage 1 | Name, Objective, Demand Evidence required; Expected Attendees and Preliminary Budget > 0 | "Program Name is required.", "Expected Attendees must be greater than zero.", etc. |
| All stages | Strict order; no re-completion | "Complete the preceding lifecycle stage first" / "This lifecycle stage is already completed" |
| Stage 2 | QA only after Greenlight; all fields before QA; all 4 QA checks; lock needs fields + QA + pack | "Greenlight must be approved before curriculum QA", "Complete all four academic QA checks" |
| Stage 2 | QA only by Curriculum Management or Manager | "Academic QA requires Curriculum Management or Academy Manager authority" |
| Stage 3 | All instructor setup items, fee approval, contract, onboarding | "Complete instructor selection, R/H, engagement details, level, assigned groups, source, approved fee, contract and onboarding first" |
| Stage 4 | Full launch plan before submission or Go | "The complete Launch Planning record is required before Go" |
| Stage 4 | No-Go needs a reason | "Enter the No-Go reason before recording the decision" |
| Stage 4 | Commercial locked until Go | "Academy Manager Go is required before Commercial can begin." |
| Stage 4 | B2C: status Completed; registered ≤ leads; paid ≤ registered; waitlist ≥ 0 | "B2C paid participants cannot exceed registered participants." |
| Stage 4 | B2B: stage Contracted or Won; account, proposal and contract references required; value and participants ≥ 0 | "B2B contract reference is required." |
| Stage 4 | Lane completion needs data, at least one interaction and closed follow-ups | "Complete the required activity data, record an interaction, and close follow-ups first" |
| Stage 4 | Supervisor approval only after all four lanes are done | "All four operational activities must be completed before supervisor approval" |
| Stage 4 | Finance close needs Treasury settlements/evidence and PMB P&L closed | "Complete Treasury settlements/evidence and close the PMB P&L first" |
| Stage 5 | Every readiness item before authorizing delivery; Delivery locked until Go/Conditional Go | "Complete every readiness checklist item before authorizing delivery" |
| Stage 5 | Delivery: instructor check-in, all sessions, evidence; no open incidents | "Resolve all open delivery incidents before completion" |
| Stage 5 | Pass count ≤ attendance; certificates ≤ pass count; feedback 0–5 | "Certificates issued cannot exceed the approved pass count." |
| Stage 6 | Consistent outcome counts and evidence, or N/A | "Graduate outcome counts are inconsistent" / "Add graduate outcome evidence before completion" |
| Stage 7 | Report, review and all improvement actions done | "Complete the performance report, course review, and every improvement action first" |
| Stage 8 | Both closure approvals and lessons learned; all earlier stages and assignments closed | "Approve both closure controls and record lessons learned" |
| Documents | A program must exist first | "Create a Program before adding a document" |
| Instructors | Name required and unique | "An instructor with this name already exists" |
| Master Data | No duplicate records | "This master-data record already exists" |
| Visits | Outcome required when a visit is Completed | (field label) |

Destructive actions ask for confirmation: delete task, remove document record, and Clear All Local Data.

## Observations, gaps and open questions

The prototype enforces its workflow rules well, but security and data storage are simulated and need production design.

- **No real authentication.** The user picks their own Position (and Additional Positions) at registration and in Profile, so anyone can make themselves Academy Manager. Production needs Entra ID sign-in and server-side role assignment.
- **All restrictions are client-side.** Permission checks run in the browser; the API (`/api/store`) must enforce the same rules.
- **Open program visibility.** Every registered Position can view every program summary, including finance figures; confirm whether this is intended.
- **Documents are links only.** No file upload or SharePoint storage yet.
- **Approvals are in-app.** Greenlight, Go/No-Go and closure approvals are not routed through Power Automate or email.
- **Position Rules overrides** change visible modules and actions without versioning or approval history beyond the audit log.
- **Module names in Position Rules** (e.g. Approvals, Readiness, Curriculum, Commercial, Delivery, Assessment, Team Members) are not separate sidebar items; they map to areas inside Programs and the Dashboard.
- **Test-data tools** (sample programs, test instructors, Clear All Local Data) are visible in Profile and should be removed or restricted in production.

Open questions for the business owner:

- [ ] Should non-manager Positions see other programs' budgets and finance data?
- [ ] Who may change a user's Position in production (HR, Academy Manager, IT)?
- [ ] Is Conditional Go tracked with conditions and a deadline, or just recorded?
- [ ] Which Microsoft target is final: SharePoint lists, Dataverse, or PostgreSQL behind REST?

---

# Part 2 — Dataverse data model

## Design choices

The model needs **29 custom tables** around one hub, **Program**, plus 4 standard Dataverse tables. It mirrors the prototype's data store one-for-one, so every screen, rule and message in the Application tab has a home.

- **Solution and prefix:** one unmanaged solution *Andalusia Academy WMS*, publisher prefix **`aca_`** (assumed — swap for your publisher's prefix). Logical names below omit the prefix in prose but include it in the tables.
- **Standard tables reused:** `systemuser` (employees sign in with Entra ID), `team` (one owner team per Position), `contact` and `account` (Visits contact directory and B2B accounts).
- **One table per lifecycle stage record** (Curriculum, Launch Plan, Readiness, Finance…) rather than 150+ columns on Program. Each is 1:1 with Program (a lookup with an alternate key on Program). This lets each stage carry its own security, auditing and form, and keeps Finance data away from non-finance Positions.
- **Repeating items are child tables** (stages, operational lanes, sessions, incidents, improvement actions, shortlisted instructors, visits, documents, assignments).
- **Master Data** uses one lookup table with a Category choice (10 categories) so the Academy Manager maintains all lists in one place, as in the prototype.
- **Tasks:** a dedicated `aca_task` table is modelled below. If the Academy should share the group TMS, map these columns onto the existing `hx_tasks` table instead and keep `aca_assignment` as the link.
- **Money columns** use Currency type with the org base currency (EGP); KSA programs carry their own transaction currency.
- **Auditing on** for Program and all stage tables; this replaces the prototype's Program Audit / System Audit.

## At a glance

```mermaid
erDiagram
    aca_program ||--o{ aca_programstage : "has 8 stages"
    aca_stagedefinition ||--o{ aca_programstage : defines
    aca_program ||--|| aca_curriculum : "stage 2"
    aca_program ||--|| aca_instructorsetup : "stage 3"
    aca_program ||--|| aca_launchplan : "stage 4a"
    aca_program ||--|| aca_commercial : "stage 4b"
    aca_program ||--|| aca_finance : "stage 4d"
    aca_program ||--|| aca_readiness : "stage 5a"
    aca_program ||--|| aca_delivery : "stage 5b"
    aca_program ||--|| aca_assessment : "stage 5c"
    aca_program ||--|| aca_graduateoutcome : "stage 6"
    aca_program ||--|| aca_improvementreview : "stage 7"
    aca_program ||--|| aca_closure : "stage 8"
    aca_program ||--o{ aca_operationalactivity : "4 lanes"
    aca_program ||--o{ aca_deliverysession : sessions
    aca_program ||--o{ aca_incident : incidents
    aca_program ||--o{ aca_improvementaction : actions
    aca_program ||--o{ aca_programinstructor : shortlist
    aca_instructor ||--o{ aca_programinstructor : "selected for"
    aca_instructor ||--o{ aca_deliverysession : teaches
    aca_program ||--o{ aca_assignment : "work items"
    aca_program ||--o{ aca_document : documents
    aca_program ||--o{ aca_task : tasks
    aca_assignment ||--o{ aca_task : creates
    aca_assignment ||--o{ aca_notification : notifies
    aca_operationalactivity ||--o{ aca_visit : interactions
    contact ||--o{ aca_visit : "visited"
    account ||--o| aca_commercial : "B2B account"
    aca_position ||--o{ aca_assignment : owns
    aca_position ||--o{ aca_employeeposition : "held by"
    systemuser ||--o{ aca_employeeposition : holds
    systemuser ||--|| aca_employeeprofile : profile
    aca_position }o--|| team : "owner team"
    aca_masterdata ||--o{ aca_program : "type, specialty, region"
```

Program is the hub: 11 stage records hang 1:1 from it, 9 child tables 1:N. Instructor links to Program Instructor and Delivery Session; Contact and Account link to Visit and Commercial (B2B account); Visit links to an Operational Activity; Notification points at an Assignment.

## Table catalogue

| # | Table (display) | Logical name | Parent / relationship | Purpose |
| --- | --- | --- | --- | --- |
| 1 | Program | `aca_program` | — (hub) | One record per Academy program; request & greenlight data |
| 2 | Program Stage | `aca_programstage` | Program 1:N (8 rows) | Status and progress of each lifecycle stage |
| 3 | Stage Definition | `aca_stagedefinition` | — (config) | The 8 stages, order, owners, requirement, next stage (Workflow Rules) |
| 4 | Position | `aca_position` | — (config) | 20 Positions with description, visible modules, core actions (Position Rules) |
| 5 | Employee Position | `aca_employeeposition` | systemuser N:N Position | Primary and additional Positions per employee |
| 6 | Employee Profile | `aca_employeeprofile` | systemuser 1:1 | Employee ID, department, job title, default view, theme |
| 7 | Curriculum | `aca_curriculum` | Program 1:1 | Stage 2 content, QA checks, lock |
| 8 | Instructor | `aca_instructor` | — (directory) | Instructor directory |
| 9 | Instructor Setup | `aca_instructorsetup` | Program 1:1 | Stage 3 engagement, fee, contract, onboarding |
| 10 | Program Instructor | `aca_programinstructor` | Program N:N Instructor | Shortlisted / evaluated / selected instructors |
| 11 | Launch Plan | `aca_launchplan` | Program 1:1 | Stage 4 launch planning and Manager Go / No-Go |
| 12 | Commercial | `aca_commercial` | Program 1:1 | Stage 4 B2C and B2B routes |
| 13 | Operational Activity | `aca_operationalactivity` | Program 1:N (4 lanes) | Instructors, Logistics & Place, Attendees, Sponsorships |
| 14 | Visit / Interaction | `aca_visit` | Contact, Program, Operational Activity | Visits and logged interactions |
| 15 | Readiness | `aca_readiness` | Program 1:1 | 8-item checklist and readiness decision |
| 16 | Delivery | `aca_delivery` | Program 1:1 | Delivery header: attendance, check-in, evidence |
| 17 | Delivery Session | `aca_deliverysession` | Program 1:N | Scheduled sessions (Schedule screen) |
| 18 | Delivery Incident | `aca_incident` | Program 1:N | Incidents with severity and owner |
| 19 | Assessment | `aca_assessment` | Program 1:1 | Assessment and certification |
| 20 | Program Finance | `aca_finance` | Program 1:1 | PMB and Treasury controls, P&L close |
| 21 | Graduate Outcome | `aca_graduateoutcome` | Program 1:1 | Stage 6 recruitment counts |
| 22 | Improvement Review | `aca_improvementreview` | Program 1:1 | Stage 7 report and course review |
| 23 | Improvement Action | `aca_improvementaction` | Program 1:N | Actions assigned to Positions |
| 24 | Program Closure | `aca_closure` | Program 1:1 | Stage 8 closure approvals and lessons |
| 25 | Task | `aca_task` | Program N:1 (optional) | Personal and assigned tasks |
| 26 | Assignment | `aca_assignment` | Program, Stage, Position | Workflow work item routed to a Position |
| 27 | Document | `aca_document` | Program, Stage, Activity | Document records (link or SharePoint file) |
| 28 | Notification | `aca_notification` | systemuser, Assignment | In-app notifications |
| 29 | Master Data | `aca_masterdata` | — (config) | Program types, specialties, regions, venues, materials, sponsors, attendee subtypes, payment methods, visit types |

Standard tables used: `systemuser`, `team`, `contact`, `account`.

## Columns — core tables

Every custom table also gets the standard columns (owner, created/modified on and by, status, status reason). ★ = primary name column; \* = business-required.

### aca\_program — Program (ownership: User/Team)

| Column | Logical name | Type | Notes |
| --- | --- | --- | --- |
| Program Code | `aca_programcode` | Autonumber | PRG-{SEQNUM:4}; alternate key |
| Program Name ★\* | `aca_name` | Text (200) |  |
| Program Type | `aca_programtypeid` | Lookup → aca\_masterdata | Filter: Category = Program Type |
| Route | `aca_route` | Choice: Route | B2C, B2B, Mixed |
| Specialty | `aca_specialtyid` | Lookup → aca\_masterdata | Category = Specialty |
| Region | `aca_regionid` | Lookup → aca\_masterdata | Category = Region |
| Start Date\* | `aca_startdate` | Date only |  |
| End Date\* | `aca_enddate` | Date only | Must be ≥ Start Date |
| Expected Attendees\* | `aca_expectedattendees` | Whole number | > 0 |
| Preliminary Budget\* | `aca_preliminarybudget` | Currency | > 0 |
| Objective\* | `aca_objective` | Multiline text |  |
| Demand Evidence\* | `aca_demandevidence` | Multiline text |  |
| Request Priority | `aca_priority` | Choice: Priority |  |
| Program Owner | `aca_programownerid` | Lookup → systemuser |  |
| Owner Position | `aca_ownerpositionid` | Lookup → aca\_position |  |
| Program Status | `aca_programstatus` | Choice: Program Status | Planned, Preparing, Ready, On Hold, Delivered, Completed |
| Current Stage | `aca_currentstageid` | Lookup → aca\_stagedefinition | Set by flow on stage completion |
| Overall Progress % | `aca_overallprogress` | Decimal (0–100) | Rollup / flow |
| Greenlight Decision | `aca_greenlightdecision` | Choice: Decision | Approved / Returned |
| Greenlight By / On | `aca_greenlightbyid`, `aca_greenlighton` | Lookup systemuser, DateTime |  |
| Is Test Record | `aca_istest` | Yes/No | Replaces prototype test loaders |

### aca\_programstage — Program Stage (8 rows per program)

| Column | Logical name | Type | Notes |
| --- | --- | --- | --- |
| Name ★ | `aca_name` | Text | "PRG-0003 · Curriculum" |
| Program\* | `aca_programid` | Lookup → aca\_program | Parental, cascade delete |
| Stage\* | `aca_stagedefinitionid` | Lookup → aca\_stagedefinition | Alternate key Program + Stage |
| Stage Status | `aca_stagestatus` | Choice: Stage Status | Upcoming, Active, Completed, N/A |
| Progress % | `aca_progress` | Whole number 0–100 |  |
| Activated On | `aca_activatedon` | DateTime |  |
| Completed On / By | `aca_completedon`, `aca_completedbyid` | DateTime, Lookup systemuser | Academy Manager only |

### aca\_stagedefinition — Stage Definition (config, 8 rows)

| Column | Logical name | Type | Notes |
| --- | --- | --- | --- |
| Stage Name ★ | `aca_name` | Text | e.g. Request & Greenlight |
| Short Name | `aca_shortname` | Text | Planning, Curriculum, Instructor, Launch & Ops, Delivery, Outcomes, Evaluation, Closeout |
| Sequence | `aca_sequence` | Whole number | 1–8, alternate key |
| Purpose | `aca_purpose` | Multiline text |  |
| Owner Positions | `aca_ownerpositions` | Multiline text (or N:N to aca\_position) |  |
| Completion Requirement | `aca_requirement` | Multiline text |  |
| Next Stage | `aca_nextstageid` | Lookup → aca\_stagedefinition (self) | Blank = Completed |

### aca\_position — Position (config, 20 rows)

| Column | Logical name | Type | Notes |
| --- | --- | --- | --- |
| Position Name ★ | `aca_name` | Text | Alternate key |
| Description | `aca_description` | Multiline text |  |
| Visible Modules | `aca_visiblemodules` | Choices (multi-select): Module | Drives app navigation |
| Core Actions | `aca_coreactions` | Multiline text | One per line |
| Can Create Program | `aca_cancreateprogram` | Yes/No | True for 5 Positions |
| Is Operations Position | `aca_isoperations` | Yes/No | True for 7 Positions |
| Is Academy Manager | `aca_ismanager` | Yes/No |  |
| Owner Team | `aca_teamid` | Lookup → team | Team that owns this Position's assignments |
| Has Override | `aca_hasoverride` | Yes/No | Set when Manager edits the rule |

### aca\_employeeposition and aca\_employeeprofile

| Table | Column | Type | Notes |
| --- | --- | --- | --- |
| aca\_employeeposition | Employee\* (`aca_userid`) | Lookup → systemuser |  |
| aca\_employeeposition | Position\* (`aca_positionid`) | Lookup → aca\_position | Alternate key User + Position |
| aca\_employeeposition | Is Primary (`aca_isprimary`) | Yes/No | Exactly one per user |
| aca\_employeeposition | Active (`aca_isactive`) | Yes/No |  |
| aca\_employeeprofile | Employee\* (`aca_userid`) | Lookup → systemuser | 1:1, alternate key |
| aca\_employeeprofile | Employee ID\* (`aca_employeenumber`) | Text | Alternate key |
| aca\_employeeprofile | Department\* (`aca_department`) | Choice: Department |  |
| aca\_employeeprofile | Job Title, Phone | Text | Can come from systemuser |
| aca\_employeeprofile | Default View (`aca_defaultview`) | Choice: Module |  |
| aca\_employeeprofile | Theme (`aca_theme`) | Choice: Theme |  |

## Columns — lifecycle stage records

Each table below has `aca_programid` (Lookup → aca\_program, parental, alternate key so there is one record per program), a primary name ★ `aca_name` ("PRG-0003 · \<stage>"), and `aca_recordstatus` (Choice: Record Status — Draft, Submitted, Ready for Manager, Completed, Returned).

### aca\_curriculum — Stage 2

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Curriculum Owner (`aca_curriculumownerid`) | Lookup → systemuser |  |
| Outline\* (`aca_outline`) | Multiline text |  |
| Topic\* (`aca_topic`) | Text |  |
| Competences\* (`aca_competences`) | Multiline text |  |
| Duration\* (`aca_duration`) | Text | e.g. "5 days / 30 hours" |
| Learning Outcomes\* (`aca_learningoutcomes`) | Multiline text |  |
| Program Structure\* (`aca_structure`) | Multiline text |  |
| Assessment Blueprint\* (`aca_assessmentblueprint`) | Multiline text |  |
| Curriculum Pack Reference\* (`aca_draftfile`) | URL / File |  |
| QA — Details (`aca_qadetails`) | Yes/No | Outline, topic, competences, duration |
| QA — Outcomes (`aca_qaoutcomes`) | Yes/No | Learning outcomes reviewed |
| QA — Structure (`aca_qastructure`) | Yes/No | Structure and duration validated |
| QA — Assessment (`aca_qaassessment`) | Yes/No | Assessment blueprint validated |
| QA Passed (`aca_qapassed`) | Yes/No | All 4 checks true |
| Version (`aca_version`) | Text |  |
| Locked (`aca_locked`) | Yes/No | Makes record read-only |
| Released On (`aca_releasedon`) | DateTime |  |

### aca\_instructorsetup — Stage 3

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Rate per Hour (`aca_rateperhour`) | Currency | "R/H" |
| Project Based (`aca_projectbased`) | Yes/No |  |
| Work Schedule (`aca_workschedule`) | Choice: Work Schedule |  |
| Level (`aca_level`) | Choice: Instructor Level |  |
| Assigned Groups (`aca_assignedgroups`) | Text |  |
| Instructor Source (`aca_instructorsource`) | Choice: Source | External / Internal |
| Agreed Fee (`aca_agreedfee`) | Currency |  |
| Fee Approved (`aca_feeapproved`) | Yes/No |  |
| Contract Signed (`aca_contractsigned`) | Yes/No | Legal |
| Contract Reference (`aca_contractreference`) | Text / URL |  |
| Onboarding Complete (`aca_onboardingcomplete`) | Yes/No |  |
| Onboarding Reference (`aca_onboardingreference`) | Text / URL |  |
| Comment (`aca_comment`) | Multiline text |  |

### aca\_launchplan — Stage 4a

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Launch Month (`aca_month`) | Date only |  |
| Workshop (`aca_workshop`) | Text |  |
| Specialty (`aca_specialtyid`) | Lookup → aca\_masterdata |  |
| Level (`aca_level`) | Text |  |
| Target Audience (`aca_targetaudience`) | Multiline text |  |
| Duration (`aca_duration`) | Text |  |
| Teaching Method (`aca_teachingmethod`) | Text |  |
| Hands-on (`aca_handson`) | Yes/No |  |
| Instructor Shooting (`aca_instructorshooting`) | Yes/No | Studio |
| Supplement Change (`aca_supplementchange`) | Text |  |
| Price (`aca_price`) | Currency |  |
| Launch Date (`aca_launchdate`) | Date only |  |
| Priority (`aca_priority`) | Choice: Priority |  |
| Research (`aca_research`) | Multiline text |  |
| Reference Link (`aca_referencelink`) | URL |  |
| Min Participants (`aca_minparticipants`) | Whole number |  |
| Capacity (`aca_capacity`) | Whole number |  |
| Budget (`aca_budget`) | Currency | P&L input |
| Expected Revenue (`aca_expectedrevenue`) | Currency | P&L input |
| Margin Status (`aca_marginstatus`) | Choice: Margin Status | Calculated in flow |
| Schedule Confirmed (`aca_scheduleconfirmed`) | Yes/No |  |
| Marketing Brief (`aca_marketingbrief`) | URL / Multiline |  |
| Studio Requested (`aca_studiorequested`) | Yes/No |  |
| Studio Status (`aca_studiostatus`) | Choice: Studio Status |  |
| Manager Decision (`aca_managerdecision`) | Choice: Go / No-Go |  |
| Decision Reason (`aca_decisionreason`) | Multiline text | Required when No-Go |
| Decided By / On | Lookup systemuser, DateTime |  |

### aca\_commercial — Stage 4b

| Column (logical) | Type | Notes |
| --- | --- | --- |
| B2C Status (`aca_b2cstatus`) | Choice: Activity Status | Must be Completed |
| B2C Fee (`aca_b2cfee`) | Currency |  |
| B2C Payment Method (`aca_b2cpaymentmethodid`) | Lookup → aca\_masterdata |  |
| Leads / Registered / Paid / Waitlist | Whole number × 4 | Registered ≤ Leads; Paid ≤ Registered; Waitlist ≥ 0 |
| B2B Status (`aca_b2bstatus`) | Choice: Activity Status |  |
| B2B Account (`aca_b2baccountid`) | Lookup → account | Required for B2B |
| B2B Opportunity Stage (`aca_b2bstage`) | Choice: Opportunity Stage | Must reach Contracted or Won |
| B2B Proposal Ref (`aca_b2bproposal`) | Text / URL | Required |
| B2B Contract Ref (`aca_b2bcontract`) | Text / URL | Required |
| B2B Contract Value (`aca_b2bvalue`) | Currency | ≥ 0 |
| B2B Participants (`aca_b2bparticipants`) | Whole number | ≥ 0 |

### aca\_readiness — Stage 5a

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Agenda / Instructor Contract / Venue / Materials | Yes/No × 4 | `aca_chkagenda`, `aca_chkinstructorcontract`, `aca_chkvenue`, `aca_chkmaterials` |
| Attendees Communicated / Sponsor Confirmed / Finance Clearance / AV Test | Yes/No × 4 | `aca_chkattendees`, `aca_chksponsor`, `aca_chkfinance`, `aca_chkavtest` |
| Readiness Decision (`aca_decision`) | Choice: Readiness Decision | Go, Conditional Go, No-Go |
| Conditions (`aca_conditions`) | Multiline text | For Conditional Go |
| Prepared By (`aca_preparedbyid`) | Lookup → systemuser | Operations Supervisor |
| Decided By (`aca_decidedbyid`) | Lookup → systemuser | Academy Manager |
| Comment (`aca_comment`) | Multiline text |  |

### aca\_assessment — Stage 5c

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Assessment Completed (`aca_assessmentcompleted`) | Yes/No |  |
| Pass Count (`aca_passcount`) | Whole number | ≤ Delivery actual attendees |
| Feedback Score (`aca_feedbackscore`) | Decimal 0–5 |  |
| Results Evidence (`aca_resultfile`) | URL / File |  |
| Certificates Issued (`aca_certificatesissued`) | Whole number | ≤ Pass Count |
| Certificate Evidence (`aca_certificatefile`) | URL / File |  |
| Comment (`aca_comment`) | Multiline text |  |

### aca\_finance — Stage 4d (column security on)

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Actual Revenue (`aca_actualrevenue`) | Currency | PMB |
| Actual Cost (`aca_actualcost`) | Currency | PMB |
| Margin (`aca_margin`) | Currency (calculated) | Revenue − Cost |
| Sponsorship Collected (`aca_sponsorshipcollected`) | Yes/No | Treasury |
| Instructor Paid (`aca_instructorpaid`) | Yes/No | Treasury |
| Vendor Paid (`aca_vendorpaid`) | Yes/No | Treasury |
| Payment Proof (`aca_paymentproof`) | URL / File | Treasury |
| P&L Closed (`aca_pnlclosed`) | Yes/No | PMB |
| Comment (`aca_comment`) | Multiline text |  |

### aca\_graduateoutcome — Stage 6

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Applicable (`aca_applicable`) | Yes/No | No = stage completed as N/A |
| Eligible / Consented / Job Ready | Whole number × 3 | Counts must not increase down the funnel |
| Placement Pool / Shortlisted / Placed | Whole number × 3 | Placed ≤ Shortlisted ≤ Pool |
| Outcome Evidence (`aca_evidence`) | URL / File | Required to complete |
| Comment (`aca_comment`) | Multiline text |  |

### aca\_improvementreview — Stage 7

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Performance Report (`aca_reportfile`) | URL / File | Required |
| Review Completed (`aca_reviewcompleted`) | Yes/No | Operations Supervisor |
| Open Actions (`aca_openactions`) | Whole number (rollup) | Count of open aca\_improvementaction |
| Comment (`aca_comment`) | Multiline text |  |

### aca\_closure — Stage 8

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Operational Closure Approved (`aca_operationalclosed`) | Yes/No |  |
| Financial Closure Approved (`aca_financialclosed`) | Yes/No |  |
| Lessons Learned\* (`aca_lessons`) | Multiline text |  |
| Closed By (`aca_closedbyid`) | Lookup → systemuser | Academy Manager |
| Closed On (`aca_closedon`) | DateTime |  |

## Columns — operations, delivery, instructors, visits

### aca\_operationalactivity — 4 lanes per program

One table for all four lanes; lane-specific columns are shown or hidden on the form by Lane.

| Column (logical) | Type | Lane | Notes |
| --- | --- | --- | --- |
| Name ★ (`aca_name`) | Text | All | "PRG-0003 · Logistics & Place" |
| Program\* (`aca_programid`) | Lookup → aca\_program | All | Parental; alternate key Program + Lane |
| Lane\* (`aca_lane`) | Choice: Operational Lane | All |  |
| Owner Position (`aca_ownerpositionid`) | Lookup → aca\_position | All | Defaulted from Lane |
| Activity Status (`aca_activitystatus`) | Choice: Activity Status | All |  |
| Progress % (`aca_progress`) | Whole number | All |  |
| Comment (`aca_comment`) | Multiline text | All |  |
| Open Follow-ups (`aca_openfollowups`) | Whole number (rollup) | All | Visits with follow-up not completed; must be 0 to complete |
| Interactions Logged (`aca_interactioncount`) | Whole number (rollup) | All | Must be ≥ 1 to complete |
| Instructor Type (`aca_instructortype`) | Choice: Source | Instructors |  |
| Fee (`aca_fee`) | Currency | Instructors, Attendees |  |
| Agenda (`aca_agenda`) | Multiline / URL | Instructors |  |
| Venue (`aca_venueid`) | Lookup → aca\_masterdata | Logistics | Category = Venue |
| Materials (`aca_materials`) | Multiline text (or N:N master data) | Logistics |  |
| Budget (`aca_budget`) | Currency | Logistics |  |
| Attendee Type (`aca_attendeetype`) | Choice: Route | Attendees |  |
| Attendee Subtype (`aca_attendeesubtypeid`) | Lookup → aca\_masterdata | Attendees |  |
| Payment Method (`aca_paymentmethodid`) | Lookup → aca\_masterdata | Attendees |  |
| Expected Count (`aca_expectedcount`) | Whole number | Attendees |  |
| Attendee List (`aca_attendeelist`) | URL / File | Attendees |  |
| Sponsor (`aca_sponsorid`) | Lookup → aca\_masterdata (or account) | Sponsorships |  |
| Sponsorship Amount (`aca_amount`) | Currency | Sponsorships |  |
| Supervisor Approved (`aca_supervisorapproved`) | Yes/No | All | Set when all 4 lanes approved |

### aca\_visit — Visit / Interaction

Covers both "Add visit" (Visits screen) and "Log Visit / Interaction" (inside a lane).

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Purpose / Objective ★\* (`aca_name`) | Text |  |
| Contact\* (`aca_contactid`) | Lookup → contact | Contact directory = standard Contact (organization = account) |
| Program (`aca_programid`) | Lookup → aca\_program |  |
| Operational Activity\* (`aca_activityid`) | Lookup → aca\_operationalactivity | The lane |
| Visit Date\* (`aca_visitdate`) | Date and time |  |
| Visit Status (`aca_visitstatus`) | Choice: Visit Status | Upcoming, In Progress, Completed, Cancelled |
| Visit Type (`aca_visittype`) | Choice: Visit Type | Physical Location, Online Meeting, Phone Call, Event, Email |
| Location / Meeting Reference (`aca_location`) | Text |  |
| Outcome / Comment (`aca_outcome`) | Multiline text | Required when Completed |
| Follow-up Date (`aca_followupdate`) | Date only |  |
| Follow-up Completed (`aca_followupcompleted`) | Yes/No |  |
| Next Steps (`aca_nextsteps`) | Multiline text |  |
| Evidence / Reference (`aca_evidence`) | URL |  |
| Notes (`aca_notes`) | Multiline text |  |

### aca\_delivery, aca\_deliverysession, aca\_incident — Stage 5b

| Table | Column (logical) | Type | Notes |
| --- | --- | --- | --- |
| aca\_delivery | Program\* (`aca_programid`) | Lookup, 1:1 |  |
| aca\_delivery | Actual Attendees (`aca_actualattendees`) | Whole number |  |
| aca\_delivery | Instructor Checked In (`aca_instructorarrived`) | Yes/No | Required |
| aca\_delivery | Execution Evidence (`aca_evidence`) | URL / File | Required |
| aca\_delivery | Open Incidents (`aca_openincidents`) | Whole number (rollup) | Must be 0 |
| aca\_delivery | Comment (`aca_comment`) | Multiline text |  |
| aca\_deliverysession | Session Title ★ (`aca_name`) | Text |  |
| aca\_deliverysession | Program\* (`aca_programid`) | Lookup, parental |  |
| aca\_deliverysession | Start / End (`aca_start`, `aca_end`) | Date and time | Drives Schedule screen |
| aca\_deliverysession | Venue (`aca_venueid`) | Lookup → aca\_masterdata |  |
| aca\_deliverysession | Instructor (`aca_instructorid`) | Lookup → aca\_instructor |  |
| aca\_deliverysession | Session Status (`aca_sessionstatus`) | Choice: Session Status | Scheduled, Completed, Cancelled |
| aca\_deliverysession | Attendance (`aca_attendance`) | Whole number |  |
| aca\_incident | Description ★\* (`aca_name`) | Text / Multiline |  |
| aca\_incident | Program\* (`aca_programid`) | Lookup, parental |  |
| aca\_incident | Category (`aca_category`) | Choice: Incident Category |  |
| aca\_incident | Severity (`aca_severity`) | Choice: Severity |  |
| aca\_incident | Owner Position (`aca_ownerpositionid`) | Lookup → aca\_position | Creates an assignment |
| aca\_incident | Due Date (`aca_duedate`) | Date only |  |
| aca\_incident | Incident Status (`aca_incidentstatus`) | Choice: Open, Resolved |  |
| aca\_incident | Resolution (`aca_resolution`) | Multiline text |  |

### aca\_instructor and aca\_programinstructor

| Table | Column (logical) | Type | Notes |
| --- | --- | --- | --- |
| aca\_instructor | Full Name ★\* (`aca_name`) | Text | Unique (alternate key / duplicate rule) |
| aca\_instructor | Email, Phone | Email, Phone |  |
| aca\_instructor | Specialty (`aca_specialtyid`) | Lookup → aca\_masterdata |  |
| aca\_instructor | Level (`aca_level`) | Choice: Instructor Level |  |
| aca\_instructor | Source (`aca_source`) | Choice: Source |  |
| aca\_instructor | Work Schedule (`aca_workschedule`) | Choice: Work Schedule |  |
| aca\_instructor | Availability (`aca_availability`) | Choice: Availability |  |
| aca\_instructor | Region (`aca_regionid`) | Lookup → aca\_masterdata |  |
| aca\_instructor | Linked User (`aca_userid`) | Lookup → systemuser | For Instructor / SME Position logins |
| aca\_instructor | Notes (`aca_notes`) | Multiline text |  |
| aca\_programinstructor | Program\* / Instructor\* | Lookups | Alternate key Program + Instructor |
| aca\_programinstructor | Selection Status (`aca_selectionstatus`) | Choice: Shortlisted, Evaluated, Selected, Rejected |  |
| aca\_programinstructor | Evaluation Notes (`aca_evaluation`) | Multiline text |  |

## Columns — work items and supporting tables

### aca\_task — Task

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Task Title ★\* (`aca_name`) | Text (300) |  |
| Assigned To (`ownerid`) | Owner (user/team) | Only the Manager may assign to others |
| Project (`aca_project`) | Choice: Task Project | Academic, Administration, IT, Marketing, Operations, Strategic |
| Program (`aca_programid`) | Lookup → aca\_program | When the task belongs to a program |
| Stage (`aca_stagedefinitionid`) | Lookup → aca\_stagedefinition |  |
| Assignment (`aca_assignmentid`) | Lookup → aca\_assignment | Set for workflow-generated tasks |
| Position Context (`aca_positionid`) | Lookup → aca\_position |  |
| Task Type (`aca_tasktype`) | Choice: Personal, Assignment |  |
| Category (`aca_category`) | Choice: Task Category |  |
| Deliverable Type (`aca_deliverabletype`) | Choice: Deliverable Type |  |
| Priority (`aca_priority`) | Choice: Priority |  |
| Task Status (`aca_taskstatus`) | Choice: Task Status | Not Started, In Progress, Completed, On Hold, Cancelled |
| Is Overdue (`aca_isoverdue`) | Yes/No (calculated) | Due < today and not Completed/Cancelled |
| Blocked (`aca_blocked`) | Yes/No | Feeds "Blocked Tasks" KPI |
| Progress % (`aca_progress`) | Whole number 0–100 |  |
| Start Date\* / Due Date\* | Date only | Due ≥ Start |
| Estimated / Actual Hours | Decimal |  |
| Recurrence (`aca_recurrence`) | Choice: Recurrence |  |
| Task Link (`aca_link`) | URL |  |
| Notes (`aca_notes`) | Multiline text |  |
| Completed On (`aca_completedon`) | DateTime | History screen |

### aca\_assignment — Assignment

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Action ★\* (`aca_name`) | Text | e.g. "Review curriculum QA and lock release" |
| Program\* (`aca_programid`) | Lookup → aca\_program |  |
| Stage\* (`aca_stagedefinitionid`) | Lookup → aca\_stagedefinition |  |
| Operational Activity (`aca_activityid`) | Lookup → aca\_operationalactivity | Optional |
| Owner Position\* (`aca_ownerpositionid`) | Lookup → aca\_position | Record owned by that Position's team |
| Assigned User (`aca_assigneduserid`) | Lookup → systemuser | Optional named person |
| Due Date\* (`aca_duedate`) | Date only |  |
| Assignment Status (`aca_assignmentstatus`) | Choice: Open, Completed, Returned, Cancelled |  |
| Completed By / On | Lookup systemuser, DateTime | Must hold the owner Position |
| Source Record (`aca_sourcetable`, `aca_sourceid`) | Text × 2 | Incident, improvement action, etc. |

### aca\_improvementaction

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Improvement Action ★\* (`aca_name`) | Text |  |
| Program\* (`aca_programid`) | Lookup, parental |  |
| Owner Position\* (`aca_ownerpositionid`) | Lookup → aca\_position | Creates an assignment |
| Due Date\* (`aca_duedate`) | Date only |  |
| Action Status (`aca_actionstatus`) | Choice: Open, Done | All must be Done before Stage 7 completes |

### aca\_document — Document

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Document Name ★\* (`aca_name`) | Text |  |
| Program\* (`aca_programid`) | Lookup → aca\_program |  |
| Stage\* (`aca_stagedefinitionid`) | Lookup → aca\_stagedefinition |  |
| Operational Activity (`aca_activityid`) | Lookup → aca\_operationalactivity | Blank = program/stage level |
| Document Type\* (`aca_documenttype`) | Choice: Document Type | 17 values |
| Reference / URL\* (`aca_url`) | URL | SharePoint link; enable SharePoint document management on Program for real files |
| Notes (`aca_notes`) | Multiline text |  |

### aca\_notification — Notification

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Title ★ (`aca_name`) | Text |  |
| Recipient (`aca_recipientid`) | Lookup → systemuser | Or owner = Position team |
| Message (`aca_message`) | Multiline text |  |
| Notification Type (`aca_type`) | Choice: Assignment, Decision, Overdue, Info |  |
| Program / Assignment | Lookups | Deep link target |
| Is Read (`aca_isread`) | Yes/No | "Mark all read" |

If the app is model-driven, in-app notifications (`appnotification`) can replace this table.

### aca\_masterdata — Master Data

| Column (logical) | Type | Notes |
| --- | --- | --- |
| Value ★\* (`aca_name`) | Text |  |
| Category\* (`aca_category`) | Choice: Master Data Category | Program Types, Specialties, Regions, Venues, Materials, Sponsors, Instructors, Attendee Subtypes, Payment Methods, Visit Types |
| Active | statecode | "Deactivate" in Administration |
| Sort Order (`aca_sortorder`) | Whole number |  |

Alternate key Category + Value enforces "This master-data record already exists". The Instructors category is superseded by `aca_instructor`.

## Choices (global option sets)

Values start at 100000000 in the order listed, so code and flows can rely on fixed integers.

| Choice | Values |
| --- | --- |
| `aca_route` | B2C, B2B, Mixed |
| `aca_programstatus` | Planned, Preparing, Ready, On Hold, Delivered, Completed |
| `aca_stagestatus` | Upcoming, Active, Completed, N/A |
| `aca_recordstatus` | Draft, Submitted, Ready for Manager, Completed, Returned |
| `aca_priority` | High, Medium, Low |
| `aca_decision` (Greenlight) | Approved, Returned |
| `aca_godecision` (Launch) | Go, No-Go |
| `aca_readinessdecision` | Go, Conditional Go, No-Go |
| `aca_activitystatus` | Not Started, In Progress, Completed |
| `aca_operationallane` | Instructors, Logistics & Place, Attendees, Sponsorships |
| `aca_opportunitystage` | Lead, Qualified, Proposal, Negotiation, Contracted, Won, Lost (assumed — the prototype only checks Contracted / Won) |
| `aca_marginstatus` | Healthy, Below Target, Negative (assumed) |
| `aca_studiostatus` | Not Requested, Requested, In Production, Ready (assumed) |
| `aca_taskstatus` | Not Started, In Progress, Completed, On Hold, Cancelled |
| `aca_taskproject` | Academic, Administration, IT, Marketing, Operations, Strategic |
| `aca_taskcategory` | Curriculum Design, Content Development, Proposal & Documentation, Slide & Material Production, Video Recording & Editing, Assessment Design, Review & Quality Check |
| `aca_deliverabletype` | Course Outline, Session Plan, Slide Deck, Lab / Exercise, Assessment, Proposal, Recorded Video |
| `aca_recurrence` | None, Daily, Weekly, Monthly, Quarterly |
| `aca_assignmentstatus` | Open, Completed, Returned, Cancelled |
| `aca_documenttype` | Curriculum, Curriculum QA, Instructor Evaluation, Instructor Contract, Instructor Onboarding, Agenda, Marketing Brief, Proposal, Signed Contract, Attendance List, Delivery Evidence, Results, Certificates, Payment Evidence, Performance Report, Recruitment Evidence, Other |
| `aca_incidentcategory` | Instructor, Venue, Materials, Attendee, Technology, Safety, Other |
| `aca_severity` | Low, Medium, High, Critical |
| `aca_visitstatus` | Upcoming, In Progress, Completed, Cancelled |
| `aca_visittype` | Physical Location, Online Meeting, Phone Call, Event, Email |
| `aca_instructorlevel` | Senior, Consultant, Specialist, Associate |
| `aca_source` | External, Internal |
| `aca_workschedule` | Project Based, Part Time, Full Time, Hourly |
| `aca_availability` | Available, Limited, Unavailable |
| `aca_department` | Academic Department, Administration, IT Department, Operations, Marketing, Human Resources |
| `aca_module` | Manager Dashboard, My Work, Tasks, Plan, Visits, Planner, Programs, Approvals, Curriculum, Commercial, Operations, Readiness, Delivery, Assessment, Finance, Schedule, Documents, Reports, History, Training, Team Members, Administration, Profile |
| `aca_theme` | Terracotta, Ocean, Forest, Plum, Midnight, Sandstone, Rose |
| `aca_masterdatacategory` | Program Types, Specialties, Regions, Venues, Materials, Sponsors, Instructors, Attendee Subtypes, Payment Methods, Visit Types |

## Security model

Positions become Dataverse **owner teams** (one per Position, 20 in total) inside an *Academy* business unit; a user joins the team of each Position they hold, and a team holds one security role. This moves every client-side check in the prototype to the server.

| Security role | Teams (Positions) | Key privileges |
| --- | --- | --- |
| Academy Manager | Academy Manager | Organization-level Create/Read/Write on all `aca_` tables; only role that can write Stage Definition, Position, Master Data, Employee Position; Delete on Program |
| Academy Supervisor | Academy Operations Supervisor | BU-level Read/Write on Program, Operational Activity, Readiness, Delivery, Improvement Review; Assign on Assignment |
| Program Creator | Program Operations Executive, MBA/DBA Program Executive, Academy BD & Partnerships Head (+ Manager, Supervisor) | Create on Program; Write own Program until Greenlight |
| Curriculum | Curriculum Development Manager, Curriculum Developer | Write on Curriculum, Assessment; QA/lock columns secured to the Manager role of this group |
| Commercial | BD & Partnerships Head, Business Developer | Write on Commercial, Launch Plan (commercial fields); account/contact |
| Operations Specialist | 4 Operations Specialists, Program Coordinator | Write on Operational Activity, Visit (own lane via team ownership); Program Coordinator also Delivery, Session, Incident |
| Finance | Finance — PMB, Finance — Treasury | Write on Program Finance; column security splits PMB vs Treasury columns |
| Legal | Legal | Write on Instructor Setup contract columns |
| Marketing & Studio | Marketing Account Manager, Studio Account Manager | Write on Launch Plan brief and studio columns |
| Recruitment | Recruitment Head | Write on Graduate Outcome |
| Academy Base | All Positions incl. Instructor / SME | Read on Program and Program Stage (all registered Positions see program summaries); Create/Write own Task; Read/Write Assignment owned by their team |

**Column security profiles**

- *Finance — PMB:* Actual Revenue, Actual Cost, P&L Closed.
- *Finance — Treasury:* Sponsorship Collected, Instructor Paid, Vendor Paid, Payment Proof.
- *Manager decisions:* Greenlight Decision, Launch Manager Decision, Readiness Decision, Closure approvals, Stage Completed By — Academy Manager only.
- *Curriculum QA & Lock:* four QA columns, QA Passed, Locked — Curriculum Development Manager and Academy Manager.
- Decide whether Budget / Revenue columns on Program and Launch Plan should be hidden from non-finance Positions (open question in the Application tab).

**Record ownership.** Assignments and Operational Activities are owned by the owner Position's team, so "You can complete only work assigned to your active Position" is enforced by Dataverse privileges, not by the app.

## Business rules and automation

Simple field checks go in Dataverse business rules (table scope, so they apply to every app and the API); cross-table gates go in a plug-in or a synchronous Power Automate / low-code plug-in so they cannot be bypassed.

| # | Rule | Where | Implementation |
| --- | --- | --- | --- |
| 1 | End Date ≥ Start Date; Due ≥ Start | Program, Task | Business rule |
| 2 | Expected Attendees > 0, Preliminary Budget > 0 | Program | Business rule (column min) |
| 3 | Registered ≤ Leads, Paid ≤ Registered, Waitlist ≥ 0, values ≥ 0 | Commercial | Business rule |
| 4 | Pass Count ≤ Actual Attendees; Certificates ≤ Pass Count; Feedback 0–5 | Assessment | Plug-in (reads Delivery) |
| 5 | Outcome counts consistent (Placed ≤ Shortlisted ≤ Pool ≤ Job Ready ≤ Eligible) | Graduate Outcome | Business rule |
| 6 | No-Go requires reason; Outcome required on Completed visit | Launch Plan, Visit | Business rule |
| 7 | On Program create: create 8 Program Stage rows and the 1:1 stage records; Stage 1 = Active | Program | Flow / plug-in |
| 8 | Stage completion gate: previous stage Completed, stage requirement met, open assignments for the stage = 0, completer is Academy Manager | Program Stage | Plug-in on Stage Status → Completed |
| 9 | On stage completed: next stage → Active, update Program Current Stage, Overall Progress, Program Status | Program Stage | Flow |
| 10 | Greenlight, Launch Go/No-Go, Readiness Go/Conditional/No-Go, Final Closure → Approvals | Program, Launch Plan, Readiness, Closure | Power Automate Approvals to the Academy Manager; result written back |
| 11 | Launch Go → create Commercial assignments; No-Go → corrective assignment | Launch Plan | Flow |
| 12 | Commercial completed → activate 4 Operational Activities + assignments to lane owners | Commercial | Flow |
| 13 | Lane complete only if ≥ 1 interaction and 0 open follow-ups; supervisor approval only when 4 lanes Completed → activate Finance | Operational Activity | Plug-in + flow |
| 14 | Readiness Go only when all 8 checks true; No-Go → Program Status On Hold | Readiness | Plug-in |
| 15 | Delivery complete only with check-in, evidence, all sessions Completed, 0 open incidents | Delivery | Plug-in (rollups) |
| 16 | Incident / improvement action created → Assignment for owner Position + notification | Incident, Improvement Action | Flow |
| 17 | Assignment created → Task for the Position team + Teams/email notification | Assignment | Flow |
| 18 | Curriculum Locked = Yes → record read-only | Curriculum | Business rule (lock fields) + role |
| 19 | Task Is Overdue | Task | Calculated column; nightly flow for reminders |
| 20 | Unique instructor name; unique master-data value | Instructor, Master Data | Alternate keys |
| 21 | Exactly one primary Position per employee | Employee Position | Plug-in |

**Views and dashboards to build:** Manager Dashboard KPIs (programs by stage, at-risk, overdue/blocked tasks, open approvals, delivery this month, budget utilisation, margin), Tasks by Position, Weekly/Monthly/Quarterly task reports (Power BI or Excel export), Program Finance, Schedule (calendar view on Delivery Session), and History (completed tasks + Dataverse audit).
