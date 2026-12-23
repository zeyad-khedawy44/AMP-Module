import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Input, MessageBar, MessageBarBody, Tab, TabList, Text, tokens,
} from "@fluentui/react-components";
import { ArrowLeft24Regular } from "@fluentui/react-icons";
import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { EntityDialog } from "../components/EntityForm";
import { ErrorNote, Loading, PageHeader, Section, Stat, StatusBadge, fmtDate, fmtDateTime, fmtMoney, useAction, useStyles } from "../components/ui";
import { canSeeProgram, useBundle, useRefData, useRefreshAll } from "../lib/hooks";
import { bind, C, choiceLabel, entityOf, lid, lname, ownerName, v, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import { activeSeq, completeAssignment, isInternal, isOverdue, runSimilar, stageChecks, stageProgress, stageStatus, today, type Bundle, type Ref } from "../lib/workflow";
import { LinkOut } from "./AcademyParts";
import { StagePanel } from "./StagePanels";
import { StageActivities } from "../components/Activity";
import { StageRail } from "../components/StageRail";
import { MarketingStudioMonitor } from "../components/MarketingStudio";
import { monitorProgress, useMarketingStudio } from "../lib/integrations/marketingStudio";
import { useCourseLeads } from "../lib/integrations/marketingCourse";

const STATUS_COLOR: Record<string, string> = { Completed: "#2F7A4D", "N/A": "#8A8886", Active: "", Upcoming: "#C8C6C4" };

/** Rail card number for the Marketing & Studio monitor: not a lifecycle stage, it never blocks completion. */
export const MONITOR_SEQ = 99;

function LifecycleBar({ b, stages, selected, onSelect }: { b: Bundle; stages: Rec[]; selected: number; onSelect: (n: number) => void }) {
  const ms = useMarketingStudio(b.program);
  const leads = useCourseLeads(b.program).data;
  const mpct = monitorProgress(leads?.total, Number(b.program.amp_leadtarget) || 0, ms.studio);
  const rail = stages.map((d) => {
    const seq = v(d, "sequence") as number;
    return { seq, name: String(v(d, "shortname") ?? d.amp_name), status: stageStatus(b, seq), pct: stageProgress(b, seq), note: `${stageProgress(b, seq)}%` };
  });
  // R4: fully internal programs have no marketing, studio or CRM.
  const monitor = isInternal(b.program) ? [] : [{ seq: MONITOR_SEQ, name: "Marketing & Studio", status: "Monitoring", pct: mpct, note: leads ? `${leads.total} leads` : undefined, mark: "◎",
    title: "Leads from Marketing & Recruitment, registration payments and the Studio event request. Monitoring only; it does not block the lifecycle." }];
  return <StageRail selected={selected} onSelect={onSelect} stages={[...rail, ...monitor]} />;
}

function KV({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>{label}</Text>
      <Text>{value || "—"}</Text>
    </div>
  );
}

function Overview({ b }: { b: Bundle }) {
  const st = useStyles();
  const p = b.program;
  const seq = activeSeq(b);
  const blockers = [
    ...(seq <= 8 ? stageChecks(b, seq).filter((c) => !c.ok).map((c) => `Stage ${seq}: ${c.label}`) : []),
    ...b.assignments.filter((a) => choiceLabel("assignmentstatus", a.amp_assignmentstatus) === "Open" && a.amp_duedate < today()).map((a) => `Overdue: ${a.amp_name} (${lname(a, "stagedefinitionid")})`),
    ...b.incidents.filter((i) => choiceLabel("incidentstatus", i.amp_incidentstatus) !== "Resolved").map((i) => `Open incident: ${i.amp_name}`),
  ];
  const team = new Map<string, Rec[]>();
  b.assignments.filter((a) => choiceLabel("assignmentstatus", a.amp_assignmentstatus) === "Open").forEach((a) => {
    const k = lname(a, "stagedefinitionid") || "—";
    team.set(k, [...(team.get(k) ?? []), a]);
  });
  const f = b.rec.finance, lp = b.rec.launchplan;
  const readiness = Math.round(b.stages.reduce((s, x) => s + stageProgress(b, x.seq), 0) / Math.max(1, b.stages.length));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className={st.grid}>
        <Stat label="Overall progress" value={`${Math.round(p.amp_overallprogress ?? 0)}%`} />
        <Stat label="Lifecycle readiness" value={`${readiness}%`} />
        <Stat label="Expected attendees" value={p.amp_expectedattendees ?? "—"} />
        <Stat label="Actual attendees" value={b.rec.delivery?.amp_actualattendees ?? "—"} />
        <Stat label="Open assignments" value={b.assignments.filter((a) => choiceLabel("assignmentstatus", a.amp_assignmentstatus) === "Open").length} />
        <Stat label="Feedback score" value={b.rec.assessment?.amp_feedbackscore ?? "—"} />
      </div>
      <div className={st.grid2}>
        <Section title="Program overview">
          <div className={st.formGrid}>
            <KV label="Program type" value={lname(p, "programtypeid")} />
            <KV label="Delivery type" value={`${choiceLabel("route", p.amp_route)}${p.amp_includesinternal ? " + internal staff" : ""}`} />
            <KV label="Country" value={choiceLabel("country", p.amp_country)} />
            <KV label="Course (master)" value={lname(p, "masterprogramid") ? `${lname(p, "masterprogramid")} · run ${p.amp_runnumber ?? "—"}` : ""} />
            <KV label="Activity type" value={choiceLabel("activitytype", p.amp_activitytype)} />
            <KV label="Specialty" value={lname(p, "specialtyid")} />
            <KV label="Region" value={lname(p, "regionid")} />
            <KV label="Market research" value={p.amp_marketresearchlink ? <LinkOut url={p.amp_marketresearchlink} text="Open" /> : ""} />
            <KV label="Dates" value={`${fmtDate(p.amp_startdate)} – ${fmtDate(p.amp_enddate)}`} />
            <KV label="Priority" value={choiceLabel("priority", p.amp_priority)} />
            <KV label="Program owner" value={lname(p, "programownerid") || ownerName(p)} />
          </div>
          <KV label="Objective" value={p.amp_objective} />
          <KV label="Demand evidence" value={p.amp_demandevidence} />
        </Section>
        <Section title="Budget snapshot">
          <div className={st.formGrid}>
            <KV label="Preliminary budget" value={fmtMoney(p.amp_preliminarybudget)} />
            <KV label="Launch budget" value={fmtMoney(lp?.amp_budget)} />
            <KV label="Expected revenue" value={fmtMoney(lp?.amp_expectedrevenue)} />
            <KV label="Margin status" value={choiceLabel("marginstatus", lp?.amp_marginstatus)} />
            <KV label="Actual revenue" value={fmtMoney(f?.amp_actualrevenue)} />
            <KV label="Actual cost" value={fmtMoney(f?.amp_actualcost)} />
            <KV label="Margin" value={fmtMoney(f?.amp_margin)} />
            <KV label="P&L closed" value={f?.amp_pnlclosed ? "Yes" : "No"} />
          </div>
        </Section>
        <Section title={`Top blockers (${blockers.length})`}>
          {blockers.length ? <ul style={{ margin: 0, paddingLeft: 18 }}>{blockers.slice(0, 8).map((x) => <li key={x}><Text>{x}</Text></li>)}</ul> : <Text>No blockers.</Text>}
        </Section>
        <Section title="Open work by stage">
          {team.size ? [...team.entries()].map(([pos, list]) => (
            <div key={pos}><Text weight="semibold">{pos}</Text> <Text size={200}>({list.length})</Text>
              <ul style={{ margin: "2px 0 6px", paddingLeft: 18 }}>{list.map((a) => <li key={a.amp_assignmentid}><Text size={200}>{a.amp_name} — due {fmtDate(a.amp_duedate)}</Text></li>)}</ul>
            </div>
          )) : <Text>No open assignments.</Text>}
        </Section>
      </div>
    </div>
  );
}

