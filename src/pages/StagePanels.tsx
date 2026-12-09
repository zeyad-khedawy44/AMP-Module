// Requirements tab: one panel per lifecycle stage, with the stage's forms, gates and actions.
import {
  Badge, Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Divider, Dropdown, Field, Input,
  MessageBar, MessageBarBody, Option, Switch, Text, Textarea, tokens,
} from "@fluentui/react-components";
import { CheckmarkCircle20Filled, Circle20Regular, LockClosed20Regular } from "@fluentui/react-icons";
import { useState, type ReactNode } from "react";
import { DataTable } from "../components/DataTable";
import { EntityDialog, EntityForm } from "../components/EntityForm";
import { Empty, Section, StatusBadge, fmtDate, fmtDateTime, useAction, useStyles } from "../components/ui";
import { POS } from "../lib/config";
import { create, list, update } from "../lib/dv";
import { useRefreshAll } from "../lib/hooks";
import { bind, C, choiceLabel, choiceOptions, lid, lname, v, type Rec, type TableName } from "../lib/model";
import { useSession, type Session } from "../lib/session";
import {
  addImprovementAction, addIncident, approveLanes, assertCanQA, assessmentErrors, closeFinance, commercialErrors, completeAssessment,
  completeCommercial, completeDelivery, completeImprovementAction, completeLane, completeStage, decideGreenlight, decideLaunch,
  decideReadiness, deliveryErrors, graduateErrors, LANE_REQUIRED, LANES, laneDataOk, laneDone, laneName, laneOpenFollowups, laneVisits,
  launchPlanComplete, lockCurriculum, QA_FIELDS, READINESS_ITEMS, readinessFromEvidence, resolveIncident, routeOf, stageChecks,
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

function Who({ positions }: { positions: string[] }) {
  return <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>Owner: {positions.join(" / ")} (Academy Manager can override)</Text>;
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
        actions={s.isManager && !done && (
          <Button appearance="primary" disabled={busy || status !== "Active"} onClick={() => act(() => completeStage(s, ref, b, seq), `Stage ${seq} completed`)}>
            Complete stage
          </Button>
        )}
      >
        <Text>{v(def, "purpose")}</Text>
        <Text size={200} className={st.muted}>Owners: {v(def, "ownerpositions")}</Text>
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
  const isOwner = lid(b.program, "programownerid") === s.userId;
  const editable = isOpen(b, 1) && decision !== "Approved" && (isOwner || s.has(POS.POE, POS.MBA, POS.BDH, POS.AOS));
  return (
    <>
      <Section title="Program request">
        <Who positions={[POS.AM, POS.POE]} />
        <RecForm b={b} table="program" only={NEW_PROGRAM_FIELDS} editable={editable} required={["objective", "demandevidence"]}
          extraValidate={(x) => (x.startdate && x.enddate && x.enddate < x.startdate ? "Program end date cannot be before start date" : undefined)} />
      </Section>
      <Section title="Greenlight decision">
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Text>Decision:</Text><StatusBadge value={decision || "Pending"} />
          {b.program.amp_greenlighton && <Text size={200}>{fmtDateTime(b.program.amp_greenlighton)} · {lname(b.program, "greenlightbyid")}</Text>}
        </div>
        {s.isManager && isOpen(b, 1) && (
          <div style={{ display: "flex", gap: 8 }}>
            <Button appearance="primary" disabled={busy} onClick={() => act(() => decideGreenlight(s, ref, b, "Approved"), "Greenlight approved")}>Approve Greenlight</Button>
            <Button disabled={busy} onClick={() => setRet(true)}>Return for revision</Button>
          </div>
        )}
        {!s.isManager && <Text size={200}>Only the Academy Manager records the Greenlight decision.</Text>}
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
function Stage2({ b }: PanelProps) {
  const { s, busy, act } = useWf();
  const c = b.rec.curriculum;
  const locked = !!c?.amp_locked;
  const editable = isOpen(b, 2) && !locked && s.has(POS.CD, POS.CDM);
  return (
    <>
      <Section title="Curriculum content">
        <Who positions={[POS.CD, POS.CDM]} />
        {locked && <MessageBar intent="success"><MessageBarBody>Curriculum locked and released {fmtDateTime(c?.amp_releasedon)}.</MessageBarBody></MessageBar>}
        <RecForm b={b} table="curriculum" only={CURR_CONTENT} editable={editable}
          required={["outline", "topic", "competences", "duration", "learningoutcomes", "structure", "assessmentblueprint", "draftfile"]} />
      </Section>
      <Section title="Academic QA & lock">
        <Who positions={[POS.CDM]} />
        {QA_FIELDS.map((f) => (
          <Switch key={f} label={QA_LABELS[f]} checked={!!c?.[`amp_${f}`]} disabled={busy || locked || !isOpen(b, 2)}
            onChange={(_, d) => act(async () => { assertCanQA(s, b); await update("curriculum", c!.amp_curriculumid, { [`amp_${f}`]: d.checked }); }, "QA updated")} />
        ))}
        <div>
          <Button appearance="primary" disabled={busy || locked || !isOpen(b, 2)} onClick={() => act(() => lockCurriculum(s, b), "Curriculum locked")}>Lock & release curriculum</Button>
        </div>
      </Section>
    </>
  );
}

// ---- Stage 3: Instructor setup ---------------------------------------------------------------
const SETUP_FIELDS = ["rateperhour", "projectbased", "workschedule", "level", "assignedgroups", "instructorsource", "agreedfee", "feeapproved", "contractsigned", "contractreference", "onboardingcomplete", "onboardingreference", "comment"];
function Stage3({ b }: PanelProps) {
  const { s, busy, act } = useWf();
  const [pick, setPick] = useState<string>();
  const [instructors, setInstructors] = useState<Rec[] | null>(null);
  const open = isOpen(b, 3);
  const general = s.has(POS.POE, POS.CDM, POS.AOS);
  const ro: string[] = [];
  if (!s.isManager) ro.push("feeapproved");
  if (!s.has(POS.LEGAL)) ro.push("contractsigned", "contractreference");
  if (!general) ro.push(...SETUP_FIELDS.filter((f) => !["contractsigned", "contractreference"].includes(f)));
  const canShortlist = open && s.has(POS.POE, POS.CDM, POS.AOS);
  const load = async () => { if (!instructors) setInstructors(await list("instructor", { filter: "statecode eq 0", orderBy: ["amp_name asc"] })); };
  return (
    <>
      <Section title="Instructor shortlist">
        <Who positions={[POS.POE, POS.CDM, POS.AOS]} />
        <DataTable<Rec>
          rows={b.programInstructors}
          rowKey={(r) => r.amp_programinstructorid}
          empty="No instructors shortlisted yet."
          columns={[
            { key: "i", label: "Instructor", render: (r) => lname(r, "instructorid") },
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
            <Dropdown placeholder="Add an instructor from the directory…" onOpenChange={load} value={instructors?.find((i) => i.amp_instructorid === pick)?.amp_name ?? ""}
              onOptionSelect={(_, d) => setPick(d.optionValue)}>
              {(instructors ?? []).filter((i) => !b.programInstructors.some((p) => lid(p, "instructorid") === i.amp_instructorid))
                .map((i) => <Option key={i.amp_instructorid} value={i.amp_instructorid}>{i.amp_name}</Option>)}
            </Dropdown>
            <Button disabled={!pick || busy} onClick={() => act(async () => {
              const name = instructors?.find((i) => i.amp_instructorid === pick)?.amp_name;
              await create("programinstructor", {
                amp_name: `${b.program.amp_programcode} · ${name}`, amp_selectionstatus: C("selectionstatus", "Shortlisted"),
                ...bind("programid", "program", b.program.amp_programid), ...bind("instructorid", "instructor", pick!),
              });
              setPick(undefined);
            }, "Instructor shortlisted")}>Shortlist</Button>
          </div>
        )}
      </Section>
      <Section title="Engagement, fee, contract & onboarding">
        <Who positions={[POS.POE, POS.LEGAL, POS.AM]} />
        <RecForm b={b} table="instructorsetup" only={SETUP_FIELDS} editable={open && (general || s.has(POS.LEGAL))} readOnlyExtra={ro}
          labels={{ rateperhour: "Rate per Hour (R/H)" }} />
      </Section>
    </>
  );
}

// ---- Stage 4: Launch, commercial, operations, finance ----------------------------------------------
const LAUNCH_FIELDS = ["month", "workshop", "specialtyid", "level", "targetaudience", "duration", "teachingmethod", "handson", "instructorshooting", "supplementchange", "price", "launchdate", "priority", "research", "referencelink", "minparticipants", "capacity", "budget", "expectedrevenue", "scheduleconfirmed", "marketingbrief", "studiorequested", "studiostatus"];
const B2C_FIELDS = ["b2cstatus", "b2cfee", "b2cpaymentmethodid", "b2cleads", "b2cregistered", "b2cpaid", "b2cwaitlist"];
const B2B_FIELDS = ["b2bstatus", "b2baccountid", "b2bstage", "b2bproposal", "b2bcontract", "b2bvalue", "b2bparticipants"];

function marginStatus(budget?: number | null, revenue?: number | null) {
  if (budget == null || revenue == null) return undefined;
  if (revenue < budget) return C("marginstatus", "Negative");
  return revenue === 0 || (revenue - budget) / revenue < 0.2 ? C("marginstatus", "Below Target") : C("marginstatus", "Healthy");
}

function Stage4({ b, ref }: PanelProps) {
  const { s, busy, act } = useWf();
  const [noGo, setNoGo] = useState(false);
  const open = isOpen(b, 4);
  const lp = b.rec.launchplan;
  const decision = choiceLabel("godecision", lp?.amp_managerdecision);
  const decided = decision === "Go";
  const planner = s.has(POS.POE, POS.MBA, POS.AOS);
  const launchRo = planner ? [] : LAUNCH_FIELDS.filter((f) =>
    !(s.has(POS.MKT) && f === "marketingbrief") && !(s.has(POS.STUDIO) && ["studiorequested", "studiostatus", "instructorshooting"].includes(f)));
  const route = routeOf(b);
  const comm = b.rec.commercial;
  const commDone = choiceLabel("recordstatus", comm?.amp_recordstatus) === "Completed";
  const lanesApproved = b.lanes.length === 4 && b.lanes.every((l) => !!l.amp_supervisorapproved);
  const fin = b.rec.finance;
  const finDone = choiceLabel("recordstatus", fin?.amp_recordstatus) === "Completed";
  const commFields = [...(route !== "B2B" ? B2C_FIELDS : []), ...(route !== "B2C" ? B2B_FIELDS : [])];

  return (
    <>
      <Section title={<span>4.1 Launch planning <StatusBadge value={choiceLabel("recordstatus", lp?.amp_recordstatus)} /> {decision && <StatusBadge value={decision} />}</span>}>
        <Who positions={[POS.POE, POS.MKT, POS.STUDIO]} />
        <RecForm b={b} table="launchplan" only={LAUNCH_FIELDS} editable={open && !decided && (planner || s.has(POS.MKT, POS.STUDIO))} readOnlyExtra={launchRo}
          transform={(p, x) => { const m = marginStatus(x.budget === "" ? null : Number(x.budget), x.expectedrevenue === "" ? null : Number(x.expectedrevenue)); return m ? { ...p, amp_marginstatus: m } : p; }} />
        {lp?.amp_marginstatus != null && <Text size={200}>Margin status: <StatusBadge value={choiceLabel("marginstatus", lp.amp_marginstatus)} /></Text>}
        {lp?.amp_decisionreason && <Text size={200}>Decision reason: {lp.amp_decisionreason}</Text>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {open && !decided && planner && (
            <Button disabled={busy} onClick={() => act(() => submitLaunchPlan(s, ref, b), "Launch plan submitted to the Academy Manager")}>Submit to Academy Manager</Button>
          )}
          {open && !decided && s.isManager && (
            <>
              <Button appearance="primary" disabled={busy || !launchPlanComplete(lp)} onClick={() => act(() => decideLaunch(s, ref, b, "Go", ""), "Go recorded — Commercial is open")}>Go</Button>
              <Button disabled={busy} onClick={() => setNoGo(true)}>No-Go</Button>
            </>
          )}
        </div>
        {open && !decided && !launchPlanComplete(lp) && <Text size={200}>The complete Launch Planning record (including schedule confirmed) is required before Go.</Text>}
      </Section>

      <Section title={<span>4.2 Commercial ({route}) <StatusBadge value={choiceLabel("recordstatus", comm?.amp_recordstatus)} /></span>}>
        <Who positions={[POS.BDH, POS.BD]} />
        {!decided ? <Gate text="Academy Manager Go is required before Commercial can begin." /> : (
          <>
            <RecForm b={b} table="commercial" only={commFields} editable={open && !commDone && s.has(POS.BDH, POS.BD)}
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

      <Section title="4.3 Operational activities" actions={commDone && !lanesApproved && s.has(POS.AOS) && open && (
        <Button appearance="primary" disabled={busy} onClick={() => act(() => approveLanes(s, ref, b), "Lanes approved — Finance is open")}>Supervisor approval</Button>
      )}>
        {!commDone ? <Gate text="Complete Commercial to activate the four operational lanes." /> : (
          <>
            {lanesApproved && <MessageBar intent="success"><MessageBarBody>All four lanes approved by the supervisor.</MessageBarBody></MessageBar>}
            {b.lanes.map((l) => <LanePanel key={l.amp_operationalactivityid} b={b} ref={ref} lane={l} />)}
          </>
        )}
      </Section>

      <Section title={<span>4.4 Finance controls <StatusBadge value={choiceLabel("recordstatus", fin?.amp_recordstatus)} /></span>}>
        <Who positions={[POS.FIN_TR, POS.FIN_PMB]} />
        {!lanesApproved ? <Gate text="Finance opens after the supervisor approves all four operational lanes." /> : (
          <FinanceForm b={b} s={s} editable={open && !finDone} />
        )}
        {lanesApproved && open && !finDone && (
          <div><Button appearance="primary" disabled={busy} onClick={() => act(() => closeFinance(s, b), "Finance controls closed")}>Close finance controls</Button></div>
        )}
      </Section>

      <PromptDialog open={noGo} title="Record No-Go" label="No-Go reason" confirm="Record No-Go" required onClose={() => setNoGo(false)}
        onSubmit={(t) => act(() => decideLaunch(s, ref, b, "No-Go", t), "No-Go recorded — corrective work assigned")} />
    </>
  );
}

const PMB = ["actualrevenue", "actualcost", "pnlclosed", "comment"];
const TREASURY = ["sponsorshipcollected", "instructorpaid", "vendorpaid", "paymentproof"];
export function FinanceForm({ b, s, editable }: { b: Bundle; s: Session; editable: boolean }) {
  const ro = [...(s.has(POS.FIN_PMB) ? [] : PMB), ...(s.has(POS.FIN_TR) ? [] : TREASURY), "margin"];
  return (
    <RecForm b={b} table="finance" only={[...TREASURY, ...PMB, "margin"]} editable={editable && s.has(POS.FIN_PMB, POS.FIN_TR)} readOnlyExtra={ro}
      transform={(p, x) => {
        if (!("amp_actualrevenue" in p) && !("amp_actualcost" in p)) return p;
        const rev = Number(x.actualrevenue || 0), cost = Number(x.actualcost || 0);
        return { ...p, amp_margin: rev - cost };
      }} />
  );
}

// ---- Operational lane (also used by the Operations page) ------------------------------------
const LANE_FORM: Record<string, string[]> = {
  Instructors: ["instructortype", "fee", "agenda"],
  "Logistics & Place": ["venueid", "materials", "budget"],
  Attendees: ["attendeetype", "attendeesubtypeid", "paymentmethodid", "fee", "expectedcount", "attendeelist"],
  Sponsorships: ["sponsorid", "amount"],
};

export function LanePanel({ b, lane }: { b: Bundle; ref: Ref; lane: Rec }) {
  const { s, busy, act } = useWf();
  const [log, setLog] = useState(false);
  const name = laneName(lane);
  const owner = LANES.find((x) => x.lane === name)?.owner ?? "";
  const commDone = choiceLabel("recordstatus", b.rec.commercial?.amp_recordstatus) === "Completed";
  const done = laneDone(lane);
  const editable = commDone && !done && stageStatus(b, 4) === "Active" && s.has(owner, POS.AOS);
  const visits = laneVisits(b, lane);
  const openFu = laneOpenFollowups(b, lane);
  const missing: string[] = [];
  if (!laneDataOk(lane)) missing.push(`Complete the ${name} data: ${(LANE_REQUIRED[name] || []).join(", ")}`);
  if (!visits.length) missing.push("Record at least one interaction");
  if (openFu) missing.push(`Close ${openFu} open follow-up(s)`);
  return (
    <div style={{ border: `1px solid ${tokens.colorNeutralStroke2}`, borderRadius: 8, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div>
          <Text weight="semibold" size={400}>{name}</Text>{" "}
          <StatusBadge value={choiceLabel("activitystatus", lane.amp_activitystatus)} />{" "}
          {lane.amp_supervisorapproved && <Badge color="success" appearance="filled">Approved</Badge>}
          <div><Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>Owner: {owner}</Text></div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {editable && <Button onClick={() => setLog(true)}>Log visit / interaction</Button>}
          {editable && <Button appearance="primary" disabled={busy} onClick={() => act(() => completeLane(s, b, lane), `${name} completed`)}>Complete activity</Button>}
        </div>
      </div>
      <RecForm b={{ ...b, rec: { ...b.rec, operationalactivity: lane } }} table="operationalactivity" only={[...LANE_FORM[name], "progress", "comment"]} editable={editable} />
      {!done && commDone && <Errors list={missing} />}
      <Divider />
      <Text weight="semibold">Interactions ({visits.length})</Text>
      <DataTable<Rec>
        rows={visits}
        rowKey={(r) => r.amp_visitid}
        empty="No interactions logged."
        columns={[
          { key: "d", label: "Date", render: (r) => fmtDateTime(r.amp_visitdate), sortValue: (r) => r.amp_visitdate ?? "" },
          { key: "c", label: "Target", render: (r) => lname(r, "contactid") },
          { key: "t", label: "Type", render: (r) => choiceLabel("visittype", r.amp_visittype) || "—" },
          { key: "o", label: "Objective", render: (r) => r.amp_name },
          { key: "x", label: "Outcome", render: (r) => r.amp_outcome || "—" },
          { key: "f", label: "Follow-up", render: (r) => r.amp_followupdate ? (
            r.amp_followupcompleted ? <Text size={200}>{fmtDate(r.amp_followupdate)} ✓</Text> : (
              <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <Text size={200}>{fmtDate(r.amp_followupdate)}</Text>
                {editable && <Button size="small" onClick={() => act(() => update("visit", r.amp_visitid, { amp_followupcompleted: true }), "Follow-up closed")}>Close</Button>}
              </span>
            )) : "—" },
        ]}
      />
      <EntityDialog open={log} onClose={() => setLog(false)} title={`Log visit / interaction — ${name}`} table="visit"
        only={["contactid", "visitdate", "visittype", "followupdate", "name", "outcome", "evidence"]}
        labels={{ contactid: "Target", name: "Objective", outcome: "Outcome / Comment", visitdate: "Date", visittype: "Interaction Type", followupdate: "Follow-Up Date", evidence: "Evidence" }}
        required={["outcome"]}
        fixed={{ ...bind("programid", "program", b.program.amp_programid), ...bind("activityid", "operationalactivity", lane.amp_operationalactivityid), amp_visitstatus: C("visitstatus", "Completed") }}
        onSaved={() => act(async () => {
          await update("operationalactivity", lane.amp_operationalactivityid, { amp_interactioncount: visits.length + 1 });
        }, "Interaction logged")} />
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
  const canPrep = open && !go && s.has(POS.AOS);
  const deliveryDone = choiceLabel("recordstatus", d?.amp_recordstatus) === "Completed";
  const assessDone = choiceLabel("recordstatus", b.rec.assessment?.amp_recordstatus) === "Completed";
  const canDeliver = open && go && !deliveryDone && s.has(POS.PC, POS.AOS);
  const [addSession, setAddSession] = useState(false);
  const [editSession, setEditSession] = useState<Rec>();
  const [addInc, setAddInc] = useState(false);
  const [resolve, setResolve] = useState<Rec>();

  return (
    <>
      <Section title={<span>5.1 Readiness checklist {decision && <StatusBadge value={decision} />}</span>}
        actions={canPrep && <Button disabled={busy} onClick={() => act(() => update("readiness", r!.amp_readinessid, { ...readinessFromEvidence(b), ...bind("preparedbyid", "systemuser", s.userId) }), "Checklist refreshed from program evidence")}>Refresh from evidence</Button>}>
        <Who positions={[POS.AOS]} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 6 }}>
          {READINESS_ITEMS.map(([f, label]) => (
            <Switch key={f} label={label} checked={!!r?.[`amp_${f}`]} disabled={busy || !canPrep}
              onChange={(_, x) => act(() => update("readiness", r!.amp_readinessid, { [`amp_${f}`]: x.checked, ...bind("preparedbyid", "systemuser", s.userId) }), "Checklist updated")} />
          ))}
        </div>
        {r?.amp_conditions && <Text size={200}>Conditions: {r.amp_conditions}</Text>}
        {s.isManager && open && !go && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button appearance="primary" disabled={busy} onClick={() => act(() => decideReadiness(s, ref, b, "Go", ""), "Go — delivery authorized")}>Go</Button>
            <Button disabled={busy} onClick={() => setCond(true)}>Conditional Go</Button>
            <Button disabled={busy} onClick={() => act(() => decideReadiness(s, ref, b, "No-Go", ""), "No-Go — program put On Hold")}>No-Go</Button>
          </div>
        )}
      </Section>

      <Section title={<span>5.2 Delivery <StatusBadge value={choiceLabel("recordstatus", d?.amp_recordstatus)} /></span>}>
        <Who positions={[POS.PC]} />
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
                { key: "v", label: "Venue", render: (x) => lname(x, "venueid") || "—" },
                { key: "i", label: "Instructor", render: (x) => lname(x, "instructorid") || "—" },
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
                { key: "o", label: "Owner", render: (x) => lname(x, "ownerpositionid") || "—" },
                { key: "due", label: "Due", render: (x) => fmtDate(x.amp_duedate) },
                { key: "st", label: "Status", render: (x) => <StatusBadge value={choiceLabel("incidentstatus", x.amp_incidentstatus)} /> },
                { key: "r", label: "", render: (x) => choiceLabel("incidentstatus", x.amp_incidentstatus) !== "Resolved" && s.has(lname(x, "ownerpositionid"), POS.PC, POS.AOS)
                  ? <Button size="small" onClick={() => setResolve(x)}>Resolve</Button> : (x.amp_resolution || null) },
              ]}
            />
            {!deliveryDone && <Errors list={deliveryErrors(b)} />}
            {canDeliver && <div><Button appearance="primary" disabled={busy} onClick={() => act(() => completeDelivery(s, b), "Delivery completed")}>Complete delivery</Button></div>}
          </>
        )}
      </Section>

      <Section title={<span>5.3 Assessment & certification <StatusBadge value={choiceLabel("recordstatus", b.rec.assessment?.amp_recordstatus)} /></span>}>
        <Who positions={[POS.CDM]} />
        {!go ? <Gate text="Assessment opens with delivery." /> : (
          <>
            <RecForm b={b} table="assessment" only={["assessmentcompleted", "passcount", "feedbackscore", "resultfile", "certificatesissued", "certificatefile", "comment"]}
              editable={open && !assessDone && s.has(POS.CDM, POS.PC)}
              extraValidate={(x) => {
                const pass = Number(x.passcount || 0), certs = Number(x.certificatesissued || 0), att = Number(d?.amp_actualattendees ?? 0);
                if (pass > att) return "Pass count cannot exceed actual attendance.";
                if (certs > pass) return "Certificates issued cannot exceed the approved pass count.";
                return undefined;
              }} />
            {!assessDone && <Errors list={assessmentErrors(b)} />}
            {open && !assessDone && s.has(POS.CDM, POS.PC) && (
              <div><Button appearance="primary" disabled={busy} onClick={() => act(() => completeAssessment(s, b), "Assessment completed")}>Complete assessment</Button></div>
            )}
          </>
        )}
      </Section>

      <PromptDialog open={cond} title="Conditional Go" label="Conditions" confirm="Record Conditional Go" required onClose={() => setCond(false)}
        onSubmit={(t) => act(() => decideReadiness(s, ref, b, "Conditional Go", t), "Conditional Go recorded")} />
      <EntityDialog open={addSession} onClose={() => setAddSession(false)} title="Add delivery session" table="deliverysession"
        only={["name", "start", "end", "venueid", "instructorid", "attendance"]} required={["start"]}
        fixed={{ ...bind("programid", "program", b.program.amp_programid), amp_sessionstatus: C("sessionstatus", "Scheduled") }}
        onSaved={() => act(async () => {}, "Session added")} />
      <EntityDialog open={!!editSession} onClose={() => setEditSession(undefined)} title="Edit session" table="deliverysession" record={editSession}
        only={["name", "start", "end", "venueid", "instructorid", "attendance", "sessionstatus"]} onSaved={() => act(async () => {}, "Session updated")} />
      <IncidentDialog open={addInc} onClose={() => setAddInc(false)} b={b} ref={ref} />
      <PromptDialog open={!!resolve} title="Resolve incident" label="Resolution" confirm="Resolve" required onClose={() => setResolve(undefined)}
        onSubmit={(t) => resolve && act(() => resolveIncident(s, b, resolve, t), "Incident resolved")} />
    </>
  );
}

function IncidentDialog({ open, onClose, b, ref }: { open: boolean; onClose: () => void; b: Bundle; ref: Ref }) {
  const { s, busy, act } = useWf();
  const [f, setF] = useState({ name: "", category: null as number | null, severity: null as number | null, owner: "", due: "" });
  const ownerName = ref.positions.find((p) => p.amp_positionid === f.owner)?.amp_name;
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
            <Field label="Owner Position">
              <Dropdown value={ownerName ?? ""} onOptionSelect={(_, d) => setF({ ...f, owner: d.optionValue! })}>
                {ref.positions.map((p) => <Option key={p.amp_positionid} value={p.amp_positionid}>{p.amp_name}</Option>)}
              </Dropdown>
            </Field>
            <Field label="Due Date"><Input type="date" value={f.due} onChange={(_, d) => setF({ ...f, due: d.value })} /></Field>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={busy || !f.name.trim()} onClick={() => act(async () => {
              await addIncident(s, ref, b, {
                amp_name: f.name.trim(), amp_category: f.category, amp_severity: f.severity, amp_duedate: f.due || null,
                ...(f.owner ? bind("ownerpositionid", "position", f.owner) : {}), _ownerPositionName: ownerName,
              });
              setF({ name: "", category: null, severity: null, owner: "", due: "" });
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
  const { s } = useWf();
  const g = b.rec.graduateoutcome;
  const errs = graduateErrors(g);
  return (
    <Section title="Graduate outcomes">
      <Who positions={[POS.REC]} />
      <Text size={200}>Turn "Applicable" off to complete this stage as N/A. Counts must not increase down the funnel: Eligible ≥ Consented ≥ Job Ready ≥ Placement Pool ≥ Shortlisted ≥ Placed.</Text>
      <RecForm b={b} table="graduateoutcome" only={["applicable", "eligible", "consented", "jobready", "placementpool", "shortlisted", "placed", "evidence", "comment"]}
        editable={isOpen(b, 6) && s.has(POS.REC)} />
      {isOpen(b, 6) && <Errors list={errs} />}
    </Section>
  );
}

// ---- Stage 7: Reporting & improvement --------------------------------------------------------
function Stage7({ b, ref }: PanelProps) {
  const { s, busy, act } = useWf();
  const [f, setF] = useState({ name: "", owner: "", due: "" });
  const open = isOpen(b, 7);
  return (
    <>
      <Section title="Performance report & course review">
        <Who positions={[POS.AOS]} />
        <RecForm b={b} table="improvementreview" only={["reportfile", "reviewcompleted", "comment"]} editable={open && s.has(POS.AOS)} />
      </Section>
      <Section title={`Improvement actions (${b.actions.filter((a) => choiceLabel("actionstatus", a.amp_actionstatus) !== "Done").length} open)`}>
        <DataTable<Rec>
          rows={b.actions}
          rowKey={(a) => a.amp_improvementactionid}
          empty="No improvement actions."
          columns={[
            { key: "n", label: "Improvement action", render: (a) => a.amp_name },
            { key: "o", label: "Owner Position", render: (a) => lname(a, "ownerpositionid") },
            { key: "d", label: "Due", render: (a) => fmtDate(a.amp_duedate) },
            { key: "s", label: "Status", render: (a) => <StatusBadge value={choiceLabel("actionstatus", a.amp_actionstatus)} /> },
            { key: "x", label: "", render: (a) => choiceLabel("actionstatus", a.amp_actionstatus) !== "Done" && s.has(lname(a, "ownerpositionid"))
              ? <Button size="small" disabled={busy} onClick={() => act(() => completeImprovementAction(s, b, a), "Action done")}>Mark done</Button> : null },
          ]}
        />
        {open && s.has(POS.AOS) && (
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1.4fr 1fr auto", gap: 8, alignItems: "end" }}>
            <Field label="Improvement Action" required><Input value={f.name} onChange={(_, d) => setF({ ...f, name: d.value })} /></Field>
            <Field label="Owner Position" required>
              <Dropdown value={ref.positions.find((p) => p.amp_positionid === f.owner)?.amp_name ?? ""} onOptionSelect={(_, d) => setF({ ...f, owner: d.optionValue! })}>
                {ref.positions.map((p) => <Option key={p.amp_positionid} value={p.amp_positionid}>{p.amp_name}</Option>)}
              </Dropdown>
            </Field>
            <Field label="Due Date" required><Input type="date" value={f.due} onChange={(_, d) => setF({ ...f, due: d.value })} /></Field>
            <Button disabled={busy} onClick={() => act(async () => {
              await addImprovementAction(s, ref, b, f.name.trim(), f.owner, ref.positions.find((p) => p.amp_positionid === f.owner)?.amp_name ?? "", f.due);
              setF({ name: "", owner: "", due: "" });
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
      <Who positions={[POS.AM]} />
      <RecForm b={b} table="closure" only={["operationalclosed", "financialclosed", "lessons"]} editable={isOpen(b, 8) && s.isManager}
        transform={(p) => ({ ...p, ...bind("closedbyid", "systemuser", s.userId), amp_closedon: new Date().toISOString() })} />
    </Section>
  );
}
