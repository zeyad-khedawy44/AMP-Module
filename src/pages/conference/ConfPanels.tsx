// Panels of the conference workspace, one per stage (CLAUDE.md §3.3, §4).
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, Switch, Text, tokens,
} from "@fluentui/react-components";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MarketingStudioMonitor } from "../../components/MarketingStudio";
import { RecordLink } from "../Details";
import { DataTable } from "../../components/DataTable";
import { EntityDialog, EntityForm } from "../../components/EntityForm";
import { Section, Stat, StatusBadge, fmtDate, fmtDateTime, useAction } from "../../components/ui";
import { PRODUCTION_CATEGORIES } from "../../lib/conference/config";
import {
  agreeVenue, boothProblems, childFixed, createVenueOption, computeTotals, ensurePermitFeeLine, isProductionLine, lineDone, mdName, money,
  parseSockets, permitOf, setPermitStatus, agreedVenue, type Booth, type ConfBundle,
} from "../../lib/conference/engine";
import { closingReportHtml, downloadHtml, printHtml } from "../../lib/conference/print";
import { create, update } from "../../lib/dv";
import { useRefreshAll } from "../../lib/hooks";
import { bind, C, choiceLabel, lid, lname, type Rec } from "../../lib/model";
import { useSession } from "../../lib/session";
import { ActivityDialog, ActivityList } from "../../components/Activity";
import { Crud, KV, useFeature } from "./common";

export interface PanelProps { cb: ConfBundle; seq: number; canEdit: boolean }

const lbl = (set: string, v: unknown) => choiceLabel(set, v as number);
const stageDefId = (cb: ConfBundle, seq: number) => lid(cb.stages.find((s) => s.seq === seq), "stagedefinitionid");
const ofProgram = (cb: ConfBundle) => (r: Rec) => lid(r, "programid") === cb.program.amp_programid;
const nameFrom = (k: string) => (p: Rec, vals: Record<string, any>) => ({ ...p, amp_name: p.amp_name ?? (vals[k]?.name || vals[k] || undefined) });


// ---- Documents of a stage (links to files in the program's SharePoint folder) ----------------
const STAGE_DOC_TYPES: Record<number, string[]> = {
  1: ["Partner contract"], 5: ["Accreditation certificate"], 6: ["Sponsor contract", "Invoice", "Payment receipt"], 7: ["Badge template", "Certificate template"],
  8: ["Vendor contract", "Quotation"], 9: ["Licence"], 10: ["Quotation", "Purchase order", "Invoice"], 11: ["Floor plan"], 13: ["Closing report", "Invoice", "Payment receipt"],
};
export function StageDocs({ cb, seq, canEdit }: PanelProps) {
  const def = stageDefId(cb, seq);
  const rows = cb.documents.filter((d) => lid(d, "stagedefinitionid") === def);
  const types = STAGE_DOC_TYPES[seq];
  return (
    <Crud title="Documents" table="document" rows={rows} canEdit={canEdit} addLabel="Add document" empty="No documents for this stage."
      columns={[
        { key: "n", label: "Document", render: (r) => <a href={r.amp_url} target="_blank" rel="noreferrer">{r.amp_name}</a> },
        { key: "t", label: "Type", render: (r) => lbl("documenttype", r.amp_documenttype) },
        { key: "d", label: "Added", render: (r) => fmtDateTime(r.createdon) },
      ]}
      form={{
        only: ["name", "documenttype", "url", "notes"], labels: { url: "Link to the file (SharePoint)" },
        fixed: { ...bind("programid", "program", cb.program.amp_programid), ...(def ? bind("stagedefinitionid", "stagedefinition", def) : {}),
          ...(seq === 1 && cb.partner ? bind("partnerid", "partner", cb.partner.amp_partnerid) : {}) },
        extraValidate: (v) => (types && v.documenttype != null && !types.includes(lbl("documenttype", v.documenttype)) && !["Other"].includes(lbl("documenttype", v.documenttype))
          ? `For this stage choose: ${types.join(", ")} or Other.` : undefined),
      }} />
  );
}

// ---- 1 Board ---------------------------------------------------------------------
function BoardPanel({ cb }: PanelProps) {
  const p = cb.partner;
  const visits = cb.visits.filter((v) => lid(v, "partnerid"));
  return (
    <Section title="Partner">
      {p ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: 12 }}>
          <KV label="Partner" value={p.amp_name} /><KV label="Type" value={lname(p, "partnertypeid")} />
          <KV label="Contact person" value={p.amp_contactperson} /><KV label="Country" value={lbl("country", p.amp_country)} />
          <KV label="Partner share" value={cb.program.amp_partnersharepercent != null ? `${cb.program.amp_partnersharepercent}%` : money(cb.program, cb.program.amp_partnershareamount)} />
        </div>
      ) : <Text>No partner linked.</Text>}
      <ActivityList visits={visits} />
    </Section>
  );
}

// ---- 2 Speakers ------------------------------------------------------------------
function FacultyDialog({ cb, row, canEdit, onClose }: { cb: ConfBundle; row: Rec; canEdit: boolean; onClose: () => void }) {
  const [logging, setLogging] = useState(false);
  const refresh = useRefreshAll();
  return (
    <>
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 900, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>{row.amp_name}</DialogTitle>
          <DialogContent>
            <EntityForm table="programinstructor" record={row} only={["role", "confirmationstatus", "workshopid", "needstravel", "fee"]} readOnly={!canEdit || ["confirmationstatus"]}
              lookupFilters={{ workshopid: ofProgram(cb) }}
              submit={async (payload) => { const r = await update("programinstructor", row.amp_programinstructorid, payload); await ensureGuest(cb, { ...row, ...payload }); return r; }}
              onSaved={() => refresh()} />
            <div style={{ height: 12 }} />
            <Section title="Activities" actions={canEdit && <Button size="small" onClick={() => setLogging(true)}>Log activity</Button>}>
              <ActivityList visits={cb.visits.filter((v) => lid(v, "programinstructorid") === row.amp_programinstructorid)} />
            </Section>
          </DialogContent>
          <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
      <ActivityDialog open={logging} onClose={() => setLogging(false)} program={cb.program} regarding={{ kind: "faculty", id: row.amp_programinstructorid }}
        title={`Activity with ${row.amp_name}`} onLogged={() => onClose()} />
    </>
  );
}

