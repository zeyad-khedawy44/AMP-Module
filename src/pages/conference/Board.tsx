// Board of potential clients (CLAUDE.md §4.1): partners, activity log, "Create conference" from a Yes.
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, Tab, TabList, Text,
} from "@fluentui/react-components";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DataTable } from "../../components/DataTable";
import { emptyText, useFilters } from "../../components/FilterPane";
import { DayPicker } from "../../components/DayPicker";
import { EntityDialog, FieldInput } from "../../components/EntityForm";
import { ErrorNote, Loading, PageHeader, Section, Stat, StatusBadge, fmtDate, useAction, useStyles } from "../../components/ui";
import { COUNTRY_CURRENCY } from "../../lib/conference/config";
import { clientType, createConference, isRetention, latestActivity, type NewConference } from "../../lib/conference/engine";
import { useTable } from "../../lib/dv";
import { programLabel, useRefreshAll } from "../../lib/hooks";
import { C, choiceLabel, field, lid, lname, type Rec } from "../../lib/model";
import { useSession } from "../../lib/session";
import { ActivityDialog, ActivityList } from "../../components/Activity";
import { KV, useConfRef, useConferences } from "./common";

const year = new Date().getFullYear();
type ClientType = "Acquisition" | "Retention";

function CreateConferenceDialog({ partner, yes, onClose }: { partner: Rec; yes: Rec; onClose: () => void }) {
  const s = useSession();
  const st = useStyles();
  const nav = useNavigate();
  const { ref } = useConfRef();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const country = (choiceLabel("country", partner.amp_country) || "Egypt") as "Egypt" | "KSA";
  const [f, setF] = useState<NewConference>({ name: "", country, city: partner.amp_city ?? "", currency: COUNTRY_CURRENCY[country], days: [] });
  const [specialty, setSpecialty] = useState<{ id: string; name: string } | null>(lid(partner, "specialtyid") ? { id: lid(partner, "specialtyid")!, name: lname(partner, "specialtyid") } : null);
  // R1: the conference is created from one primary board member (the person the contract is made with); defaults to the partner's doctor / contact person
  const [primary, setPrimary] = useState<{ id: string; name: string } | null>(lid(partner, "personid") ? { id: lid(partner, "personid")!, name: lname(partner, "personid") } : null);
  const primaryField = useMemo(() => field("program", "primaryboardmemberid"), []);
  const save = () => run(async () => {
    const id = await createConference(s, ref!, partner, yes, { ...f, specialtyId: specialty?.id, primaryBoardMemberId: primary?.id });
    await refresh();
    onClose();
    nav(`/conferences/${id}`);
  }, "Conference created");
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 720, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>Create conference with {partner.amp_name}</DialogTitle>
          <DialogContent>
            <Text block style={{ marginBottom: 12 }}>
              Creates the conference and its 13 stages (Board completed; Speakers, Program and Workshops open together), and loads the sponsors whose specialty matches as potential clients.
            </Text>
            <div className={st.formGrid}>
              <Field label="Conference name" required className={st.full}><Input value={f.name} onChange={(_, d) => setF({ ...f, name: d.value })} /></Field>
              <Field label="Country" required>
                <Dropdown value={f.country} selectedOptions={[f.country]} onOptionSelect={(_, d) => {
                  const c = (d.optionValue ?? "Egypt") as "Egypt" | "KSA";
                  setF({ ...f, country: c, currency: COUNTRY_CURRENCY[c] });
                }}>
                  <Option value="Egypt">Egypt</Option><Option value="KSA">KSA</Option>
                </Dropdown>
              </Field>
              <Field label="Currency" required hint="From the country; every amount of this conference uses it.">
                <Dropdown value={f.currency} selectedOptions={[f.currency ?? "EGP"]} onOptionSelect={(_, d) => setF({ ...f, currency: d.optionValue })}>
                  <Option value="EGP">EGP</Option><Option value="SAR">SAR</Option>
                </Dropdown>
              </Field>
              <Field label="City"><Input value={f.city} onChange={(_, d) => setF({ ...f, city: d.value })} /></Field>
              <Field label="Primary board member" required hint="The person the contract is made with. Secondary board members are added later in Stage 1.">
                <FieldInput f={primaryField} value={primary} onChange={setPrimary} />
              </Field>
              <Field label="Category / specialty" hint="Sponsors from earlier conferences with this specialty are suggested."><FieldInput f={field("program", "specialtyid")} value={specialty} onChange={setSpecialty} /></Field>
              <Field label="Target capacity" hint="Used for catering, badges and production; never blocks a registration.">
                <Input type="number" value={f.targetcapacity?.toString() ?? ""} onChange={(_, d) => setF({ ...f, targetcapacity: d.value ? Number(d.value) : undefined })} />
              </Field>
              <Field label="Conference days" required className={st.full} hint="Click each day of the conference; the days do not have to be consecutive.">
                <DayPicker value={f.days} onChange={(days) => setF({ ...f, days })} />
              </Field>
            </div>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose} disabled={busy}>Cancel</Button>
            <Button appearance="primary" onClick={save} disabled={busy || !ref}>Create conference</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function PartnerDialog({ partner, visits, programs, onClose }: { partner: Rec; visits: Rec[]; programs: Rec[]; onClose: () => void }) {
  const nav = useNavigate();
  const [logging, setLogging] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const refresh = useRefreshAll();
  const mine = visits.filter((x) => lid(x, "partnerid") === partner.amp_partnerid);
  const last = latestActivity(visits, partner.amp_partnerid);
  const yesOpen = last && choiceLabel("activityoutcome", last.amp_activityoutcome) === "Yes" && !lid(last, "programid");
  const confs = programs.filter((p) => lid(p, "partnerid") === partner.amp_partnerid);
  return (
    <>
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 980, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>{partner.amp_name}</DialogTitle>
          <DialogContent>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: 12, marginBottom: 16 }}>
              <KV label="Client type" value={clientType(partner)} />
              <KV label="Partner type" value={lname(partner, "partnertypeid")} />
              <KV label="Country / city" value={[choiceLabel("country", partner.amp_country), partner.amp_city].filter(Boolean).join(" · ")} />
              <KV label="Contact person" value={partner.amp_contactperson} />
              <KV label="Doctor / contact person" value={lname(partner, "personid")} />
              <KV label="Default share" value={partner.amp_defaultsharepercent != null ? `${partner.amp_defaultsharepercent}% (${choiceLabel("partnersharetype", partner.amp_defaultsharetype)})` : ""} />
            </div>
            {confs.length > 0 && (
              <Section title="Conferences">
                {confs.map((p) => <Button key={p.amp_programid} appearance="subtle" onClick={() => nav(`/conferences/${p.amp_programid}`)}>{programLabel(p)} — {choiceLabel("programstatus", p.amp_programstatus)}</Button>)}
              </Section>
            )}
            <div style={{ height: 12 }} />
            <Section title="Activities" actions={<Button size="small" onClick={() => setLogging(true)}>Log activity</Button>}>
              <ActivityList visits={mine} />
            </Section>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setEditing(true)}>Edit partner</Button>
            {yesOpen && <Button appearance="primary" onClick={() => setCreating(true)}>Create conference</Button>}
            <Button onClick={onClose}>Close</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
      <ActivityDialog open={logging} onClose={() => setLogging(false)} regarding={{ kind: "partner", id: partner.amp_partnerid }} title={`Activity with ${partner.amp_name}`} />
      {creating && last && <CreateConferenceDialog partner={partner} yes={last} onClose={() => { setCreating(false); onClose(); }} />}
      <EntityDialog open={editing} title="Edit partner" table="partner" record={partner} hide={["entity", "isreturning"]} required={["clienttype"]} onSaved={() => refresh()} onClose={() => setEditing(false)} />
    </>
  );
}

