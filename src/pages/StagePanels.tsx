// Requirements tab: one panel per lifecycle stage, with the stage's forms, gates and actions.
import {
  Badge, Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Divider, Dropdown, Field, Input,
  MessageBar, MessageBarBody, Option, Switch, Text, Textarea, tokens,
} from "@fluentui/react-components";
import { CheckmarkCircle20Filled, Circle20Regular, LockClosed20Regular } from "@fluentui/react-icons";
import { useState, type ReactNode } from "react";
import { DataTable } from "../components/DataTable";
import { EntityDialog, EntityForm } from "../components/EntityForm";
import { Empty, Section, StatusBadge, fmtDate, fmtDateTime, fmtMoney, useAction, useStyles } from "../components/ui";
import { create, list, update } from "../lib/dv";
import { useRefreshAll } from "../lib/hooks";
import { bind, C, choiceLabel, choiceOptions, isPersonType, lid, lname, v, type Rec, type TableName } from "../lib/model";
import { useSession } from "../lib/session";
import {
  addImprovementAction, addIncident, approveLanes, assertCanQA, assessmentErrors, closeFinance, commercialErrors, completeAssessment,
  completeCommercial, completeDelivery, completeImprovementAction, completeLane, completeStage, decideGreenlight, decideLaunch,
  decideReadiness, deliveryErrors, graduateErrors, LANE_REQUIRED, laneDataOk, laneDone, laneName, laneOpenFollowups, laneVisits,
  afterLaneInteraction, closeLaneFollowup, financeNet, laneMissing, laneTouch, launchPlanComplete, launchPlanMissing, lockCurriculum, QA_FIELDS, READINESS_ITEMS, readinessFromEvidence, resolveIncident, routeOf, stageChecks,
  stageDone, stageStatus, submitLaunchPlan, type Bundle, type Ref,
} from "../lib/workflow";
import { NEW_PROGRAM_FIELDS } from "./Programs";

interface PanelProps { b: Bundle; ref: Ref; seq: number }

// ---- shared bits ---------------------------------------------------------------
function useWf() {
  const s = useSession();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const act = (fn: () => Promise<unknown>, msg: string) => run(async () => { try { await fn(); } finally { await refresh(); } }, msg);
  return { s, refresh, busy, act };
}

function Gate({ text }: { text: string }) {
  return (
    <MessageBar intent="warning" icon={<LockClosed20Regular />}><MessageBarBody>{text}</MessageBarBody></MessageBar>
  );
}


function Errors({ list }: { list: string[] }) {
  if (!list.length) return null;
  return (
    <MessageBar intent="info"><MessageBarBody>
      <Text weight="semibold">Still needed:</Text>
      <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>{list.map((e) => <li key={e}>{e}</li>)}</ul>
    </MessageBarBody></MessageBar>
  );
}