/** A speaker or board member who needs travel gets a guest row (CLAUDE.md §6.4). */
async function ensureGuest(cb: ConfBundle, row: Rec) {
  if (!row.amp_needstravel) return;
  const name = lname(row, "personid") || String(row.amp_name ?? "").split(" · ")[0];
  const personId = lid(row, "personid") ?? /\(([^)]+)\)/.exec(String(row["amp_personid@odata.bind"] ?? ""))?.[1];
  if (cb.guests.some((g) => (personId && lid(g, "personid") === personId) || g.amp_name === name)) return;
  const role = lbl("facultyrole", row.amp_role) === "Board member" ? "Board" : "Speaker";
  await create("guest", {
    amp_name: name, ...bind("programid", "program", cb.program.amp_programid), ...(personId ? bind("personid", "person", personId) : {}),
    amp_role: C("guestrole", role), amp_ticketstatus: C("ticketstatus", "Requested"),
  });
}

function SpeakersPanel({ cb, canEdit }: PanelProps) {
  const [open, setOpen] = useState<Rec | null>(null);
  const [newPerson, setNewPerson] = useState(false);
  const refresh = useRefreshAll();
  const counts = ["Invited", "In discussion", "Confirmed", "Declined"].map((k) => [k, cb.faculty.filter((f) => lbl("confirmationstatus", f.amp_confirmationstatus) === k).length] as const);
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(160px, 100%), 1fr))", gap: 12 }}>
        {counts.map(([k, n]) => <Stat key={k} label={k} value={n} tone={k === "Confirmed" ? "success" : k === "Declined" ? "danger" : undefined} />)}
      </div>
      <Crud title="Speakers and board" table="programinstructor" rows={cb.faculty} canEdit={canEdit} addLabel="Invite person" onRow={setOpen}
        search={(r) => [lname(r, "personid"), r.amp_name].join(" ")}
        filters={[
          { key: "role", label: "Role", value: (r) => lbl("facultyrole", r.amp_role) },
          { key: "status", label: "Status", value: (r) => lbl("confirmationstatus", r.amp_confirmationstatus) },
          { key: "ws", label: "Workshop", value: (r) => lname(r, "workshopid") || "Main conference" },
          { key: "travel", label: "Travel", value: (r) => (r.amp_needstravel ? "Needs travel" : "No travel") },
        ]}
        actions={canEdit && <Button size="small" onClick={() => setNewPerson(true)}>New person</Button>}
        empty="No speakers yet. Invite people from People."
        columns={[
          { key: "n", label: "Person", render: (r) => <RecordLink to={lid(r, "personid") && `/people/${lid(r, "personid")}`}>{lname(r, "personid") || r.amp_name}</RecordLink> },
          { key: "r", label: "Role", render: (r) => lbl("facultyrole", r.amp_role) },
          { key: "s", label: "Status", render: (r) => <StatusBadge value={lbl("confirmationstatus", r.amp_confirmationstatus)} /> },
          { key: "w", label: "Workshop", render: (r) => lname(r, "workshopid") },
          { key: "t", label: "Needs travel", render: (r) => (r.amp_needstravel ? "Yes" : "") },
          { key: "f", label: "Fee", render: (r) => (r.amp_fee ? money(cb.program, r.amp_fee) : "") },
        ]}
        form={{
          only: ["personid", "role", "workshopid", "needstravel", "fee"], required: ["role"],
          labels: { personid: "Person (from People)" },
          lookupFilters: { workshopid: ofProgram(cb) },
          extraValidate: (v) => (v.personid && cb.faculty.some((f) => lid(f, "personid") === v.personid.id) ? "This person is already on the conference." : undefined),
          fixed: { ...childFixed(cb.program), amp_confirmationstatus: C("confirmationstatus", "Invited") },
          transform: (p, v) => ({ ...p, amp_name: `${v.personid?.name ?? "Person"} · ${lbl("facultyrole", v.role) || "Speaker"}` }),
          submit: async (payload) => { const r = await create("programinstructor", payload); await ensureGuest(cb, payload); return r; },
        }} />
      {open && <FacultyDialog cb={cb} row={open} canEdit={canEdit} onClose={() => setOpen(null)} />}
      <EntityDialog open={newPerson} title="New speaker" table="person" only={["name", "title", "organization", "email", "phone", "specialtyid"]}
        fixed={{ amp_persontypes: String(C("persontype", "Speaker")) }}
        onClose={() => setNewPerson(false)} onSaved={() => refresh()} />
    </>
  );
}

// ---- 3 Program (agenda) ---------------------------------------------------------------
function ProgramPanel({ cb, canEdit }: PanelProps) {
  const dayOf = (r: Rec) => cb.eventdays.find((d) => d.amp_eventdayid === lid(r, "eventdayid"));
  const rows = [...cb.sessions].sort((a, b) => String(dayOf(a)?.amp_date ?? "").localeCompare(String(dayOf(b)?.amp_date ?? "")) || String(a.amp_start ?? "").localeCompare(String(b.amp_start ?? "")));
  const confirmed = (r: Rec) => ofProgram(cb)(r) && lbl("confirmationstatus", r.amp_confirmationstatus) === "Confirmed";
  return (
    <Crud title="Agenda" table="deliverysession" rows={rows} canEdit={canEdit} addLabel="Add session" empty="No sessions yet. Set the conference days in Venue first if you want to group by day."
      search={(r) => [r.amp_name, r.amp_hall, lname(r, "programinstructorid")].join(" ")}
      filters={[
        { key: "day", label: "Day", value: (r) => dayOf(r)?.amp_label },
        { key: "type", label: "Type", value: (r) => lname(r, "sessiontypeid") },
        { key: "hall", label: "Hall", value: (r) => r.amp_hall },
        { key: "speaker", label: "Speaker", value: (r) => lname(r, "programinstructorid") },
        { key: "ws", label: "Workshop", value: (r) => lname(r, "workshopid") || "Main conference" },
      ]}
      columns={[
        { key: "d", label: "Day", render: (r) => (dayOf(r) ? `${dayOf(r)!.amp_label ?? ""} ${fmtDate(String(dayOf(r)!.amp_date).slice(0, 10))}` : "—") },
        { key: "t", label: "Time", render: (r) => `${r.amp_start ? new Date(r.amp_start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}–${r.amp_end ? new Date(r.amp_end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}` },
        { key: "n", label: "Session", render: (r) => r.amp_name },
        { key: "y", label: "Type", render: (r) => lname(r, "sessiontypeid") },
        { key: "h", label: "Hall", render: (r) => r.amp_hall ?? "" },
        { key: "s", label: "Speaker", render: (r) => lname(r, "programinstructorid") },
        { key: "w", label: "Workshop", render: (r) => lname(r, "workshopid") },
      ]}
      form={{
        only: ["name", "eventdayid", "start", "end", "sessiontypeid", "hall", "programinstructorid", "workshopid"],
        labels: { programinstructorid: "Speaker (confirmed only)" },
        lookupFilters: { eventdayid: ofProgram(cb), workshopid: ofProgram(cb), programinstructorid: confirmed },
        extraValidate: (v) => (v.start && v.end && v.end < v.start ? "End time cannot be before start time." : undefined),
        fixed: { ...bind("programid", "program", cb.program.amp_programid), amp_sessionstatus: C("sessionstatus", "Scheduled") },
      }} />
  );
}