export function BoardPage() {
  const css = useStyles();
  const refresh = useRefreshAll();
  const [params, setParams] = useSearchParams();
  const partners = useTable("partner", { filter: "statecode eq 0", orderBy: ["amp_name asc"] });
  const visits = useTable("visit", { filter: "_amp_partnerid_value ne null", orderBy: ["amp_visitdate desc"] });
  const { data: programs = [] } = useConferences();
  const [open, setOpen] = useState<Rec | null>(null);
  const [tab, setTab] = useState<ClientType>("Acquisition");
  const newParam = params.get("new");
  // ?new=1 (quick add) opens the form for the tab on screen; ?new=acquisition / retention picks the type.
  const adding: ClientType | null = newParam === "retention" ? "Retention" : newParam === "acquisition" ? "Acquisition" : newParam === "1" ? tab : null;
  const all = partners.data ?? [];
  const byType = (t: ClientType) => all.filter((p) => clientType(p) === t);
  const waiting = (p: Rec) => { const l = latestActivity(visits.data ?? [], p.amp_partnerid); return !!l && choiceLabel("activityoutcome", l.amp_activityoutcome) === "Yes" && !lid(l, "programid"); };
  const tabRows = useMemo(() => all.filter((p) => clientType(p) === tab), [all, tab]);
  const latest = (r: Rec) => latestActivity(visits.data ?? [], r.amp_partnerid);
  const filters = useFilters<Rec>(`board:${tab}`, tabRows, [
    { key: "type", label: "Partner type", value: (r) => lname(r, "partnertypeid") },
    { key: "country", label: "Country", value: (r) => choiceLabel("country", r.amp_country) },
    { key: "city", label: "City", value: (r) => r.amp_city },
    { key: "specialty", label: "Specialty", value: (r) => lname(r, "specialtyid") },
    { key: "outcome", label: "Latest outcome", value: (r) => (latest(r) ? choiceLabel("activityoutcome", latest(r)!.amp_activityoutcome) || "Logged, no outcome" : "No activity yet") },
    { key: "waiting", label: "Ready for conference", value: (r) => (waiting(r) ? "Yes, waiting for a conference" : "No") },
    { key: "followup", label: "Next follow-up", kind: "date", value: (r) => latest(r)?.amp_followupdate },
  ], (r) => [r.amp_name, r.amp_city, lname(r, "personid"), r.amp_contactperson].join(" "), { placeholder: "Search partner, city, contact" });
  const rows = filters.rows;

  const thisYear = programs.filter((p) => String(p.createdon ?? "").startsWith(String(year)));
  const workedIds = new Set(thisYear.map((p) => lid(p, "partnerid")).filter(Boolean));
  const worked = (partners.data ?? []).filter((p) => workedIds.has(p.amp_partnerid));
  const kept = worked.filter((p) => isRetention(p) || programs.some((x) => lid(x, "partnerid") === p.amp_partnerid && !String(x.createdon ?? "").startsWith(String(year))));

  if (partners.isLoading) return <Loading />;
  return (
    <div className={css.page}>
      <PageHeader title="Board — potential clients"
        subtitle="Acquisition: new clients to win. Retention: existing clients to keep. Partners are doctors, boards, societies, associations and universities in Egypt and KSA; a conference is created only from a partner's Yes."
        actions={<>
          <Button appearance={tab === "Acquisition" ? "primary" : "secondary"} onClick={() => setParams({ new: "acquisition" })}>New acquisition client</Button>
          <Button appearance={tab === "Retention" ? "primary" : "secondary"} onClick={() => setParams({ new: "retention" })}>New retention client</Button>
        </>} />
      {partners.error && <ErrorNote error={partners.error} />}
      <div className={css.grid}>
        <Stat label="Acquisition clients" value={byType("Acquisition").length} hint="New clients to win" />
        <Stat label="Retention clients" value={byType("Retention").length} hint="Existing clients to keep" />
        <Stat label={`Worked with in ${year}`} value={worked.length} />
        <Stat label="Kept from before" value={kept.length} tone="success" />
        <Stat label="New this year" value={worked.length - kept.length} />
        <Stat label="Waiting for a conference (Yes)" value={all.filter(waiting).length} tone="warning" />
      </div>
      <Section title={tab === "Acquisition" ? "Acquisition — new clients to win" : "Retention — existing clients to keep"}>
        <TabList selectedValue={tab} onTabSelect={(_, d) => setTab(d.value as ClientType)}>
          <Tab value="Acquisition">Acquisition ({byType("Acquisition").length})</Tab>
          <Tab value="Retention">Retention ({byType("Retention").length})</Tab>
        </TabList>
        {filters.pane}
        <DataTable rows={rows} rowKey={(r) => r.amp_partnerid} onRowClick={setOpen}
          empty={emptyText(filters.active, tab === "Acquisition" ? "No acquisition clients yet. Use New acquisition client to add one." : "No retention clients yet. Use New retention client to add one.")}
          columns={[
            { key: "n", label: "Partner", render: (r) => r.amp_name },
            { key: "t", label: "Partner type", render: (r) => lname(r, "partnertypeid") },
            { key: "c", label: "Country", render: (r) => choiceLabel("country", r.amp_country) },
            { key: "city", label: "City", render: (r) => r.amp_city ?? "" },
            { key: "l", label: "Latest outcome", render: (r) => { const l = latestActivity(visits.data ?? [], r.amp_partnerid); return l ? <StatusBadge value={choiceLabel("activityoutcome", l.amp_activityoutcome)} /> : "—"; } },
            { key: "f", label: "Next follow-up", render: (r) => fmtDate(latestActivity(visits.data ?? [], r.amp_partnerid)?.amp_followupdate) },
            { key: "p", label: "Conferences", render: (r) => programs.filter((p) => lid(p, "partnerid") === r.amp_partnerid).length || "" },
          ]} />
      </Section>
      {open && <PartnerDialog partner={open} visits={visits.data ?? []} programs={programs} onClose={() => setOpen(null)} />}
      <EntityDialog open={!!adding} title={adding === "Retention" ? "New retention client" : "New acquisition client"} table="partner" hide={["entity", "isreturning", "clienttype"]}
        fixed={{ amp_entity: C("entity", "Conference"), amp_clienttype: C("clienttype", adding ?? "Acquisition"), amp_isreturning: adding === "Retention" }}
        onSaved={() => { if (adding) setTab(adding); refresh(); }}
        onClose={() => { const p = new URLSearchParams(params); p.delete("new"); setParams(p); }} />
    </div>
  );
}
