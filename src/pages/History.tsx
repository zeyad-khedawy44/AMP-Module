import { Dropdown, Field, Option, Tab, TabList, Text, tokens } from "@fluentui/react-components";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { Empty, Loading, PageHeader, Section, StatusBadge, fmtDate, fmtDateTime, useStyles } from "../components/ui";
import { useTable } from "../lib/dv";
import { programLabel } from "../lib/hooks";
import { choiceLabel, lname, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import { usePrograms } from "../lib/hooks";
import { ofEntity, useEntity, useIsManager } from "../lib/entity";

const FV = "@OData.Community.Display.V1.FormattedValue";
type TabKey = "completed" | "program" | "system";
interface Ev { id: string; when: string; text: string; by?: string; kind: string }

function Timeline({ events }: { events: Ev[] }) {
  if (!events.length) return <Empty text="No activity recorded yet." />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, borderLeft: `2px solid ${tokens.colorBrandStroke2}`, marginLeft: 6 }}>
      {events.map((e) => (
        <div key={e.id} style={{ position: "relative", padding: "6px 0 10px 16px" }}>
          <span style={{ position: "absolute", left: -6, top: 10, width: 10, height: 10, borderRadius: 5, background: tokens.colorBrandBackground }} />
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }} block>{fmtDateTime(e.when)} · {e.kind}</Text>
          <Text size={300} block>{e.text}{e.by ? <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}> — {e.by}</Text> : null}</Text>
        </div>
      ))}
    </div>
  );
}