// ---- 4 Workshops ----------------------------------------------------------------------
function WorkshopsPanel({ cb, canEdit }: PanelProps) {
  const refresh = useRefreshAll();
  const { run } = useAction();
  const t = useMemo(() => computeTotals(cb), [cb]);
  const w = (r: Rec) => t.workshops.find((x) => x.w.amp_workshopid === r.amp_workshopid);
  return (
    <>
      <Section>
        <Switch disabled={!canEdit || cb.workshops.length > 0} checked={!!cb.program.amp_noworkshops} label="This conference has no workshops"
          onChange={(_, d) => run(async () => { await update("program", cb.program.amp_programid, { amp_noworkshops: d.checked }); await refresh(); })} />
      </Section>
      <Crud title="Workshops" table="workshop" rows={cb.workshops} canEdit={canEdit && !cb.program.amp_noworkshops} addLabel="Add workshop" empty="No workshops defined."
        columns={[
          { key: "n", label: "Workshop", render: (r) => r.amp_name },
          { key: "d", label: "Day", render: (r) => lname(r, "eventdayid") },
          { key: "h", label: "Hall", render: (r) => r.amp_hall ?? "" },
          { key: "c", label: "Registered / target", render: (r) => `${w(r)?.registered ?? 0} / ${r.amp_targetcapacity ?? "—"}` },
          { key: "sp", label: "Speakers", render: (r) => cb.faculty.filter((f) => lid(f, "workshopid") === r.amp_workshopid).length },
          { key: "fee", label: "Fee", render: (r) => { const p = cb.pricelists.filter((x) => lid(x, "workshopid") === r.amp_workshopid); return p.length ? p.map((x) => money(cb.program, x.amp_fee)).join(" / ") : "—"; } },
          { key: "b", label: "Budget", render: (r) => money(cb.program, w(r)?.budget ?? 0) },
          { key: "rv", label: "Revenue", render: (r) => money(cb.program, w(r)?.revenue ?? 0) },
          { key: "net", label: "Net", render: (r) => money(cb.program, w(r)?.net ?? 0) },
        ]}
        form={{
          only: ["name", "description", "topics", "eventdayid", "start", "end", "hall", "targetcapacity"],
          labels: { description: "Sales description (visible to Marketing and Studio)" },
          lookupFilters: { eventdayid: ofProgram(cb) },
          fixed: childFixed(cb.program),
        }} />
    </>
  );
}

// ---- 5 / 9 Permits -----------------------------------------------------------------
const PERMIT_CHAIN = ["Not started", "Submitted", "Paid", "Obtained"]; // TODO(BIZ) F6/F7: confirm the chain
function PermitPanel({ cb, canEdit, type }: PanelProps & { type: "Accreditation" | "Licence" }) {
  const permit = permitOf(cb, type);
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  if (!permit) {
    return (
      <Section title={type}>
        <Text>No {type.toLowerCase()} record yet.</Text>
        {canEdit && <Button appearance="primary" disabled={busy} onClick={() => run(async () => {
          await create("permit", { amp_name: `${cb.program.amp_programcode ?? cb.program.amp_name} · ${type}`, ...childFixed(cb.program), amp_permittype: C("permittype", type), amp_permitstatus: C("permitstatus", "Not started") });
          await refresh();
        })}>Start {type.toLowerCase()}</Button>}
      </Section>
    );
  }
  const status = lbl("permitstatus", permit.amp_permitstatus);
  const next = PERMIT_CHAIN[PERMIT_CHAIN.indexOf(status) + 1];
  return (
    <Section title={<>{type} <StatusBadge value={status} /></>}
      actions={canEdit && <>
        {next && <Button appearance="primary" disabled={busy} onClick={() => run(async () => { await setPermitStatus(cb, permit, next); await refresh(); }, `Marked ${next}`)}>Mark {next}</Button>}
        {status !== "Rejected" && status !== "Obtained" && <Button disabled={busy} onClick={() => run(async () => { await setPermitStatus(cb, permit, "Rejected"); await refresh(); })}>Rejected</Button>}
        {status === "Rejected" && <Button disabled={busy} onClick={() => run(async () => { await setPermitStatus(cb, permit, "Submitted"); await refresh(); })}>Resubmit</Button>}
      </>}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(160px, 100%), 1fr))", gap: 12 }}>
        <KV label="Submitted on" value={fmtDate(permit.amp_submittedon)} /><KV label="Paid on" value={fmtDate(permit.amp_paidon)} /><KV label="Obtained on" value={fmtDate(permit.amp_obtainedon)} />
      </div>
      <EntityForm table="permit" record={permit} only={["issuingbodyid", ...(type === "Accreditation" ? ["hours"] : []), "fee", "reference"]} readOnly={!canEdit}
        labels={{ fee: "Fee (creates a budget line)" }}
        submit={async (payload) => { const r = await update("permit", permit.amp_permitid, payload); await ensurePermitFeeLine(cb, { ...permit, ...payload }); return r; }}
        onSaved={() => refresh()} />
    </Section>
  );
}

