import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, Tab, TabList, Textarea,
} from "@fluentui/react-components";
import { Add24Regular } from "@fluentui/react-icons";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { EntityDialog, FieldInput } from "../components/EntityForm";
import { Empty, Loading, PageHeader, Section, Stat, StatusBadge, fmtDate, fmtDateTime, useAction, useStyles } from "../components/ui";
import { create, useTable } from "../lib/dv";
import { programLabel, useRefreshAll } from "../lib/hooks";
import { choiceLabel, choiceOptions, lid, lname, type Field as MField, type Rec } from "../lib/model";
import { today } from "../lib/workflow";
import { usePrograms } from "../lib/hooks";

const accountField: MField = { name: "parentcustomerid", short: "account", label: "Organization", type: "lookup", opts: {}, target: "account" };

function AddContactDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: "", role: "", email: "", phone: "", notes: "" });
  const [account, setAccount] = useState<{ id: string; name: string } | null>(null);
  const [err, setErr] = useState<string>();
  const { busy, run } = useAction();
  const set = (k: keyof typeof f, val: string) => setF((o) => ({ ...o, [k]: val }));
  const save = () => {
    const name = f.name.trim();
    if (!name) { setErr("Contact person is required."); return; }
    setErr(undefined);
    const parts = name.split(/\s+/);
    const lastname = parts.length > 1 ? parts.pop()! : parts[0];
    const firstname = parts.length >= 1 && name.includes(" ") ? parts.join(" ") : null;
    run(async () => {
      await create("contact", {
        firstname, lastname,
        jobtitle: f.role || null, emailaddress1: f.email || null, telephone1: f.phone || null, description: f.notes || null,
        ...(account ? { "parentcustomerid_account@odata.bind": `/accounts(${account.id})` } : {}),
      });
      onSaved(); onClose();
      setF({ name: "", role: "", email: "", phone: "", notes: "" }); setAccount(null);
    }, "Contact added");
  };
  return (
    <Dialog open={open} onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 640, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>Add contact</DialogTitle>
          <DialogContent>
            <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>
              <Field label="Contact person" required><Input value={f.name} onChange={(_, d) => set("name", d.value)} /></Field>
              <Field label="Organization"><FieldInput f={accountField} value={account} onChange={setAccount} /></Field>
              <Field label="Role"><Input value={f.role} onChange={(_, d) => set("role", d.value)} /></Field>
              <Field label="Email"><Input type="email" value={f.email} onChange={(_, d) => set("email", d.value)} /></Field>
              <Field label="Phone"><Input type="tel" value={f.phone} onChange={(_, d) => set("phone", d.value)} /></Field>
              <Field label="Relationship notes" style={{ gridColumn: "1 / -1" }}><Textarea value={f.notes} onChange={(_, d) => set("notes", d.value)} /></Field>
            </div>
            {err && <div style={{ color: "#B10E1C", marginTop: 8 }}>{err}</div>}
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose} disabled={busy}>Cancel</Button>
            <Button appearance="primary" onClick={save} disabled={busy}>Add contact</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function VisitsPage() {
  const s = useStyles();
  const refresh = useRefreshAll();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<"visits" | "contacts">("visits");
  const [addVisit, setAddVisit] = useState(params.get("new") === "1");
  const [edit, setEdit] = useState<Rec | null>(null);
  const [addContact, setAddContact] = useState(false);
  const [status, setStatus] = useState<number | null>(null);
  const [programId, setProgramId] = useState("");
  const [search, setSearch] = useState("");

  const visits = useTable("visit", { filter: "statecode eq 0", orderBy: ["amp_visitdate desc"] });
  const programs = usePrograms("Academy", { filter: "statecode eq 0" });
  const contacts = useTable("contact", {
    filter: "statecode eq 0", select: ["contactid", "fullname", "jobtitle", "emailaddress1", "telephone1", "description", "_parentcustomerid_value"], orderBy: ["fullname asc"],
  });

  const rows = useMemo(() => (visits.data ?? [])
    .filter((x) => status == null || x.amp_visitstatus === status)
    .filter((x) => !programId || lid(x, "programid") === programId), [visits.data, status, programId]);
  const followUps = (visits.data ?? []).filter((x) => x.amp_followupdate && !x.amp_followupcompleted).sort((a, b) => String(a.amp_followupdate).localeCompare(String(b.amp_followupdate)));
  const overdueFollowUps = followUps.filter((x) => x.amp_followupdate < today());
  const contactRows = (contacts.data ?? []).filter((c) => !search || JSON.stringify([c.fullname, c.jobtitle, c.emailaddress1]).toLowerCase().includes(search.toLowerCase()));
  const closeAdd = () => { setAddVisit(false); if (params.get("new")) { params.delete("new"); setParams(params, { replace: true }); } };
  const outcomeRule = (vals: Record<string, any>) =>
    choiceLabel("visitstatus", vals.visitstatus) === "Completed" && !String(vals.outcome ?? "").trim() ? "Outcome / Comment is required when a visit is Completed." : undefined;

  return (
    <div className={s.page}>
      <PageHeader title="Visits" subtitle="Contact directory and visit records"
        actions={<>
          <Button icon={<Add24Regular />} onClick={() => setAddContact(true)}>Add contact</Button>
          <Button appearance="primary" icon={<Add24Regular />} onClick={() => setAddVisit(true)}>Add visit</Button>
        </>} />
      <div className={s.grid}>
        <Stat label="Visits" value={visits.data?.length ?? 0} />
        <Stat label="Upcoming" value={(visits.data ?? []).filter((x) => choiceLabel("visitstatus", x.amp_visitstatus) === "Upcoming").length} />
        <Stat label="Open follow-ups" value={followUps.length} tone={followUps.length ? "warning" : undefined} />
        <Stat label="Overdue follow-ups" value={overdueFollowUps.length} tone={overdueFollowUps.length ? "danger" : "success"} />
        <Stat label="Contacts" value={contacts.data?.length ?? 0} />
      </div>
      <TabList selectedValue={tab} onTabSelect={(_, d) => setTab(d.value as any)}>
        <Tab value="visits">Visits</Tab>
        <Tab value="contacts">Contact directory</Tab>
      </TabList>
      {tab === "visits" && <>
        <Section title="Follow-ups due">
          {followUps.length === 0 ? <Empty text="No open follow-ups." /> : (
            <DataTable rows={followUps} rowKey={(r) => r.amp_visitid} max={10} onRowClick={setEdit} columns={[
              { key: "d", label: "Follow-up", render: (r) => <span style={{ color: r.amp_followupdate < today() ? "#B10E1C" : undefined }}>{fmtDate(r.amp_followupdate)}</span>, sortValue: (r) => r.amp_followupdate },
              { key: "c", label: "Contact", render: (r) => lname(r, "contactid") },
              { key: "p", label: "Purpose", render: (r) => r.amp_name },
              { key: "n", label: "Next steps", render: (r) => r.amp_nextsteps ?? "" },
            ]} />
          )}
        </Section>
        <Section title="Visit records" actions={<>
          <Dropdown value={status == null ? "All statuses" : choiceLabel("visitstatus", status)} selectedOptions={[status == null ? "" : String(status)]}
            onOptionSelect={(_, d) => setStatus(d.optionValue ? Number(d.optionValue) : null)}>
            <Option value="">All statuses</Option>
            {choiceOptions("visitstatus").map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
          </Dropdown>
          <Dropdown value={programId ? programLabel(programs.data?.find((p) => p.amp_programid === programId)) : "All programs"} selectedOptions={[programId]}
            onOptionSelect={(_, d) => setProgramId(d.optionValue ?? "")}>
            <Option value="">All programs</Option>
            {(programs.data ?? []).map((p) => <Option key={p.amp_programid} value={p.amp_programid} text={programLabel(p)}>{programLabel(p)}</Option>)}
          </Dropdown>
        </>}>
          {visits.isLoading ? <Loading /> : (
            <DataTable rows={rows} rowKey={(r) => r.amp_visitid} onRowClick={setEdit} empty="No visits recorded yet." columns={[
              { key: "date", label: "Date", render: (r) => fmtDateTime(r.amp_visitdate), sortValue: (r) => r.amp_visitdate ?? "" },
              { key: "contact", label: "Contact", render: (r) => lname(r, "contactid") },
              { key: "purpose", label: "Purpose", render: (r) => r.amp_name },
              { key: "program", label: "Program", render: (r) => lname(r, "programid") || "—" },
              { key: "lane", label: "Activity", render: (r) => lname(r, "activityid") || "—" },
              { key: "type", label: "Type", render: (r) => choiceLabel("visittype", r.amp_visittype) || "—" },
              { key: "status", label: "Status", render: (r) => <StatusBadge value={choiceLabel("visitstatus", r.amp_visitstatus)} /> },
              { key: "fu", label: "Follow-up", render: (r) => r.amp_followupdate ? `${fmtDate(r.amp_followupdate)}${r.amp_followupcompleted ? " ✓" : ""}` : "—" },
            ]} />
          )}
        </Section>
      </>}
      {tab === "contacts" && (
        <Section title="Contact directory" actions={<Input placeholder="Search contacts" value={search} onChange={(_, d) => setSearch(d.value)} />}>
          {contacts.isLoading ? <Loading /> : (
            <DataTable rows={contactRows} rowKey={(r) => r.contactid} empty="No contacts yet." columns={[
              { key: "fullname", label: "Contact person" },
              { key: "org", label: "Organization", render: (r) => r["_parentcustomerid_value@OData.Community.Display.V1.FormattedValue"] ?? "—" },
              { key: "jobtitle", label: "Role", render: (r) => r.jobtitle ?? "—" },
              { key: "emailaddress1", label: "Email", render: (r) => r.emailaddress1 ?? "—" },
              { key: "telephone1", label: "Phone", render: (r) => r.telephone1 ?? "—" },
              { key: "description", label: "Relationship notes", render: (r) => r.description ?? "" },
            ]} />
          )}
        </Section>
      )}
      <EntityDialog open={addVisit} title="Add visit" table="visit" extraValidate={outcomeRule} onClose={closeAdd} onSaved={() => refresh()} />
      <EntityDialog open={!!edit} title="Edit visit" table="visit" record={edit ?? undefined} extraValidate={outcomeRule} onClose={() => setEdit(null)} onSaved={() => refresh()} />
      <AddContactDialog open={addContact} onClose={() => setAddContact(false)} onSaved={() => refresh()} />
    </div>
  );
}
