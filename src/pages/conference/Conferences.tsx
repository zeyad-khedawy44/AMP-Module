// Conferences list and the conference workspace with the 13-step rail (CLAUDE.md §3.2, §3.3).
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, Tab, TabList, Text, Textarea, tokens,
} from "@fluentui/react-components";
import { ArrowLeft24Regular, CheckmarkCircle20Filled, Circle20Regular } from "@fluentui/react-icons";
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { DataTable } from "../../components/DataTable";
import { EntityForm } from "../../components/EntityForm";
import { ErrorNote, Loading, PageHeader, Section, Stat, StatusBadge, fmtDate, useAction, useStyles } from "../../components/ui";
import { CONF_STAGES } from "../../lib/conference/config";
import {
  cancelOrPostpone, completeConfStage, computeTotals, confStageChecks, confStageDone, confStageOpen, confStageProgress, confStageStatus, isClosed, money,
  saveTotals, stageSeed, todayIso, type ConfBundle,
} from "../../lib/conference/engine";
import { programLabel, useRefreshAll } from "../../lib/hooks";
import { choiceLabel, lname } from "../../lib/model";
import { useSession } from "../../lib/session";
import { canWorkStage, ConfStagePanel, StageDocs } from "./ConfPanels";
import { KV, useConf, useConfRef, useConferences } from "./common";

const STATUS_COLOR: Record<string, string> = { Completed: "#2F7A4D", "N/A": "#8A8886", Upcoming: "#C8C6C4" };

export function ConferencesPage() {
  const st = useStyles();
  const nav = useNavigate();
  const { data = [], isLoading, error } = useConferences();
  const [status, setStatus] = useState("Open");
  const rows = data.filter((p) => {
    const s = choiceLabel("programstatus", p.amp_programstatus);
    return status === "All" || (status === "Open" ? !["Cancelled", "Completed"].includes(s) : s === status);
  });
  if (isLoading) return <Loading />;
  return (
    <div className={st.page}>
      <PageHeader title="Conferences" subtitle="A conference is created from a partner's Yes on the Board."
        actions={<>
          <Dropdown value={status} selectedOptions={[status]} onOptionSelect={(_, d) => setStatus(d.optionValue ?? "Open")}>
            {["Open", "All", "Preparing", "Ready", "Delivered", "Completed", "Postponed", "Cancelled"].map((x) => <Option key={x} value={x}>{x}</Option>)}
          </Dropdown>
          <Button appearance="primary" onClick={() => nav("/conf/board")}>Board</Button>
        </>} />
      {error && <ErrorNote error={error} />}
      <div className={st.grid}>
        <Stat label="Open conferences" value={data.filter((p) => !["Cancelled", "Completed"].includes(choiceLabel("programstatus", p.amp_programstatus))).length} />
        <Stat label="Egypt (EGP)" value={data.filter((p) => choiceLabel("country", p.amp_country) === "Egypt").length} />
        <Stat label="KSA (SAR)" value={data.filter((p) => choiceLabel("country", p.amp_country) === "KSA").length} />
        <Stat label="Registered (all)" value={data.reduce((a, p) => a + Number(p.amp_registeredcount ?? 0), 0)} />
      </div>
      <Section>
        <DataTable rows={rows} rowKey={(r) => r.amp_programid} onRowClick={(r) => nav(`/conferences/${r.amp_programid}`)} empty="No conferences yet."
          columns={[
            { key: "n", label: "Conference", render: (r) => programLabel(r) },
            { key: "p", label: "Partner", render: (r) => lname(r, "partnerid") },
            { key: "c", label: "Country", render: (r) => choiceLabel("country", r.amp_country) },
            { key: "d", label: "Start", render: (r) => fmtDate(r.amp_startdate), sortValue: (r) => r.amp_startdate ?? "" },
            { key: "s", label: "Status", render: (r) => <StatusBadge value={choiceLabel("programstatus", r.amp_programstatus)} /> },
            { key: "g", label: "Progress", render: (r) => `${Math.round(Number(r.amp_overallprogress ?? 0))}%`, sortValue: (r) => Number(r.amp_overallprogress ?? 0) },
            { key: "r", label: "Registered / target", render: (r) => `${r.amp_registeredcount ?? 0} / ${r.amp_targetcapacity ?? "—"}` },
            { key: "net", label: "Net result", render: (r) => (r.amp_netresult != null ? money(r, r.amp_netresult) : "—") },
          ]} />
      </Section>
    </div>
  );
}