// ---- 6 Sponsors ------------------------------------------------------------------------
function SponsorDialog({ cb, row, canEdit, onClose }: { cb: ConfBundle; row: Rec; canEdit: boolean; onClose: () => void }) {
  const [logging, setLogging] = useState(false);
  const refresh = useRefreshAll();
  const needsVenue = useFeature("amp_BoothNeedsVenueArea", true);
  const ven = agreedVenue(cb);
  const areaOk = !!ven && Number(ven.amp_expowidth) > 0 && Number(ven.amp_expodepth) > 0;
  const lockBooth = needsVenue && !areaOk;
  return (
    <>
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 900, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>{lname(row, "sponsorid") || row.amp_name}</DialogTitle>
          <DialogContent>
            {lockBooth && <Text block style={{ color: tokens.colorPaletteDarkOrangeForeground1, marginBottom: 8 }}>Booth size is locked until the agreed venue has exhibition area dimensions.</Text>}
            <EntityForm table="sponsorship" record={row} only={["sponsorpackageid", "boothwidth", "boothdepth", "needspower", "amountreceived"]}
              readOnly={!canEdit ? true : ["amountreceived", ...(lockBooth ? ["boothwidth", "boothdepth"] : [])]}
              lookupFilters={{ sponsorpackageid: ofProgram(cb) }}
              transform={(p, v) => {
                const pkg = cb.packages.find((x) => x.amp_sponsorpackageid === v.sponsorpackageid?.id);
                return pkg && !lockBooth && !v.boothwidth && !v.boothdepth ? { ...p, amp_boothwidth: pkg.amp_boothwidth, amp_boothdepth: pkg.amp_boothdepth } : p;
              }}
              onSaved={() => refresh()} />
            <div style={{ height: 12 }} />
            <Section title={<>Activities <StatusBadge value={lbl("sponsorshipstatus", row.amp_sponsorshipstatus)} /></>} actions={canEdit && <Button size="small" onClick={() => setLogging(true)}>Log activity</Button>}>
              <ActivityList visits={cb.visits.filter((v) => lid(v, "sponsorshipid") === row.amp_sponsorshipid)} />
            </Section>
          </DialogContent>
          <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
      <ActivityDialog open={logging} onClose={() => setLogging(false)} program={cb.program} regarding={{ kind: "sponsorship", id: row.amp_sponsorshipid }}
        title={`Activity with ${lname(row, "sponsorid")}`} onLogged={() => onClose()} />
    </>
  );
}

const weekOf = (d: string) => { const x = new Date(d + "T00:00:00"); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
function SponsorsPanel({ cb, canEdit }: PanelProps) {
  const [open, setOpen] = useState<Rec | null>(null);
  const confirmed = cb.sponsorships.filter((x) => lbl("sponsorshipstatus", x.amp_sponsorshipstatus) === "Confirmed");
  const total = confirmed.reduce((a, x) => a + Number(x.amp_amount ?? 0), 0);
  const byWeek = new Map<string, number>();
  confirmed.forEach((x) => { if (x.amp_confirmedon) { const w = weekOf(String(x.amp_confirmedon).slice(0, 10)); byWeek.set(w, (byWeek.get(w) ?? 0) + Number(x.amp_amount ?? 0)); } });
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(170px, 100%), 1fr))", gap: 12 }}>
        <Stat label="Sponsors" value={cb.sponsorships.length} />
        <Stat label="Confirmed" value={confirmed.length} tone="success" />
        <Stat label="Confirmed amount" value={money(cb.program, total)} />
        <Stat label="Received" value={money(cb.program, cb.sponsorships.reduce((a, x) => a + Number(x.amp_amountreceived ?? 0), 0))} />
        <Stat label="Still open" value={cb.sponsorships.filter((x) => !["Confirmed", "Declined"].includes(lbl("sponsorshipstatus", x.amp_sponsorshipstatus))).length} tone="warning" />
      </div>
      <Crud title="Sponsors" table="sponsorship" rows={cb.sponsorships} canEdit={canEdit} addLabel="Add sponsor" onRow={setOpen}
        search={(r) => [lname(r, "sponsorid"), r.amp_name].join(" ")}
        filters={[
          { key: "status", label: "Status", value: (r) => lbl("sponsorshipstatus", r.amp_sponsorshipstatus) },
          { key: "src", label: "Source", value: (r) => lbl("sponsorshipsource", r.amp_source) },
          { key: "pkg", label: "Package", value: (r) => lname(r, "sponsorpackageid") },
          { key: "booth", label: "Booth", value: (r) => (r.amp_boothx != null ? "Placed on floor plan" : r.amp_boothwidth ? "Size set, not placed" : "No booth size") },
          { key: "conf", label: "Confirmed on", kind: "date", value: (r) => r.amp_confirmedon },
        ]}
        empty="No sponsors yet. Sponsors from earlier conferences are loaded when a conference is created."
        columns={[
          { key: "a", label: "Sponsor", render: (r) => <RecordLink to={lid(r, "sponsorid") && `/people/${lid(r, "sponsorid")}`}>{lname(r, "sponsorid")}</RecordLink> },
          { key: "s", label: "Status", render: (r) => <StatusBadge value={lbl("sponsorshipstatus", r.amp_sponsorshipstatus)} /> },
          { key: "src", label: "Source", render: (r) => lbl("sponsorshipsource", r.amp_source) },
          { key: "p", label: "Package", render: (r) => lname(r, "sponsorpackageid") },
          { key: "m", label: "Amount", render: (r) => (r.amp_amount ? money(cb.program, r.amp_amount) : "") },
          { key: "c", label: "Confirmed on", render: (r) => fmtDate(r.amp_confirmedon) },
          { key: "b", label: "Booth (m)", render: (r) => (r.amp_boothwidth ? `${r.amp_boothwidth} × ${r.amp_boothdepth}` : "") },
        ]}
        form={{
          only: ["sponsorid", "sponsorpackageid"], labels: { sponsorid: "Sponsor" }, lookupFilters: { sponsorpackageid: ofProgram(cb) },
          extraValidate: (v) => (v.sponsorid && cb.sponsorships.some((x) => lid(x, "sponsorid") === v.sponsorid.id) ? "This sponsor is already on the conference." : undefined),
          fixed: { ...childFixed(cb.program), amp_source: C("sponsorshipsource", "New"), amp_sponsorshipstatus: C("sponsorshipstatus", "Not contacted") },
          transform: (p, v) => ({ ...p, amp_name: `${v.sponsorid?.name ?? "Sponsor"}` }),
        }} />
      <Section title="Confirmed amount by week">
        <DataTable rows={[...byWeek.entries()].sort().map(([w, n]) => ({ w, n }))} rowKey={(r) => r.w} empty="Nothing confirmed yet."
          columns={[{ key: "w", label: "Week of", render: (r) => fmtDate(r.w) }, { key: "n", label: "Confirmed", render: (r) => money(cb.program, r.n) }]} />
      </Section>
      <Crud title="Packages" table="sponsorpackage" rows={cb.packages} canEdit={canEdit} addLabel="Add package" empty="No packages yet. Add a package with its price and booth size." /* TODO(BIZ): packages, prices and booth sizes */
        columns={[
          { key: "n", label: "Package", render: (r) => r.amp_name }, { key: "p", label: "Price", render: (r) => money(cb.program, r.amp_price) },
          { key: "b", label: "Booth area (m)", render: (r) => (r.amp_boothwidth ? `${r.amp_boothwidth} × ${r.amp_boothdepth}` : "") },
          { key: "q", label: "Available", render: (r) => r.amp_quantityavailable ?? "" },
          { key: "s", label: "Sold", render: (r) => confirmed.filter((x) => lid(x, "sponsorpackageid") === r.amp_sponsorpackageid).length },
        ]}
        form={{ only: ["name", "price", "boothwidth", "boothdepth", "benefits", "quantityavailable"], fixed: childFixed(cb.program) }} />
      {open && <SponsorDialog cb={cb} row={open} canEdit={canEdit} onClose={() => setOpen(null)} />}
    </>
  );
}