export function HistoryPage() {
  const st = useStyles();
  const s = useSession();
  const nav = useNavigate();
  const [tab, setTab] = useState<TabKey>("completed");
  const [programId, setProgramId] = useState<string>("");
  const { entity } = useEntity();
  const isMgr = useIsManager();
  const programs = usePrograms(entity);
  const tasks = useTable("task", isMgr ? {} : { filter: `_ownerid_value eq ${s.userId}` });
  const assignments = useTable("assignment");
  const stages = useTable("programstage");
  const documents = useTable("document");
  const visits = useTable("visit");
  if (programs.isLoading || tasks.isLoading || assignments.isLoading) return <Loading />;

  const P = programs.data ?? [], T = ofEntity(tasks.data, entity), A = ofEntity(assignments.data, entity), S = stages.data ?? [];
  const doneTasks = T.filter((t) => ["Completed", "Cancelled"].includes(choiceLabel("taskstatus", t.amp_taskstatus)));
  const doneAssign = A.filter((a) => ["Completed", "Cancelled"].includes(choiceLabel("assignmentstatus", a.amp_assignmentstatus)));

  const programEvents = (pid: string): Ev[] => {
    const p = P.find((x) => x.amp_programid === pid);
    if (!p) return [];
    const ev: Ev[] = [{ id: "c", when: p.createdon, text: `Program request created: ${programLabel(p)}`, by: p[`_createdby_value${FV}`], kind: "Program" }];
    if (p.amp_greenlighton) ev.push({ id: "g", when: p.amp_greenlighton, text: `Greenlight ${choiceLabel("decision", p.amp_greenlightdecision)}`, by: lname(p, "greenlightbyid"), kind: "Decision" });
    for (const st0 of S.filter((x) => x._amp_programid_value === pid)) {
      const name = lname(st0, "stagedefinitionid");
      if (st0.amp_activatedon) ev.push({ id: "sa" + st0.amp_programstageid, when: st0.amp_activatedon, text: `Stage activated: ${name}`, kind: "Stage" });
      if (st0.amp_completedon) ev.push({ id: "sc" + st0.amp_programstageid, when: st0.amp_completedon, text: `Stage ${choiceLabel("stagestatus", st0.amp_stagestatus)}: ${name}`, by: lname(st0, "completedbyid"), kind: "Stage" });
    }
    for (const a of A.filter((x) => x._amp_programid_value === pid)) {
      ev.push({ id: "ac" + a.amp_assignmentid, when: a.createdon, text: `Assignment created for ${a[`_amp_ownerpositionid_value${FV}`] ?? ""}: ${a.amp_name}`, by: a[`_createdby_value${FV}`], kind: "Assignment" });
      if (a.amp_completedon) ev.push({ id: "ad" + a.amp_assignmentid, when: a.amp_completedon, text: `Assignment ${choiceLabel("assignmentstatus", a.amp_assignmentstatus)}: ${a.amp_name}`, by: lname(a, "completedbyid"), kind: "Assignment" });
    }
    for (const d of (documents.data ?? []).filter((x) => x._amp_programid_value === pid))
      ev.push({ id: "d" + d.amp_documentid, when: d.createdon, text: `Document added: ${d.amp_name} (${choiceLabel("documenttype", d.amp_documenttype)})`, by: d[`_createdby_value${FV}`], kind: "Document" });
    return ev.filter((e) => e.when).sort((a, b) => b.when.localeCompare(a.when));
  };

  const sys = [
    ...P.map((r) => ({ id: "p" + r.amp_programid, table: "Program", name: programLabel(r), r })),
    ...A.map((r) => ({ id: "a" + r.amp_assignmentid, table: "Assignment", name: r.amp_name, r })),
    ...T.map((r) => ({ id: "t" + r.amp_taskid, table: "Task", name: r.amp_name, r })),
    ...(documents.data ?? []).map((r) => ({ id: "d" + r.amp_documentid, table: "Document", name: r.amp_name, r })),
    ...(visits.data ?? []).map((r) => ({ id: "v" + r.amp_visitid, table: "Visit", name: r.amp_name, r })),
  ].sort((x, y) => (y.r.modifiedon ?? "").localeCompare(x.r.modifiedon ?? "")).slice(0, 200);

  const selected = programId || P[0]?.amp_programid || "";
  return (
    <div className={st.page}>
      <PageHeader title="History" subtitle="Completed work and audit trail" />
      <TabList selectedValue={tab} onTabSelect={(_, d) => setTab(d.value as TabKey)}>
        <Tab value="completed">Completed Tasks</Tab><Tab value="program">Program Audit</Tab><Tab value="system">System Audit</Tab>
      </TabList>

      {tab === "completed" && (
        <>
          <Section title={`Completed & archived tasks (${doneTasks.length})`}>
            <DataTable rows={doneTasks} rowKey={(t) => t.amp_taskid} columns={[
              { key: "name", label: "Task", render: (t) => t.amp_name },
              { key: "owner", label: "Owner", render: (t) => t[`_ownerid_value${FV}`] },
              { key: "project", label: "Project", render: (t) => lname(t, "programid") || choiceLabel("taskproject", t.amp_project) },
              { key: "status", label: "Status", render: (t) => <StatusBadge value={choiceLabel("taskstatus", t.amp_taskstatus)} /> },
              { key: "done", label: "Completed", render: (t) => fmtDate(t.amp_completedon ?? t.modifiedon), sortValue: (t) => t.amp_completedon ?? t.modifiedon ?? "" },
            ]} empty="No completed tasks yet." />
          </Section>
          <Section title={`Completed assignments (${doneAssign.length})`}>
            <DataTable rows={doneAssign} rowKey={(a) => a.amp_assignmentid} onRowClick={(a) => nav(`/programs/${a._amp_programid_value}`)} columns={[
              { key: "name", label: "Assignment", render: (a) => a.amp_name },
              { key: "program", label: "Program", render: (a) => lname(a, "programid") },
              { key: "pos", label: "Position", render: (a) => a[`_amp_ownerpositionid_value${FV}`] },
              { key: "by", label: "Completed by", render: (a) => lname(a, "completedbyid") },
              { key: "on", label: "Completed", render: (a) => fmtDateTime(a.amp_completedon), sortValue: (a) => a.amp_completedon ?? "" },
            ]} empty="No completed assignments yet." />
          </Section>
        </>
      )}

      {tab === "program" && (
        <Section title="Program Audit" actions={
          <Field label="Program" orientation="horizontal">
            <Dropdown value={programLabel(P.find((p) => p.amp_programid === selected))} selectedOptions={[selected]} onOptionSelect={(_, d) => setProgramId(d.optionValue ?? "")}>
              {P.map((p: Rec) => <Option key={p.amp_programid} value={p.amp_programid} text={programLabel(p)}>{programLabel(p)}</Option>)}
            </Dropdown>
          </Field>
        }>
          {P.length === 0 ? <Empty text="No programs yet." /> : <Timeline events={programEvents(selected)} />}
        </Section>
      )}

      {tab === "system" && (
        <Section title="System Audit — latest changes">
          <DataTable rows={sys} rowKey={(x) => x.id} columns={[
            { key: "table", label: "Table" },
            { key: "name", label: "Record" },
            { key: "by", label: "Modified by", render: (x) => x.r[`_modifiedby_value${FV}`] },
            { key: "on", label: "Modified on", render: (x) => fmtDateTime(x.r.modifiedon), sortValue: (x) => x.r.modifiedon ?? "" },
          ]} />
        </Section>
      )}
    </div>
  );
}
