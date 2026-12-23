// Conferences list and the conference workspace with the 13-step rail (CLAUDE.md §3.2, §3.3).
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, Tab, TabList, Text, Textarea, tokens,
} from "@fluentui/react-components";
import { ArrowLeft24Regular, CheckmarkCircle20Filled, Circle20Regular } from "@fluentui/react-icons";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { DataTable } from "../../components/DataTable";
import { emptyText, useFilters } from "../../components/FilterPane";
import { EntityForm } from "../../components/EntityForm";
import { ErrorNote, Loading, PageHeader, Section, Stat, StatusBadge, fmtDate, useAction, useStyles } from "../../components/ui";
import { CONF_STAGES } from "../../lib/conference/config";
import {
  cancelOrPostpone, completeConfStage, computeTotals, confStageChecks, confStageDone, confStageOpen, confStageProgress, confStageStatus, isClosed, money,
  openReadyStages, saveTotals, stageSeed, targetProgress, todayIso, type ConfBundle,
  setConferenceDays, stageRow, usedDays,
} from "../../lib/conference/engine";
import { DayPicker } from "../../components/DayPicker";
import { StageRail } from "../../components/StageRail";
import { programLabel, useRefreshAll } from "../../lib/hooks";
import { choiceLabel, choiceOptions, lid, lname, type Rec } from "../../lib/model";
import { useSession } from "../../lib/session";
import { ConfStagePanel, StageDocs } from "./ConfPanels";
import { StageActivities } from "../../components/Activity";

// Activities logged on a stage's own records also show in that stage's activity log.
const STAGE_ACTIVITY: Record<number, (v: Rec) => boolean> = {
  1: (v) => !!lid(v, "partnerid"),
  2: (v) => !!lid(v, "programinstructorid"),
  6: (v) => !!lid(v, "sponsorshipid"),
  8: (v) => !!lid(v, "venueoptionid") || !!lid(v, "venueid"),
};
import { KV, useConf, useConfRef, useConferences } from "./common";
import { MarketingCourseCard } from "../../components/MarketingCourse";

const STATUS_COLOR: Record<string, string> = { Completed: "#2F7A4D", "N/A": "#8A8886", Upcoming: "#C8C6C4" };

export function ConferencesPage() {
  const st = useStyles();
  const nav = useNavigate();
  const { data = [], isLoading, error } = useConferences();
  const filters = useFilters<Rec>("conferences", data, [
    { key: "state", label: "Open / closed", value: (r) => (["Cancelled", "Completed"].includes(choiceLabel("programstatus", r.amp_programstatus)) ? "Closed" : "Open"), order: ["Open", "Closed"] },
    { key: "status", label: "Status", value: (r) => choiceLabel("programstatus", r.amp_programstatus), order: choiceOptions("programstatus").map((o) => o.label) },
    { key: "stage", label: "Current stage", value: (r) => lname(r, "currentstageid") },
    { key: "partner", label: "Partner", value: (r) => lname(r, "partnerid") },
    { key: "country", label: "Country", value: (r) => choiceLabel("country", r.amp_country) },
    { key: "specialty", label: "Specialty", value: (r) => lname(r, "specialtyid") },
    { key: "start", label: "Start date", kind: "date", value: (r) => r.amp_startdate },
  ], (r) => [programLabel(r), lname(r, "partnerid"), r.amp_city, r.amp_series].join(" "), { placeholder: "Search conference, partner, city" });
  const rows = filters.rows;
  if (isLoading) return <Loading />;
  return (
    <div className={st.page}>
      <PageHeader title="Conferences" subtitle="A conference is created from a partner's Yes on the Board."
        actions={<>
          <Button appearance="primary" onClick={() => nav("/conf/board")}>Board</Button>
        </>} />
      {error && <ErrorNote error={error} />}
      <div className={st.grid}>
        <Stat label="Open conferences" value={data.filter((p) => !["Cancelled", "Completed"].includes(choiceLabel("programstatus", p.amp_programstatus))).length} />
        <Stat label="Egypt (EGP)" value={data.filter((p) => choiceLabel("country", p.amp_country) === "Egypt").length} />
        <Stat label="KSA (SAR)" value={data.filter((p) => choiceLabel("country", p.amp_country) === "KSA").length} />
        <Stat label="Registered (all)" value={data.reduce((a, p) => a + Number(p.amp_registeredcount ?? 0), 0)} />
      </div>
      <Section title="All conferences">
        {filters.pane}
        <DataTable rows={rows} rowKey={(r) => r.amp_programid} onRowClick={(r) => nav(`/conferences/${r.amp_programid}`)} empty={emptyText(filters.active, "No conferences yet.")}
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
    <StageRail selected={selected} onSelect={onSelect} stages={CONF_STAGES.map((d) => ({
      seq: d.seq, name: d.short, status: confStageStatus(cb, d.seq), pct: confStageProgress(cb, d.seq), note: d.ongoing ? "ongoing" : undefined,
      title: `${d.seq}. ${d.name}${d.prerequisites.length ? ` (requires ${d.prerequisites.join(", ")})` : ""}`,
    }))} />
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
  const canEdit = !closed && (confStageOpen(cb, seq) || seq === 1);
  const missing = seed.prerequisites.filter((p) => !confStageDone(cb, p));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Section title={<>{seq}. {seed.name} <StatusBadge value={status} /></>}
        actions={!closed && status === "Active" &&
          <Button appearance="primary" disabled={busy} onClick={() => run(async () => { await completeConfStage(s, ref!, cb, seq); await refresh(); }, "Stage completed")}>
            {seq === 4 && cb.program.amp_noworkshops && !cb.workshops.length ? "Close as no workshops" : "Complete stage"}
          </Button>}>
        <Text>{seed.purpose}</Text>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 12 }}>
          <KV label="Owner" value={seed.owners} />
          <KV label="Completed when" value={seed.requirement} />
          <KV label="Requires" value={seed.prerequisites.length ? seed.prerequisites.map((p) => `${p}. ${stageSeed(p).short}`).join(", ") : "—"} />
        </div>
        {status === "Upcoming" && missing.length > 0 && <Text style={{ color: tokens.colorPaletteDarkOrangeForeground1 }}>Opens when these stages are complete: {missing.map((p) => `${p}. ${stageSeed(p).short}`).join(", ")}.</Text>}
        {status === "Upcoming" && missing.length === 0 && !closed && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Text>Its prerequisites are complete; this conference was created before the stage could open by itself.</Text>
            <Button appearance="primary" disabled={busy} onClick={() => run(async () => { await openReadyStages(ref!, cb); await refresh(); }, "Stage opened")}>Open this stage</Button>
          </div>
        )}
        {seed.editableAfterComplete && ["Completed", "N/A"].includes(status) && !closed && <Text size={200}>This stage stays editable after it is completed.</Text>}
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {checks.map((c) => (
            <div key={c.label} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {c.ok ? <CheckmarkCircle20Filled color="#2F7A4D" /> : <Circle20Regular color={tokens.colorNeutralForeground3} />}<Text>{c.label}</Text>
            </div>
          ))}
        </div>
      </Section>
      <ConfStagePanel cb={cb} seq={seq} canEdit={canEdit} />
      <StageActivities program={cb.program} stage={stageRow(cb, seq)} visits={cb.visits} canEdit={!closed} also={STAGE_ACTIVITY[seq]} />
      <StageDocs cb={cb} seq={seq} canEdit={!closed} />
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