// ---- 7 Registration (price list; the desk is on its own page) --------------------------------
function RegistrationPanel({ cb, canEdit }: PanelProps) {
  const nav = useNavigate();
  const t = computeTotals(cb);
  const cap = cb.program.amp_targetcapacity;
  const pct = (n: number) => (cap ? `${Math.round((n / cap) * 100)}% of ${cap}` : "No target capacity");
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(170px, 100%), 1fr))", gap: 12 }}>
        <Stat label="Registered" value={t.registered} hint={pct(t.registered)} />
        <Stat label="Paid" value={cb.registrations.filter((r) => lbl("registrationpaymentstatus", r.amp_paymentstatus) === "Paid").length} />
        <Stat label="Present" value={t.present} hint={pct(t.present)} tone="success" />
        <Stat label="Registration revenue" value={money(cb.program, t.regRevenue)} />
      </div>
      <Crud title="Price list" table="pricelist" rows={cb.pricelists} canEdit={canEdit} addLabel="Add fee" empty="No fees yet. Add at least the conference fee."
        actions={<Button size="small" onClick={() => nav(`/conf/registration?c=${cb.program.amp_programid}`)}>Open registration desk</Button>}
        columns={[
          { key: "w", label: "For", render: (r) => lname(r, "workshopid") || "Conference" },
          { key: "c", label: "Attendee category", render: (r) => lname(r, "categoryid") || "All" },
          { key: "f", label: "Fee", render: (r) => money(cb.program, r.amp_fee) },
          { key: "g", label: "Group offer", render: (r) => (r.amp_groupmin ? `${r.amp_groupdiscount ?? 0}% from ${r.amp_groupmin} people` : "") },
          { key: "r", label: "Combined booking", render: (r) => lbl("combinedrule", r.amp_combinedrule) },
        ]}
        form={{
          only: ["workshopid", "categoryid", "fee", "groupmin", "groupdiscount", "combinedrule"], required: ["fee"],
          labels: { workshopid: "Workshop (blank = conference fee)" }, lookupFilters: { workshopid: ofProgram(cb) },
          extraValidate: (v) => (cb.pricelists.some((x) => (lid(x, "workshopid") ?? null) === (v.workshopid?.id ?? null) && (lid(x, "categoryid") ?? null) === (v.categoryid?.id ?? null))
            ? "A fee for this item and category already exists; edit it instead." : undefined),
          fixed: { ...childFixed(cb.program), amp_combinedrule: C("combinedrule", "Add fees") },
          transform: (p, v) => ({ ...p, amp_name: `${v.workshopid?.name ?? "Conference"} · ${v.categoryid?.name ?? "All"}` }),
        }} />
    </>
  );
}

// ---- 8 Venue ----------------------------------------------------------------------------
function VenueDialog({ cb, row, canEdit, onClose }: { cb: ConfBundle; row: Rec; canEdit: boolean; onClose: () => void }) {
  const s = useSession();
  const [logging, setLogging] = useState(false);
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const status = lbl("venueoptionstatus", row.amp_optionstatus);
  return (
    <>
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 900, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>{row.amp_name} <StatusBadge value={status} /></DialogTitle>
          <DialogContent>
            <EntityForm table="venueoption" record={row} only={["name", "venueid", "contactpersonid", "price", "hallwidth", "halldepth", "expowidth", "expodepth", "sockets", "optionstatus"]}
              labels={{ sockets: "Power socket positions — JSON list of [x, y] in metres, e.g. [[0,5],[20,5]]" }} readOnly={!canEdit}
              extraValidate={(v) => { try { if (v.sockets) JSON.parse(v.sockets); return undefined; } catch { return "Socket positions must be a JSON list such as [[0,5],[20,5]]."; } }}
              onSaved={() => refresh()} />
            <div style={{ height: 12 }} />
            <Section title="Activities with the contact person" actions={canEdit && <Button size="small" onClick={() => setLogging(true)}>Log activity</Button>}>
              <ActivityList visits={cb.visits.filter((v) => lid(v, "venueoptionid") === row.amp_venueoptionid)} />
            </Section>
          </DialogContent>
          <DialogActions>
            {canEdit && status !== "Agreed" && <Button appearance="primary" disabled={busy} onClick={() => run(async () => { await agreeVenue(s, cb, row); await refresh(); onClose(); }, "Venue agreed")}>Agree this venue</Button>}
            <Button onClick={onClose}>Close</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
      <ActivityDialog open={logging} onClose={() => setLogging(false)} program={cb.program} regarding={{ kind: "venueoption", id: row.amp_venueoptionid }} title={`Activity — ${row.amp_name}`} onLogged={() => onClose()} />
    </>
  );
}

