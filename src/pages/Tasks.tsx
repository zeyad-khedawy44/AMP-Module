import {
  Button, Dialog, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, Tab, TabList, Text, Tooltip, tokens,
} from "@fluentui/react-components";
import { Checkmark16Regular, Delete16Regular, Edit16Regular, Open16Regular, Search20Regular } from "@fluentui/react-icons";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { EntityForm, FieldInput } from "../components/EntityForm";
import { Confirm, Empty, Loading, PageHeader, Section, Stat, StatusBadge, fmtDate, useAction, useStyles } from "../components/ui";
import { remove, update, useTable } from "../lib/dv";
import { useRefreshAll } from "../lib/hooks";
import { C, choiceLabel, choiceOptions, lname, type Field as MField, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import { completeAssignment, isOverdue, nowIso, today } from "../lib/workflow";
import { ofEntity, useEntity } from "../lib/entity";
import { inEntity } from "../lib/model";

const FV = "@OData.Community.Display.V1.FormattedValue";
const ownerOf = (r: Rec) => r[`_ownerid_value${FV}`] ?? "";
const progOf = (a: Rec) => lname(a, "programid") || "—";
const tStatus = (t: Rec) => choiceLabel("taskstatus", t.amp_taskstatus);
const isOpenTask = (t: Rec) => !["Completed", "Cancelled"].includes(tStatus(t));
const aOverdue = (a: Rec) => !!a.amp_duedate && a.amp_duedate < today();

function weekBounds() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  const start = new Date(d); start.setDate(d.getDate() - d.getDay());
  const end = new Date(start); end.setDate(start.getDate() + 6);
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  return [iso(start), iso(end)];
}

function dueMatch(due: string | undefined, filter: string, overdue: boolean) {
  if (!filter) return true;
  if (filter === "Overdue") return overdue;
  if (!due) return false;
  if (filter === "Today") return due.slice(0, 10) === today();
  const [a, b] = weekBounds();
  return due >= a && due <= b;
}

const ASSIGN_FIELD: MField = { name: "ownerid", short: "assignto", label: "Assign to", type: "lookup", opts: {}, target: "systemuser" };
const TASK_FIELDS = ["name", "programid", "project", "category", "priority", "taskstatus", "deliverabletype", "progress", "startdate", "duedate", "estimatedhours", "actualhours", "recurrence", "blocked", "link", "notes"];

function TaskDialog({ open, task, onClose }: { open: boolean; task?: Rec; onClose: () => void }) {
  const { entity } = useEntity();
  const refresh = useRefreshAll();
  const [assignee, setAssignee] = useState<{ id: string; name: string } | null>(null);
  const [err, setErr] = useState<string>();
  return (
    <Dialog open={open} onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 860, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>{task ? "Edit task" : "Add New Task"}</DialogTitle>
          <DialogContent>
            {open && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <Field label="Assign to" hint={task ? `Currently: ${ownerOf(task)}` : "Leave empty to keep the task yourself"}>
                  <FieldInput f={ASSIGN_FIELD} value={assignee} onChange={setAssignee} />
                </Field>
                {err && <Text style={{ color: tokens.colorPaletteRedForeground1 }}>{err}</Text>}
                <EntityForm
                  table="task"
                  record={task}
                  only={TASK_FIELDS}
                  required={["startdate", "duedate"]}
                  labels={{ programid: "Program (optional)" }}
                  lookupFilters={{ programid: (r) => inEntity(r, entity) }}
                  extraValidate={(v) => {
                    if (!v.startdate || !v.duedate) return "Start and due dates are required";
                    if (v.duedate < v.startdate) return "Due date cannot be before start date";
                    return undefined;
                  }}
                  transform={(p, v) => {
                    const out: Rec = { ...p };
                    if (!task) { out.amp_tasktype = C("tasktype", "Personal"); out.amp_entity = C("entity", entity); }
                    if (assignee) out["ownerid@odata.bind"] = `/systemusers(${assignee.id})`;
                    if (choiceLabel("taskstatus", v.taskstatus) === "Completed" && (!task || tStatus(task) !== "Completed")) { out.amp_completedon = nowIso(); out.amp_progress = 100; }
                    return out;
                  }}
                  onCancel={onClose}
                  onSaved={async () => { setErr(undefined); await refresh(); onClose(); }}
                />
              </div>
            )}
          </DialogContent>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function FilterDrop({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <Dropdown className={`filter-facet${value ? " is-on" : ""}`} aria-label={label} placeholder={label} value={value ? `${label}: ${value}` : ""}
      selectedOptions={[value]} onOptionSelect={(_, d) => onChange(d.optionValue === value ? "" : d.optionValue ?? "")}>
      <Option value="" text={`All (${label.toLowerCase()})`}>{`All (${label.toLowerCase()})`}</Option>
      {options.map((o) => <Option key={o} value={o}>{o}</Option>)}
    </Dropdown>
  );
}

function Bars({ data }: { data: [string, number][] }) {
  const max = Math.max(1, ...data.map((d) => d[1]));
  if (!data.length) return <Empty text="No data." />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {data.map(([k, n]) => (
        <div key={k} style={{ display: "grid", gridTemplateColumns: "minmax(120px, 200px) 1fr 32px", gap: 8, alignItems: "center" }}>
          <Text size={200} truncate wrap={false}>{k}</Text>
          <div style={{ height: 12, borderRadius: 6, background: tokens.colorNeutralBackground3 }}>
            <div style={{ width: `${(n / max) * 100}%`, height: "100%", borderRadius: 6, background: tokens.colorBrandBackground }} />
          </div>
          <Text size={200} weight="semibold">{n}</Text>
        </div>
      ))}
    </div>
  );
}