function Rail({ cb, selected, onSelect }: { cb: ConfBundle; selected: number; onSelect: (n: number) => void }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(13, minmax(96px, 1fr))", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
      {CONF_STAGES.map((d) => {
        const stt = confStageStatus(cb, d.seq);
        const pct = confStageProgress(cb, d.seq);
        const color = stt === "Active" ? tokens.colorBrandBackground : STATUS_COLOR[stt] ?? "#C8C6C4";
        return (
          <button key={d.seq} onClick={() => onSelect(d.seq)} title={`${d.name}${d.prerequisites.length ? ` — requires ${d.prerequisites.join(", ")}` : ""}`} style={{
            textAlign: "left", border: `2px solid ${selected === d.seq ? tokens.colorBrandStroke1 : "transparent"}`, borderRadius: 8, padding: "8px 8px",
            background: tokens.colorNeutralBackground1, cursor: "pointer", boxShadow: tokens.shadow2,
          }}>
            <div style={{ height: 5, borderRadius: 3, background: tokens.colorNeutralBackground4, marginBottom: 6 }}>
              <div style={{ height: 5, width: `${pct}%`, borderRadius: 3, background: color }} />
            </div>
            <Text size={200} weight="semibold" block>{d.seq}. {d.short}</Text>
            <Text size={100} style={{ color: tokens.colorNeutralForeground3 }}>{stt || "—"}{d.ongoing ? " · ongoing" : ""}</Text>
          </button>
        );
      })}
    </div>
  );
}

function StageView({ cb, seq }: { cb: ConfBundle; seq: number }) {
  const s = useSession();
  const { ref } = useConfRef();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const seed = stageSeed(seq);
  const status = confStageStatus(cb, seq);
  const checks = confStageChecks(cb, seq);
  const closed = isClosed(cb);
  const canEdit = !closed && canWorkStage(s, seq) && (confStageOpen(cb, seq) || seq === 1);
  const missing = seed.prerequisites.filter((p) => !confStageDone(cb, p));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Section title={<>{seq}. {seed.name} <StatusBadge value={status} /></>}
        actions={s.isConfManager && !closed && status === "Active" &&
          <Button appearance="primary" disabled={busy} onClick={() => run(async () => { await completeConfStage(s, ref!, cb, seq); await refresh(); }, "Stage completed")}>
            {seq === 4 && cb.program.amp_noworkshops && !cb.workshops.length ? "Close as no workshops" : "Complete stage"}
          </Button>}>
        <Text>{seed.purpose}</Text>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 12 }}>
          <KV label="Owner" value={seed.owners} />
          <KV label="Completed when" value={seed.requirement} />
          <KV label="Requires" value={seed.prerequisites.length ? seed.prerequisites.map((p) => `${p}. ${stageSeed(p).short}`).join(", ") : "—"} />
        </div>
        {status === "Upcoming" && missing.length > 0 && <Text style={{ color: tokens.colorPaletteDarkOrangeForeground1 }}>Opens when these stages are complete: {missing.map((p) => `${p}. ${stageSeed(p).short}`).join(", ")}.</Text>}
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {checks.map((c) => (
            <div key={c.label} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {c.ok ? <CheckmarkCircle20Filled color="#2F7A4D" /> : <Circle20Regular color={tokens.colorNeutralForeground3} />}<Text>{c.label}</Text>
            </div>
          ))}
        </div>
        {!canWorkStage(s, seq) && <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>Read only: this stage belongs to {seed.owners}.</Text>}
      </Section>
      <ConfStagePanel cb={cb} seq={seq} canEdit={canEdit} />
      <StageDocs cb={cb} seq={seq} canEdit={!closed && canWorkStage(s, seq)} />
    </div>
  );
}