export function PromptDialog({ open, title, label, confirm, required, onSubmit, onClose, children }: {
  open: boolean; title: string; label: string; confirm: string; required?: boolean; onSubmit: (text: string) => void; onClose: () => void; children?: ReactNode;
}) {
  const [text, setText] = useState("");
  return (
    <Dialog open={open} onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent>
            {children}
            <Field label={label} required={required}><Textarea value={text} onChange={(_, d) => setText(d.value)} rows={4} /></Field>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={required && !text.trim()} onClick={() => { onSubmit(text.trim()); setText(""); onClose(); }}>{confirm}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function RecForm({ b, table, only, editable, readOnlyExtra = [], labels, required, extraValidate, transform, children }: {
  b: Bundle; table: TableName; only: string[]; editable: boolean; readOnlyExtra?: string[]; labels?: Record<string, string>; required?: string[];
  extraValidate?: (v: Record<string, any>) => string | undefined; transform?: (p: Rec, v: Record<string, any>) => Rec; children?: ReactNode;
}) {
  const refresh = useRefreshAll();
  const rec = table === "program" ? b.program : b.rec[table];
  if (!rec) return <Empty text="Record not found for this program." />;
  const ro = !editable ? true : readOnlyExtra.length ? readOnlyExtra : false;
  if (ro !== true && Array.isArray(ro) && only.every((f) => ro.includes(f))) {
    return <EntityForm table={table} record={rec} only={only} readOnly labels={labels} />;
  }
  return (
    <EntityForm table={table} record={rec} only={only} readOnly={ro} labels={labels} required={required}
      extraValidate={extraValidate} transform={transform} onSaved={() => refresh()} footer={children} />
  );
}

// ---- Stage header -------------------------------------------------------------------
export function StagePanel({ b, ref, seq }: PanelProps) {
  const st = useStyles();
  const { s, busy, act } = useWf();
  const def = ref.stages.find((d) => v(d, "sequence") === seq);
  const status = stageStatus(b, seq);
  const checks = stageChecks(b, seq);
  const done = stageDone(b, seq);
  const row = b.stages.find((x) => x.seq === seq);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Section
        title={<span>{seq}. {v(def, "name")} <StatusBadge value={status} /></span>}
        actions={!done && (
          <Button appearance="primary" disabled={busy || status !== "Active"} onClick={() => act(() => completeStage(s, ref, b, seq), `Stage ${seq} completed`)}>
            Complete stage
          </Button>
        )}
      >
        <Text>{v(def, "purpose")}</Text>
        <Text size={200} className={st.muted}>Responsible: {v(def, "ownerpositions")}</Text>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {checks.map((c) => (
            <div key={c.label} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {c.ok || done ? <CheckmarkCircle20Filled color={tokens.colorPaletteGreenForeground1} /> : <Circle20Regular color={tokens.colorNeutralForeground3} />}
              <Text>{c.label}</Text>
            </div>
          ))}
        </div>
        {done && row && <Text size={200} className={st.muted}>Completed {fmtDateTime(row.amp_completedon)} by {lname(row, "completedbyid")}</Text>}
        {status === "Upcoming" && <Gate text="Complete the preceding lifecycle stage first. The forms below are read-only until this stage is active." />}
      </Section>
      {seq === 1 && <Stage1 b={b} ref={ref} seq={seq} />}
      {seq === 2 && <Stage2 b={b} ref={ref} seq={seq} />}
      {seq === 3 && <Stage3 b={b} ref={ref} seq={seq} />}
      {seq === 4 && <Stage4 b={b} ref={ref} seq={seq} />}
      {seq === 5 && <Stage5 b={b} ref={ref} seq={seq} />}
      {seq === 6 && <Stage6 b={b} ref={ref} seq={seq} />}
      {seq === 7 && <Stage7 b={b} ref={ref} seq={seq} />}
      {seq === 8 && <Stage8 b={b} ref={ref} seq={seq} />}
    </div>
  );
}

const isOpen = (b: Bundle, seq: number) => stageStatus(b, seq) === "Active";

// ---- Stage 1: Request & Greenlight -----------------------------------------------------
function Stage1({ b, ref }: PanelProps) {
  const { s, busy, act } = useWf();
  const [ret, setRet] = useState(false);
  const decision = choiceLabel("decision", b.program.amp_greenlightdecision);
  const editable = isOpen(b, 1) && decision !== "Approved";
  return (
    <>
      <Section title="Program request">
        <RecForm b={b} table="program" only={NEW_PROGRAM_FIELDS} editable={editable} required={["objective", "demandevidence"]}
          extraValidate={(x) => (x.startdate && x.enddate && x.enddate < x.startdate ? "Program end date cannot be before start date" : undefined)} />
      </Section>
      <Section title="Greenlight decision">
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Text>Decision:</Text><StatusBadge value={decision || "Pending"} />
          {b.program.amp_greenlighton && <Text size={200}>{fmtDateTime(b.program.amp_greenlighton)} · {lname(b.program, "greenlightbyid")}</Text>}
        </div>
        {isOpen(b, 1) && (
          <div style={{ display: "flex", gap: 8 }}>
            <Button appearance="primary" disabled={busy} onClick={() => act(() => decideGreenlight(s, ref, b, "Approved"), "Greenlight approved")}>Approve Greenlight</Button>
            <Button disabled={busy} onClick={() => setRet(true)}>Return for revision</Button>
          </div>
        )}
        </Section>
      <PromptDialog open={ret} title="Return the request" label="Reason" confirm="Return" required onClose={() => setRet(false)}
        onSubmit={(t) => act(() => decideGreenlight(s, ref, b, "Returned", t), "Request returned")} />
    </>
  );
}

// ---- Stage 2: Curriculum ----------------------------------------------------------------
const CURR_CONTENT = ["curriculumownerid", "topic", "duration", "outline", "competences", "learningoutcomes", "structure", "assessmentblueprint", "draftfile", "version"];
const QA_LABELS: Record<string, string> = {
  qadetails: "Details — outline, topic, competences, duration", qaoutcomes: "Learning outcomes reviewed",
  qastructure: "Structure and duration validated", qaassessment: "Assessment blueprint validated",
};
function Stage2({ b, ref }: PanelProps) {
  const { s, busy, act } = useWf();
  const c = b.rec.curriculum;
  const locked = !!c?.amp_locked;
  const editable = isOpen(b, 2) && !locked;
  return (
    <>
      <Section title="Curriculum content">
        {locked && <MessageBar intent="success"><MessageBarBody>Curriculum locked and released {fmtDateTime(c?.amp_releasedon)}.</MessageBarBody></MessageBar>}
        <RecForm b={b} table="curriculum" only={CURR_CONTENT} editable={editable}
          required={["outline", "topic", "competences", "duration", "learningoutcomes", "structure", "assessmentblueprint", "draftfile"]} />
      </Section>
      <Section title="Academic QA & lock">
        {QA_FIELDS.map((f) => (
          <Switch key={f} label={QA_LABELS[f]} checked={!!c?.[`amp_${f}`]} disabled={busy || locked || !isOpen(b, 2)}
            onChange={(_, d) => act(async () => { assertCanQA(s, b); await update("curriculum", c!.amp_curriculumid, { [`amp_${f}`]: d.checked }); }, "QA updated")} />
        ))}
        <div>
          <Button appearance="primary" disabled={busy || locked || !isOpen(b, 2)} onClick={() => act(() => lockCurriculum(s, ref, b), "Curriculum locked — stage 2 completes when every requirement is met")}>Lock & release curriculum</Button>
        </div>
      </Section>
    </>
  );
}

// ---- Stage 3: Instructor setup ---------------------------------------------------------------
const SETUP_FIELDS = ["rateperhour", "projectbased", "workschedule", "level", "assignedgroups", "instructorsource", "agreedfee", "feeapproved", "contractsigned", "contractreference", "onboardingcomplete", "onboardingreference", "comment"];
function Stage3({ b }: PanelProps) {
  const { busy, act } = useWf();
  const [pick, setPick] = useState<string>();
  const [instructors, setInstructors] = useState<Rec[] | null>(null);
  const open = isOpen(b, 3);
  const ro: string[] = [];
  const canShortlist = open;
  // Instructors come from People (persons of type Instructor)
  const load = async () => { if (!instructors) setInstructors((await list("person", { filter: "statecode eq 0", orderBy: ["amp_name asc"] })).filter((p) => isPersonType(p, "Instructor"))); };
  return (
    <>
      <Section title="Instructor shortlist">
        <DataTable<Rec>
          rows={b.programInstructors}
          rowKey={(r) => r.amp_programinstructorid}
          empty="No instructors shortlisted yet."
          columns={[
            { key: "i", label: "Instructor", render: (r) => lname(r, "personid") },
            { key: "s", label: "Selection status", render: (r) => canShortlist ? (
              <Dropdown size="small" value={choiceLabel("selectionstatus", r.amp_selectionstatus)} onOptionSelect={(_, d) =>
                act(() => update("programinstructor", r.amp_programinstructorid, { amp_selectionstatus: Number(d.optionValue) }), "Selection updated")}>
                {choiceOptions("selectionstatus").map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
              </Dropdown>
            ) : <StatusBadge value={choiceLabel("selectionstatus", r.amp_selectionstatus)} /> },
            { key: "e", label: "Evaluation", render: (r) => r.amp_evaluation || "—" },
          ]}
        />
        {canShortlist && (
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Dropdown placeholder="Add an instructor from the directory…" onOpenChange={load} value={instructors?.find((i) => i.amp_personid === pick)?.amp_name ?? ""}
              onOptionSelect={(_, d) => setPick(d.optionValue)}>
              {(instructors ?? []).filter((i) => !b.programInstructors.some((p) => lid(p, "personid") === i.amp_personid))
                .map((i) => <Option key={i.amp_personid} value={i.amp_personid}>{i.amp_name}</Option>)}
            </Dropdown>
            <Button disabled={!pick || busy} onClick={() => act(async () => {
              const name = instructors?.find((i) => i.amp_personid === pick)?.amp_name;
              await create("programinstructor", {
                amp_name: `${b.program.amp_programcode} · ${name}`, amp_selectionstatus: C("selectionstatus", "Shortlisted"),
                ...bind("programid", "program", b.program.amp_programid), ...bind("personid", "person", pick!),
              });
              setPick(undefined);
            }, "Instructor shortlisted")}>Shortlist</Button>
          </div>
        )}
      </Section>
      <Section title="Engagement, fee, contract & onboarding">
        <RecForm b={b} table="instructorsetup" only={SETUP_FIELDS} editable={open} readOnlyExtra={ro}
          labels={{ rateperhour: "Rate per Hour (R/H)" }} />
      </Section>
    </>
  );
}

// ---- Stage 4: Launch, commercial, operations, finance ----------------------------------------------
const LAUNCH_FIELDS = ["month", "workshop", "specialtyid", "level", "targetaudience", "duration", "teachingmethod", "handson", "shootingstatus", "supplementchange", "price", "launchdate", "priority", "research", "referencelink", "minparticipants", "capacity", "budget", "expectedrevenue", "scheduleconfirmed", "marketingbrief", "studiorequested", "studiostatus", "comment"];
const B2C_FIELDS = ["b2cstatus", "b2cfee", "b2cpaymentmethodid", "b2cleads", "b2cregistered", "b2cpaid", "b2cwaitlist"];
const B2B_FIELDS = ["b2bstatus", "b2baccountid", "b2bstage", "b2bproposal", "b2bcontract", "b2bvalue", "b2bparticipants"];

// Expected P&L / contribution = expected revenue − approved budget (as in the Academy prototype).
function marginStatus(budget?: number | null, revenue?: number | null) {
  if (budget == null || revenue == null) return undefined;
  const c = revenue - budget;
  return C("marginstatus", c > 0 ? "Positive" : c === 0 ? "Break-even" : "Negative");
}

function SubStepCards({ steps }: { steps: [string, string, string, string][] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
      {steps.map(([n, label, status, rule]) => (
        <div key={n} style={{ border: `1px solid ${status === "Completed" ? tokens.colorPaletteGreenBorder2 : tokens.colorNeutralStroke2}`, borderRadius: 8, padding: "10px 12px",
          background: status === "Completed" ? tokens.colorPaletteGreenBackground1 : tokens.colorNeutralBackground1, display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
            <Text weight="semibold">{n} · {label}</Text><StatusBadge value={status} />
          </div>
          <Text size={200}>{rule}</Text>
        </div>
      ))}
    </div>
  );
}

function Stage4({ b, ref }: PanelProps) {
  const { s, busy, act } = useWf();
  const [noGo, setNoGo] = useState(false);
  const open = isOpen(b, 4);
  const lp = b.rec.launchplan;
  const decision = choiceLabel("godecision", lp?.amp_managerdecision);
  const decided = decision === "Go";
  const launchRo: string[] = [];
  const route = routeOf(b);
  const comm = b.rec.commercial;
  const commDone = choiceLabel("recordstatus", comm?.amp_recordstatus) === "Completed";
  const lanesApproved = b.lanes.length === 4 && b.lanes.every((l) => !!l.amp_supervisorapproved);
  const fin = b.rec.finance;
  const finDone = choiceLabel("recordstatus", fin?.amp_recordstatus) === "Completed";
  const commFields = [...(route !== "B2B" ? B2C_FIELDS : []), ...(route !== "B2C" ? B2B_FIELDS : [])];
  const stageActive = isOpen(b, 4) || stageDone(b, 4);
  const step = (done: boolean, prevDone: boolean) => (done || stageDone(b, 4) ? "Completed" : prevDone && stageActive ? "Active" : "Upcoming");
  const budget = lp?.amp_budget, revenue = lp?.amp_expectedrevenue;
  const contribution = budget != null && revenue != null ? Number(revenue) - Number(budget) : null;

  return (
    <>
      <Section title="Stage 4 steps">
        <Text size={200}>One controlled stage: complete Launch Planning, Commercial, the four Operational Activities and Finance in sequence. PMB and Treasury keep separate Finance responsibilities.</Text>
        <SubStepCards steps={[
          ["4A", "Launch Planning", step(decided, true), "Academy Manager Go decision"],
          ["4B", "Commercial", step(commDone, decided), "All applicable B2C / B2B routes completed"],
          ["4C", "Operational Activities", step(lanesApproved, commDone), "Four lanes completed and supervisor-approved"],
          ["4D", "Finance", step(finDone, lanesApproved), "PMB financials, Treasury settlements, evidence and final P&L"],
        ]} />
      </Section>

      <Section title={<span>4A · Launch planning <StatusBadge value={choiceLabel("recordstatus", lp?.amp_recordstatus)} /> {decision && <StatusBadge value={decision} />}</span>}>
        <RecForm b={b} table="launchplan" only={LAUNCH_FIELDS} editable={open && !decided} readOnlyExtra={launchRo}
          transform={(p, x) => { const m = marginStatus(x.budget === "" ? null : Number(x.budget), x.expectedrevenue === "" ? null : Number(x.expectedrevenue)); return m ? { ...p, amp_marginstatus: m } : p; }} />
        <Text size={200}>Expected P&L / contribution: <Text weight="semibold">{contribution == null ? "—" : fmtMoney(contribution)}</Text>
          {lp?.amp_marginstatus != null && <> · Margin status: <StatusBadge value={choiceLabel("marginstatus", lp.amp_marginstatus)} /></>}</Text>
        {lp?.amp_decisionreason && <Text size={200}>Decision reason: {lp.amp_decisionreason}</Text>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {open && !decided && (
            <Button disabled={busy} onClick={() => act(() => submitLaunchPlan(s, ref, b), "Launch plan submitted to the Academy Manager")}>Submit to Academy Manager</Button>
          )}
          {open && !decided && (
            <>
              <Button appearance="primary" disabled={busy || !launchPlanComplete(lp)} onClick={() => act(() => decideLaunch(s, ref, b, "Go", ""), "Go recorded — Commercial is open")}>Go</Button>
              <Button disabled={busy} onClick={() => setNoGo(true)}>No-Go</Button>
            </>
          )}
        </div>
        {open && !decided && !launchPlanComplete(lp) && (
          <>
            <Errors list={launchPlanMissing(lp)} />
            <Text size={200}>Fill these in and press Save on the form; Go becomes available once the saved record is complete.</Text>
          </>
        )}
        {decided && <MessageBar intent="success"><MessageBarBody>Go recorded{lp?.amp_decidedon ? ` on ${fmtDateTime(lp.amp_decidedon)}` : ""}. Continue with 4B Commercial below.</MessageBarBody></MessageBar>}
      </Section>

      <Section title={<span>4B · Commercial ({route}) <StatusBadge value={choiceLabel("recordstatus", comm?.amp_recordstatus)} /></span>}>
        {!decided ? <Gate text="Academy Manager Go is required before Commercial can begin." /> : (
          <>
            <RecForm b={b} table="commercial" only={commFields} editable={open && !commDone}
              extraValidate={(x) => {
                const n = (k: string) => (x[k] === "" ? 0 : Number(x[k]));
                if (n("b2cregistered") > n("b2cleads")) return "B2C registered participants cannot exceed leads.";
                if (n("b2cpaid") > n("b2cregistered")) return "B2C paid participants cannot exceed registered participants.";
                return undefined;
              }} />
            {!commDone && <Errors list={commercialErrors(b)} />}
            {open && !commDone && (
              <div><Button appearance="primary" disabled={busy} onClick={() => act(() => completeCommercial(s, ref, b), "Commercial completed — operational activities are open")}>Complete Commercial</Button></div>
            )}
          </>
        )}
      </Section>

      <Section title="4C · Operational activities" actions={commDone && !lanesApproved && open && (
        <Button appearance="primary" disabled={busy} onClick={() => act(() => approveLanes(s, ref, b), "Lanes approved — Finance is open")}>Supervisor approval</Button>
      )}>
        {!commDone ? <Gate text="Complete Commercial to activate the four operational lanes." /> : (
          <>
            <Text size={200}>Supervisor review status: <StatusBadge value={choiceLabel("opsreview", b.lanes[0]?.amp_reviewstatus) || "Not Started"} /> · The four activities run in parallel; each can progress on its own.</Text>
            {lanesApproved && <MessageBar intent="success"><MessageBarBody>All four lanes approved by the supervisor.</MessageBarBody></MessageBar>}
            {b.lanes.map((l) => <LanePanel key={l.amp_operationalactivityid} b={b} ref={ref} lane={l} />)}
          </>
        )}
      </Section>

      <Section title={<span>4D · Finance controls <StatusBadge value={choiceLabel("recordstatus", fin?.amp_recordstatus)} /></span>}>
        {!lanesApproved ? <Gate text="Finance opens after the supervisor approves all four operational lanes." /> : (
          <FinanceForm b={b} editable={open && !finDone} />
        )}
        {lanesApproved && open && !finDone && (
          <div><Button appearance="primary" disabled={busy} onClick={() => act(() => closeFinance(s, ref, b), "Finance closed — Stage 4 completed and Readiness is open")}>Close finance controls</Button></div>
        )}
      </Section>

      <PromptDialog open={noGo} title="Record No-Go" label="No-Go reason" confirm="Record No-Go" required onClose={() => setNoGo(false)}
        onSubmit={(t) => act(() => decideLaunch(s, ref, b, "No-Go", t), "No-Go recorded — corrective work assigned")} />
    </>
  );
}

const PMB = ["actualrevenue", "actualcost", "pnlclosed", "comment"];
const TREASURY = ["sponsorshipamount", "instructorpaid", "vendorpaid", "paymentproof"];
export function FinanceForm({ b, editable }: { b: Bundle; editable: boolean }) {
  const f = b.rec.finance;
  const tile = (label: string, value: number) => (
    <div style={{ border: `1px solid ${tokens.colorNeutralStroke2}`, borderRadius: 8, padding: "8px 12px", minWidth: 160 }}>
      <Text size={200}>{label}</Text><br /><Text weight="semibold" size={500}>{fmtMoney(value)}</Text>
    </div>
  );
  return (
    <>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {tile("Actual Revenue", Number(f?.amp_actualrevenue ?? 0))}
        {tile("Sponsorship Collected", Number(f?.amp_sponsorshipamount ?? 0))}
        {tile("Actual Cost", Number(f?.amp_actualcost ?? 0))}
        {tile("Net Result", financeNet(f))}
      </div>
      <RecForm b={b} table="finance" only={[...TREASURY, ...PMB]} editable={editable}
        transform={(p, x) => {
          if (!["amp_actualrevenue", "amp_actualcost", "amp_sponsorshipamount"].some((k) => k in p)) return p;
          const n = (k: string) => Number(x[k] || 0);
          return { ...p, amp_margin: n("actualrevenue") + n("sponsorshipamount") - n("actualcost") };
        }} />
      <Text size={200}>Net Result = actual revenue + sponsorship collected − actual cost. PMB owns the actual results and P&L; Treasury owns settlements and collected funds.</Text>
    </>
  );
}

// ---- Operational lane (also used by the Operations page) ------------------------------------
const LANE_FORM: Record<string, string[]> = {
  Instructors: ["instructortype", "fee", "agenda"],
  "Logistics & Place": ["deliverymode", "materials", "budget"],
  Attendees: ["attendeetype", "attendeesubtypeid", "paymentmethodid", "fee", "expectedcount", "attendeelist"],
  Sponsorships: ["sponsorid", "amount"],
};

export function LanePanel({ b, ref, lane }: { b: Bundle; ref: Ref; lane: Rec }) {
  const { s, busy, act } = useWf();
  const [log, setLog] = useState(false);
  const name = laneName(lane);
  const commDone = choiceLabel("recordstatus", b.rec.commercial?.amp_recordstatus) === "Completed";
  const done = laneDone(lane);
  const editable = commDone && !done && stageStatus(b, 4) === "Active";
  const visits = laneVisits(b, lane);
  const openFu = laneOpenFollowups(b, lane);
  const missing: string[] = [];
  if (!laneDataOk(lane)) missing.push(`Complete the ${name} data: ${laneMissing(lane).join(", ")}`);
  if (!visits.length) missing.push("Record at least one interaction");
  if (openFu) missing.push(`Close ${openFu} open follow-up(s)`);
  return (
    <div style={{ border: `1px solid ${tokens.colorNeutralStroke2}`, borderRadius: 8, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div>
          <Text weight="semibold" size={400}>{name}</Text>{" "}
          <StatusBadge value={choiceLabel("activitystatus", lane.amp_activitystatus)} />{" "}
          {lane.amp_supervisorapproved && <Badge color="success" appearance="filled">Approved</Badge>}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {editable && <Button onClick={() => setLog(true)}>Log visit / interaction</Button>}
          {editable && <Button appearance="primary" disabled={busy} onClick={() => act(() => completeLane(s, b, lane), `${name} completed`)}>Complete activity</Button>}
        </div>
      </div>
      <RecForm b={{ ...b, rec: { ...b.rec, operationalactivity: lane } }} table="operationalactivity" only={[...LANE_FORM[name], "progress", "comment"]} editable={editable}
        transform={(p) => ({ ...laneTouch(lane, 30), ...p, ...(p.amp_progress != null ? { amp_progress: Math.max(Number(p.amp_progress) || 0, 30) } : {}) })} />
      {!done && commDone && <Errors list={missing} />}
      <Divider />
      <Text weight="semibold">Interactions ({visits.length})</Text>
      <DataTable<Rec>
        rows={visits}
        rowKey={(r) => r.amp_visitid}
        empty="No interactions logged."
        columns={[
          { key: "d", label: "Date", render: (r) => fmtDateTime(r.amp_visitdate), sortValue: (r) => r.amp_visitdate ?? "" },
          { key: "c", label: "Target", render: (r) => lname(r, "personid") },
          { key: "t", label: "Type", render: (r) => choiceLabel("visittype", r.amp_visittype) || "—" },
          { key: "o", label: "Activity Objective/Outcome", render: (r) => r.amp_name },
          { key: "x", label: "Outcome", render: (r) => r.amp_outcome || "—" },
          { key: "f", label: "Follow-up", render: (r) => r.amp_followupdate ? (
            r.amp_followupcompleted ? <Text size={200}>{fmtDate(r.amp_followupdate)} ✓</Text> : (
              <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <Text size={200}>{fmtDate(r.amp_followupdate)}</Text>
                {editable && <Button size="small" onClick={() => act(() => closeLaneFollowup(s, b, lane, r.amp_visitid), "Follow-up closed")}>Close</Button>}
              </span>
            )) : "—" },
        ]}
      />
      <EntityDialog open={log} onClose={() => setLog(false)} title={`Log visit / interaction — ${name}`} table="visit"
        only={["personid", "visitdate", "visittype", "followupdate", "name", "outcome", "evidence"]}
        labels={{ personid: "Target", name: "Activity Objective/Outcome", outcome: "Outcome / Comment", visitdate: "Date", visittype: "Interaction Type", followupdate: "Follow-Up Date", evidence: "Evidence" }}
        required={["outcome"]}
        fixed={{ ...bind("programid", "program", b.program.amp_programid), ...bind("activityid", "operationalactivity", lane.amp_operationalactivityid), amp_visitstatus: C("visitstatus", "Completed") }}
        onSaved={(r) => act(() => afterLaneInteraction(ref, b, lane, r), r.amp_followupdate ? "Interaction saved and follow-up task created" : "Interaction logged")} />
    </div>
  );
}

// ---- Stage 5: Readiness, delivery, assessment -------------------------------------------------
function Stage5({ b, ref }: PanelProps) {
  const { s, busy, act } = useWf();
  const [cond, setCond] = useState(false);
  const open = isOpen(b, 5);
  const r = b.rec.readiness;
  const d = b.rec.delivery;
  const decision = choiceLabel("readinessdecision", r?.amp_decision);
  const go = ["Go", "Conditional Go"].includes(decision);
  const canPrep = open && !go;
  const deliveryDone = choiceLabel("recordstatus", d?.amp_recordstatus) === "Completed";
  const assessDone = choiceLabel("recordstatus", b.rec.assessment?.amp_recordstatus) === "Completed";
  const canDeliver = open && go && !deliveryDone;
  const [addSession, setAddSession] = useState(false);
  const [editSession, setEditSession] = useState<Rec>();
  const [addInc, setAddInc] = useState(false);
  const [resolve, setResolve] = useState<Rec>();
  const s5 = (done: boolean, prev: boolean) => (done || stageDone(b, 5) ? "Completed" : prev && (open || stageDone(b, 5)) ? "Active" : "Upcoming");

  return (
    <>
      <Section title="Stage 5 steps">
        <Text size={200}>One controlled stage: Readiness is the decision gate. Go or Conditional Go unlocks Delivery; completed Delivery unlocks Assessment & Certification.</Text>
        <SubStepCards steps={[
          ["5A", "Readiness", s5(go, true), "Checklist and Academy Manager decision"],
          ["5B", "Delivery", s5(deliveryDone, go), "Sessions, attendance, evidence and resolved incidents"],
          ["5C", "Assessment & Certification", s5(assessDone, deliveryDone), "Valid results and certificate evidence"],
        ]} />
      </Section>
      <Section title={<span>5A · Readiness checklist {decision && <StatusBadge value={decision} />}</span>}
        actions={canPrep && <Button disabled={busy} onClick={() => act(() => update("readiness", r!.amp_readinessid, { ...readinessFromEvidence(b), ...bind("preparedbyid", "systemuser", s.userId) }), "Checklist refreshed from program evidence")}>Refresh from evidence</Button>}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(230px, 100%), 1fr))", gap: 6 }}>
          {READINESS_ITEMS.map(([f, label]) => (
            <Switch key={f} label={label} checked={!!r?.[`amp_${f}`]} disabled={busy || !canPrep}
              onChange={(_, x) => act(() => update("readiness", r!.amp_readinessid, { [`amp_${f}`]: x.checked, ...bind("preparedbyid", "systemuser", s.userId) }), "Checklist updated")} />
          ))}
        </div>
        {r?.amp_conditions && <Text size={200}>Conditions: {r.amp_conditions}</Text>}
        {open && !go && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button appearance="primary" disabled={busy} onClick={() => act(() => decideReadiness(s, ref, b, "Go", ""), "Go — delivery authorized")}>Go</Button>
            <Button disabled={busy} onClick={() => setCond(true)}>Conditional Go</Button>
            <Button disabled={busy} onClick={() => act(() => decideReadiness(s, ref, b, "No-Go", ""), "No-Go — program put On Hold")}>No-Go</Button>
          </div>
        )}
      </Section>

      <Section title={<span>5B · Delivery <StatusBadge value={choiceLabel("recordstatus", d?.amp_recordstatus)} /></span>}>
        {!go ? <Gate text="Delivery is locked until the Academy Manager records Go or Conditional Go." /> : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <Text weight="semibold">Sessions ({b.sessions.length})</Text>
              {canDeliver && <Button size="small" onClick={() => setAddSession(true)}>Add session</Button>}
            </div>
            <DataTable<Rec>
              rows={b.sessions}
              rowKey={(x) => x.amp_deliverysessionid}
              empty="No sessions scheduled."
              onRowClick={canDeliver ? (x) => setEditSession(x) : undefined}
              columns={[
                { key: "n", label: "Session", render: (x) => x.amp_name },
                { key: "s", label: "Start", render: (x) => fmtDateTime(x.amp_start), sortValue: (x) => x.amp_start ?? "" },
                { key: "v", label: "Mode", render: (x) => choiceLabel("deliverymode", x.amp_deliverymode) || "—" },
                { key: "i", label: "Instructor", render: (x) => lname(x, "personid") || "—" },
                { key: "a", label: "Attendance", render: (x) => x.amp_attendance ?? "—" },
                { key: "st", label: "Status", render: (x) => <StatusBadge value={choiceLabel("sessionstatus", x.amp_sessionstatus)} /> },
                { key: "act", label: "", render: (x) => canDeliver && choiceLabel("sessionstatus", x.amp_sessionstatus) !== "Completed" ? (
                  <Button size="small" onClick={(e) => { e.stopPropagation(); act(() => update("deliverysession", x.amp_deliverysessionid, { amp_sessionstatus: C("sessionstatus", "Completed") }), "Session completed"); }}>Mark completed</Button>
                ) : null },
              ]}
            />
            <Divider />
            <RecForm b={b} table="delivery" only={["actualattendees", "instructorarrived", "evidence", "comment"]} editable={canDeliver} />
            <Divider />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <Text weight="semibold">Delivery incidents ({b.incidents.filter((i) => choiceLabel("incidentstatus", i.amp_incidentstatus) !== "Resolved").length} open)</Text>
              {canDeliver && <Button size="small" onClick={() => setAddInc(true)}>Add incident</Button>}
            </div>
            <DataTable<Rec>
              rows={b.incidents}
              rowKey={(x) => x.amp_incidentid}
              empty="No incidents."
              columns={[
                { key: "d", label: "Description", render: (x) => x.amp_name },
                { key: "c", label: "Category", render: (x) => choiceLabel("incidentcategory", x.amp_category) || "—" },
                { key: "s", label: "Severity", render: (x) => <StatusBadge value={choiceLabel("severity", x.amp_severity)} /> },
                { key: "due", label: "Due", render: (x) => fmtDate(x.amp_duedate) },
                { key: "st", label: "Status", render: (x) => <StatusBadge value={choiceLabel("incidentstatus", x.amp_incidentstatus)} /> },
                { key: "r", label: "", render: (x) => choiceLabel("incidentstatus", x.amp_incidentstatus) !== "Resolved"
                  ? <Button size="small" onClick={() => setResolve(x)}>Resolve</Button> : (x.amp_resolution || null) },
              ]}
            />
            {!deliveryDone && <Errors list={deliveryErrors(b)} />}
            {canDeliver && <div><Button appearance="primary" disabled={busy} onClick={() => act(() => completeDelivery(s, b), "Delivery completed")}>Complete delivery</Button></div>}
          </>
        )}
      </Section>

      <Section title={<span>5C · Assessment & certification <StatusBadge value={choiceLabel("recordstatus", b.rec.assessment?.amp_recordstatus)} /></span>}>
        {!go ? <Gate text="Assessment opens with delivery." /> : (
          <>
            <RecForm b={b} table="assessment" only={["assessmentcompleted", "passcount", "feedbackscore", "resultfile", "certificatesissued", "certificatefile", "comment"]}
              editable={open && !assessDone}
              extraValidate={(x) => {
                const pass = Number(x.passcount || 0), certs = Number(x.certificatesissued || 0), att = Number(d?.amp_actualattendees ?? 0);
                if (pass > att) return "Pass count cannot exceed actual attendance.";
                if (certs > pass) return "Certificates issued cannot exceed the approved pass count.";
                return undefined;
              }} />
            {!assessDone && <Errors list={assessmentErrors(b)} />}
            {open && !assessDone && (
              <div><Button appearance="primary" disabled={busy} onClick={() => act(() => completeAssessment(s, ref, b), "Assessment completed")}>Complete assessment</Button></div>
            )}
          </>
        )}
      </Section>

      <PromptDialog open={cond} title="Conditional Go" label="Conditions" confirm="Record Conditional Go" required onClose={() => setCond(false)}
        onSubmit={(t) => act(() => decideReadiness(s, ref, b, "Conditional Go", t), "Conditional Go recorded")} />
      <EntityDialog open={addSession} onClose={() => setAddSession(false)} title="Add delivery session" table="deliverysession"
        only={["name", "start", "end", "deliverymode", "personid", "attendance"]} required={["start"]}
        fixed={{ ...bind("programid", "program", b.program.amp_programid), amp_sessionstatus: C("sessionstatus", "Scheduled") }}
        onSaved={() => act(async () => {}, "Session added")} />
      <EntityDialog open={!!editSession} onClose={() => setEditSession(undefined)} title="Edit session" table="deliverysession" record={editSession}
        only={["name", "start", "end", "deliverymode", "personid", "attendance", "sessionstatus"]} onSaved={() => act(async () => {}, "Session updated")} />
      <IncidentDialog open={addInc} onClose={() => setAddInc(false)} b={b} ref={ref} />
      <PromptDialog open={!!resolve} title="Resolve incident" label="Resolution" confirm="Resolve" required onClose={() => setResolve(undefined)}
        onSubmit={(t) => resolve && act(() => resolveIncident(s, b, resolve, t), "Incident resolved")} />
    </>
  );
}

function IncidentDialog({ open, onClose, b, ref }: { open: boolean; onClose: () => void; b: Bundle; ref: Ref }) {
  const { s, busy, act } = useWf();
  const [f, setF] = useState({ name: "", category: null as number | null, severity: null as number | null, due: "" });
  return (
    <Dialog open={open} onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Add delivery incident</DialogTitle>
          <DialogContent style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Field label="Description" required><Textarea value={f.name} onChange={(_, d) => setF({ ...f, name: d.value })} /></Field>
            <Field label="Category">
              <Dropdown value={choiceLabel("incidentcategory", f.category)} onOptionSelect={(_, d) => setF({ ...f, category: Number(d.optionValue) })}>
                {choiceOptions("incidentcategory").map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
              </Dropdown>
            </Field>
            <Field label="Severity">
              <Dropdown value={choiceLabel("severity", f.severity)} onOptionSelect={(_, d) => setF({ ...f, severity: Number(d.optionValue) })}>
                {choiceOptions("severity").map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
              </Dropdown>
            </Field>
            <Field label="Due Date"><Input type="date" value={f.due} onChange={(_, d) => setF({ ...f, due: d.value })} /></Field>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={busy || !f.name.trim()} onClick={() => act(async () => {
              await addIncident(s, ref, b, {
                amp_name: f.name.trim(), amp_category: f.category, amp_severity: f.severity, amp_duedate: f.due || null,
              });
              setF({ name: "", category: null, severity: null, due: "" });
              onClose();
            }, "Incident added and assigned")}>Add incident</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

// ---- Stage 6: Graduate outcomes -------------------------------------------------------------
function Stage6({ b }: PanelProps) {
  const g = b.rec.graduateoutcome;
  const errs = graduateErrors(g);
  return (
    <Section title="Graduate outcomes">
      <Text size={200}>Turn "Applicable" off to complete this stage as N/A. Counts must not increase down the funnel: Eligible ≥ Consented ≥ Job Ready ≥ Placement Pool ≥ Shortlisted ≥ Placed.</Text>
      <RecForm b={b} table="graduateoutcome" only={["applicable", "eligible", "consented", "jobready", "placementpool", "shortlisted", "placed", "evidence", "comment"]}
        editable={isOpen(b, 6)} />
      {isOpen(b, 6) && <Errors list={errs} />}
    </Section>
  );
}

// ---- Stage 7: Reporting & improvement --------------------------------------------------------
function Stage7({ b, ref }: PanelProps) {
  const { s, busy, act } = useWf();
  const [f, setF] = useState({ name: "", due: "" });
  const open = isOpen(b, 7);
  return (
    <>
      <Section title="Performance report & course review">
        <RecForm b={b} table="improvementreview" only={["reportfile", "reviewcompleted", "comment"]} editable={open} />
      </Section>
      <Section title={`Improvement actions (${b.actions.filter((a) => choiceLabel("actionstatus", a.amp_actionstatus) !== "Done").length} open)`}>
        <DataTable<Rec>
          rows={b.actions}
          rowKey={(a) => a.amp_improvementactionid}
          empty="No improvement actions."
          columns={[
            { key: "n", label: "Improvement action", render: (a) => a.amp_name },
            { key: "d", label: "Due", render: (a) => fmtDate(a.amp_duedate) },
            { key: "s", label: "Status", render: (a) => <StatusBadge value={choiceLabel("actionstatus", a.amp_actionstatus)} /> },
            { key: "x", label: "", render: (a) => choiceLabel("actionstatus", a.amp_actionstatus) !== "Done"
              ? <Button size="small" disabled={busy} onClick={() => act(() => completeImprovementAction(s, ref, b, a), "Action done")}>Mark done</Button> : null },
          ]}
        />
        {open && (
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr auto", gap: 8, alignItems: "end" }}>
            <Field label="Improvement Action" required><Input value={f.name} onChange={(_, d) => setF({ ...f, name: d.value })} /></Field>
            <Field label="Due Date" required><Input type="date" value={f.due} onChange={(_, d) => setF({ ...f, due: d.value })} /></Field>
            <Button disabled={busy} onClick={() => act(async () => {
              await addImprovementAction(s, ref, b, f.name.trim(), f.due);
              setF({ name: "", due: "" });
            }, "Improvement action assigned")}>Add</Button>
          </div>
        )}
      </Section>
    </>
  );
}

// ---- Stage 8: Final closure ------------------------------------------------------------------------
function Stage8({ b }: PanelProps) {
  const { s } = useWf();
  return (
    <Section title="Final closure">
      <RecForm b={b} table="closure" only={["operationalclosed", "financialclosed", "lessons"]} editable={isOpen(b, 8)}
        transform={(p) => ({ ...p, ...bind("closedbyid", "systemuser", s.userId), amp_closedon: new Date().toISOString() })} />
    </Section>
  );
}
