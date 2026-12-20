import { Button, Card, Dropdown, Option, ProgressBar, Text } from "@fluentui/react-components";
import { CalendarAdd24Regular } from "@fluentui/react-icons";
import { useMemo, useState } from "react";
import { EntityDialog } from "../components/EntityForm";
import { Empty, Loading, PageHeader, Section, StatusBadge, useStyles } from "../components/ui";
import { useTable } from "../lib/dv";
import { programLabel, useRefreshAll } from "../lib/hooks";
import { bind, choiceLabel, choiceOptions, lid, lname, type Rec } from "../lib/model";
import { usePrograms } from "../lib/hooks";

export function PlanPage() {
  const s = useStyles();
  const refresh = useRefreshAll();
  const acts = useTable("operationalactivity", { filter: "statecode eq 0" });
  const programs = usePrograms("Academy", { filter: "statecode eq 0" });
  const visits = useTable("visit", { filter: "statecode eq 0" });
  const [programId, setProgramId] = useState("");
  const [lane, setLane] = useState<number | null>(null);
  const [planFor, setPlanFor] = useState<Rec | null>(null);

  // Only programs the user can see (country, R1); the retired Logistics lane (R25) is not shown.
  const visible = useMemo(() => new Set((programs.data ?? []).map((p) => p.amp_programid)), [programs.data]);
  const rows = useMemo(() => (acts.data ?? [])
    .filter((a) => visible.has(lid(a, "programid") ?? "") && choiceLabel("operationallane", a.amp_lane) !== "Logistics & Place")
    .filter((a) => !programId || lid(a, "programid") === programId)
    .filter((a) => lane == null || a.amp_lane === lane), [acts.data, visible, programId, lane]);

  const countFor = (a: Rec) => (visits.data ?? []).filter((x) => lid(x, "activityid") === a.amp_operationalactivityid).length;
  const groups: [string, Rec[]][] = [
    ["In progress", rows.filter((a) => choiceLabel("activitystatus", a.amp_activitystatus) === "In Progress")],
    ["Upcoming", rows.filter((a) => !a.amp_activitystatus || choiceLabel("activitystatus", a.amp_activitystatus) === "Not Started")],
    ["Completed", rows.filter((a) => choiceLabel("activitystatus", a.amp_activitystatus) === "Completed")],
  ];
  const progName = programs.data?.find((p) => p.amp_programid === programId);

  return (
    <div className={s.page}>
      <PageHeader title="Plan" subtitle="Operational activities across programs" />
      <div className={s.row}>
        <Dropdown placeholder="All programs" value={programId ? programLabel(progName) : "All programs"} selectedOptions={[programId]}
          onOptionSelect={(_, d) => setProgramId(d.optionValue ?? "")}>
          <Option value="">All programs</Option>
          {(programs.data ?? []).map((p) => <Option key={p.amp_programid} value={p.amp_programid} text={programLabel(p)}>{programLabel(p)}</Option>)}
        </Dropdown>
        <Dropdown placeholder="All lanes" value={lane == null ? "All lanes" : choiceLabel("operationallane", lane)} selectedOptions={[lane == null ? "" : String(lane)]}
          onOptionSelect={(_, d) => setLane(d.optionValue ? Number(d.optionValue) : null)}>
          <Option value="">All lanes</Option>
          {choiceOptions("operationallane").filter((o) => o.label !== "Logistics & Place").map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
        </Dropdown>
      </div>
      {acts.isLoading ? <Loading /> : groups.map(([title, list]) => (
        <Section key={title} title={`${title} (${list.length})`}>
          {list.length === 0 ? <Empty text={`No ${title.toLowerCase()} activities.`} /> : (
            <div className={s.grid2}>
              {list.map((a) => (
                <Card key={a.amp_operationalactivityid} style={{ padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
                  <div className={s.header} style={{ alignItems: "center" }}>
                    <Text weight="semibold">{choiceLabel("operationallane", a.amp_lane)}</Text>
                    <StatusBadge value={choiceLabel("activitystatus", a.amp_activitystatus) || "Not Started"} />
                  </div>
                  <Text size={200}>{lname(a, "programid")}</Text>
                  <ProgressBar value={(a.amp_progress ?? 0) / 100} thickness="large" />
                  <div className={s.header} style={{ alignItems: "center" }}>
                    <Text size={200}>{a.amp_progress ?? 0}% · {countFor(a)} interaction(s)</Text>
                    <Button size="small" icon={<CalendarAdd24Regular />} onClick={() => setPlanFor(a)}>Plan a visit</Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </Section>
      ))}
      <EntityDialog
        open={!!planFor}
        title={`Plan a visit — ${planFor ? choiceLabel("operationallane", planFor.amp_lane) : ""}`}
        table="visit"
        only={["name", "personid", "visitdate", "visittype", "visitstatus", "location", "outcome", "followupdate", "nextsteps", "notes"]}
        labels={{ personid: "Target" }}
        fixed={planFor ? {
          ...bind("activityid", "operationalactivity", planFor.amp_operationalactivityid),
          ...(lid(planFor, "programid") ? bind("programid", "program", lid(planFor, "programid")) : {}),
        } : undefined}
        extraValidate={(vals) => choiceLabel("visitstatus", vals.visitstatus) === "Completed" && !String(vals.outcome ?? "").trim() ? "Outcome / Comment is required when a visit is Completed." : undefined}
        onClose={() => setPlanFor(null)}
        onSaved={() => refresh()}
      />
    </div>
  );
}