function TasksTab({ b }: { b: Bundle }) {
  const s = useSession();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [add, setAdd] = useState(false);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Section title="Assignments">
        <DataTable<Rec>
          rows={b.assignments}
          rowKey={(a) => a.amp_assignmentid}
          empty="No assignments yet."
          columns={[
            { key: "a", label: "Action", render: (a) => a.amp_name },
            { key: "s", label: "Stage", render: (a) => lname(a, "stagedefinitionid") },
            { key: "p", label: "Stage", render: (a) => lname(a, "stagedefinitionid") },
            { key: "d", label: "Due", render: (a) => <span style={{ color: choiceLabel("assignmentstatus", a.amp_assignmentstatus) === "Open" && a.amp_duedate < today() ? tokens.colorPaletteRedForeground1 : undefined }}>{fmtDate(a.amp_duedate)}</span>, sortValue: (a) => a.amp_duedate ?? "" },
            { key: "st", label: "Status", render: (a) => <StatusBadge value={choiceLabel("assignmentstatus", a.amp_assignmentstatus)} /> },
            { key: "c", label: "Completed", render: (a) => a.amp_completedon ? `${fmtDateTime(a.amp_completedon)} · ${lname(a, "completedbyid")}` : "—" },
            { key: "x", label: "", render: (a) => choiceLabel("assignmentstatus", a.amp_assignmentstatus) === "Open"
              ? <Button size="small" disabled={busy} onClick={() => run(async () => { await completeAssignment(s, a); await refresh(); }, "Assignment completed")}>Complete</Button> : null },
          ]}
        />
      </Section>
      <Section title="Program tasks" actions={<Button size="small" onClick={() => setAdd(true)}>Add task</Button>}>
        <DataTable<Rec>
          rows={b.tasks}
          rowKey={(t) => t.amp_taskid}
          empty="No tasks linked to this program."
          columns={[
            { key: "n", label: "Task", render: (t) => t.amp_name },
            { key: "o", label: "Owner", render: (t) => ownerName(t) },
            { key: "pr", label: "Priority", render: (t) => <StatusBadge value={choiceLabel("priority", t.amp_priority)} /> },
            { key: "d", label: "Due", render: (t) => fmtDate(t.amp_duedate) },
            { key: "s", label: "Status", render: (t) => <StatusBadge value={isOverdue(t) ? "Overdue" : choiceLabel("taskstatus", t.amp_taskstatus)} /> },
            { key: "p", label: "Progress", render: (t) => `${t.amp_progress ?? 0}%` },
          ]}
        />
      </Section>
      <EntityDialog open={add} onClose={() => setAdd(false)} title="Add task" table="task"
        only={["name", "project", "category", "priority", "taskstatus", "deliverabletype", "startdate", "duedate", "estimatedhours", "link", "notes"]}
        fixed={{ ...bind("programid", "program", b.program.amp_programid), amp_tasktype: C("tasktype", "Personal"), amp_progress: 0 }}
        extraValidate={(x) => (x.startdate && x.duedate && x.duedate < x.startdate ? "Due date cannot be before start date" : undefined)}
        onSaved={() => refresh()} />
    </div>
  );
}