function VenuePanel({ cb, canEdit }: PanelProps) {
  const [open, setOpen] = useState<Rec | null>(null);
  return (
    <>
      <Crud title="Venue options" table="venueoption" rows={cb.venueoptions} canEdit={canEdit} addLabel="Add venue option" onRow={setOpen}
        columns={[
          { key: "n", label: "Option", render: (r) => r.amp_name }, { key: "v", label: "Venue", render: (r) => <RecordLink to={lid(r, "venueid") && `/venues/${lid(r, "venueid")}`}>{lname(r, "venueid")}</RecordLink> },
          { key: "c", label: "Contact", render: (r) => lname(r, "contactpersonid") }, { key: "p", label: "Price", render: (r) => money(cb.program, r.amp_price) },
          { key: "h", label: "Hall (m)", render: (r) => (r.amp_hallwidth ? `${r.amp_hallwidth} × ${r.amp_halldepth}` : "") },
          { key: "e", label: "Exhibition (m)", render: (r) => (r.amp_expowidth ? `${r.amp_expowidth} × ${r.amp_expodepth}` : "") },
          { key: "s", label: "Status", render: (r) => <StatusBadge value={lbl("venueoptionstatus", r.amp_optionstatus)} /> },
        ]}
        form={{
          only: ["name", "venueid", "contactpersonid", "price", "hallwidth", "halldepth", "expowidth", "expodepth"], required: ["venueid"],
          labels: { contactpersonid: "Contact person (blank = the venue's)" },
          fixed: { ...childFixed(cb.program), amp_optionstatus: C("venueoptionstatus", "Considering") },
          submit: (payload) => createVenueOption(payload),
        }} />
      <Section title="Target capacity">
        <Text size={200}>No capacity limit: target capacity drives catering, badges, giveaways and production quantities and never blocks a registration.</Text>
        <EntityForm table="program" record={cb.program} only={["targetcapacity", "city"]} readOnly={!canEdit} onSaved={() => undefined} />
      </Section>
      {open && <VenueDialog cb={cb} row={open} canEdit={canEdit} onClose={() => setOpen(null)} />}
    </>
  );
}

// ---- 10 Production -------------------------------------------------------------------------
export function budgetLineColumns(cb: ConfBundle) {
  const doneStyle = (r: Rec) => (lineDone(r) ? { fontWeight: 600 } : { color: tokens.colorNeutralForeground3, fontStyle: "italic" as const });
  return [
    { key: "n", label: "Item", render: (r: Rec) => <span style={doneStyle(r)}>{lineDone(r) ? "✔ " : "○ "}{r.amp_name}</span> },
    { key: "c", label: "Category", render: (r: Rec) => lname(r, "costcategoryid") },
    { key: "w", label: "Workshop", render: (r: Rec) => lname(r, "workshopid") },
    { key: "v", label: "Vendor", render: (r: Rec) => <RecordLink to={lid(r, "vendorid") && `/people/${lid(r, "vendorid")}`}>{lname(r, "vendorid")}</RecordLink> },
    { key: "b", label: "Budget", render: (r: Rec) => money(cb.program, r.amp_budgetamount), sortValue: (r: Rec) => Number(r.amp_budgetamount ?? 0) },
    { key: "a", label: "Actual", render: (r: Rec) => (r.amp_actualamount != null ? money(cb.program, r.amp_actualamount) : "—"), sortValue: (r: Rec) => Number(r.amp_actualamount ?? 0) },
    { key: "s", label: "Status", render: (r: Rec) => <StatusBadge value={lbl("linestatus", r.amp_linestatus) || "Planned"} /> },
    { key: "p", label: "Payment", render: (r: Rec) => lbl("linepaymentstatus", r.amp_paymentstatus) },
    { key: "d", label: "Due", render: (r: Rec) => fmtDate(r.amp_duedate) },
  ];
}
export const budgetLineForm = (cb: ConfBundle, onlyCats?: string[]) => ({
  only: ["name", "costcategoryid", "producttypeid", "workshopid", "vendorid", "quantity", "unitprice", "budgetamount", "actualamount", "linestatus", "duedate", "guestid"],
  required: ["costcategoryid", "budgetamount"],
  lookupFilters: {
    workshopid: ofProgram(cb), guestid: ofProgram(cb),
    ...(onlyCats ? { costcategoryid: (r: Rec) => onlyCats.includes(r.amp_name) } : {}),
  },
  fixed: { ...childFixed(cb.program), amp_paymentstatus: C("linepaymentstatus", "Unpaid") },
  transform: (p: Rec, v: Record<string, any>) => {
    const out = { ...p };
    if (v.quantity && v.unitprice && !v.budgetamount) out.amp_budgetamount = Number(v.quantity) * Number(v.unitprice);
    if (v.linestatus != null) out.amp_isdone = ["Contracted", "Ordered", "Delivered", "Paid"].includes(lbl("linestatus", v.linestatus));
    if (!out.amp_linestatus && !p.amp_budgetlineid && v.linestatus == null) out.amp_linestatus = C("linestatus", "Planned");
    return out;
  },
});

