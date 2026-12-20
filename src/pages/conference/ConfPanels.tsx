// Panels of the conference workspace, one per stage (CLAUDE.md §3.3, §4; review of Recording 1: R1–R14).
import {
  Badge, Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, Switch, Text, Textarea, tokens,
} from "@fluentui/react-components";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MarketingStudioMonitor } from "../../components/MarketingStudio";
import { RecordLink } from "../Details";
import { DataTable } from "../../components/DataTable";
import { EntityDialog, EntityForm, FieldInput, type EntityFormProps } from "../../components/EntityForm";
import { Section, Stat, StatusBadge, fmtDate, fmtDateTime, useAction } from "../../components/ui";
import { PRODUCTION_CATEGORIES } from "../../lib/conference/config";
import {
  addPotentialSponsors, agreeVenue, boothProblems, canValidateFinance, childFixed, createVenueOption, computeTotals, ensurePermitFeeLine, ensurePersonType,
  financeCheckSponsorship, isBoardRow, isProductionLine, isRemoved, isSharePointLink, isSpeakerRole, lineDone, mdName, money, paidByCurrency,
  parseSockets, permitOf, removeSpeaker, setPermitStatus, agreedVenue, sponsorHistory, stageDocTypes, SHAREPOINT_MSG, type Booth, type ConfBundle, type SponsorHistory,
} from "../../lib/conference/engine";
import { closingReportHtml, downloadHtml, printHtml } from "../../lib/conference/print";
import { create, remove, update } from "../../lib/dv";
import { useRefreshAll } from "../../lib/hooks";
import { bind, C, choiceLabel, field, lid, lname, type Rec } from "../../lib/model";
import { useSession } from "../../lib/session";
import { ActivityDialog, ActivityList } from "../../components/Activity";
import { Crud, KV, useConfRef, useConfSettings, useFeature } from "./common";

export interface PanelProps { cb: ConfBundle; seq: number; canEdit: boolean }