function DocumentsTab({ b }: { b: Bundle }) {
  const refresh = useRefreshAll();
  const [add, setAdd] = useState(false);
  return (
    <Section title="Documents" actions={<Button size="small" onClick={() => setAdd(true)}>Add document</Button>}>
      <DataTable<Rec>
        rows={b.documents}
        rowKey={(d) => d.amp_documentid}
        empty="No document records yet."
        columns={[
          { key: "n", label: "Document", render: (d) => <a href={d.amp_url} target="_blank" rel="noreferrer">{d.amp_name}</a> },
          { key: "t", label: "Type", render: (d) => choiceLabel("documenttype", d.amp_documenttype) },
          { key: "s", label: "Stage", render: (d) => lname(d, "stagedefinitionid") },
          { key: "a", label: "Activity", render: (d) => lname(d, "activityid") || "Program / stage level" },
          { key: "c", label: "Added", render: (d) => fmtDate(d.createdon), sortValue: (d) => d.createdon },
        ]}
      />
      <EntityDialog open={add} onClose={() => setAdd(false)} title="Add document record" table="document"
        only={["stagedefinitionid", "activityid", "documenttype", "name", "url", "notes"]}
        lookupFilters={{ activityid: (r) => lid(r, "programid") === b.program.amp_programid }}
        fixed={bind("programid", "program", b.program.amp_programid)}
        onSaved={() => refresh()} />
    </Section>
  );
}