function CancelDialog({ cb, onClose }: { cb: ConfBundle; onClose: () => void }) {
  const s = useSession();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [action, setAction] = useState<"Cancelled" | "Postponed">("Postponed");
  const [reason, setReason] = useState("");
  const [date, setDate] = useState("");
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Cancel or postpone</DialogTitle>
          <DialogContent>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Field label="Action">
                <Dropdown value={action} selectedOptions={[action]} onOptionSelect={(_, d) => setAction(d.optionValue as "Cancelled" | "Postponed")}>
                  <Option value="Postponed">Postpone</Option><Option value="Cancelled">Cancel</Option>
                </Dropdown>
              </Field>
              <Field label="Reason" required><Textarea value={reason} onChange={(_, d) => setReason(d.value)} /></Field>
              {action === "Postponed" && <Field label="New date" required><Input type="date" value={date} min={todayIso()} onChange={(_, d) => setDate(d.value)} /></Field>}
            </div>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose} disabled={busy}>Back</Button>
            <Button appearance="primary" disabled={busy} onClick={() => run(async () => { await cancelOrPostpone(s, cb, action, reason, date); await refresh(); onClose(); }, `Conference ${action.toLowerCase()}`)}>Confirm</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function Overview({ cb }: { cb: ConfBundle }) {
  const s = useSession();
  const refresh = useRefreshAll();
  const t = useMemo(() => computeTotals(cb), [cb]);
  const p = cb.program;
  const open = cb.assignments.filter((a) => choiceLabel("assignmentstatus", a.amp_assignmentstatus) === "Open");
  const blockers = cb.stages.filter((x) => choiceLabel("stagestatus", x.amp_stagestatus) === "Active")
    .flatMap((x) => confStageChecks(cb, x.seq).filter((c) => !c.ok).map((c) => `${x.seq}. ${stageSeed(x.seq).short}: ${c.label}`));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(170px,1fr))", gap: 12 }}>
        <Stat label="Registered" value={t.registered} hint={p.amp_targetcapacity ? `Target ${p.amp_targetcapacity}` : undefined} />
        <Stat label="Attended" value={t.present} />
        <Stat label="Revenue" value={money(p, t.revenue)} />
        <Stat label="Actual cost" value={money(p, t.actual)} hint={`Budget ${money(p, t.budget)}`} />
        <Stat label="Net result" value={money(p, t.net)} tone={t.net < 0 ? "danger" : "success"} />
      </div>
      <Section title="What is blocking progress">
        {blockers.length ? blockers.map((b) => <Text key={b}>• {b}</Text>) : <Text>Nothing is blocking the active stages.</Text>}
      </Section>
      <Section title="Open assignments">
        <DataTable rows={open} rowKey={(r) => r.amp_assignmentid} empty="No open assignments."
          columns={[
            { key: "n", label: "Action", render: (r) => r.amp_name }, { key: "p", label: "Position", render: (r) => lname(r, "ownerpositionid") },
            { key: "s", label: "Stage", render: (r) => lname(r, "stagedefinitionid") },
            { key: "d", label: "Due", render: (r) => <span style={{ color: r.amp_duedate < todayIso() ? tokens.colorPaletteRedForeground1 : undefined }}>{fmtDate(r.amp_duedate)}</span> },
          ]} />
      </Section>
      <Section title="Conference details">
        <EntityForm table="program" record={p} readOnly={!s.isConfManager || isClosed(cb)}
          only={["name", "specialtyid", "city", "startdate", "enddate", "targetcapacity", "targetrevenue", "partnersharetype", "partnersharepercent", "partnershareamount",
            "certificaterule", "printcmehours", "workshopscancontrol", "series"]}
          labels={{ certificaterule: "Certificate rule (TODO(BIZ) F4)", workshopscancontrol: "Workshop entry by QR (TODO(BIZ) F3)", partnersharetype: "Partner share type (TODO(BIZ) F5)" }}
          onSaved={() => refresh()} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", gap: 12 }}>
          <KV label="Country" value={choiceLabel("country", p.amp_country)} />
          <KV label="Currency" value={p["_transactioncurrencyid_value@OData.Community.Display.V1.FormattedValue"]} />
          <KV label="Partner" value={lname(p, "partnerid")} />
          <KV label="Agreed venue" value={lname(p, "agreedvenueoptionid")} />
          {p.amp_statusnote && <KV label="Status note" value={`${p.amp_statusnote}${p.amp_postponedto ? ` (to ${fmtDate(p.amp_postponedto)})` : ""}`} />}
        </div>
      </Section>
    </div>
  );
}

export function ConferenceWorkspacePage() {
  const { id } = useParams();
  const nav = useNavigate();
  const s = useSession();
  const st = useStyles();
  const refresh = useRefreshAll();
  const { data: cb, isLoading, error } = useConf(id);
  const [tab, setTab] = useState<"overview" | "stage">("overview");
  const [seq, setSeq] = useState<number | null>(null);
  const [cancel, setCancel] = useState(false);
  const { busy, run } = useAction();
  if (isLoading || (!cb && !error)) return <Loading />;
  if (error || !cb) return <div className={st.page}><ErrorNote error={error ?? "Conference not found"} /></div>;
  const active = cb.stages.find((x) => choiceLabel("stagestatus", x.amp_stagestatus) === "Active")?.seq ?? 1;
  const sel = seq ?? active;
  const p = cb.program;
  return (
    <div className={st.page}>
      <PageHeader title={programLabel(p)}
        subtitle={`${lname(p, "partnerid")} · ${choiceLabel("country", p.amp_country)}${p.amp_city ? ` · ${p.amp_city}` : ""} · ${choiceLabel("programstatus", p.amp_programstatus)} · ${Math.round(Number(p.amp_overallprogress ?? 0))}%`}
        actions={<>
          <Button icon={<ArrowLeft24Regular />} onClick={() => nav("/conferences")}>Conferences</Button>
          <Button disabled={busy} onClick={() => run(async () => { await saveTotals(cb); await refresh(); }, "Totals recalculated")}>Recalculate totals</Button>
          {s.isConfManager && !isClosed(cb) && <Button onClick={() => setCancel(true)}>Cancel / postpone</Button>}
        </>} />
      <Rail cb={cb} selected={tab === "stage" ? sel : 0} onSelect={(n) => { setSeq(n); setTab("stage"); }} />
      <TabList selectedValue={tab} onTabSelect={(_, d) => setTab(d.value as "overview" | "stage")}>
        <Tab value="overview">Overview</Tab>
        <Tab value="stage">Stage {sel}: {stageSeed(sel).short}</Tab>
      </TabList>
      {tab === "overview" ? <Overview cb={cb} /> : <StageView cb={cb} seq={sel} />}
      {cancel && <CancelDialog cb={cb} onClose={() => setCancel(false)} />}
    </div>
  );
}