function ProductionPanel({ cb, canEdit }: PanelProps) {
  const lines = cb.budgetlines.filter((l) => isProductionLine(cb, l));
  return (
    <Crud title={`Production items (${lines.filter(lineDone).length}/${lines.length} done)`} table="budgetline" rows={lines} canEdit={canEdit} addLabel="Add production item"
      search={(r) => [r.amp_name, lname(r, "vendorid"), lname(r, "producttypeid")].join(" ")}
      filters={[
        { key: "pt", label: "Product type", value: (r) => lname(r, "producttypeid") },
        { key: "status", label: "Status", value: (r) => lbl("linestatus", r.amp_linestatus) },
        { key: "done", label: "Done", value: (r) => (lineDone(r) ? "Done" : "Plan only"), order: ["Done", "Plan only"] },
        { key: "vendor", label: "Vendor", value: (r) => lname(r, "vendorid") },
      ]}
      empty="No production items yet." columns={budgetLineColumns(cb)} form={budgetLineForm(cb, PRODUCTION_CATEGORIES)} />
  );
}

// ---- 11 Logistics: floor plan and guests ------------------------------------------------------
function FloorPlan({ cb, canEdit }: PanelProps) {
  const ven = agreedVenue(cb);
  const W = Number(ven?.amp_expowidth ?? 0), D = Number(ven?.amp_expodepth ?? 0);
  const sockets = parseSockets(ven?.amp_sockets);
  const confirmed = cb.sponsorships.filter((x) => lbl("sponsorshipstatus", x.amp_sponsorshipstatus) === "Confirmed");
  const booths: Booth[] = confirmed.filter((x) => x.amp_boothx != null && x.amp_boothy != null).map((x) => ({
    id: x.amp_sponsorshipid, name: lname(x, "sponsorid") || x.amp_name, x: Number(x.amp_boothx), y: Number(x.amp_boothy),
    w: Number(x.amp_boothwidth ?? 0), d: Number(x.amp_boothdepth ?? 0), power: !!x.amp_needspower,
  }));
  const [sel, setSel] = useState<string>("");
  const cur = confirmed.find((x) => x.amp_sponsorshipid === sel);
  const [pos, setPos] = useState({ x: "", y: "" });
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [warn, setWarn] = useState<string[]>([]);
  if (!ven || !W || !D) return <Section title="Floor plan"><Text>Agree a venue with exhibition area dimensions first (stage 8).</Text></Section>;
  const scale = Math.min(720 / W, 420 / D);
  const place = () => run(async () => {
    if (!cur) throw new Error("Choose a sponsor");
    const b: Booth = { id: cur.amp_sponsorshipid, name: lname(cur, "sponsorid") || cur.amp_name, x: Number(pos.x), y: Number(pos.y), w: Number(cur.amp_boothwidth ?? 0), d: Number(cur.amp_boothdepth ?? 0), power: !!cur.amp_needspower };
    if (!(b.w > 0 && b.d > 0)) throw new Error("Enter the booth width and depth on the sponsorship first");
    const { errors, warnings } = boothProblems(b, booths, W, D, sockets);
    if (errors.length) throw new Error(errors.join("; "));
    setWarn(warnings);
    await update("sponsorship", b.id, { amp_boothx: b.x, amp_boothy: b.y });
    await refresh();
  }, "Booth placed");
  return (
    <Section title={`Floor plan — exhibition area ${W} × ${D} m`}>
      <svg width={W * scale + 2} height={D * scale + 2} style={{ background: tokens.colorNeutralBackground3, border: `1px solid ${tokens.colorNeutralStroke1}` }}>
        {booths.map((b) => (
          <g key={b.id} onClick={() => { setSel(b.id); setPos({ x: String(b.x), y: String(b.y) }); }} style={{ cursor: "pointer" }}>
            <rect x={b.x * scale + 1} y={b.y * scale + 1} width={b.w * scale} height={b.d * scale} fill={sel === b.id ? "#c98b5f" : "#e4c4a8"} stroke="#8a4b2a" />
            <text x={b.x * scale + 4} y={b.y * scale + 14} fontSize={11}>{b.name}</text>
          </g>
        ))}
        {sockets.map(([x, y], i) => <circle key={i} cx={x * scale + 1} cy={y * scale + 1} r={4} fill="#0078d4"><title>Power socket ({x}, {y})</title></circle>)}
      </svg>
      <Text size={200}>Blue dots are power sockets. Positions are in metres from the top-left corner.</Text>
      {canEdit && (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <Field label="Sponsor">
            <Dropdown value={cur ? lname(cur, "sponsorid") || cur.amp_name : ""} selectedOptions={sel ? [sel] : []} onOptionSelect={(_, d) => {
              const r = confirmed.find((x) => x.amp_sponsorshipid === d.optionValue);
              setSel(d.optionValue ?? ""); setPos({ x: String(r?.amp_boothx ?? ""), y: String(r?.amp_boothy ?? "") });
            }}>
              {confirmed.map((x) => <Option key={x.amp_sponsorshipid} value={x.amp_sponsorshipid} text={lname(x, "sponsorid") || x.amp_name}>{`${lname(x, "sponsorid") || x.amp_name} (${x.amp_boothwidth ?? "?"} × ${x.amp_boothdepth ?? "?"} m)`}</Option>)}
            </Dropdown>
          </Field>
          <Field label="x (m)"><Input type="number" value={pos.x} onChange={(_, d) => setPos({ ...pos, x: d.value })} style={{ width: 90 }} /></Field>
          <Field label="y (m)"><Input type="number" value={pos.y} onChange={(_, d) => setPos({ ...pos, y: d.value })} style={{ width: 90 }} /></Field>
          <Button appearance="primary" disabled={busy || !sel || pos.x === "" || pos.y === ""} onClick={place}>Place booth</Button>
        </div>
      )}
      {warn.map((w) => <Text key={w} style={{ color: tokens.colorPaletteDarkOrangeForeground1 }}>{w}</Text>)}
      <Text size={200}>{confirmed.length - booths.length} confirmed sponsor(s) not placed yet.</Text>
    </Section>
  );
}