/** Conference days: picked on a calendar when the conference is created, changed here. */
function ConferenceDays({ cb }: { cb: ConfBundle }) {
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const saved = useMemo(() => cb.eventdays.map((d) => String(d.amp_date).slice(0, 10)).sort(), [cb.eventdays]);
  const [days, setDays] = useState<string[]>(saved);
  useEffect(() => setDays(saved), [saved.join()]);
  const dirty = days.join() !== saved.join();
  const closed = isClosed(cb);
  return (
    <Section title="Conference days" actions={!closed && dirty && <>
      <Button disabled={busy} onClick={() => setDays(saved)}>Undo</Button>
      <Button appearance="primary" disabled={busy} onClick={() => run(async () => { await setConferenceDays(cb, days); await refresh(); }, "Conference days saved")}>Save days</Button>
    </>}>
      <DayPicker value={days} onChange={setDays} disabled={closed} locked={usedDays(cb)} />
    </Section>
  );
}

/** R13: the conference's total target split into sponsorship and registration, each as revenue and volume.
 *  Levels and rules come from the Strategy team's app (D2): this only holds the breakdown. */
function Targets({ cb }: { cb: ConfBundle }) {
  const refresh = useRefreshAll();
  const p = cb.program;
  const t = targetProgress(cb);
  const of = (n: number, target: number, m = false) => (target ? `${Math.round((n / target) * 100)}% of ${m ? money(p, target) : target}` : "No target set");
  const total = t.sponsorship.amountTarget + t.registration.amountTarget;
  return (
    <Section title="Targets">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(190px, 100%), 1fr))", gap: 12 }}>
        <Stat label="Total target" value={total ? money(p, total) : "—"} hint={total ? `Reached ${money(p, t.sponsorship.amount + t.registration.amount)}` : "Sponsorship + registration"} />
        <Stat label="Sponsorship revenue" value={money(p, t.sponsorship.amount)} hint={of(t.sponsorship.amount, t.sponsorship.amountTarget, true)} />
        <Stat label="Sponsors confirmed" value={t.sponsorship.count} hint={of(t.sponsorship.count, t.sponsorship.countTarget)} />
        <Stat label="Registration revenue" value={money(p, t.registration.amount)} hint={of(t.registration.amount, t.registration.amountTarget, true)} />
        <Stat label="Registrations" value={t.registration.count} hint={of(t.registration.count, t.registration.countTarget)} />
      </div>
      <EntityForm table="program" record={p} readOnly={isClosed(cb)}
        only={["sponsorshiptargetamount", "sponsorshiptargetcount", "registrationtargetamount", "registrationtarget"]}
        labels={{ sponsorshiptargetamount: "Sponsorship target (revenue)", sponsorshiptargetcount: "Sponsorship target (number of sponsors)",
          registrationtargetamount: "Registration target (revenue)", registrationtarget: "Registration target (number of registrations)" }}
        transform={(pl, v) => ({ ...pl, amp_targetrevenue: (Number(v.sponsorshiptargetamount) || 0) + (Number(v.registrationtargetamount) || 0) || null })}
        onSaved={() => refresh()} />
      <Text size={200}>Target levels and rules come from the Strategy team; enter this conference's breakdown here.</Text>{/* TODO(BIZ) D2 */}
    </Section>
  );
}