function ActivityTab({ b }: { b: Bundle }) {
  const events = useMemo(() => {
    const e: { at: string; text: string; who?: string }[] = [];
    const p = b.program;
    e.push({ at: p.createdon, text: "Program request created", who: lname(p, "programownerid") });
    if (p.amp_greenlighton) e.push({ at: p.amp_greenlighton, text: `Greenlight ${choiceLabel("decision", p.amp_greenlightdecision)}`, who: lname(p, "greenlightbyid") });
    b.stages.forEach((s) => {
      if (s.amp_activatedon) e.push({ at: s.amp_activatedon, text: `Stage ${s.seq} activated` });
      if (s.amp_completedon) e.push({ at: s.amp_completedon, text: `Stage ${s.seq} ${choiceLabel("stagestatus", s.amp_stagestatus)}`, who: lname(s, "completedbyid") });
    });
    b.assignments.forEach((a) => {
      e.push({ at: a.createdon, text: `Assignment opened: ${a.amp_name}` });
      if (a.amp_completedon) e.push({ at: a.amp_completedon, text: `Completed: ${a.amp_name}`, who: lname(a, "completedbyid") });
    });
    b.documents.forEach((d) => e.push({ at: d.createdon, text: `Document added: ${d.amp_name}`, who: ownerName(d) }));
    b.incidents.forEach((i) => e.push({ at: i.createdon, text: `Incident reported: ${i.amp_name}` }));
    if (b.rec.launchplan?.amp_decidedon) e.push({ at: b.rec.launchplan.amp_decidedon, text: `Launch decision: ${choiceLabel("godecision", b.rec.launchplan.amp_managerdecision)}`, who: lname(b.rec.launchplan, "decidedbyid") });
    return e.filter((x) => x.at).sort((a, z) => (a.at < z.at ? 1 : -1));
  }, [b]);
  return (
    <Section title="Program history">
      {events.map((x, i) => (
        <div key={i} style={{ display: "flex", gap: 12, padding: "6px 0", borderBottom: `1px solid ${tokens.colorNeutralStroke3}` }}>
          <Text size={200} style={{ width: 140, flexShrink: 0, color: tokens.colorNeutralForeground3 }}>{fmtDateTime(x.at)}</Text>
          <Text>{x.text}{x.who ? <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}> — {x.who}</Text> : null}</Text>
        </div>
      ))}
    </Section>
  );
}

