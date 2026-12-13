import { Button, Dropdown, Field, Input, MessageBar, MessageBarBody, Option, Tab, TabList } from "@fluentui/react-components";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { Loading, Meter, PageHeader, Section, Stat, StatusBadge, downloadCsv, fmtDate, fmtMoney, useStyles } from "../components/ui";
import { useTable } from "../lib/dv";
import { programLabel } from "../lib/hooks";
import { choiceLabel, choiceOptions, lname, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import { isOverdue, today } from "../lib/workflow";
import { usePrograms } from "../lib/hooks";
import { ofEntity } from "../lib/entity";

const FV = "@OData.Community.Display.V1.FormattedValue";
type Kind = "weekly" | "monthly" | "quarterly" | "program" | "summary";
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function period(kind: Kind, anchor: string): [string, string, string] {
  const d = new Date(anchor + "T00:00:00");
  if (kind === "weekly") {
    const s = new Date(d); s.setDate(d.getDate() - d.getDay());
    const e = new Date(s); e.setDate(s.getDate() + 6);
    return [iso(s), iso(e), `Week ${fmtDate(iso(s))} – ${fmtDate(iso(e))}`];
  }
  if (kind === "monthly") {
    const s = new Date(d.getFullYear(), d.getMonth(), 1), e = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return [iso(s), iso(e), s.toLocaleDateString(undefined, { month: "long", year: "numeric" })];
  }
  const q = Math.floor(d.getMonth() / 3);
  const s = new Date(d.getFullYear(), q * 3, 1), e = new Date(d.getFullYear(), q * 3 + 3, 0);
  return [iso(s), iso(e), `Q${q + 1} ${d.getFullYear()}`];
}

function Pick({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <Field label={label} style={{ minWidth: 150 }}>
      <Dropdown value={value || "All"} selectedOptions={[value]} onOptionSelect={(_, d) => onChange(d.optionValue ?? "")}>
        <Option value="" text="All">All</Option>
        {options.map((o) => <Option key={o} value={o}>{o}</Option>)}
      </Dropdown>
    </Field>
  );
}

export function ReportsPage() {
  const st = useStyles();
  const s = useSession();
  const nav = useNavigate();
  const [kind, setKind] = useState<Kind>("weekly");
  const [anchor, setAnchor] = useState(today());
  const [f, setF] = useState({ project: "", status: "", priority: "" });
  const tasks = useTable("task", s.isManager ? {} : { filter: `_ownerid_value eq ${s.userId}` });
  const programs = usePrograms("Academy", { filter: "statecode eq 0" });
  const assignments = useTable("assignment");
  const finance = useTable("finance");
  if (tasks.isLoading || programs.isLoading || assignments.isLoading) return <Loading />;

  const T = ofEntity(tasks.data, "Academy").filter((t) =>
    (!f.project || choiceLabel("taskproject", t.amp_project) === f.project) &&
    (!f.status || choiceLabel("taskstatus", t.amp_taskstatus) === f.status) &&
    (!f.priority || choiceLabel("priority", t.amp_priority) === f.priority));
  const P = programs.data ?? [], A = ofEntity(assignments.data, "Academy"), F = finance.data ?? [];
  const [from, to, label] = period(kind, anchor);
  const inP = (d?: string) => !!d && d.slice(0, 10) >= from && d.slice(0, 10) <= to;

  const created = T.filter((t) => inP(t.createdon));
  const completed = T.filter((t) => inP(t.amp_completedon));
  const dueIn = T.filter((t) => inP(t.amp_duedate));
  const overdue = T.filter(isOverdue);
  const aIn = A.filter((a) => inP(a.createdon) || inP(a.amp_completedon) || inP(a.amp_duedate));
  const status = (a: Rec) => choiceLabel("assignmentstatus", a.amp_assignmentstatus);

  const taskRows = [...new Map([...created, ...completed, ...dueIn].map((t) => [t.amp_taskid, t])).values()];
  const exportExcel = () => {
    if (kind === "program" || kind === "summary") {
      downloadCsv(`academy-${kind}-report-${today()}.csv`, [
        ["Program", "Stage", "Status", "Progress %", "Start", "End", "Budget", "Actual Revenue", "Actual Cost", "Open Assignments"],
        ...P.map((p) => {
          const fin = F.find((x) => x._amp_programid_value === p.amp_programid);
          return [programLabel(p), lname(p, "currentstageid"), choiceLabel("programstatus", p.amp_programstatus), p.amp_overallprogress ?? 0, p.amp_startdate, p.amp_enddate,
            p.amp_preliminarybudget, fin?.amp_actualrevenue, fin?.amp_actualcost, A.filter((a) => a._amp_programid_value === p.amp_programid && status(a) === "Open").length];
        }),
      ]);
    } else {
      downloadCsv(`academy-${kind}-report-${from}.csv`, [
        ["Type", "Item", "Owner / Position", "Project / Program", "Status", "Priority", "Created", "Due", "Completed", "Overdue"],
        ...taskRows.map((t) => ["Task", t.amp_name, t[`_ownerid_value${FV}`], lname(t, "programid") || choiceLabel("taskproject", t.amp_project), choiceLabel("taskstatus", t.amp_taskstatus), choiceLabel("priority", t.amp_priority), t.createdon?.slice(0, 10), t.amp_duedate, t.amp_completedon?.slice(0, 10), isOverdue(t) ? "Yes" : "No"]),
        ...aIn.map((a) => ["Assignment", a.amp_name, a[`_amp_ownerpositionid_value${FV}`], lname(a, "programid"), status(a), "", a.createdon?.slice(0, 10), a.amp_duedate, a.amp_completedon?.slice(0, 10), status(a) === "Open" && a.amp_duedate < today() ? "Yes" : "No"]),
      ]);
    }
  };

  const programCols = [
    { key: "name", label: "Program", render: (p: Rec) => programLabel(p) },
    { key: "stage", label: "Stage", render: (p: Rec) => lname(p, "currentstageid") },
    { key: "status", label: "Status", render: (p: Rec) => <StatusBadge value={choiceLabel("programstatus", p.amp_programstatus)} /> },
    { key: "progress", label: "Progress", render: (p: Rec) => `${Math.round(Number(p.amp_overallprogress) || 0)}%`, sortValue: (p: Rec) => Number(p.amp_overallprogress) || 0 },
    { key: "dates", label: "Dates", render: (p: Rec) => `${fmtDate(p.amp_startdate)} – ${fmtDate(p.amp_enddate)}` },
    { key: "open", label: "Open assignments", render: (p: Rec) => A.filter((a) => a._amp_programid_value === p.amp_programid && status(a) === "Open").length },
  ];

  return (
    <div className={st.page}>
      <PageHeader title="Reports" subtitle={kind === "program" || kind === "summary" ? "All programs" : label} actions={<>
        <Button className="no-print" onClick={() => window.print()}>Export PDF</Button>
        <Button className="no-print" appearance="primary" onClick={exportExcel}>Export Excel</Button>
      </>} />
      <TabList className="no-print" selectedValue={kind} onTabSelect={(_, d) => setKind(d.value as Kind)}>
        <Tab value="weekly">Weekly</Tab><Tab value="monthly">Monthly</Tab><Tab value="quarterly">Quarterly</Tab>
        <Tab value="program">Program Report</Tab><Tab value="summary">Management Summary</Tab>
      </TabList>
      <div className={`${st.row} no-print`} style={{ alignItems: "flex-end" }}>
        <Field label="Period"><Input type="date" value={anchor} onChange={(_, d) => d.value && setAnchor(d.value)} /></Field>
        <Pick label="Project" value={f.project} options={choiceOptions("taskproject").map((o) => o.label)} onChange={(v) => setF({ ...f, project: v })} />
        <Pick label="Status" value={f.status} options={choiceOptions("taskstatus").map((o) => o.label)} onChange={(v) => setF({ ...f, status: v })} />
        <Pick label="Priority" value={f.priority} options={choiceOptions("priority").map((o) => o.label)} onChange={(v) => setF({ ...f, priority: v })} />
      </div>

      {(kind === "weekly" || kind === "monthly" || kind === "quarterly") && (
        <>
          <div className={st.grid}>
            <Stat label="Tasks created" value={created.length} />
            <Stat label="Tasks completed" value={completed.length} tone="success" />
            <Stat label="Tasks due" value={dueIn.length} />
            <Stat label="Overdue now" value={overdue.length} tone={overdue.length ? "warning" : undefined} />
            <Stat label="Assignments in period" value={aIn.length} hint={`${aIn.filter((a) => status(a) === "Completed").length} completed`} />
          </div>
          <Section title="Tasks in period">
            <DataTable rows={taskRows} rowKey={(t) => t.amp_taskid} columns={[
              { key: "name", label: "Task", render: (t) => t.amp_name },
              { key: "owner", label: "Owner", render: (t) => t[`_ownerid_value${FV}`] },
              { key: "project", label: "Project", render: (t) => lname(t, "programid") || choiceLabel("taskproject", t.amp_project) },
              { key: "status", label: "Status", render: (t) => <StatusBadge value={choiceLabel("taskstatus", t.amp_taskstatus)} /> },
              { key: "priority", label: "Priority", render: (t) => choiceLabel("priority", t.amp_priority) },
              { key: "due", label: "Due", render: (t) => fmtDate(t.amp_duedate), sortValue: (t) => t.amp_duedate ?? "" },
              { key: "done", label: "Completed", render: (t) => fmtDate(t.amp_completedon) },
            ]} empty="No tasks in this period." />
          </Section>
          <Section title="Assignments in period">
            <DataTable rows={aIn} rowKey={(a) => a.amp_assignmentid} onRowClick={(a) => nav(`/programs/${a._amp_programid_value}`)} columns={[
              { key: "name", label: "Assignment", render: (a) => a.amp_name },
              { key: "program", label: "Program", render: (a) => lname(a, "programid") },
              { key: "pos", label: "Position", render: (a) => a[`_amp_ownerpositionid_value${FV}`] },
              { key: "status", label: "Status", render: (a) => <StatusBadge value={status(a)} /> },
              { key: "due", label: "Due", render: (a) => fmtDate(a.amp_duedate), sortValue: (a) => a.amp_duedate ?? "" },
            ]} empty="No assignments in this period." />
          </Section>
        </>
      )}

      {kind === "program" && (
        <Section title="Program Report">
          <DataTable rows={P} rowKey={(p) => p.amp_programid} onRowClick={(p) => nav(`/programs/${p.amp_programid}`)} columns={programCols} />
        </Section>
      )}

      {kind === "summary" && !s.isManager && (
        <MessageBar intent="warning"><MessageBarBody>Management Summary — Restricted. Only the Academy Manager can view this report.</MessageBarBody></MessageBar>
      )}
      {kind === "summary" && s.isManager && (() => {
        const rev = F.reduce((n, x) => n + (Number(x.amp_actualrevenue) || 0), 0);
        const cost = F.reduce((n, x) => n + (Number(x.amp_actualcost) || 0), 0);
        const budget = P.reduce((n, x) => n + (Number(x.amp_preliminarybudget) || 0), 0);
        const allT = ofEntity(tasks.data, "Academy");
        const done = allT.filter((t) => choiceLabel("taskstatus", t.amp_taskstatus) === "Completed").length;
        const byStatus = choiceOptions("programstatus").map((o) => [o.label, P.filter((p) => p.amp_programstatus === o.value).length] as const);
        return (
          <>
            <div className={st.grid}>
              <Stat label="Programs" value={P.length} />
              {byStatus.map(([l, n]) => <Stat key={l} label={l} value={n} />)}
            </div>
            <div className={st.grid2}>
              <Section title="Finance">
                <Stat label="Actual revenue" value={fmtMoney(rev)} />
                <Stat label="Actual cost" value={fmtMoney(cost)} />
                <Stat label="Margin" value={fmtMoney(rev - cost)} tone={rev - cost < 0 ? "danger" : "success"} />
                <Meter label="Budget utilization" value={budget ? (cost / budget) * 100 : 0} />
              </Section>
              <Section title="Work">
                <Meter label="Task completion" value={allT.length ? (done / allT.length) * 100 : 0} />
                <Stat label="Open assignments" value={A.filter((a) => status(a) === "Open").length} />
                <Stat label="Overdue tasks" value={allT.filter(isOverdue).length} tone="warning" />
              </Section>
            </div>
            <Section title="Programs"><DataTable rows={P} rowKey={(p) => p.amp_programid} columns={programCols} /></Section>
          </>
        );
      })()}
    </div>
  );
}
