import { Button, Text, tokens } from "@fluentui/react-components";
import { useNavigate } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { Empty, Loading, Meter, PageHeader, Section, Stat, StatusBadge, fmtDate, fmtDateTime, useStyles } from "../components/ui";
import { useTable } from "../lib/dv";
import { programLabel } from "../lib/hooks";
import { choiceLabel, lname, type Rec } from "../lib/model";
import { decideGreenlight, decideLaunch, isOverdue, loadBundle, today } from "../lib/workflow";
import { useRefData, useRefreshAll } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useAction } from "../components/ui";
import { PromptDialog } from "./StagePanels";
import { useState } from "react";
import { usePrograms } from "../lib/hooks";
import { ofEntity } from "../lib/entity";

const FV = "@OData.Community.Display.V1.FormattedValue";
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);

export function DashboardPage() {
  const s = useStyles();
  const nav = useNavigate();
  const programs = usePrograms("Academy", { filter: "statecode eq 0" });
  const tasks = useTable("task");
  const assignments = useTable("assignment");
  const finance = useTable("finance");
  const profiles = useTable("employeeprofile", { filter: "statecode eq 0" });

  if (programs.isLoading || tasks.isLoading || assignments.isLoading) return <Loading />;
  const P = programs.data ?? [], T = ofEntity(tasks.data, "Academy"), A = ofEntity(assignments.data, "Academy"), F = finance.data ?? [], E = profiles.data ?? [];
  const td = today();
  const status = (p: Rec) => choiceLabel("programstatus", p.amp_programstatus);
  const openA = A.filter((a) => choiceLabel("assignmentstatus", a.amp_assignmentstatus) === "Open");
  const overdueA = openA.filter((a) => a.amp_duedate && a.amp_duedate < td);
  const active = P.filter((p) => !["Completed"].includes(status(p)));
  const atRisk = active.filter((p) =>
    status(p) === "On Hold" || (p.amp_enddate && p.amp_enddate < td) || overdueA.some((a) => a._amp_programid_value === p.amp_programid));
  const overdueT = T.filter(isOverdue);
  const blocked = T.filter((t) => t.amp_blocked && choiceLabel("taskstatus", t.amp_taskstatus) !== "Completed");
  // Decisions waiting on management: Greenlight, launch Go / No-Go and final closure.
  const approvals = openA.filter((a) => ["s1:greenlight", "s4:go", "s8:closure"].includes(String(a.amp_sourcetable)));

  // KPIs
  const programCompletion = P.length ? P.reduce((n, p) => n + (Number(p.amp_overallprogress) || 0), 0) / P.length : 0;
  const closedT = T.filter((t) => choiceLabel("taskstatus", t.amp_taskstatus) !== "Cancelled");
  const taskPerf = pct(closedT.filter((t) => !isOverdue(t)).length, closedT.length);
  const busyOwners = new Set([
    ...T.filter((t) => !["Completed", "Cancelled"].includes(choiceLabel("taskstatus", t.amp_taskstatus))).map((t) => t._ownerid_value),
  ]);
  const utilization = pct(E.filter((e) => busyOwners.has(e._amp_userid_value)).length, E.length);
  const ym = td.slice(0, 7);
  const thisMonth = P.filter((p) => (p.amp_startdate ?? "").startsWith(ym) || (p.amp_enddate ?? "").startsWith(ym));
  const delivered = thisMonth.filter((p) => ["Delivered", "Completed"].includes(status(p)));
  const budget = P.reduce((n, p) => n + (Number(p.amp_preliminarybudget) || 0), 0);
  const cost = F.reduce((n, f) => n + (Number(f.amp_actualcost) || 0), 0);
  const revenue = F.reduce((n, f) => n + (Number(f.amp_actualrevenue) || 0), 0);
  const margin = revenue - cost;
  const health = revenue > 0 ? Math.max(0, Math.min(100, 50 + (margin / revenue) * 100)) : 0;

  const byStage = new Map<string, number>();
  for (const p of active) { const k = lname(p, "currentstageid") || "—"; byStage.set(k, (byStage.get(k) ?? 0) + 1); }
  const maxStage = Math.max(1, ...byStage.values());

  const attention = [
    ...P.filter((p) => status(p) === "On Hold").map((p) => ({ key: "p" + p.amp_programid, text: `${programLabel(p)} is On Hold`, to: `/programs/${p.amp_programid}` })),
    ...overdueA.map((a) => ({ key: "a" + a.amp_assignmentid, text: `Overdue: ${a.amp_name} (${lname(a, "programid")}, due ${fmtDate(a.amp_duedate)})`, to: `/programs/${a._amp_programid_value}` })),
    ...overdueT.map((t) => ({ key: "t" + t.amp_taskid, text: `Overdue task: ${t.amp_name} (${t[`_ownerid_value${FV}`] ?? ""})`, to: "/tasks" })),
  ];
  const recent = [
    ...P.map((p) => ({ id: "p" + p.amp_programid, when: p.modifiedon, what: `Program ${programLabel(p)}`, by: p[`_modifiedby_value${FV}`], to: `/programs/${p.amp_programid}` })),
    ...A.map((a) => ({ id: "a" + a.amp_assignmentid, when: a.modifiedon, what: `Assignment: ${a.amp_name}`, by: a[`_modifiedby_value${FV}`], to: `/programs/${a._amp_programid_value}` })),
  ].sort((x, y) => (y.when ?? "").localeCompare(x.when ?? "")).slice(0, 10);

  return (
    <div className={s.page}>
      <PageHeader title="Manager Dashboard" subtitle="Executive view of Academy programs, work and finance" actions={<>
        <Button onClick={() => nav("/programs?new=1")}>New program</Button>
        <Button onClick={() => nav("/tasks?new=1")}>New task</Button>
        <Button onClick={() => nav("/reports")}>Reports</Button>
        <Button onClick={() => nav("/admin")}>Master data</Button>
      </>} />
      <div className={s.grid}>
        <Stat label="Active Programs" value={active.length} />
        <Stat label="At-Risk Programs" value={atRisk.length} tone={atRisk.length ? "danger" : undefined} />
        <Stat label="Overdue Tasks" value={overdueT.length + overdueA.length} tone={overdueT.length + overdueA.length ? "warning" : undefined} hint={`${overdueT.length} tasks · ${overdueA.length} assignments`} />
        <Stat label="Blocked Tasks" value={blocked.length} tone={blocked.length ? "danger" : undefined} />
        <Stat label="Team Members" value={E.length} />
        <Stat label="Open Approvals" value={approvals.length} tone={approvals.length ? "warning" : undefined} />
      </div>
      <div className={s.grid2}>
        <Section title="Executive KPIs">
          <Meter label="Program Completion" value={programCompletion} />
          <Meter label="Task Performance (on time)" value={taskPerf} />
          <Meter label="Team Utilization" value={utilization} />
          <Meter label={`Delivery This Month (${delivered.length}/${thisMonth.length})`} value={pct(delivered.length, thisMonth.length)} />
          <Meter label="Budget Utilization" value={pct(cost, budget)} />
          <Meter label={`Financial Health (margin ${new Intl.NumberFormat().format(margin)})`} value={health} />
        </Section>
        <Section title="Performance Summary — programs by stage">
          {byStage.size === 0 ? <Empty text="No active programs." /> : [...byStage.entries()].map(([k, n]) => (
            <div key={k} style={{ display: "grid", gridTemplateColumns: "180px 1fr 30px", alignItems: "center", gap: 8 }}>
              <Text size={200}>{k}</Text>
              <div style={{ height: 12, borderRadius: 6, background: tokens.colorNeutralBackground3 }}>
                <div style={{ width: `${(n / maxStage) * 100}%`, height: "100%", borderRadius: 6, background: tokens.colorBrandBackground }} />
              </div>
              <Text size={200} weight="semibold">{n}</Text>
            </div>
          ))}
        </Section>
      </div>
      <div className={s.grid2}>
        <Section title={`Attention Required (${attention.length})`}>
          {attention.length === 0 ? <Empty text="Nothing needs your attention." /> : attention.slice(0, 12).map((a) => (
            <Text key={a.key} size={300} style={{ cursor: "pointer", color: tokens.colorPaletteRedForeground1 }} onClick={() => nav(a.to)}>• {a.text}</Text>
          ))}
        </Section>
        <Section title="Recent Activity">
          <DataTable rows={recent} rowKey={(r) => r.id} onRowClick={(r) => nav(r.to)} columns={[
            { key: "what", label: "Record" },
            { key: "by", label: "By" },
            { key: "when", label: "When", render: (r) => fmtDateTime(r.when) },
          ]} />
        </Section>
      </div>
      <ApprovalsPanel approvals={approvals} programs={P} />
      <Section title="Programs">
        <DataTable rows={active} rowKey={(p) => p.amp_programid} onRowClick={(p) => nav(`/programs/${p.amp_programid}`)} columns={[
          { key: "name", label: "Program", render: (p) => programLabel(p) },
          { key: "stage", label: "Stage", render: (p) => lname(p, "currentstageid") },
          { key: "status", label: "Status", render: (p) => <StatusBadge value={status(p)} /> },
          { key: "progress", label: "Progress", render: (p) => `${Math.round(Number(p.amp_overallprogress) || 0)}%`, sortValue: (p) => Number(p.amp_overallprogress) || 0 },
          { key: "end", label: "End", render: (p) => fmtDate(p.amp_enddate), sortValue: (p) => p.amp_enddate ?? "" },
        ]} />
      </Section>
    </div>
  );
}