/** R10: create the next run of this course with new dates, copying its data. */
function RunSimilarDialog({ open, onClose, b, ref }: { open: boolean; onClose: () => void; b: Bundle; ref: Ref }) {
  const s = useSession();
  const nav = useNavigate();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const bad = !start || !end || end < start;
  return (
    <Dialog open={open} onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Run similar</DialogTitle>
          <DialogContent style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Text>Creates a new run of "{b.program.amp_name}" with Activity Type Old. The request, curriculum (unlocked), instructor setup, launch plan, instructor candidates and cost budget are copied; every stage starts again for review.</Text>
            <Field label="Start date" required><Input type="date" value={start} onChange={(_, d) => setStart(d.value)} /></Field>
            <Field label="End date" required validationMessage={start && end && end < start ? "End date cannot be before start date" : undefined}>
              <Input type="date" value={end} onChange={(_, d) => setEnd(d.value)} />
            </Field>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={busy || bad} onClick={() => run(async () => {
              const id = await runSimilar(s, ref, b, { start, end });
              await refresh();
              onClose();
              nav(`/programs/${id}`);
            }, "New run created")}>Create run</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function ProgramWorkspacePage() {
  const st = useStyles();
  const { id } = useParams();
  const nav = useNavigate();
  const { ref } = useRefData();
  const { data: b, isLoading, error } = useBundle(id, ref);
  const [tab, setTab] = useState("overview");
  const [sel, setSel] = useState<number>(1);
  const [similar, setSimilar] = useState(false);
  const s = useSession();
  useEffect(() => { if (b) setSel(Math.min(activeSeq(b), 8)); }, [b?.program.amp_programid]);

  if (isLoading || !ref) return <Loading />;
  if (error) return <div className={st.page}><ErrorNote error={error} /></div>;
  if (!b?.program) return <div className={st.page}><Text>Program not found.</Text></div>;
  if (entityOf(b.program) === "Conference") return <Navigate to={`/conferences/${b.program.amp_programid}`} replace />;
  if (!canSeeProgram(s, b.program)) return <div className={st.page}><MessageBar intent="warning"><MessageBarBody>This program belongs to a country you do not have access to.</MessageBarBody></MessageBar></div>;
  const p = b.program;
  const readiness = Math.round(b.stages.reduce((s, x) => s + stageProgress(b, x.seq), 0) / Math.max(1, b.stages.length));

  return (
    <div className={st.page}>
      <div><Button appearance="transparent" icon={<ArrowLeft24Regular />} onClick={() => nav("/programs")}>Programs</Button></div>
      <PageHeader
        title={`${p.amp_programcode ?? ""} · ${p.amp_name}`}
        subtitle={[lname(p, "programtypeid"), choiceLabel("route", p.amp_route), choiceLabel("country", p.amp_country), lname(p, "regionid"),
          p.amp_runnumber ? `Run ${p.amp_runnumber}` : "", `${fmtDate(p.amp_startdate)} – ${fmtDate(p.amp_enddate)}`].filter(Boolean).join(" · ")}
        actions={<>
          {p.amp_marketresearchlink && <LinkOut url={p.amp_marketresearchlink} text="Market research" />}
          <Button onClick={() => setSimilar(true)}>Run similar</Button>
          <StatusBadge value={choiceLabel("programstatus", p.amp_programstatus)} /><Text weight="semibold">Readiness {readiness}%</Text>
        </>}
      />
      <RunSimilarDialog open={similar} onClose={() => setSimilar(false)} b={b} ref={ref} />
      <LifecycleBar b={b} stages={ref.stages} selected={sel} onSelect={(n) => { setSel(n); setTab("requirements"); }} />
      <TabList selectedValue={tab} onTabSelect={(_, d) => setTab(d.value as string)}>
        <Tab value="overview">Overview</Tab>
        <Tab value="tasks">Tasks</Tab>
        <Tab value="requirements">Requirements</Tab>
        <Tab value="documents">Documents</Tab>
        <Tab value="activity">History</Tab>
      </TabList>
      {tab === "overview" && <Overview b={b} />}
      {tab === "tasks" && <TasksTab b={b} />}
      {tab === "requirements" && sel === MONITOR_SEQ && <MarketingStudioMonitor program={p} />}
      {tab === "requirements" && sel !== MONITOR_SEQ && <>
        <StagePanel b={b} ref={ref} seq={sel} />
        <StageActivities program={p} stage={b.stages.find((x) => x.seq === sel)} visits={b.visits} also={sel === 4 ? (v) => !!lid(v, "activityid") : sel === 3 ? (v) => !!lid(v, "programinstructorid") : undefined} />
      </>}
      {tab === "documents" && <DocumentsTab b={b} />}
      {tab === "activity" && <ActivityTab b={b} />}
    </div>
  );
}