function Overview({ cb }: { cb: ConfBundle }) {
  const nav = useNavigate();
  const refresh = useRefreshAll();
  const t = useMemo(() => computeTotals(cb), [cb]);
  const p = cb.program;
  const today = todayIso();
  const followups = cb.visits.filter((v) => v.amp_followupdate && !v.amp_followupcompleted);
  const overdue = followups.filter((v) => String(v.amp_followupdate).slice(0, 10) < today).length;
  const dueToday = followups.filter((v) => String(v.amp_followupdate).slice(0, 10) === today).length;
  const open = cb.assignments.filter((a) => choiceLabel("assignmentstatus", a.amp_assignmentstatus) === "Open");
  const blockers = cb.stages.filter((x) => choiceLabel("stagestatus", x.amp_stagestatus) === "Active")
    .flatMap((x) => confStageChecks(cb, x.seq).filter((c) => !c.ok).map((c) => `${x.seq}. ${stageSeed(x.seq).short}: ${c.label}`));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(170px, 100%), 1fr))", gap: 12 }}>
        <Stat label="Registered" value={t.registered} hint={p.amp_targetcapacity ? `Target ${p.amp_targetcapacity}` : undefined} />
        <Stat label="Attended" value={t.present} />
        <Stat label="Revenue" value={money(p, t.revenue)} />
        <Stat label="Actual cost" value={money(p, t.actual)} hint={`Budget ${money(p, t.budget)}`} />
        <Stat label="Net result" value={money(p, t.net)} tone={t.net < 0 ? "danger" : "success"} />
        <Stat label="Follow-ups overdue" value={overdue} tone={overdue ? "danger" : undefined} hint={`${dueToday} due today · ${followups.length} open`} />
      </div>
      {followups.length > 0 && <div><Button onClick={() => nav(`/conf/followups?c=${p.amp_programid}`)}>Open follow-ups</Button></div>}
      <Targets cb={cb} />
      <MarketingCourseCard program={p} editable={!isClosed(cb)} />
      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", alignItems: "start" }}>
        <ConferenceDays cb={cb} />
        <Section title="What is blocking progress">
          {blockers.length ? <ul className="plain-list">{blockers.map((b) => <li key={b}>{b}</li>)}</ul> : <Text>Nothing is blocking the active stages.</Text>}
        </Section>
      </div>
      <Section title="Open assignments">
        <DataTable rows={open} rowKey={(r) => r.amp_assignmentid} empty="No open assignments."
          columns={[
            { key: "n", label: "Action", render: (r) => r.amp_name },
            { key: "s", label: "Stage", render: (r) => lname(r, "stagedefinitionid") },
            { key: "d", label: "Due", render: (r) => <span style={{ color: r.amp_duedate < todayIso() ? tokens.colorPaletteRedForeground1 : undefined }}>{fmtDate(r.amp_duedate)}</span> },
          ]} />
      </Section>
      <Section title="Conference details">
        <EntityForm table="program" record={p} readOnly={isClosed(cb)}
          only={["name", "specialtyid", "city", "targetcapacity", "partnersharetype", "partnersharepercent", "partnershareamount",
            "certificaterule", "printcmehours", "workshopscancontrol", "series"]}
          labels={{ certificaterule: "Certificate rule", workshopscancontrol: "Workshop entry by QR", partnersharetype: "Partner share type", targetcapacity: "Target capacity (expected attendees)" }} /* TODO(BIZ) F3 F4 F5: defaults to confirm */
          onSaved={() => refresh()} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: 12 }}>
          <KV label="Country" value={choiceLabel("country", p.amp_country)} />
          <KV label="Currency" value={p["_transactioncurrencyid_value@OData.Community.Display.V1.FormattedValue"]} />
          <KV label="Partner" value={lname(p, "partnerid")} />
          <KV label="Primary board member" value={lname(p, "primaryboardmemberid")} />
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
          {!isClosed(cb) && <Button onClick={() => setCancel(true)}>Cancel / postpone</Button>}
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

