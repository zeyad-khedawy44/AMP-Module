// Board of potential clients (CLAUDE.md §4.1): partners, activity log, "Create conference" from a Yes.
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, Text,
} from "@fluentui/react-components";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DataTable } from "../../components/DataTable";
import { EntityDialog, FieldInput } from "../../components/EntityForm";
import { ErrorNote, Loading, PageHeader, Section, Stat, StatusBadge, fmtDate, useAction, useStyles } from "../../components/ui";
import { CPOS, COUNTRY_CURRENCY } from "../../lib/conference/config";
import { createConference, latestActivity, type NewConference } from "../../lib/conference/engine";
import { useTable } from "../../lib/dv";
import { programLabel, useRefreshAll } from "../../lib/hooks";
import { C, choiceLabel, field, lid, lname, type Rec } from "../../lib/model";
import { useSession } from "../../lib/session";
import { ActivityDialog, ActivityList } from "./Activity";
import { KV, useConfRef, useConferences } from "./common";

const year = new Date().getFullYear();

function CreateConferenceDialog({ partner, yes, onClose }: { partner: Rec; yes: Rec; onClose: () => void }) {
  const s = useSession();
  const st = useStyles();
  const nav = useNavigate();
  const { ref } = useConfRef();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const country = (choiceLabel("country", partner.amp_country) || "Egypt") as "Egypt" | "KSA";
  const [f, setF] = useState<NewConference>({ name: "", country, city: partner.amp_city ?? "", currency: COUNTRY_CURRENCY[country] });
  const [specialty, setSpecialty] = useState<{ id: string; name: string } | null>(lid(partner, "specialtyid") ? { id: lid(partner, "specialtyid")!, name: lname(partner, "specialtyid") } : null);
  const save = () => run(async () => {
    const id = await createConference(s, ref!, partner, yes, { ...f, specialtyId: specialty?.id });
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
              Creates the conference, its 13 stages (Board completed), the marketing plan, and loads every sponsor from earlier conferences as Not contacted.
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
              <Field label="Category / specialty"><FieldInput f={field("program", "specialtyid")} value={specialty} onChange={setSpecialty} /></Field>
              <Field label="Start date"><Input type="date" value={f.startdate ?? ""} onChange={(_, d) => setF({ ...f, startdate: d.value })} /></Field>
              <Field label="End date"><Input type="date" value={f.enddate ?? ""} onChange={(_, d) => setF({ ...f, enddate: d.value })} /></Field>
              <Field label="Target capacity" hint="Used for catering, badges and production; never blocks a registration.">
                <Input type="number" value={f.targetcapacity?.toString() ?? ""} onChange={(_, d) => setF({ ...f, targetcapacity: d.value ? Number(d.value) : undefined })} />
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
  const s = useSession();
  const nav = useNavigate();
  const [logging, setLogging] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const refresh = useRefreshAll();
  const canWork = s.confHas(CPOS.PART);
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
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", gap: 12, marginBottom: 16 }}>
              <KV label="Type" value={lname(partner, "partnertypeid")} />
              <KV label="Country / city" value={[choiceLabel("country", partner.amp_country), partner.amp_city].filter(Boolean).join(" · ")} />
              <KV label="Contact person" value={partner.amp_contactperson} />
              <KV label="Doctor / organization" value={lname(partner, "contactid") || lname(partner, "accountid")} />
              <KV label="Returning" value={partner.amp_isreturning ? "Yes" : "No"} />
              <KV label="Default share" value={partner.amp_defaultsharepercent != null ? `${partner.amp_defaultsharepercent}% (${choiceLabel("partnersharetype", partner.amp_defaultsharetype)})` : ""} />
            </div>
            {confs.length > 0 && (
              <Section title="Conferences">
                {confs.map((p) => <Button key={p.amp_programid} appearance="subtle" onClick={() => nav(`/conferences/${p.amp_programid}`)}>{programLabel(p)} — {choiceLabel("programstatus", p.amp_programstatus)}</Button>)}
              </Section>
            )}
            <div style={{ height: 12 }} />
            <Section title="Activities" actions={canWork && <Button size="small" onClick={() => setLogging(true)}>Log activity</Button>}>
              <ActivityList visits={mine} />
            </Section>
          </DialogContent>
          <DialogActions>
            {canWork && <Button onClick={() => setEditing(true)}>Edit partner</Button>}
            {yesOpen && canWork && <Button appearance="primary" onClick={() => setCreating(true)}>Create conference</Button>}
            <Button onClick={onClose}>Close</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
      <ActivityDialog open={logging} onClose={() => setLogging(false)} regarding={{ kind: "partner", id: partner.amp_partnerid }} title={`Activity with ${partner.amp_name}`} />
      {creating && last && <CreateConferenceDialog partner={partner} yes={last} onClose={() => { setCreating(false); onClose(); }} />}
      <EntityDialog open={editing} title="Edit partner" table="partner" record={partner} hide={["entity"]} onSaved={() => refresh()} onClose={() => setEditing(false)} />
    </>
  );
}

export function BoardPage() {
  const s = useSession();
  const css = useStyles();
  const refresh = useRefreshAll();
  const [params, setParams] = useSearchParams();
  const partners = useTable("partner", { filter: "statecode eq 0", orderBy: ["amp_name asc"] });
  const visits = useTable("visit", { filter: "_amp_partnerid_value ne null", orderBy: ["amp_visitdate desc"] });
  const { data: programs = [] } = useConferences();
  const [open, setOpen] = useState<Rec | null>(null);
  const [filter, setFilter] = useState("");
  const adding = params.get("new") === "1";
  const rows = useMemo(() => (partners.data ?? []).filter((p) => !filter || String(p.amp_name).toLowerCase().includes(filter.toLowerCase())), [partners.data, filter]);

  const thisYear = programs.filter((p) => String(p.createdon ?? "").startsWith(String(year)));
  const workedIds = new Set(thisYear.map((p) => lid(p, "partnerid")).filter(Boolean));
  const worked = (partners.data ?? []).filter((p) => workedIds.has(p.amp_partnerid));
  const kept = worked.filter((p) => p.amp_isreturning || programs.some((x) => lid(x, "partnerid") === p.amp_partnerid && !String(x.createdon ?? "").startsWith(String(year))));

  if (partners.isLoading) return <Loading />;
  return (
    <div className={css.page}>
      <PageHeader title="Board — potential clients" subtitle="Partners: doctors, boards, societies, associations and universities in Egypt and KSA. A conference is created only from a partner's Yes."
        actions={s.confHas(CPOS.PART) && <Button appearance="primary" onClick={() => setParams({ new: "1" })}>New partner</Button>} />
      {partners.error && <ErrorNote error={partners.error} />}
      <div className={css.grid}>
        <Stat label="Partners" value={partners.data?.length ?? 0} />
        <Stat label={`Worked with in ${year}`} value={worked.length} />
        <Stat label="Kept from before" value={kept.length} tone="success" />
        <Stat label="New this year" value={worked.length - kept.length} />
        <Stat label="Waiting for a conference (Yes)" value={(partners.data ?? []).filter((p) => { const l = latestActivity(visits.data ?? [], p.amp_partnerid); return l && choiceLabel("activityoutcome", l.amp_activityoutcome) === "Yes" && !lid(l, "programid"); }).length} tone="warning" />
      </div>
      <Section title="Partners" actions={<Input placeholder="Filter by name" value={filter} onChange={(_, d) => setFilter(d.value)} />}>
        <DataTable rows={rows} rowKey={(r) => r.amp_partnerid} onRowClick={setOpen} empty="No partners yet. Add the first potential client."
          columns={[
            { key: "n", label: "Partner", render: (r) => r.amp_name },
            { key: "t", label: "Type", render: (r) => lname(r, "partnertypeid") },
            { key: "c", label: "Country", render: (r) => choiceLabel("country", r.amp_country) },
            { key: "city", label: "City", render: (r) => r.amp_city ?? "" },
            { key: "l", label: "Latest outcome", render: (r) => { const l = latestActivity(visits.data ?? [], r.amp_partnerid); return l ? <StatusBadge value={choiceLabel("activityoutcome", l.amp_activityoutcome)} /> : "—"; } },
            { key: "f", label: "Next follow-up", render: (r) => fmtDate(latestActivity(visits.data ?? [], r.amp_partnerid)?.amp_followupdate) },
            { key: "p", label: "Conferences", render: (r) => programs.filter((p) => lid(p, "partnerid") === r.amp_partnerid).length || "" },
          ]} />
      </Section>
      {open && <PartnerDialog partner={open} visits={visits.data ?? []} programs={programs} onClose={() => setOpen(null)} />}
      <EntityDialog open={adding} title="New partner" table="partner" hide={["entity"]} fixed={{ amp_entity: C("entity", "Conference") }} onSaved={() => refresh()}
        onClose={() => { const p = new URLSearchParams(params); p.delete("new"); setParams(p); }} />
    </div>
  );
}