const lbl = (set: string, v: unknown) => choiceLabel(set, v as number);
const stageDefId = (cb: ConfBundle, seq: number) => lid(cb.stages.find((s) => s.seq === seq), "stagedefinitionid");
const ofProgram = (cb: ConfBundle) => (r: Rec) => lid(r, "programid") === cb.program.amp_programid;
const nameFrom = (k: string) => (p: Rec, vals: Record<string, any>) => ({ ...p, amp_name: p.amp_name ?? (vals[k]?.name || vals[k] || undefined) });
const grid = (min = 180) => ({ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))`, gap: 12 }) as const;
const spLink = (v: unknown) => (v ? <a href={String(v)} target="_blank" rel="noreferrer">Open</a> : "");
/** A SharePoint link field is optional, but when filled it must be a SharePoint link. */
const spCheck = (v: unknown) => (v && !isSharePointLink(v) ? SHAREPOINT_MSG : undefined);

/** Small confirmation dialog for deleting a row. */
function ConfirmDialog({ text, onConfirm, onClose }: { text: string; onConfirm: () => Promise<void>; onClose: () => void }) {
  const { busy, run } = useAction();
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 480 }}>
        <DialogBody>
          <DialogTitle>Please confirm</DialogTitle>
          <DialogContent><Text>{text}</Text></DialogContent>
          <DialogActions>
            <Button onClick={onClose} disabled={busy}>Cancel</Button>
            <Button appearance="primary" disabled={busy} onClick={() => run(async () => { await onConfirm(); onClose(); }, "Removed")}>Remove</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

// ---- Documents of a stage (SharePoint links; types limited per stage, R6) ----------------------
export function StageDocs({ cb, seq, canEdit }: PanelProps) {
  const { ref } = useConfRef();
  const def = stageDefId(cb, seq);
  const rows = cb.documents.filter((d) => lid(d, "stagedefinitionid") === def);
  const types = stageDocTypes(ref?.stages.find((d) => d.amp_stagedefinitionid === def), seq);
  return (
    <Crud title="Documents" table="document" rows={rows} canEdit={canEdit} addLabel="Add document" empty="No documents for this stage." filterKey={`docs:${seq}`}
      columns={[
        { key: "n", label: "Document", render: (r) => <a href={r.amp_url} target="_blank" rel="noreferrer">{r.amp_name}</a> },
        { key: "t", label: "Type", render: (r) => lbl("documenttype", r.amp_documenttype) },
        { key: "d", label: "Added", render: (r) => fmtDateTime(r.createdon) },
      ]}
      form={{
        only: ["name", "documenttype", "url", "notes"], labels: { url: "SharePoint link to the file" },
        choiceFilters: { documenttype: (l) => types.includes(l) },
        fixed: { ...bind("programid", "program", cb.program.amp_programid), ...(def ? bind("stagedefinitionid", "stagedefinition", def) : {}),
          ...(seq === 1 && cb.partner ? bind("partnerid", "partner", cb.partner.amp_partnerid) : {}) },
        extraValidate: (v) => (v.documenttype != null && !types.includes(lbl("documenttype", v.documenttype))
          ? `For this stage choose: ${types.join(", ")}.` : !isSharePointLink(v.url) ? SHAREPOINT_MSG : undefined),
      }} />
  );
}

// ---- 1 Board: partner, primary board member, secondary board members (R1) ---------------------------
function BoardPanel({ cb, canEdit }: PanelProps) {
  const p = cb.partner;
  const refresh = useRefreshAll();
  const [removing, setRemoving] = useState<Rec | null>(null);
  const [editing, setEditing] = useState<Rec | null>(null);
  const visits = cb.visits.filter((v) => lid(v, "partnerid"));
  const board = cb.faculty.filter(isBoardRow);
  const primary = lid(cb.program, "primaryboardmemberid");
  return (
    <>
      <Section title="Partner">
        {p ? (
          <div style={grid()}>
            <KV label="Partner" value={p.amp_name} /><KV label="Type" value={lname(p, "partnertypeid")} />
            <KV label="Contact person" value={p.amp_contactperson} /><KV label="Country" value={lbl("country", p.amp_country)} />
            <KV label="Partner share" value={cb.program.amp_partnersharepercent != null ? `${cb.program.amp_partnersharepercent}%` : money(cb.program, cb.program.amp_partnershareamount)} />
          </div>
        ) : <Text>No partner linked.</Text>}
        <ActivityList visits={visits} />
      </Section>
      <Section title="Primary board member">
        <Text size={200}>The person the contract is made with. Their name, title, bio and photo live in People and are reused in every conference.</Text>
        <div style={grid()}>
          <KV label="Primary board member" value={primary ? <RecordLink to={`/people/${primary}`}>{lname(cb.program, "primaryboardmemberid")}</RecordLink> : "Not set"} />
        </div>
        {canEdit && (
          <EntityForm table="program" record={cb.program} only={["primaryboardmemberid"]} required={["primaryboardmemberid"]}
            labels={{ primaryboardmemberid: "Change the primary board member" }} ptypes={{ primaryboardmemberid: "Board member|Doctor|Partner" }}
            extraValidate={(v) => (v.primaryboardmemberid && board.some((b) => lid(b, "personid") === v.primaryboardmemberid.id) ? "This person is already a secondary board member; remove them there first." : undefined)}
            submit={async (payload) => { const r = await update("program", cb.program.amp_programid, payload); const id = /\(([^)]+)\)/.exec(String(payload["amp_primaryboardmemberid@odata.bind"] ?? ""))?.[1]; if (id) await ensurePersonType(id, "Board member"); return r; }}
            onSaved={() => refresh()} />
        )}
      </Section>
      <Crud title={`Secondary board members (${board.length})`} table="programinstructor" rows={board} canEdit={canEdit} addLabel="Add board member" filterKey="board" onRow={setEditing}
        empty="No secondary board members. They are optional: add the vice president, secretary and others here."
        columns={[
          { key: "n", label: "Person", render: (r) => <RecordLink to={lid(r, "personid") && `/people/${lid(r, "personid")}`}>{lname(r, "personid") || r.amp_name}</RecordLink> },
          { key: "p", label: "Position", render: (r) => r.amp_boardposition ?? "" },
          { key: "t", label: "Needs travel", render: (r) => (r.amp_needstravel ? "Yes" : "") },
          ...(canEdit ? [{ key: "x", label: "", render: (r: Rec) => <Button size="small" onClick={(e) => { e.stopPropagation(); setRemoving(r); }}>Remove</Button> }] : []),
        ]}
        form={{
          only: ["personid", "boardposition", "needstravel"], required: ["boardposition"],
          labels: { personid: "Person (from People, or ＋ Add new)", boardposition: "Position (e.g. Vice president, Secretary)" },
          ptypes: { personid: "Board member|Doctor|Partner" },
          extraValidate: (v) => (v.personid && (cb.faculty.some((f) => lid(f, "personid") === v.personid.id) || v.personid.id === primary)
            ? "This person is already on the conference." : undefined),
          fixed: { ...childFixed(cb.program), amp_role: C("facultyrole", "Board member"), amp_confirmationstatus: C("confirmationstatus", "Confirmed") },
          transform: (pl, v) => (v.personid ? { ...pl, amp_name: `${v.personid.name} · Board member` } : pl),
          submit: async (payload) => {
            const r = await create("programinstructor", payload);
            const id = /\(([^)]+)\)/.exec(String(payload["amp_personid@odata.bind"] ?? ""))?.[1];
            if (id) await ensurePersonType(id, "Board member");
            await ensureGuest(cb, payload);
            return r;
          },
        }} />
      <EntityDialog open={!!editing} title={lname(editing ?? {}, "personid") || "Board member"} table="programinstructor" record={editing ?? undefined}
        only={["boardposition", "needstravel"]} required={["boardposition"]} readOnly={!canEdit} labels={{ boardposition: "Position" }}
        submit={async (payload) => { const r = await update("programinstructor", editing!.amp_programinstructorid, payload); await ensureGuest(cb, { ...editing, ...payload }); return r; }}
        onClose={() => setEditing(null)} onSaved={() => refresh()} />
      {removing && <ConfirmDialog text={`Remove ${lname(removing, "personid") || removing.amp_name} from the board of this conference?`}
        onConfirm={async () => { await remove("programinstructor", removing.amp_programinstructorid); await refresh(); }} onClose={() => setRemoving(null)} />}
    </>
  );
}

// ---- 2 Speakers (R4) -----------------------------------------------------------------
function RemoveSpeakerDialog({ cb, row, onClose }: { cb: ConfBundle; row: Rec; onClose: () => void }) {
  const s = useSession();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [reason, setReason] = useState("");
  const [rep, setRep] = useState<{ id: string; name: string } | null>(null);
  const repField = useMemo(() => ({ ...field("programinstructor", "personid"), label: "Replacement (optional)", opts: { ...field("programinstructor", "personid").opts, ptype: "Speaker|Chair / Moderator|Instructor|Doctor" } }), []);
  const name = lname(row, "personid") || row.amp_name;
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 620, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>Remove {name}</DialogTitle>
          <DialogContent>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <Text>The speaker stays on the list as Removed, with the reason, so the history is kept. Sessions they were on are flagged in the Program stage until you choose a new speaker.</Text>
              <Field label="Reason for removal" required><Textarea value={reason} onChange={(_, d) => setReason(d.value)} rows={3} /></Field>
              <Field label={repField.label} hint="The replacement is invited and must confirm like any other speaker.">
                <FieldInput f={repField} value={rep} onChange={setRep} lookupFilter={(r) => !cb.faculty.some((f) => lid(f, "personid") === r.amp_personid)} />
              </Field>
            </div>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose} disabled={busy}>Cancel</Button>
            <Button appearance="primary" disabled={busy} onClick={() => run(async () => { await removeSpeaker(s, cb, row, reason, rep?.id); await refresh(); onClose(); }, rep ? "Speaker removed and replacement invited" : "Speaker removed")}>Remove speaker</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function FacultyDialog({ cb, row, canEdit, onClose }: { cb: ConfBundle; row: Rec; canEdit: boolean; onClose: () => void }) {
  const [logging, setLogging] = useState(false);
  const [removing, setRemoving] = useState(false);
  const refresh = useRefreshAll();
  const removed = isRemoved(row);
  const replaces = cb.faculty.find((f) => f.amp_programinstructorid === lid(row, "replacesid"));
  const replacedBy = cb.faculty.find((f) => lid(f, "replacesid") === row.amp_programinstructorid);
  return (
    <>
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 900, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>{lname(row, "personid") || row.amp_name} <StatusBadge value={lbl("confirmationstatus", row.amp_confirmationstatus)} /></DialogTitle>
          <DialogContent>
            {(removed || replaces || replacedBy) && (
              <div style={{ ...grid(), marginBottom: 12 }}>
                {removed && <KV label="Removed on" value={fmtDateTime(row.amp_removedon)} />}
                {removed && <KV label="Removed by" value={lname(row, "removedbyid")} />}
                {removed && <KV label="Reason" value={row.amp_removalreason} />}
                {replaces && <KV label="Replaces" value={lname(replaces, "personid") || replaces.amp_name} />}
                {replacedBy && <KV label="Replaced by" value={lname(replacedBy, "personid") || replacedBy.amp_name} />}
              </div>
            )}
            <EntityForm table="programinstructor" record={row} only={["role", "confirmationstatus", "workshopid", "needstravel", "fee"]} readOnly={!canEdit || removed || ["confirmationstatus"]}
              lookupFilters={{ workshopid: ofProgram(cb) }} choiceFilters={{ role: (l) => !["Instructor", "Board member"].includes(l) }}
              submit={async (payload) => { const r = await update("programinstructor", row.amp_programinstructorid, payload); await ensureGuest(cb, { ...row, ...payload }); return r; }}
              onSaved={() => refresh()} />
            <div style={{ height: 12 }} />
            <Section title="Activities" actions={canEdit && !removed && <Button size="small" onClick={() => setLogging(true)}>Log activity</Button>}>
              <Text size={200}>The outcome of an activity sets the status: Yes = Confirmed, No = Declined, Follow-up = In discussion.</Text>
              <ActivityList visits={cb.visits.filter((v) => lid(v, "programinstructorid") === row.amp_programinstructorid)} />
            </Section>
          </DialogContent>
          <DialogActions>
            {canEdit && !removed && <Button onClick={() => setRemoving(true)}>Remove from conference</Button>}
            <Button onClick={onClose}>Close</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
      <ActivityDialog open={logging} onClose={() => setLogging(false)} program={cb.program} regarding={{ kind: "faculty", id: row.amp_programinstructorid }}
        title={`Activity with ${lname(row, "personid") || row.amp_name}`} onLogged={() => onClose()} />
      {removing && <RemoveSpeakerDialog cb={cb} row={row} onClose={() => { setRemoving(false); onClose(); }} />}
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

/** Invite form for a speaker: from People, or ＋ Add new speaker (saved to People automatically). */
const speakerForm = (cb: ConfBundle, workshopId?: string): Omit<EntityFormProps, "table" | "record"> => ({
  only: ["personid", "role", ...(workshopId ? [] : ["workshopid"]), "needstravel", "fee"], required: ["role"],
  labels: { personid: "Person (from People, or ＋ Add new speaker)" },
  ptypes: { personid: "Speaker|Chair / Moderator|Instructor|Doctor" },
  lookupFilters: { workshopid: ofProgram(cb) },
  choiceFilters: { role: (l) => !["Instructor", "Board member"].includes(l) },
  extraValidate: (v) => (v.personid && (cb.faculty.some((f) => lid(f, "personid") === v.personid.id) || v.personid.id === lid(cb.program, "primaryboardmemberid"))
    ? "This person is already on the conference. Open them in Speakers to change their role or workshop." : undefined),
  fixed: { ...childFixed(cb.program), amp_confirmationstatus: C("confirmationstatus", "Invited"), ...(workshopId ? bind("workshopid", "workshop", workshopId) : {}) },
  transform: (p, v) => ({ ...p, amp_name: `${v.personid?.name ?? "Person"} · ${lbl("facultyrole", v.role) || "Speaker"}` }),
  submit: async (payload) => {
    const r = await create("programinstructor", payload);
    const id = /\(([^)]+)\)/.exec(String(payload["amp_personid@odata.bind"] ?? ""))?.[1];
    if (id) await ensurePersonType(id, "Speaker");
    await ensureGuest(cb, payload);
    return r;
  },
});

const SPEAKER_STATUSES = ["Invited", "In discussion", "Confirmed", "Declined"] as const;
function SpeakersPanel({ cb, canEdit }: PanelProps) {
  const [open, setOpen] = useState<Rec | null>(null);
  const speakers = cb.faculty.filter(isSpeakerRole);
  const rows = [...speakers].sort((a, b) => Number(isRemoved(a)) - Number(isRemoved(b)));
  const count = (k: string) => speakers.filter((f) => lbl("confirmationstatus", f.amp_confirmationstatus) === k).length;
  return (
    <>
      <div style={grid(150)}>
        {SPEAKER_STATUSES.map((k) => <Stat key={k} label={k} value={count(k)} tone={k === "Confirmed" ? "success" : k === "Declined" ? "danger" : undefined} />)}
        <Stat label="Removed" value={count("Removed")} hint="Kept with the reason" />
      </div>
      <Crud title="Speakers" table="programinstructor" rows={rows} canEdit={canEdit} addLabel="Invite speaker" onRow={setOpen} filterKey="speakers"
        search={(r) => [lname(r, "personid"), r.amp_name].join(" ")}
        filters={[
          { key: "role", label: "Role", value: (r) => lbl("facultyrole", r.amp_role) },
          { key: "status", label: "Status", value: (r) => lbl("confirmationstatus", r.amp_confirmationstatus), order: [...SPEAKER_STATUSES, "Removed"] },
          { key: "ws", label: "Workshop", value: (r) => lname(r, "workshopid") || "Main conference" },
          { key: "travel", label: "Travel", value: (r) => (r.amp_needstravel ? "Needs travel" : "No travel") },
        ]}
        empty="No speakers yet. Invite people from People, or add a new speaker from the picker."
        columns={[
          { key: "n", label: "Person", render: (r) => <span style={isRemoved(r) ? { textDecoration: "line-through", color: tokens.colorNeutralForeground3 } : undefined}><RecordLink to={lid(r, "personid") && `/people/${lid(r, "personid")}`}>{lname(r, "personid") || r.amp_name}</RecordLink></span> },
          { key: "r", label: "Role", render: (r) => lbl("facultyrole", r.amp_role) },
          { key: "s", label: "Status", render: (r) => <StatusBadge value={lbl("confirmationstatus", r.amp_confirmationstatus)} /> },
          { key: "w", label: "Workshop", render: (r) => lname(r, "workshopid") },
          { key: "x", label: "Replaces / reason", render: (r) => (isRemoved(r) ? r.amp_removalreason ?? "" : lname(r, "replacesid") ? `Replaces ${String(lname(r, "replacesid")).split(" · ")[0]}` : "") },
          { key: "t", label: "Needs travel", render: (r) => (r.amp_needstravel ? "Yes" : "") },
          { key: "f", label: "Fee", render: (r) => (r.amp_fee ? money(cb.program, r.amp_fee) : "") },
        ]}
        form={speakerForm(cb)} />
      {open && <FacultyDialog cb={cb} row={open} canEdit={canEdit} onClose={() => setOpen(null)} />}
    </>
  );
}

// ---- 3 Program (agenda); runs side by side with Speakers (R5) -------------------------------------------
const timeOf = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "");
const sessionForm = (cb: ConfBundle, workshopId?: string): Omit<EntityFormProps, "table" | "record"> => ({
  only: ["name", "eventdayid", "start", "end", "sessiontypeid", "hall", "programinstructorid", ...(workshopId ? [] : ["workshopid"])],
  required: ["name"],
  labels: { name: "Session / topic", programinstructorid: "Speaker (confirmed only; can be added later)" },
  lookupFilters: {
    eventdayid: ofProgram(cb), workshopid: ofProgram(cb),
    programinstructorid: (r) => ofProgram(cb)(r) && lbl("confirmationstatus", r.amp_confirmationstatus) === "Confirmed" && !isBoardRow(r),
  },
  extraValidate: (v) => (v.start && v.end && v.end < v.start ? "End time cannot be before start time." : undefined),
  fixed: { ...bind("programid", "program", cb.program.amp_programid), amp_sessionstatus: C("sessionstatus", "Scheduled"), ...(workshopId ? bind("workshopid", "workshop", workshopId) : {}) },
});
const sessionColumns = (cb: ConfBundle, withWorkshop = true) => {
  const dayOf = (r: Rec) => cb.eventdays.find((d) => d.amp_eventdayid === lid(r, "eventdayid"));
  const removed = new Set(cb.faculty.filter(isRemoved).map((x) => x.amp_programinstructorid));
  return [
    { key: "d", label: "Day", render: (r: Rec) => (dayOf(r) ? `${dayOf(r)!.amp_label ?? ""} ${fmtDate(String(dayOf(r)!.amp_date).slice(0, 10))}` : "—") },
    { key: "t", label: "Time", render: (r: Rec) => `${timeOf(r.amp_start)}–${timeOf(r.amp_end)}` },
    { key: "n", label: "Session", render: (r: Rec) => r.amp_name },
    { key: "y", label: "Type", render: (r: Rec) => lname(r, "sessiontypeid") },
    { key: "h", label: "Hall", render: (r: Rec) => r.amp_hall ?? "" },
    { key: "s", label: "Speaker", render: (r: Rec) => (removed.has(lid(r, "programinstructorid"))
      ? <span style={{ color: tokens.colorPaletteRedForeground1 }}>⚠ {String(lname(r, "programinstructorid")).split(" · ")[0]} was removed: choose a new speaker</span>
      : lname(r, "programinstructorid") || <span style={{ color: tokens.colorNeutralForeground3 }}>To be confirmed</span>) },
    ...(withWorkshop ? [{ key: "w", label: "Workshop", render: (r: Rec) => lname(r, "workshopid") }] : []),
  ];
};
const sortSessions = (cb: ConfBundle, rows: Rec[]) => {
  const dayOf = (r: Rec) => cb.eventdays.find((d) => d.amp_eventdayid === lid(r, "eventdayid"));
  return [...rows].sort((a, b) => String(dayOf(a)?.amp_date ?? "").localeCompare(String(dayOf(b)?.amp_date ?? "")) || String(a.amp_start ?? "").localeCompare(String(b.amp_start ?? "")));
};

function ProgramPanel({ cb, canEdit }: PanelProps) {
  const dayOf = (r: Rec) => cb.eventdays.find((d) => d.amp_eventdayid === lid(r, "eventdayid"));
  return (
    <Crud title="Agenda" table="deliverysession" rows={sortSessions(cb, cb.sessions)} canEdit={canEdit} addLabel="Add session" filterKey="agenda"
      empty="No sessions yet. Add the topics now; speakers can be set once they confirm."
      search={(r) => [r.amp_name, r.amp_hall, lname(r, "programinstructorid")].join(" ")}
      filters={[
        { key: "day", label: "Day", value: (r) => dayOf(r)?.amp_label },
        { key: "type", label: "Type", value: (r) => lname(r, "sessiontypeid") },
        { key: "hall", label: "Hall", value: (r) => r.amp_hall },
        { key: "speaker", label: "Speaker", value: (r) => lname(r, "programinstructorid") || "To be confirmed" },
        { key: "ws", label: "Workshop", value: (r) => lname(r, "workshopid") || "Main conference" },
      ]}
      columns={sessionColumns(cb)} form={sessionForm(cb)} />
  );
}

// ---- 4 Workshops: optional, side by side with Speakers and Program (R7) --------------------------------------
const workshopForm = (cb: ConfBundle): Omit<EntityFormProps, "table" | "record"> => ({
  only: ["name", "eventdayid", "start", "end", "hall", "targetcapacity", "topics", "description", "requirementsneeded", "requirementsdetails"],
  required: ["name"],
  labels: { description: "Selling points (visible to Marketing and Studio)", hall: "Place / hall", requirementsdetails: "Requirements: devices or materials (e.g. sonar device)" },
  lookupFilters: { eventdayid: ofProgram(cb) },
  extraValidate: (v) => (v.requirementsneeded && !String(v.requirementsdetails ?? "").trim() ? "List the devices or materials needed, or untick Requirements needed."
    : v.start && v.end && v.end < v.start ? "End time cannot be before start time." : undefined),
  fixed: childFixed(cb.program),
});

function WorkshopDialog({ cb, row, canEdit, onClose }: { cb: ConfBundle; row: Rec; canEdit: boolean; onClose: () => void }) {
  const refresh = useRefreshAll();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Rec | null>(null);
  const id = row.amp_workshopid;
  const speakers = cb.faculty.filter((f) => lid(f, "workshopid") === id && !isBoardRow(f));
  const sessions = sortSessions(cb, cb.sessions.filter((x) => lid(x, "workshopid") === id));
  const [link, setLink] = useState<Rec | null>(null);
  const others = cb.faculty.filter((f) => isSpeakerRole(f) && !isRemoved(f) && lid(f, "workshopid") !== id);
  return (
    <>
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 1000, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>{row.amp_name}</DialogTitle>
          <DialogContent>
            <EntityForm table="workshop" record={row} {...workshopForm(cb)} readOnly={!canEdit} onSaved={() => refresh()} />
            <Section title={`Workshop speakers (${speakers.length})`} actions={canEdit && <>
              {others.length > 0 && (
                <Dropdown placeholder="Add a conference speaker…" value="" selectedOptions={[]} onOptionSelect={(_, d) => setLink(others.find((f) => f.amp_programinstructorid === d.optionValue) ?? null)}>
                  {others.map((f) => <Option key={f.amp_programinstructorid} value={f.amp_programinstructorid} text={lname(f, "personid") || f.amp_name}>{`${lname(f, "personid") || f.amp_name} (${lbl("confirmationstatus", f.amp_confirmationstatus)})`}</Option>)}
                </Dropdown>
              )}
              <Button appearance="primary" onClick={() => setAdding(true)}>Invite speaker</Button>
            </>}>
              <DataTable rows={speakers} rowKey={(r) => r.amp_programinstructorid} empty="No speakers for this workshop yet." onRowClick={setOpen}
                columns={[
                  { key: "n", label: "Person", render: (r) => lname(r, "personid") || r.amp_name },
                  { key: "r", label: "Role", render: (r) => lbl("facultyrole", r.amp_role) },
                  { key: "s", label: "Status", render: (r) => <StatusBadge value={lbl("confirmationstatus", r.amp_confirmationstatus)} /> },
                ]} />
            </Section>
            <Crud title={`Workshop program (${sessions.length})`} table="deliverysession" rows={sessions} canEdit={canEdit} addLabel="Add session" filterKey={`ws:${id}`}
              empty="No sessions in this workshop yet." columns={sessionColumns(cb, false)} form={sessionForm(cb, id)} />
          </DialogContent>
          <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
      <EntityDialog open={adding} title={`Invite speaker — ${row.amp_name}`} table="programinstructor" {...speakerForm(cb, id)} onClose={() => setAdding(false)} onSaved={() => refresh()} />
      {link && <ConfirmLink cb={cb} row={link} workshop={row} onClose={() => setLink(null)} />}
      {open && <FacultyDialog cb={cb} row={open} canEdit={canEdit} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Move a conference speaker to this workshop (a person is on a conference once; the workshop link says where they speak). */
function ConfirmLink({ cb, row, workshop, onClose }: { cb: ConfBundle; row: Rec; workshop: Rec; onClose: () => void }) {
  const refresh = useRefreshAll();
  const was = lname(row, "workshopid");
  return <ConfirmDialog text={`Make ${lname(row, "personid") || row.amp_name} a speaker of ${workshop.amp_name}${was ? ` (instead of ${was})` : ""}? Their sessions in the main program stay as they are.`}
    onConfirm={async () => { await update("programinstructor", row.amp_programinstructorid, bind("workshopid", "workshop", workshop.amp_workshopid)); await refresh(); }} onClose={onClose} />;
}

function WorkshopsPanel({ cb, canEdit }: PanelProps) {
  const refresh = useRefreshAll();
  const { run } = useAction();
  const [open, setOpen] = useState<Rec | null>(null);
  const t = useMemo(() => computeTotals(cb), [cb]);
  const w = (r: Rec) => t.workshops.find((x) => x.w.amp_workshopid === r.amp_workshopid);
  return (
    <>
      <Section>
        <Switch disabled={!canEdit || cb.workshops.length > 0} checked={!!cb.program.amp_noworkshops} label="No workshop needed"
          onChange={(_, d) => run(async () => { await update("program", cb.program.amp_programid, { amp_noworkshops: d.checked }); await refresh(); })} />
        {cb.program.amp_noworkshops && <Text size={200}>Use "Close as no workshops" at the top of the stage to close it.</Text>}
      </Section>
      <Crud title="Workshops" table="workshop" rows={cb.workshops} canEdit={canEdit && !cb.program.amp_noworkshops} addLabel="Add workshop" empty="No workshops defined." onRow={setOpen} filterKey="workshops"
        columns={[
          { key: "n", label: "Workshop", render: (r) => r.amp_name },
          { key: "d", label: "Day", render: (r) => lname(r, "eventdayid") },
          { key: "h", label: "Place", render: (r) => r.amp_hall ?? "" },
          { key: "c", label: "Registered / target", render: (r) => `${w(r)?.registered ?? 0} / ${r.amp_targetcapacity ?? "—"}` },
          { key: "sp", label: "Speakers", render: (r) => cb.faculty.filter((f) => lid(f, "workshopid") === r.amp_workshopid && !isRemoved(f)).length },
          { key: "ss", label: "Sessions", render: (r) => cb.sessions.filter((x) => lid(x, "workshopid") === r.amp_workshopid).length },
          { key: "rq", label: "Requirements", render: (r) => (r.amp_requirementsneeded ? (r.amp_requirementsdetails || <span style={{ color: tokens.colorPaletteRedForeground1 }}>To be listed</span>) : "") },
          { key: "fee", label: "Fee", render: (r) => { const p = cb.pricelists.filter((x) => lid(x, "workshopid") === r.amp_workshopid); return p.length ? p.map((x) => money(cb.program, x.amp_fee)).join(" / ") : "—"; } },
          { key: "net", label: "Net", render: (r) => money(cb.program, w(r)?.net ?? 0) },
        ]}
        form={workshopForm(cb)} />
      {open && <WorkshopDialog cb={cb} row={cb.workshops.find((x) => x.amp_workshopid === open.amp_workshopid) ?? open} canEdit={canEdit} onClose={() => setOpen(null)} />}
    </>
  );
}

// ---- 5 / 9 Permits: accreditation and licence, record only (R8) -------------------------------------------
const PERMIT_CHAIN = ["Not started", "Submitted", "Paid", "Obtained"]; // TODO(BIZ) F6/F7: confirm the chain
function PermitPanel({ cb, canEdit, type }: PanelProps & { type: "Accreditation" | "Licence" }) {
  const permit = permitOf(cb, type);
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  if (!permit) {
    return (
      <Section title={type}>
        <Text>No {type.toLowerCase()} record yet.{type === "Accreditation" ? " Accreditation is handled by an outside body; this records it (no integration)." : ""}</Text>
        {canEdit && <Button appearance="primary" disabled={busy} onClick={() => run(async () => {
          await create("permit", { amp_name: `${cb.program.amp_programcode ?? cb.program.amp_name} · ${type}`, ...childFixed(cb.program), amp_permittype: C("permittype", type), amp_permitstatus: C("permitstatus", "Not started") });
          await refresh();
        })}>Start {type.toLowerCase()}</Button>}
      </Section>
    );
  }
  const status = lbl("permitstatus", permit.amp_permitstatus);
  const next = PERMIT_CHAIN[PERMIT_CHAIN.indexOf(status) + 1];
  const body = type === "Accreditation" ? "Accrediting Bodies" : "Licensing Bodies";
  return (
    <Section title={<>{type} <StatusBadge value={status} /></>}
      actions={canEdit && <>
        {next && <Button appearance="primary" disabled={busy} onClick={() => run(async () => { await setPermitStatus(cb, permit, next); await refresh(); }, `Marked ${next}`)}>Mark {next}</Button>}
        {status !== "Rejected" && status !== "Obtained" && <Button disabled={busy} onClick={() => run(async () => { await setPermitStatus(cb, permit, "Rejected"); await refresh(); })}>Rejected</Button>}
        {status === "Rejected" && <Button disabled={busy} onClick={() => run(async () => { await setPermitStatus(cb, permit, "Submitted"); await refresh(); })}>Resubmit</Button>}
      </>}>
      <Text size={200}>Status flow: Submitted → Paid → Obtained. The fee is a cost of the conference and creates a budget line.</Text>
      <div style={grid(160)}>
        <KV label="Submitted on" value={fmtDate(permit.amp_submittedon)} /><KV label="Paid on" value={fmtDate(permit.amp_paidon)} /><KV label="Obtained on" value={fmtDate(permit.amp_obtainedon)} />
        <KV label="Documentation" value={spLink(permit.amp_documentationlink)} />
      </div>
      <EntityForm table="permit" record={permit} readOnly={!canEdit}
        only={[...(type === "Accreditation" ? ["accreditationtypeid"] : []), "issuingbodyid", ...(type === "Accreditation" ? ["hours"] : []), "fee", "reference", "documentationlink"]}
        labels={{ fee: "Fee (a cost of the conference)", issuingbodyid: type === "Accreditation" ? "Accrediting body" : "Licensing body", accreditationtypeid: "Accreditation type" }}
        lookupFilters={{ issuingbodyid: (r) => lbl("masterdatacategory", r.amp_category) === body }}
        extraValidate={(v) => spCheck(v.documentationlink)}
        submit={async (payload) => { const r = await update("permit", permit.amp_permitid, payload); await ensurePermitFeeLine(cb, { ...permit, ...payload }); return r; }}
        onSaved={() => refresh()} />
    </Section>
  );
}

// ---- 6 Sponsors: suggestions (R9), packages and deals (R10), dashboard (R11), finance validation (R12) ----------
function FinanceCheck({ cb, row, onDone }: { cb: ConfBundle; row: Rec; onDone: () => void }) {
  const s = useSession();
  const settings = useConfSettings();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [note, setNote] = useState("");
  const st = lbl("financecheck", row.amp_financecheck) || "Pending";
  const can = canValidateFinance(s, settings);
  const linkOk = isSharePointLink(row.amp_confirmationlink);
  const act = (o: "Completed" | "Returned") => run(async () => { await financeCheckSponsorship(s, settings, row, o, note); await refresh(); onDone(); }, o === "Completed" ? "Sponsorship validated" : "Returned to the sponsorship officer");
  return (
    <Section title={<>Finance validation <StatusBadge value={st} /></>}>
      <div style={grid(170)}>
        <KV label="Confirmation email" value={linkOk ? spLink(row.amp_confirmationlink) : "Not attached yet"} />
        <KV label="Checked by" value={lname(row, "financecheckedbyid")} />
        <KV label="Checked on" value={fmtDateTime(row.amp_financecheckedon)} />
        {row.amp_financenote && <KV label="Finance note" value={row.amp_financenote} />}
      </div>
      {!linkOk && <Text size={200}>Add the SharePoint link to the confirmation email above; Finance validates from it.</Text>}
      {can && linkOk && st !== "Completed" && (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <Field label="Note (needed to return)" style={{ minWidth: 280, flex: 1 }}><Input value={note} onChange={(_, d) => setNote(d.value)} /></Field>
          <Button appearance="primary" disabled={busy} onClick={() => act("Completed")}>Validate (Completed)</Button>
          <Button disabled={busy} onClick={() => act("Returned")}>Return</Button>
        </div>
      )}
      {!can && <Text size={200}>Only the people named in the Finance validators setting can validate.</Text>}
    </Section>
  );
}

function SponsorDialog({ cb, row, canEdit, onClose }: { cb: ConfBundle; row: Rec; canEdit: boolean; onClose: () => void }) {
  const [logging, setLogging] = useState(false);
  const refresh = useRefreshAll();
  const needsVenue = useFeature("amp_BoothNeedsVenueArea", true);
  const ven = agreedVenue(cb);
  const areaOk = !!ven && Number(ven.amp_expowidth) > 0 && Number(ven.amp_expodepth) > 0;
  const lockBooth = needsVenue && !areaOk;
  const pkg = cb.packages.find((x) => x.amp_sponsorpackageid === lid(row, "sponsorpackageid"));
  const confirmed = lbl("sponsorshipstatus", row.amp_sponsorshipstatus) === "Confirmed";
  return (
    <>
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 940, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>{lname(row, "sponsorid") || row.amp_name} <StatusBadge value={lbl("sponsorshipstatus", row.amp_sponsorshipstatus)} /></DialogTitle>
          <DialogContent>
            {pkg && (
              <div style={{ ...grid(), marginBottom: 12 }}>
                <KV label="Package" value={pkg.amp_name} /><KV label="Package price" value={money(cb.program, pkg.amp_price)} />
                <KV label="Package benefits" value={pkg.amp_benefits} /><KV label="Specifications" value={pkg.amp_specifications} />
              </div>
            )}
            {lockBooth && <Text block style={{ color: tokens.colorPaletteDarkOrangeForeground1, marginBottom: 8 }}>Booth size is locked until the agreed venue has exhibition area dimensions.</Text>}
            <EntityForm table="sponsorship" record={row} only={["sponsorpackageid", "amount", "custombenefits", "confirmationlink", "boothwidth", "boothdepth", "needspower", "amountreceived"]}
              labels={{ amount: "Deal price (negotiated; can differ from the package)", custombenefits: "Custom benefits (on top of the package)" }}
              readOnly={!canEdit ? true : ["amountreceived", ...(lockBooth ? ["boothwidth", "boothdepth"] : [])]}
              lookupFilters={{ sponsorpackageid: ofProgram(cb) }}
              extraValidate={(v) => spCheck(v.confirmationlink)}
              transform={(p, v) => {
                const chosen = cb.packages.find((x) => x.amp_sponsorpackageid === v.sponsorpackageid?.id);
                const out = { ...p };
                if (chosen && (v.amount === "" || v.amount == null)) out.amp_amount = chosen.amp_price;
                if (chosen && !lockBooth && !v.boothwidth && !v.boothdepth) Object.assign(out, { amp_boothwidth: chosen.amp_boothwidth, amp_boothdepth: chosen.amp_boothdepth });
                // A changed confirmation link needs a new Finance check
                if ("amp_confirmationlink" in p && lbl("financecheck", row.amp_financecheck) !== "Pending") out.amp_financecheck = C("financecheck", "Pending");
                return out;
              }}
              onSaved={() => refresh()} />
            {confirmed && <FinanceCheck cb={cb} row={row} onDone={onClose} />}
            <div style={{ height: 12 }} />
            <Section title="Activities" actions={canEdit && <Button size="small" onClick={() => setLogging(true)}>Log activity</Button>}>
              <ActivityList visits={cb.visits.filter((v) => lid(v, "sponsorshipid") === row.amp_sponsorshipid)} />
            </Section>
          </DialogContent>
          <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
      <ActivityDialog open={logging} onClose={() => setLogging(false)} program={cb.program} regarding={{ kind: "sponsorship", id: row.amp_sponsorshipid }}
        defaultAmount={row.amp_amount ?? pkg?.amp_price} title={`Activity with ${lname(row, "sponsorid")}`} onLogged={() => onClose()} />
    </>
  );
}

const weekOf = (d: string) => { const x = new Date(d + "T00:00:00"); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); };

/** History line for a sponsor: past conferences, joined, paid (per currency). */
const historyText = (h?: SponsorHistory) => (!h || !h.past.length ? "No earlier conferences"
  : `${h.past.length} conference${h.past.length > 1 ? "s" : ""} · joined ${h.joined}${paidByCurrency(h.past) ? ` · paid ${paidByCurrency(h.past)}` : ""}`);

function SponsorSuggestions({ cb, canEdit, history }: PanelProps & { history: SponsorHistory[] | undefined }) {
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [showAll, setShowAll] = useState(false);
  const on = new Set(cb.sponsorships.map((x) => lid(x, "sponsorid")));
  const specialty = lname(cb.program, "specialtyid");
  const rows = (history ?? []).filter((h) => !on.has(h.sponsorId) && (showAll || h.matches))
    .sort((a, b) => Number(b.matches) - Number(a.matches) || b.joined - a.joined || a.name.localeCompare(b.name));
  return (
    <Section title={`Suggested sponsors${specialty ? ` — ${specialty}` : ""}`} actions={<>
      <Switch checked={showAll} onChange={(_, d) => setShowAll(d.checked)} label="Show all sponsors" />
      {canEdit && rows.length > 0 && <Button disabled={busy} onClick={() => run(async () => { await addPotentialSponsors(cb.program, rows); await refresh(); }, "Sponsors added as potential clients")}>Add all {rows.length}</Button>}
    </>}>
      <Text size={200}>{specialty ? "Sponsors whose own specialty, or the specialty of a conference they were on, matches this conference. Add them as potential clients, then log activities." : "Set the conference specialty (Overview → Conference details) to see matching sponsors."}</Text>
      {history === undefined ? <Text>Loading sponsor history…</Text> : (
        <DataTable rows={rows} rowKey={(r) => r.sponsorId} max={15} empty={specialty ? "Every matching sponsor is already on this conference." : "No suggestions without a specialty."}
          columns={[
            { key: "n", label: "Sponsor", render: (r) => <RecordLink to={`/people/${r.sponsorId}`}>{r.name}</RecordLink> },
            { key: "o", label: "Organization", render: (r) => r.organization ?? "" },
            { key: "m", label: "Match", render: (r) => (r.matches ? <Badge appearance="tint" color="success">Specialty match</Badge> : "") },
            { key: "c", label: "Contacted before", render: (r) => (r.contacted ? "Yes" : <Badge appearance="filled" color="warning">Never contacted</Badge>) },
            { key: "h", label: "History", render: (r) => historyText(r) },
            { key: "l", label: "Last conference", render: (r) => (r.past.length ? `${r.past[r.past.length - 1].name} (${r.past[r.past.length - 1].status})` : "") },
            ...(canEdit ? [{ key: "x", label: "", render: (r: SponsorHistory) => <Button size="small" disabled={busy} onClick={(e) => { e.stopPropagation(); run(async () => { await addPotentialSponsors(cb.program, [r]); await refresh(); }, `${r.name} added`); }}>Add</Button> }] : []),
          ]} />
      )}
    </Section>
  );
}

function SponsorDashboard({ cb }: { cb: ConfBundle }) {
  const confirmed = cb.sponsorships.filter((x) => lbl("sponsorshipstatus", x.amp_sponsorshipstatus) === "Confirmed");
  const total = confirmed.reduce((a, x) => a + Number(x.amp_amount ?? 0), 0);
  const byWeek = new Map<string, { n: number; c: number }>();
  confirmed.forEach((x) => {
    const w = x.amp_confirmedon ? weekOf(String(x.amp_confirmedon).slice(0, 10)) : "";
    const cur = byWeek.get(w) ?? { n: 0, c: 0 };
    byWeek.set(w, { n: cur.n + Number(x.amp_amount ?? 0), c: cur.c + 1 });
  });
  const pct = (n: number) => (total ? `${Math.round((n / total) * 100)}%` : "");
  const bySponsor = [...confirmed].sort((a, b) => Number(b.amp_amount ?? 0) - Number(a.amp_amount ?? 0));
  return (
    <Section title="Confirmed sponsorship — dashboard">
      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", alignItems: "start" }}>
        <DataTable rows={[...byWeek.entries()].sort().map(([w, x]) => ({ w, ...x }))} rowKey={(r) => r.w || "none"} empty="Nothing confirmed yet."
          columns={[
            { key: "w", label: "Week of", render: (r) => (r.w ? fmtDate(r.w) : "No date") },
            { key: "c", label: "Sponsors", render: (r) => r.c },
            { key: "n", label: "Confirmed", render: (r) => money(cb.program, r.n), sortValue: (r) => r.n },
            { key: "p", label: "Share", render: (r) => pct(r.n) },
          ]} />
        <DataTable rows={bySponsor} rowKey={(r) => r.amp_sponsorshipid} empty="Nothing confirmed yet."
          columns={[
            { key: "s", label: "Sponsor", render: (r) => lname(r, "sponsorid") || r.amp_name },
            { key: "p", label: "Package", render: (r) => lname(r, "sponsorpackageid") },
            { key: "n", label: "Confirmed", render: (r) => money(cb.program, r.amp_amount), sortValue: (r) => Number(r.amp_amount ?? 0) },
            { key: "w", label: "Week of", render: (r) => (r.amp_confirmedon ? fmtDate(weekOf(String(r.amp_confirmedon).slice(0, 10))) : "") },
            { key: "f", label: "Finance", render: (r) => <StatusBadge value={lbl("financecheck", r.amp_financecheck) || "Pending"} /> },
          ]} />
      </div>
    </Section>
  );
}

function SponsorsPanel({ cb, canEdit, seq }: PanelProps) {
  const [open, setOpen] = useState<Rec | null>(null);
  const { data: history } = useQuery({ queryKey: ["sponsor-history", cb.program.amp_programid, lid(cb.program, "specialtyid"), cb.sponsorships.length], queryFn: () => sponsorHistory(cb.program), staleTime: 30_000 });
  const hist = (r: Rec) => history?.find((h) => h.sponsorId === lid(r, "sponsorid"));
  const confirmed = cb.sponsorships.filter((x) => lbl("sponsorshipstatus", x.amp_sponsorshipstatus) === "Confirmed");
  const total = confirmed.reduce((a, x) => a + Number(x.amp_amount ?? 0), 0);
  const validated = confirmed.filter((x) => lbl("financecheck", x.amp_financecheck) === "Completed");
  return (
    <>
      <div style={grid(170)}>
        <Stat label="Sponsors" value={cb.sponsorships.length} />
        <Stat label="Confirmed" value={confirmed.length} tone="success" />
        <Stat label="Confirmed amount" value={money(cb.program, total)} />
        <Stat label="Validated by Finance" value={`${validated.length} / ${confirmed.length}`} />
        <Stat label="Received" value={money(cb.program, cb.sponsorships.reduce((a, x) => a + Number(x.amp_amountreceived ?? 0), 0))} />
        <Stat label="Still open" value={cb.sponsorships.filter((x) => !["Confirmed", "Declined"].includes(lbl("sponsorshipstatus", x.amp_sponsorshipstatus))).length} tone="warning" />
      </div>
      <Crud title="Sponsors (potential clients)" table="sponsorship" rows={cb.sponsorships} canEdit={canEdit} addLabel="Add potential sponsor" onRow={setOpen} filterKey="sponsors"
        search={(r) => [lname(r, "sponsorid"), r.amp_name].join(" ")}
        filters={[
          { key: "status", label: "Status", value: (r) => lbl("sponsorshipstatus", r.amp_sponsorshipstatus) },
          { key: "src", label: "Source", value: (r) => lbl("sponsorshipsource", r.amp_source) },
          { key: "never", label: "Contacted before", value: (r) => (hist(r) ? (hist(r)!.contacted ? "Contacted before" : "Never contacted") : "") },
          { key: "pkg", label: "Package", value: (r) => lname(r, "sponsorpackageid") },
          { key: "fin", label: "Finance", value: (r) => (lbl("sponsorshipstatus", r.amp_sponsorshipstatus) === "Confirmed" ? lbl("financecheck", r.amp_financecheck) || "Pending" : "") },
          { key: "conf", label: "Confirmed on", kind: "date", value: (r) => r.amp_confirmedon },
        ]}
        empty="No sponsors yet. Add them from the suggestions below, or add a new potential sponsor."
        columns={[
          { key: "a", label: "Sponsor", render: (r) => <RecordLink to={lid(r, "sponsorid") && `/people/${lid(r, "sponsorid")}`}>{lname(r, "sponsorid")}</RecordLink> },
          { key: "s", label: "Status", render: (r) => <StatusBadge value={lbl("sponsorshipstatus", r.amp_sponsorshipstatus)} /> },
          { key: "nc", label: "", render: (r) => (hist(r) && !hist(r)!.contacted && lbl("sponsorshipstatus", r.amp_sponsorshipstatus) === "Not contacted" ? <Badge appearance="filled" color="warning">Never contacted</Badge> : "") },
          { key: "h", label: "History", render: (r) => historyText(hist(r)) },
          { key: "p", label: "Package", render: (r) => lname(r, "sponsorpackageid") },
          { key: "m", label: "Deal price", render: (r) => (r.amp_amount ? money(cb.program, r.amp_amount) : "") },
          { key: "c", label: "Confirmed on", render: (r) => fmtDate(r.amp_confirmedon) },
          { key: "f", label: "Finance", render: (r) => (lbl("sponsorshipstatus", r.amp_sponsorshipstatus) === "Confirmed" ? <StatusBadge value={lbl("financecheck", r.amp_financecheck) || "Pending"} /> : "") },
        ]}
        form={{
          only: ["sponsorid", "sponsorpackageid"], labels: { sponsorid: "Sponsor (from People, or ＋ Add new sponsor)" }, lookupFilters: { sponsorpackageid: ofProgram(cb) },
          extraValidate: (v) => (v.sponsorid && cb.sponsorships.some((x) => lid(x, "sponsorid") === v.sponsorid.id) ? "This sponsor is already on the conference." : undefined),
          fixed: { ...childFixed(cb.program), amp_source: C("sponsorshipsource", "New"), amp_sponsorshipstatus: C("sponsorshipstatus", "Not contacted") },
          transform: (p, v) => ({ ...p, amp_name: `${v.sponsorid?.name ?? "Sponsor"}` }),
        }} />
      <SponsorSuggestions cb={cb} canEdit={canEdit} seq={seq} history={history} />
      <SponsorDashboard cb={cb} />
      <Crud title="Packages" table="sponsorpackage" rows={cb.packages} canEdit={canEdit} addLabel="Add package" filterKey="packages"
        empty="No packages yet. Each conference defines its own packages." /* TODO(BIZ) D1: package names and contents */
        columns={[
          { key: "n", label: "Package", render: (r) => r.amp_name }, { key: "p", label: "Price", render: (r) => money(cb.program, r.amp_price) },
          { key: "sp", label: "Booth / specifications", render: (r) => r.amp_specifications ?? (r.amp_boothwidth ? `${r.amp_boothwidth} × ${r.amp_boothdepth} m` : "") },
          { key: "b", label: "Benefits", render: (r) => r.amp_benefits ?? "" },
          { key: "q", label: "Available", render: (r) => r.amp_quantityavailable ?? "" },
          { key: "s", label: "Sold", render: (r) => confirmed.filter((x) => lid(x, "sponsorpackageid") === r.amp_sponsorpackageid).length },
        ]}
        form={{
          only: ["name", "price", "specifications", "benefits", "quantityavailable", "boothwidth", "boothdepth"],
          required: ["name", "price", "specifications", "benefits"],
          labels: { specifications: "Booth / specifications", quantityavailable: "Available quantity (optional)" },
          extraValidate: (v) => (!(Number(v.price) > 0) ? "Enter the package price." : undefined),
          fixed: childFixed(cb.program),
        }} />
      {open && <SponsorDialog cb={cb} row={cb.sponsorships.find((x) => x.amp_sponsorshipid === open.amp_sponsorshipid) ?? open} canEdit={canEdit} onClose={() => setOpen(null)} />}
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
