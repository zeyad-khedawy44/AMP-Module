import { Button, Dropdown, Option, ProgressBar, Text } from "@fluentui/react-components";
import { Add24Regular } from "@fluentui/react-icons";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { EntityDialog } from "../components/EntityForm";
import { ErrorNote, Loading, PageHeader, StatusBadge, fmtDate, fmtMoney, useAction, useStyles } from "../components/ui";
import { useTable } from "../lib/dv";
import { useRefData, useRefreshAll } from "../lib/hooks";
import { choiceLabel, choiceOptions, lname, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import { createProgram, RuleError } from "../lib/workflow";
import { usePrograms } from "../lib/hooks";

export const NEW_PROGRAM_FIELDS = ["name", "programtypeid", "route", "specialtyid", "regionid", "startdate", "enddate", "expectedattendees", "preliminarybudget", "priority", "objective", "demandevidence"];

export function NewProgramDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const s = useSession();
  const { ref } = useRefData();
  const refresh = useRefreshAll();
  return (
    <EntityDialog
      open={open}
      onClose={onClose}
      title="New Program"
      table="program"
      only={NEW_PROGRAM_FIELDS}
      required={["objective", "demandevidence"]}
      submitLabel="Create program request"
      extraValidate={(v) => (v.startdate && v.enddate && v.enddate < v.startdate ? "Program end date cannot be before start date" : undefined)}
      submit={async (payload) => {
        if (!ref) throw new RuleError("Configuration is still loading — try again in a moment");
        const id = await createProgram(s, ref, payload);
        await refresh();
        onCreated(id);
        return { amp_programid: id };
      }}
    />
  );
}

export function ProgramsPage() {
  const st = useStyles();
  const s = useSession();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data = [], isLoading, error } = usePrograms("Academy", { orderBy: ["createdon desc"] });
  const { ref } = useRefData();
  const [status, setStatus] = useState<number | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(params.get("new") === "1");
  const { run } = useAction();

  const rows = useMemo(() => data.filter((p) => (status == null || p.amp_programstatus === status) && (!stage || p._amp_currentstageid_value === stage)), [data, status, stage]);

  return (
    <div className={st.page}>
      <PageHeader
        title="Programs"
        subtitle="Every Academy program moves through the 8-stage lifecycle."
        actions={s.canCreateProgram && (
          <Button appearance="primary" icon={<Add24Regular />} onClick={() => setNewOpen(true)}>New Program</Button>
        )}
      />
      <div className={st.row}>
        <Dropdown placeholder="All statuses" value={status == null ? "All statuses" : choiceLabel("programstatus", status)}
          onOptionSelect={(_, d) => setStatus(d.optionValue ? Number(d.optionValue) : null)}>
          <Option value="">All statuses</Option>
          {choiceOptions("programstatus").map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
        </Dropdown>
        <Dropdown placeholder="All stages" value={stage ? ref?.stages.find((x) => x.amp_stagedefinitionid === stage)?.amp_name ?? "" : "All stages"}
          onOptionSelect={(_, d) => setStage(d.optionValue || null)}>
          <Option value="">All stages</Option>
          {(ref?.stages ?? []).map((x) => <Option key={x.amp_stagedefinitionid} value={x.amp_stagedefinitionid}>{`${x.amp_sequence}. ${x.amp_name}`}</Option>)}
        </Dropdown>
        <Text className={st.muted}>{rows.length} program(s)</Text>
      </div>
      {isLoading ? <Loading /> : error ? <ErrorNote error={error} /> : (
        <DataTable<Rec>
          rows={rows}
          rowKey={(r) => r.amp_programid}
          onRowClick={(r) => nav(`/programs/${r.amp_programid}`)}
          empty={s.canCreateProgram ? "No programs yet. Create the first program request." : "No programs yet."}
          columns={[
            { key: "code", label: "Code", render: (r) => r.amp_programcode, sortValue: (r) => r.amp_programcode ?? "" },
            { key: "name", label: "Program", render: (r) => <Text weight="semibold">{r.amp_name}</Text>, sortValue: (r) => r.amp_name },
            { key: "type", label: "Type", render: (r) => lname(r, "programtypeid") || "—" },
            { key: "route", label: "Route", render: (r) => choiceLabel("route", r.amp_route) || "—" },
            { key: "dates", label: "Dates", render: (r) => `${fmtDate(r.amp_startdate)} – ${fmtDate(r.amp_enddate)}`, sortValue: (r) => r.amp_startdate ?? "" },
            { key: "stage", label: "Current stage", render: (r) => lname(r, "currentstageid") || "—" },
            { key: "status", label: "Status", render: (r) => <StatusBadge value={choiceLabel("programstatus", r.amp_programstatus)} />, sortValue: (r) => r.amp_programstatus ?? 0 },
            { key: "progress", label: "Progress", width: 140, sortValue: (r) => r.amp_overallprogress ?? 0,
              render: (r) => <div style={{ minWidth: 110 }}><ProgressBar value={(r.amp_overallprogress ?? 0) / 100} /><Text size={200}>{Math.round(r.amp_overallprogress ?? 0)}%</Text></div> },
            { key: "budget", label: "Budget", render: (r) => fmtMoney(r.amp_preliminarybudget), sortValue: (r) => r.amp_preliminarybudget ?? 0 },
          ]}
        />
      )}
      <NewProgramDialog
        open={newOpen}
        onClose={() => { setNewOpen(false); if (params.get("new")) setParams({}); }}
        onCreated={(id) => run(async () => nav(`/programs/${id}`), "Program request created")}
      />
    </div>
  );
}