export function TasksPage() {
  const st = useStyles();
  const s = useSession();
  const { entity } = useEntity();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [tab, setTab] = useState<"mywork" | "manager">("mywork");
  const [editing, setEditing] = useState<Rec | undefined>();
  const [dialog, setDialog] = useState(params.get("new") === "1");
  const [del, setDel] = useState<Rec | undefined>();
  const [f, setF] = useState({ member: "", project: "", status: "", priority: "", due: params.get("due") === "today" ? "Today" : "", q: "" });

  const tasks = useTable("task", {});
  const assignments = useTable("assignment", { filter: `amp_assignmentstatus eq ${C("assignmentstatus", "Open")}` });

  const allTasks = ofEntity(tasks.data, entity);
  const openAssign = ofEntity(assignments.data, entity);
  const myTasks = allTasks.filter((t) => t._ownerid_value === s.userId);

  const qx = f.q.trim().toLowerCase();
  const qPass = (r: Rec) => !qx || [r.amp_name, r.amp_description, r.amp_notes, ownerOf(r), progOf(r)].join(" ").toLowerCase().includes(qx);
  const filtering = !!(f.member || f.project || f.status || f.priority || f.due || qx);
  const taskPass = (t: Rec) => qPass(t) &&
    (!f.member || ownerOf(t) === f.member) && (!f.project || choiceLabel("taskproject", t.amp_project) === f.project) &&
    (!f.status || tStatus(t) === f.status) && (!f.priority || choiceLabel("priority", t.amp_priority) === f.priority) &&
    dueMatch(t.amp_duedate, f.due, isOverdue(t));
  const assignPass = (a: Rec) => qPass(a) && !f.member && (!f.status || f.status === "Not Started" || f.status === "In Progress") &&
    !f.project && !f.priority && dueMatch(a.amp_duedate, f.due, aOverdue(a));

  const scopeTasks = tab === "mywork" ? myTasks : allTasks;
  const scopeAssign = openAssign;
  const shownTasks = scopeTasks.filter(taskPass);
  const shownAssign = scopeAssign.filter(assignPass);

  const members = useMemo(() => [...new Set(allTasks.map(ownerOf).filter(Boolean))].sort(), [allTasks]);

  const closeDialog = () => {
    setDialog(false); setEditing(undefined);
    if (params.get("new")) { params.delete("new"); setParams(params, { replace: true }); }
  };

  const setProgress = (t: Rec, p: number) => run(async () => {
    await update("task", t.amp_taskid, {
      amp_progress: p,
      amp_taskstatus: C("taskstatus", p >= 100 ? "Completed" : p > 0 ? "In Progress" : tStatus(t) || "Not Started"),
      ...(p >= 100 ? { amp_completedon: nowIso() } : {}),
    });
    await refresh();
  }, "Progress updated");
  const complete = (t: Rec) => run(async () => {
    await update("task", t.amp_taskid, { amp_taskstatus: C("taskstatus", "Completed"), amp_progress: 100, amp_completedon: nowIso() });
    await refresh();
  }, "Task completed");

  if (tasks.isLoading || assignments.isLoading) return <Loading />;

  const taskCols = [
    { key: "name", label: "Task", render: (t: Rec) => <span>{t.amp_name}{t.amp_blocked ? <> <StatusBadge value="Blocked" /></> : null}</span>, sortValue: (t: Rec) => t.amp_name ?? "" },
    ...(tab === "manager" ? [{ key: "owner", label: "Owner", render: ownerOf, sortValue: ownerOf }] : []),
    { key: "project", label: "Project", render: (t: Rec) => lname(t, "programid") || choiceLabel("taskproject", t.amp_project) || "—" },
    { key: "priority", label: "Priority", render: (t: Rec) => <StatusBadge value={choiceLabel("priority", t.amp_priority)} /> },
    { key: "status", label: "Status", render: (t: Rec) => <span style={{ display: "flex", gap: 4 }}><StatusBadge value={tStatus(t) || "Not Started"} />{isOverdue(t) && <StatusBadge value="Overdue" />}</span> },
    { key: "due", label: "Due", render: (t: Rec) => fmtDate(t.amp_duedate), sortValue: (t: Rec) => t.amp_duedate ?? "" },
    {
      key: "progress", label: "Progress", sortValue: (t: Rec) => Number(t.amp_progress) || 0,
      render: (t: Rec) => (
        <Dropdown size="small" style={{ minWidth: 80 }} disabled={busy} value={`${t.amp_progress ?? 0}%`} selectedOptions={[String(t.amp_progress ?? 0)]}
          onOptionSelect={(_, d) => setProgress(t, Number(d.optionValue))}>
          {[0, 25, 50, 75, 100].map((n) => <Option key={n} value={String(n)}>{`${n}%`}</Option>)}
        </Dropdown>
      ),
    },
    {
      key: "actions", label: "", render: (t: Rec) => (
        <span style={{ display: "flex", gap: 2 }} onClick={(e) => e.stopPropagation()}>
          {isOpenTask(t) && <Tooltip content="Mark complete" relationship="label"><Button size="small" appearance="subtle" icon={<Checkmark16Regular />} disabled={busy} onClick={() => complete(t)} /></Tooltip>}
          <Tooltip content="Edit" relationship="label"><Button size="small" appearance="subtle" icon={<Edit16Regular />} onClick={() => { setEditing(t); setDialog(true); }} /></Tooltip>
          <Tooltip content="Delete" relationship="label"><Button size="small" appearance="subtle" icon={<Delete16Regular />} onClick={() => setDel(t)} /></Tooltip>
        </span>
      ),
    },
  ];

  const assignCols = [
    { key: "name", label: "Assignment", render: (a: Rec) => a.amp_name },
    { key: "program", label: "Program", render: (a: Rec) => lname(a, "programid") },
    { key: "stage", label: "Stage", render: (a: Rec) => lname(a, "stagedefinitionid") },

    { key: "due", label: "Due", render: (a: Rec) => <span style={{ display: "flex", gap: 4 }}>{fmtDate(a.amp_duedate)}{aOverdue(a) && <StatusBadge value="Overdue" />}</span>, sortValue: (a: Rec) => a.amp_duedate ?? "" },
    {
      key: "actions", label: "", render: (a: Rec) => (
        <span style={{ display: "flex", gap: 2 }} onClick={(e) => e.stopPropagation()}>
          <Tooltip content="Open program" relationship="label"><Button size="small" appearance="subtle" icon={<Open16Regular />} onClick={() => nav(`/programs/${a._amp_programid_value}`)} /></Tooltip>
          <Button size="small" disabled={busy} onClick={() => run(async () => { await completeAssignment(s, a); await refresh(); }, "Assignment completed")}>Complete</Button>
        </span>
      ),
    },
  ];

  // Tasks Manager widgets
  const workload = new Map<string, number>();
  for (const t of scopeTasks.filter(isOpenTask)) workload.set(ownerOf(t) || "—", (workload.get(ownerOf(t) || "—") ?? 0) + 1);
  for (const a of scopeAssign) workload.set(progOf(a), (workload.get(progOf(a)) ?? 0) + 1);
  const statusDist = choiceOptions("taskstatus").map((o) => [o.label, scopeTasks.filter((t) => t.amp_taskstatus === o.value).length] as [string, number]);
  const alerts = [...scopeTasks.filter((t) => isOverdue(t) || (t.amp_blocked && isOpenTask(t))), ...scopeAssign.filter(aOverdue)];

  return (
    <div className={st.page}>
      <PageHeader title={tab === "mywork" ? "My Tasks" : "Tasks Manager"} subtitle="Your personal tasks and the open work on programs and conferences."
        actions={<Button appearance="primary" onClick={() => { setEditing(undefined); setDialog(true); }}>Add task</Button>} />
      <TabList selectedValue={tab} onTabSelect={(_, d) => setTab(d.value as any)}>
        <Tab value="mywork">My Work</Tab>
        <Tab value="manager">Tasks Manager</Tab>
      </TabList>
      <div className="filter-pane" role="search">
      <div className="filter-row">
        <Input className="filter-search" contentBefore={<Search20Regular />} placeholder="Search tasks and program work" value={f.q} onChange={(_, d) => setF({ ...f, q: d.value })} />
        <FilterDrop label="Team member" value={f.member} options={members} onChange={(v) => setF({ ...f, member: v })} />
        <FilterDrop label="Project" value={f.project} options={choiceOptions("taskproject").map((o) => o.label)} onChange={(v) => setF({ ...f, project: v })} />
        <FilterDrop label="Status" value={f.status} options={choiceOptions("taskstatus").map((o) => o.label)} onChange={(v) => setF({ ...f, status: v })} />
        <FilterDrop label="Priority" value={f.priority} options={choiceOptions("priority").map((o) => o.label)} onChange={(v) => setF({ ...f, priority: v })} />
        <FilterDrop label="Due" value={f.due} options={["Today", "This Week", "Overdue"]} onChange={(v) => setF({ ...f, due: v })} />
        <span className="filter-summary">
          {filtering ? <><b>{shownTasks.length + shownAssign.length}</b>&nbsp;of {scopeTasks.length + scopeAssign.length}</> : `${scopeTasks.length + scopeAssign.length} items`}
          {filtering && <Button appearance="transparent" size="small" onClick={() => setF({ member: "", project: "", status: "", priority: "", due: "", q: "" })}>Clear all</Button>}
        </span>
      </div>
      </div>

      {tab === "manager" && (
        <>
          <div className={st.grid}>
            <Stat label="Open tasks" value={scopeTasks.filter(isOpenTask).length} />
            <Stat label="Open assignments" value={scopeAssign.length} />
            <Stat label="Overdue" value={scopeTasks.filter(isOverdue).length + scopeAssign.filter(aOverdue).length} tone="warning" />
            <Stat label="Blocked" value={scopeTasks.filter((t) => t.amp_blocked && isOpenTask(t)).length} tone="danger" />
          </div>
          <div className={st.grid2}>
            <Section title="Workload (people and programs)"><Bars data={[...workload.entries()].sort((a, b) => b[1] - a[1])} /></Section>
            <Section title="Task Status Distribution"><Bars data={statusDist} /></Section>
          </div>
          <Section title={`Overdue & Blocked Alerts (${alerts.length})`}>
            {alerts.length === 0 ? <Empty text="No overdue or blocked work." /> : alerts.slice(0, 15).map((r) => (
              <Text key={r.amp_taskid ?? r.amp_assignmentid} size={300} style={{ color: tokens.colorPaletteRedForeground1 }}>
                • {r.amp_name} — {r.amp_taskid ? ownerOf(r) : progOf(r)} — due {fmtDate(r.amp_duedate)}{r.amp_blocked ? " (blocked)" : ""}
              </Text>
            ))}
          </Section>
        </>
      )}

      <Section title={`Open program work (${shownAssign.length})`}>
        <DataTable rows={shownAssign} rowKey={(a) => a.amp_assignmentid} columns={assignCols} empty="No open program work." />
      </Section>
      <Section title={tab === "mywork" ? `My personal tasks (${shownTasks.length})` : `All Team Tasks (${shownTasks.length})`}>
        <DataTable rows={shownTasks} rowKey={(t) => t.amp_taskid} columns={taskCols} empty="No tasks match the filters." onRowClick={(t) => { setEditing(t); setDialog(true); }} />
      </Section>

      <TaskDialog open={dialog} task={editing} onClose={closeDialog} />
      <Confirm open={!!del} title="Delete task" danger confirmLabel="Delete" text={`Delete "${del?.amp_name}"? This cannot be undone.`}
        onClose={() => setDel(undefined)} onConfirm={() => del && run(async () => { await remove("task", del.amp_taskid); await refresh(); }, "Task deleted")} />
    </div>
  );
}