// Decisions waiting on the Academy Manager, with the decision buttons on the dashboard (as in the prototype).
function ApprovalsPanel({ approvals, programs }: { approvals: Rec[]; programs: Rec[] }) {
  const nav = useNavigate();
  const ses = useSession();
  const { ref } = useRefData();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [ask, setAsk] = useState<{ a: Rec; kind: "Returned" | "No-Go" } | null>(null);
  const prog = (a: Rec) => programs.find((p) => p.amp_programid === a._amp_programid_value);
  const decide = (a: Rec, d: "Approved" | "Returned" | "Go" | "No-Go", reason = "") => ref && run(async () => {
    const b = await loadBundle(a._amp_programid_value, ref);
    if (d === "Approved" || d === "Returned") await decideGreenlight(ses, ref, b, d, reason);
    else await decideLaunch(ses, ref, b, d, reason);
    await refresh();
  }, d === "Approved" ? "Greenlight approved" : d === "Go" ? "Go recorded — Commercial is open" : "Decision recorded");
  return (
    <Section title={`Open Approvals (${approvals.length})`}>
      {approvals.length === 0 ? <Empty text="No decisions waiting." /> : approvals.map((a) => {
        const k = String(a.amp_sourcetable);
        return (
          <div key={a.amp_assignmentid} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", borderBottom: `1px solid ${tokens.colorNeutralStroke2}`, padding: "6px 0" }}>
            <Text>{programLabel(prog(a))} · {a.amp_name}</Text>
            <div style={{ display: "flex", gap: 6 }}>
              <Button size="small" onClick={() => nav(`/programs/${a._amp_programid_value}`)}>Open</Button>
              {k === "s1:greenlight" && <><Button size="small" appearance="primary" disabled={busy} onClick={() => decide(a, "Approved")}>Approve</Button><Button size="small" disabled={busy} onClick={() => setAsk({ a, kind: "Returned" })}>Return</Button></>}
              {k === "s4:go" && <><Button size="small" appearance="primary" disabled={busy} onClick={() => decide(a, "Go")}>Go</Button><Button size="small" disabled={busy} onClick={() => setAsk({ a, kind: "No-Go" })}>No Go</Button></>}
            </div>
          </div>
        );
      })}
      <PromptDialog open={!!ask} title={ask?.kind === "No-Go" ? "Record No-Go" : "Return the request"} label="Reason" confirm={ask?.kind === "No-Go" ? "Record No-Go" : "Return"} required
        onClose={() => setAsk(null)} onSubmit={(t) => { if (ask) decide(ask.a, ask.kind, t); setAsk(null); }} />
    </Section>
  );
}