function LogisticsPanel(p: PanelProps) {
  const { cb, canEdit } = p;
  return (
    <>
      <FloorPlan {...p} />
      <Crud title="Guests and organising team — travel and accommodation" table="guest" rows={cb.guests} canEdit={canEdit} addLabel="Add guest or team member" empty="No guests or organising team yet. Add each one with their role; speakers who need travel are added automatically."
        search={(r) => [r.amp_name, r.amp_email, r.amp_phone, lname(r, "personid"), r.amp_from, lname(r, "hotelid")].join(" ")}
        filters={[
          { key: "role", label: "Role", value: (r) => lbl("guestrole", r.amp_role) },
          { key: "ticket", label: "Ticket", value: (r) => lbl("ticketstatus", r.amp_ticketstatus) },
          { key: "hotel", label: "Hotel", value: (r) => lname(r, "hotelid") },
          { key: "arr", label: "Arrival", kind: "date", value: (r) => r.amp_arrival },
        ]}
        columns={[
          { key: "n", label: "Name", render: (r) => (lid(r, "personid") ? <RecordLink to={`/people/${lid(r, "personid")}`}>{r.amp_name}</RecordLink> : r.amp_name) }, { key: "r", label: "Role", render: (r) => lbl("guestrole", r.amp_role) },
          { key: "ph", label: "Phone", render: (r) => r.amp_phone ?? "" },
          { key: "a", label: "Arrival", render: (r) => fmtDate(r.amp_arrival) }, { key: "d", label: "Departure", render: (r) => fmtDate(r.amp_departure) },
          { key: "t", label: "Ticket", render: (r) => <StatusBadge value={lbl("ticketstatus", r.amp_ticketstatus)} /> },
          { key: "h", label: "Hotel", render: (r) => <RecordLink to={lid(r, "hotelid") && `/venues/${lid(r, "hotelid")}`}>{lname(r, "hotelid")}</RecordLink> }, { key: "nt", label: "Nights", render: (r) => r.amp_nights ?? "" },
        ]}
        form={{
          labels: { name: "Full name", personid: "Already in People (optional)" },
          only: ["name", "role", "email", "phone", "personid", "from", "arrival", "departure", "transporttypeid", "transportdetails", "ticketstatus", "hotelid", "roomtypeid"],
          fixed: bind("programid", "program", cb.program.amp_programid),
          extraValidate: (v) => (v.arrival && v.departure && v.departure < v.arrival ? "Departure cannot be before arrival." : undefined),
          transform: (pl, v) => ({ ...pl, ...(v.arrival && v.departure ? { amp_nights: Math.round((Date.parse(v.departure) - Date.parse(v.arrival)) / 86_400_000) } : {}) }),
        }} />
    </>
  );
}

// ---- 12 Marketing & Studio ---------------------------------------------------------------------
// Campaign data lives on the program. Marketing and Studio link their own records to the program by lookup;
// the "to date" actuals are filled from the Marketing app (flow, TODO(DEV)) and can be corrected here.
function MarketingPanel({ cb, canEdit }: PanelProps) {
  const p = cb.program;
  const refresh = useRefreshAll();
  return (
    <>
      <MarketingStudioMonitor program={p} />
      <Section title="Campaign">
        <EntityForm table="program" record={p} readOnly={!canEdit}
          only={["campaignname", "marketingbudget", "leadtarget", "registrationtarget", "campaignstartdate", "campaigndurationdays"]}
          onSaved={() => refresh()} />
      </Section>
      <Section title="Actuals to date">
        <EntityForm table="program" record={p} readOnly={!canEdit}
          only={["marketingspend", "leadsactual", "registrationsactual", "unlinkedleads", "marketingactualson"]}
          onSaved={() => refresh()} />
        <Text size={200}>These figures will be filled automatically from the Marketing app once its tables are linked to the program.</Text>{/* TODO(DEV): Marketing app flow */}
      </Section>
    </>
  );
}

// ---- 13 Financial close ------------------------------------------------------------------------
function ClosePanel({ cb, canEdit }: PanelProps) {
  const t = computeTotals(cb);
  const [rec, setRec] = useState(false);
  const refresh = useRefreshAll();
  const html = () => closingReportHtml(cb);
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(170px, 100%), 1fr))", gap: 12 }}>
        <Stat label="Revenue" value={money(cb.program, t.revenue)} hint={cb.program.amp_targetrevenue ? `Target ${money(cb.program, cb.program.amp_targetrevenue)}` : undefined} />
        <Stat label="Actual cost" value={money(cb.program, t.actual)} hint={`Budget ${money(cb.program, t.budget)}`} />
        <Stat label="Partner share" value={money(cb.program, t.share)} />
        <Stat label="Net result" value={money(cb.program, t.net)} tone={t.net < 0 ? "danger" : "success"} />
      </div>
      <Section title="Closing report" actions={<>
        <Button onClick={() => printHtml(html())}>Print / save as PDF</Button>
        <Button onClick={() => downloadHtml(`Closing report ${cb.program.amp_programcode ?? ""}.html`, html())}>Download</Button>
        {canEdit && <Button appearance="primary" onClick={() => setRec(true)}>Record issued report</Button>}
      </>}>
        <Text>Print the report to PDF, save it in the conference's SharePoint folder, then record its link here to issue it.</Text>
      </Section>
      <EntityDialog open={rec} title="Record closing report" table="document" only={["name", "url", "notes"]} labels={{ url: "Link to the PDF (SharePoint)" }}
        fixed={{ ...bind("programid", "program", cb.program.amp_programid), ...bind("stagedefinitionid", "stagedefinition", stageDefId(cb, 13)!), amp_documenttype: C("documenttype", "Closing report") }}
        onClose={() => setRec(false)} onSaved={() => refresh()} />
    </>
  );
}

export function ConfStagePanel(p: PanelProps) {
  switch (p.seq) {
    case 1: return <BoardPanel {...p} />;
    case 2: return <SpeakersPanel {...p} />;
    case 3: return <ProgramPanel {...p} />;
    case 4: return <WorkshopsPanel {...p} />;
    case 5: return <PermitPanel {...p} type="Accreditation" />;
    case 6: return <SponsorsPanel {...p} />;
    case 7: return <RegistrationPanel {...p} />;
    case 8: return <VenuePanel {...p} />;
    case 9: return <PermitPanel {...p} type="Licence" />;
    case 10: return <ProductionPanel {...p} />;
    case 11: return <LogisticsPanel {...p} />;
    case 12: return <MarketingPanel {...p} />;
    case 13: return <ClosePanel {...p} />;
    default: return null;
  }
}

export { mdName };
