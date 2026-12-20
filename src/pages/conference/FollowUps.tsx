// Follow-ups (review of Recording 1, R14): every open follow-up date on conference activities, so due and overdue ones are visible.
// Notifying the agent and their manager is still to be decided (D7: WhatsApp or push), so nothing is sent from here.
import { Button, Switch, Text, tokens } from "@fluentui/react-components";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { aboutOf } from "../../components/Activity";
import { DataTable } from "../../components/DataTable";
import { emptyText, useFilters } from "../../components/FilterPane";
import { ErrorNote, Loading, PageHeader, Section, Stat, StatusBadge, fmtDate, useAction, useStyles } from "../../components/ui";
import { todayIso } from "../../lib/conference/engine";
import { update, useTable } from "../../lib/dv";
import { programLabel, useRefreshAll } from "../../lib/hooks";
import { choiceLabel, lid, lname, type Rec } from "../../lib/model";
import { useSession } from "../../lib/session";
import { useConferences } from "./common";

const day = (r: Rec) => String(r.amp_followupdate ?? "").slice(0, 10);
const addDays = (iso: string, n: number) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const agentOf = (r: Rec) => r["_ownerid_value@OData.Community.Display.V1.FormattedValue"] || r["_createdby_value@OData.Community.Display.V1.FormattedValue"] || "";

export function FollowUpsPage() {
  const css = useStyles();
  const s = useSession();
  const nav = useNavigate();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [params, setParams] = useSearchParams();
  const only = params.get("c");
  const [mine, setMine] = useState(false);
  const { data: confs = [] } = useConferences();
  const visits = useTable("visit", { filter: "amp_followupdate ne null and (amp_followupcompleted eq false or amp_followupcompleted eq null)", orderBy: ["amp_followupdate asc"] });
  const today = todayIso();
  const weekEnd = addDays(today, 7);
  const confIds = useMemo(() => new Set(confs.map((c) => c.amp_programid)), [confs]);
  const due = (r: Rec) => (day(r) < today ? "Overdue" : day(r) === today ? "Due today" : day(r) <= weekEnd ? "Next 7 days" : "Later");
  // Conference activities: on a conference, or on a Board partner (before the conference exists)
  const rows = useMemo(() => (visits.data ?? [])
    .filter((r) => (lid(r, "programid") && confIds.has(lid(r, "programid")!)) || (!lid(r, "programid") && lid(r, "partnerid")))
    .filter((r) => !only || lid(r, "programid") === only)
    .filter((r) => !mine || lid(r, "ownerid") === s.userId || r._ownerid_value === s.userId || r._createdby_value === s.userId),
  [visits.data, confIds, only, mine, s.userId]);
  const f = useFilters<Rec>("followups", rows, [
    { key: "due", label: "Due", value: due, order: ["Overdue", "Due today", "Next 7 days", "Later"] },
    { key: "conf", label: "Conference", value: (r) => lname(r, "programid") || "Board (no conference yet)" },
    { key: "agent", label: "Agent", value: agentOf },
    { key: "outcome", label: "Last outcome", value: (r) => choiceLabel("activityoutcome", r.amp_activityoutcome) },
  ], (r) => [r.amp_name, aboutOf(r), lname(r, "programid"), agentOf(r)].join(" "), { placeholder: "Search activity, person, conference" });
  const conf = only ? confs.find((c) => c.amp_programid === only) : undefined;
  const count = (k: string) => rows.filter((r) => due(r) === k).length;
  const open = (r: Rec) => (lid(r, "programid") ? nav(`/conferences/${lid(r, "programid")}`) : nav("/conf/board"));
  const done = (r: Rec) => run(async () => { await update("visit", r.amp_visitid, { amp_followupcompleted: true }); await refresh(); }, "Follow-up marked done");

  if (visits.isLoading) return <Loading />;
  return (
    <div className={css.page}>
      <PageHeader title="Follow-ups" subtitle="Open follow-up dates on Board, speaker, sponsor and venue activities. Logging a new activity on the same record closes its earlier follow-up."
        actions={<Switch checked={mine} onChange={(_, d) => setMine(d.checked)} label="Only mine" />} />
      {visits.error && <ErrorNote error={visits.error} />}
      {conf && (
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Text>Showing {programLabel(conf)} only.</Text>
          <Button size="small" onClick={() => { const p = new URLSearchParams(params); p.delete("c"); setParams(p); }}>Show all conferences</Button>
        </div>
      )}
      <div className={css.grid}>
        <Stat label="Overdue" value={count("Overdue")} tone={count("Overdue") ? "danger" : undefined} />
        <Stat label="Due today" value={count("Due today")} tone={count("Due today") ? "warning" : undefined} />
        <Stat label="Next 7 days" value={count("Next 7 days")} />
        <Stat label="Later" value={count("Later")} />
      </div>
      <Section title="Open follow-ups">
        {f.pane}
        <DataTable rows={f.rows} rowKey={(r) => r.amp_visitid} onRowClick={open} empty={emptyText(f.active, "No open follow-ups.")}
          columns={[
            { key: "d", label: "Follow-up date", sortValue: (r) => day(r), render: (r) => <span style={{ color: day(r) < today ? tokens.colorPaletteRedForeground1 : undefined, fontWeight: day(r) <= today ? 600 : undefined }}>{fmtDate(r.amp_followupdate)}</span> },
            { key: "s", label: "Due", render: (r) => <StatusBadge value={due(r) === "Overdue" ? "Overdue" : due(r)} /> },
            { key: "n", label: "Activity Objective/Outcome", render: (r) => r.amp_name },
            { key: "a", label: "About", render: (r) => aboutOf(r) || "—" },
            { key: "c", label: "Conference", render: (r) => lname(r, "programid") || "Board" },
            { key: "g", label: "Agent", render: agentOf },
            { key: "x", label: "", render: (r) => <Button size="small" disabled={busy} onClick={(e) => { e.stopPropagation(); done(r); }}>Mark done</Button> },
          ]} />
      </Section>
      <Text size={200}>Reminders to the agent and their manager will be added once the channel is decided.</Text>{/* TODO(BIZ) D7: WhatsApp or push */}
    </div>
  );
}
