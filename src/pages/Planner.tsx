import { Button, Card, Tab, TabList, Text, tokens } from "@fluentui/react-components";
import { ChevronLeft20Regular, ChevronRight20Regular } from "@fluentui/react-icons";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Empty, Loading, PageHeader, StatusBadge, downloadCsv, fmtDate, useStyles } from "../components/ui";
import { C, choiceLabel, lname, type Rec } from "../lib/model";
import { useTable } from "../lib/dv";
import { useSession } from "../lib/session";
import { isOverdue, today } from "../lib/workflow";
import { ofEntity, useEntity, useIsManager } from "../lib/entity";

const FV = "@OData.Community.Display.V1.FormattedValue";
type Mode = "week" | "month" | "quarter";
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function range(mode: Mode, offset: number): { start: Date; end: Date; label: string } {
  const now = new Date(); now.setHours(0, 0, 0, 0);
  if (mode === "week") {
    const start = new Date(now); start.setDate(now.getDate() - now.getDay() + offset * 7);
    const end = new Date(start); end.setDate(start.getDate() + 6);
    return { start, end, label: `Week of ${fmtDate(iso(start))}` };
  }
  if (mode === "month") {
    const start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    return { start, end, label: start.toLocaleDateString(undefined, { month: "long", year: "numeric" }) };
  }
  const q = Math.floor(now.getMonth() / 3) + offset;
  const start = new Date(now.getFullYear(), q * 3, 1);
  const end = new Date(start.getFullYear(), start.getMonth() + 3, 0);
  return { start, end, label: `Q${Math.floor(start.getMonth() / 3) + 1} ${start.getFullYear()}` };
}

interface Item { id: string; kind: "Task" | "Assignment"; name: string; due: string; owner: string; status: string; overdue: boolean; programId?: string; program: string }

export function PlannerPage() {
  const st = useStyles();
  const s = useSession();
  const nav = useNavigate();
  const [mode, setMode] = useState<Mode>("week");
  const [offset, setOffset] = useState(0);
  const { entity } = useEntity();
  const isMgr = useIsManager();
  const tasks = useTable("task", isMgr ? {} : { filter: `_ownerid_value eq ${s.userId}` });
  const assigns = useTable("assignment", { filter: `amp_assignmentstatus eq ${C("assignmentstatus", "Open")}` });
  if (tasks.isLoading || assigns.isLoading) return <Loading />;

  const r = range(mode, offset);
  const a = iso(r.start), b = iso(r.end);
  const items: Item[] = [
    ...ofEntity(tasks.data, entity).map((t) => ({
      id: t.amp_taskid, kind: "Task" as const, name: t.amp_name, due: (t.amp_duedate ?? "").slice(0, 10), owner: t[`_ownerid_value${FV}`] ?? "",
      status: choiceLabel("taskstatus", t.amp_taskstatus) || "Not Started", overdue: isOverdue(t), programId: t._amp_programid_value, program: lname(t, "programid"),
    })),
    ...ofEntity(assigns.data, entity).filter((x) => isMgr || s.positionNames.includes(x[`_amp_ownerpositionid_value${FV}`])).map((x: Rec) => ({
      id: x.amp_assignmentid, kind: "Assignment" as const, name: x.amp_name, due: (x.amp_duedate ?? "").slice(0, 10), owner: x[`_amp_ownerpositionid_value${FV}`] ?? "",
      status: "Open", overdue: !!x.amp_duedate && x.amp_duedate < today(), programId: x._amp_programid_value, program: lname(x, "programid"),
    })),
  ].filter((i) => i.due && i.due >= a && i.due <= b).sort((x, y) => x.due.localeCompare(y.due));

  // Buckets: days for week, weeks for month, months for quarter
  const buckets: { key: string; label: string; from: string; to: string }[] = [];
  if (mode === "week") {
    for (let i = 0; i < 7; i++) { const d = new Date(r.start); d.setDate(r.start.getDate() + i); buckets.push({ key: iso(d), label: d.toLocaleDateString(undefined, { weekday: "short", day: "2-digit", month: "short" }), from: iso(d), to: iso(d) }); }
  } else if (mode === "month") {
    const d = new Date(r.start); d.setDate(d.getDate() - d.getDay());
    while (d <= r.end) { const e = new Date(d); e.setDate(d.getDate() + 6); buckets.push({ key: iso(d), label: `${fmtDate(iso(d))} – ${fmtDate(iso(e))}`, from: iso(d), to: iso(e) }); d.setDate(d.getDate() + 7); }
  } else {
    for (let i = 0; i < 3; i++) { const s0 = new Date(r.start.getFullYear(), r.start.getMonth() + i, 1); const e0 = new Date(s0.getFullYear(), s0.getMonth() + 1, 0); buckets.push({ key: iso(s0), label: s0.toLocaleDateString(undefined, { month: "long" }), from: iso(s0), to: iso(e0) }); }
  }

  const exportReport = () => downloadCsv(`planner-${mode}-${a}.csv`, [
    ["Type", "Item", "Program", "Owner / Position", "Due", "Status", "Overdue"],
    ...items.map((i) => [i.kind, i.name, i.program, i.owner, i.due, i.status, i.overdue ? "Yes" : "No"]),
  ]);

  return (
    <div className={st.page}>
      <PageHeader title="Planner" subtitle={r.label} actions={<>
        <Button icon={<ChevronLeft20Regular />} onClick={() => setOffset(offset - 1)}>Previous</Button>
        <Button onClick={() => setOffset(0)}>Current</Button>
        <Button icon={<ChevronRight20Regular />} iconPosition="after" onClick={() => setOffset(offset + 1)}>Next</Button>
        <Button appearance="primary" onClick={exportReport}>Export Weekly Report</Button>
      </>} />
      <TabList selectedValue={mode} onTabSelect={(_, d) => { setMode(d.value as Mode); setOffset(0); }}>
        <Tab value="week">Weekly</Tab><Tab value="month">Monthly</Tab><Tab value="quarter">Quarterly</Tab>
      </TabList>
      <Text className={st.muted}>{items.length} item(s) due in this period · {items.filter((i) => i.overdue).length} overdue</Text>
      <div style={{ display: "grid", gap: 10, gridTemplateColumns: mode === "week" ? "repeat(auto-fill, minmax(170px, 1fr))" : "repeat(auto-fill, minmax(260px, 1fr))" }}>
        {buckets.map((bk) => {
          const its = items.filter((i) => i.due >= bk.from && i.due <= bk.to);
          const isToday = bk.from === today() && mode === "week";
          return (
            <Card key={bk.key} style={{ padding: 10, minHeight: 120, border: isToday ? `2px solid ${tokens.colorBrandStroke1}` : undefined }}>
              <Text weight="semibold" size={300}>{bk.label}</Text>
              {its.length === 0 ? <Empty text="—" /> : its.map((i) => (
                <div key={i.id} onClick={() => (i.programId ? nav(`/programs/${i.programId}`) : nav("/tasks"))}
                  style={{ padding: 6, borderRadius: 6, background: i.overdue ? tokens.colorPaletteRedBackground1 : tokens.colorNeutralBackground3, cursor: "pointer", display: "flex", flexDirection: "column", gap: 2 }}>
                  <Text size={200} weight="semibold">{i.name}</Text>
                  <Text size={100}>{i.kind} · {i.owner}{i.program ? ` · ${i.program}` : ""}</Text>
                  <span style={{ display: "flex", gap: 4 }}><StatusBadge value={i.status} />{i.overdue && <StatusBadge value="Overdue" />}</span>
                </div>
              ))}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
