// Academy requirement changes (review meeting 17 Dec 2026): pieces used by the stage panels.
// Each block names the requirement it implements (R1–R28 of docs/academy-app-requirement-changes).
import {
  Badge, Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Link,
  MessageBar, MessageBarBody, Option, Text, Textarea, tokens,
} from "@fluentui/react-components";
import { Add24Regular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityDialog } from "../components/Activity";
import { DataTable } from "../components/DataTable";
import { EntityDialog, EntityForm } from "../components/EntityForm";
import { Empty, Section, Stat, StatusBadge, fmtDate, fmtDateTime, fmtMoney, useAction, useStyles } from "../components/ui";
import { get, update, useTable } from "../lib/dv";
import { useRefreshAll } from "../lib/hooks";
import { submitContractForApproval, useMarketingStudio } from "../lib/integrations/marketingStudio";
import { courseStatus, useCourseLeads } from "../lib/integrations/marketingCourse";
import { printHtml } from "../lib/conference/print";
import { bind, C, choiceLabel, choiceOptions, choiceValue, inEntity, lid, lname, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import {
  costTotals, discountPercent, duplicateRegistrations, functionDashboard, isInternal, isWorkshop, lineVariance, refreshValidations, registrationAmounts,
  requiredAssets, saveOfflineRegistration, sponsorTotals, syncLaunchBudget, validateFunction, validationRows, type Bundle,
} from "../lib/workflow";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const ext = (u?: string) => (u ? (/^https?:\/\//i.test(u) ? u : `https://${u}`) : undefined);
export const LinkOut = ({ url, text }: { url?: string; text?: string }) =>
  url ? <Link href={ext(url)} target="_blank" rel="noopener noreferrer">{text ?? "Open"}</Link> : <>—</>;

function useRun() {
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const act = (fn: () => Promise<unknown>, msg: string) => run(async () => { try { await fn(); } finally { await refresh(); } }, msg);
  return { busy, act, refresh };
}

// ---- R16: documents table in every stage -------------------------------------------------------------
export function StageDocuments({ b, seq, editable }: { b: Bundle; seq: number; editable: boolean }) {
  const refresh = useRefreshAll();
  const [add, setAdd] = useState(false);
  const stage = b.stages.find((x) => x.seq === seq);
  const defId = lid(stage, "stagedefinitionid");
  const docs = b.documents.filter((d) => lid(d, "stagedefinitionid") === defId);
  return (
    <Section title={`Documents (${docs.length})`} actions={editable && defId && <Button size="small" icon={<Add24Regular />} onClick={() => setAdd(true)}>Add document</Button>}>
      <DataTable<Rec> rows={docs} rowKey={(d) => d.amp_documentid} empty="No documents attached to this stage yet."
        columns={[
          { key: "n", label: "Document", render: (d) => <LinkOut url={d.amp_url} text={d.amp_name} /> },
          { key: "t", label: "Type", render: (d) => choiceLabel("documenttype", d.amp_documenttype) },
          { key: "a", label: "Activity", render: (d) => lname(d, "activityid") || "Stage level" },
          { key: "notes", label: "Notes", render: (d) => d.amp_notes || "—" },
          { key: "c", label: "Added", render: (d) => fmtDate(d.createdon), sortValue: (d) => d.createdon },
        ]} />
      {defId && <EntityDialog open={add} onClose={() => setAdd(false)} title="Attach a document to this stage" table="document"
        only={["documenttype", "name", "url", "notes"]}
        fixed={{ ...bind("programid", "program", b.program.amp_programid), ...bind("stagedefinitionid", "stagedefinition", defId) }}
        onSaved={() => refresh()} />}
    </Section>
  );
}

// ---- R5: studio and marketing assets checklist ------------------------------------------------------
export function AssetsChecklist({ b, editable }: { b: Bundle; editable: boolean }) {
  const { busy, act } = useRun();
  const md = useTable("masterdata", { filter: "statecode eq 0", orderBy: ["amp_sortorder asc", "amp_name asc"] });
  const cat = choiceValue("masterdatacategory", "Studio & Marketing Assets");
  const items = (md.data ?? []).filter((r) => r.amp_category === cat).map((r) => String(r.amp_name));
  const chosen = requiredAssets(b.program);
  const [sel, setSel] = useState<string[] | null>(null);
  const cur = sel ?? chosen;
  const dirty = sel !== null && [...sel].sort().join("|") !== [...chosen].sort().join("|");
  if (isInternal(b.program)) return null;
  return (
    <Section title="Studio & marketing assets needed">
      <Text size={200}>Marketing is requested for every program that is not fully internal; media buying is optional. The selected items go to the Studio and Marketing teams when the Academy Manager approves the request.</Text>
      {!items.length ? <Empty text='No values yet. Add them in Master data → "Studio & Marketing Assets".' /> : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 4 }}>
          {[...new Set([...items, ...chosen])].map((i) => (
            <Checkbox key={i} label={i} checked={cur.includes(i)} disabled={!editable || busy}
              onChange={(_, d) => setSel(d.checked ? [...cur, i] : cur.filter((x) => x !== i))} />
          ))}
        </div>
      )}
      {editable && <div><Button appearance="primary" disabled={!dirty || busy} onClick={() => act(async () => {
        await update("program", b.program.amp_programid, { amp_requiredassets: cur.join("; ") || null });
        setSel(null);
      }, "Assets saved")}>Save assets</Button></div>}
      {b.program.amp_launchrequestedon && <Text size={200}>Request sent to Studio and Marketing on {fmtDateTime(b.program.amp_launchrequestedon)}.</Text>}
    </Section>
  );
}

// ---- R21: live leads from the CRM and studio asset tracking (replaces the manual leads board) ----------------
export function LaunchMonitor({ b }: { b: Bundle }) {
  const st = useStyles();
  const { studio, live } = useMarketingStudio(b.program);
  const leads = useCourseLeads(b.program);
  if (isInternal(b.program)) return null;
  const m = leads.data;
  const created = courseStatus(b.program) === "Created";
  const wanted = requiredAssets(b.program);
  const match = (name: string) => studio?.assets.find((a) => a.name.toLowerCase().includes(name.toLowerCase().split(" ")[0]) || name.toLowerCase().includes(a.name.toLowerCase().split(" ")[0]));
  return (
    <Section title="Leads and studio assets">
      <div className={st.grid}>
        <Stat label="Leads" value={m?.total ?? "—"} hint={created ? "Marketing & Recruitment" : "Request the marketing course first"} />
        <Stat label="Reached" value={m?.reached ?? "—"} />
        <Stat label="Enrolled" value={m?.enrolled ?? "—"} />
        <Stat label="Lead target" value={b.program.amp_leadtarget ?? "—"} />
      </div>
      {!live && <MessageBar intent="info"><MessageBarBody>The studio assets below are demo data until the Studio link is live. Leads come from Marketing & Recruitment and are not entered by hand.</MessageBarBody></MessageBar>}
      <DataTable<{ name: string }> rows={(wanted.length ? wanted : (studio?.assets ?? []).map((a) => a.name)).map((name) => ({ name }))} rowKey={(r) => r.name}
        empty="No assets requested."
        columns={[
          { key: "n", label: "Asset requested", render: (r) => r.name },
          { key: "s", label: "Status", render: (r) => <StatusBadge value={match(r.name)?.status ?? "Requested"} /> },
          { key: "d", label: "Due", render: (r) => fmtDate(match(r.name)?.dueDate) },
          { key: "x", label: "Delivered on", render: (r) => fmtDate(match(r.name)?.deliveredOn) },
        ]} />
    </Section>
  );
}

// ---- R28: cost breakdown --------------------------------------------------------------------------------
export function CostLines({ b, mode, editable }: { b: Bundle; mode: "budget" | "actual"; editable: boolean }) {
  const { act } = useRun();
  const [edit, setEdit] = useState<Rec | null>(null);
  const [add, setAdd] = useState(false);
  const t = costTotals(b);
  const p = b.program;
  const only = mode === "budget" ? ["costcategoryid", "name", "budgetamount"] : ["costcategoryid", "name", "budgetamount", "actualamount", "variancereason"];
  const after = () => act(() => syncLaunchBudget(b), "Cost line saved");
  return (
    <Section title={mode === "budget" ? "Budget breakdown" : "Costs: budget vs actual"}
      actions={editable && <Button size="small" icon={<Add24Regular />} onClick={() => setAdd(true)}>Add cost line</Button>}>
      <Text size={200}>Accreditation: {p.amp_hasaccreditation ? `Yes · fees ${fmtMoney(p.amp_accreditationfees)}` : "No"}. Cost types are configurable in Master data → Cost Categories.</Text>
      <DataTable<Rec> rows={b.costLines} rowKey={(r) => r.amp_budgetlineid} empty="No cost lines yet. The budget is a breakdown, not one number."
        onRowClick={editable ? (r) => setEdit(r) : undefined}
        columns={[
          { key: "c", label: "Cost type", render: (r) => lname(r, "costcategoryid") || "—" },
          { key: "n", label: "Item", render: (r) => r.amp_name },
          { key: "b", label: "Budget", render: (r) => fmtMoney(r.amp_budgetamount), sortValue: (r) => r.amp_budgetamount ?? 0 },
          ...(mode === "actual" ? [
            { key: "a", label: "Actual", render: (r: Rec) => fmtMoney(r.amp_actualamount), sortValue: (r: Rec) => r.amp_actualamount ?? 0 },
            { key: "v", label: "Variance", render: (r: Rec) => r.amp_actualamount == null ? "—" : <span style={{ color: lineVariance(r) > 0 ? tokens.colorPaletteRedForeground1 : undefined }}>{fmtMoney(lineVariance(r))}</span> },
            { key: "r", label: "Variance reason", render: (r: Rec) => r.amp_variancereason || (r.amp_actualamount != null && lineVariance(r) !== 0 ? <Badge color="warning" appearance="tint">Reason missing</Badge> : "—") },
          ] : []),
        ]} />
      <Text size={200}>Total budget <b>{fmtMoney(t.budget)}</b>{mode === "actual" && <> · actual <b>{fmtMoney(t.actual)}</b> · variance <b>{fmtMoney(t.variance)}</b></>}</Text>
      <EntityDialog open={add} onClose={() => setAdd(false)} title="Add cost line" table="budgetline" only={only} required={["costcategoryid", "budgetamount"]}
        lookupFilters={{ costcategoryid: (r) => inEntity(r, "Academy") }}
        fixed={bind("programid", "program", p.amp_programid)} onSaved={after} />
      <EntityDialog open={!!edit} onClose={() => setEdit(null)} title="Edit cost line" table="budgetline" record={edit ?? undefined} only={only}
        lookupFilters={{ costcategoryid: (r) => inEntity(r, "Academy") }} onSaved={after} />
    </Section>
  );
}

// ---- R26: sponsors (workshops only) ---------------------------------------------------------------------------
export function SponsorList({ b, editable }: { b: Bundle; editable: boolean }) {
  const refresh = useRefreshAll();
  const [add, setAdd] = useState(false);
  const [edit, setEdit] = useState<Rec | null>(null);
  if (!isWorkshop(b.program)) return null;
  const t = sponsorTotals(b);
  const named = (p: Rec, vals: Record<string, any>) => ({
    ...p, ...(vals.sponsorid?.name ? { amp_name: `${b.program.amp_programcode ?? ""} · ${vals.sponsorid.name}` } : {}),
    amp_sponsorshipstatus: C("sponsorshipstatus", Number(vals.amount || 0) > 0 ? "Confirmed" : "In discussion"),
  });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Text weight="semibold">Sponsors ({b.sponsorships.length}) · agreed {fmtMoney(t.agreed)} · collected {fmtMoney(t.collected)}</Text>
        {editable && <Button size="small" icon={<Add24Regular />} onClick={() => setAdd(true)}>Add sponsor</Button>}
      </div>
      <DataTable<Rec> rows={b.sponsorships} rowKey={(r) => r.amp_sponsorshipid} empty="No sponsors yet." onRowClick={editable ? (r) => setEdit(r) : undefined}
        columns={[
          { key: "s", label: "Sponsor", render: (r) => lname(r, "sponsorid") },
          { key: "a", label: "Agreed amount", render: (r) => fmtMoney(r.amp_amount) },
          { key: "c", label: "Collected amount", render: (r) => fmtMoney(r.amp_amountreceived) },
          { key: "st", label: "Status", render: (r) => <StatusBadge value={choiceLabel("sponsorshipstatus", r.amp_sponsorshipstatus)} /> },
        ]} />
      <EntityDialog open={add} onClose={() => setAdd(false)} title="Add sponsor" table="sponsorship" only={["sponsorid", "amount", "amountreceived"]}
        labels={{ amount: "Agreed Amount", amountreceived: "Collected Amount" }} required={["amount"]}
        lookupFilters={{ sponsorid: (r) => !b.sponsorships.some((x) => lid(x, "sponsorid") === r.amp_personid) }}
        fixed={{ ...bind("programid", "program", b.program.amp_programid), amp_source: C("sponsorshipsource", "New") }} transform={named}
        extraValidate={(x) => (Number(x.amountreceived || 0) > Number(x.amount || 0) ? "Collected amount cannot be more than the agreed amount." : undefined)}
        onSaved={() => refresh()} />
      <EntityDialog open={!!edit} onClose={() => setEdit(null)} title="Edit sponsor" table="sponsorship" record={edit ?? undefined} only={["sponsorid", "amount", "amountreceived"]}
        labels={{ amount: "Agreed Amount", amountreceived: "Collected Amount" }} transform={named}
        extraValidate={(x) => (Number(x.amountreceived || 0) > Number(x.amount || 0) ? "Collected amount cannot be more than the agreed amount." : undefined)}
        onSaved={() => refresh()} />
    </div>
  );
}

// ---- R23: offline registrations ---------------------------------------------------------------------------------
export function OfflineRegistrations({ b, editable }: { b: Bundle; editable: boolean }) {
  const st = useStyles();
  const { busy, act } = useRun();
  const [open, setOpen] = useState<Rec | "new" | null>(null);
  const blank = { name: "", email: "", phone: "", category: "", paid: "", receipt: "" };
  const [f, setF] = useState(blank);
  const start = (r?: Rec) => {
    setF(r ? { name: r.amp_name ?? "", email: r.amp_email ?? "", phone: r.amp_phone ?? "", category: choiceLabel("discountcategory", r.amp_discountcategory),
      paid: String(r.amp_amountpaid ?? ""), receipt: r.amp_receipt ?? "" } : blank);
    setOpen(r ?? "new");
  };
  const existing = open && open !== "new" ? open : undefined;
  const paid = Number(f.paid || 0);
  const calc = registrationAmounts(b, f.category || undefined, paid);
  const dup = open ? duplicateRegistrations(b, f.email, f.phone, existing?.amp_registrationid) : [];
  const offline = (r: Rec) => choiceLabel("registrationsource", r.amp_source) !== "Marketing CRM";
  const set = (k: keyof typeof blank) => (_: unknown, d: { value: string }) => setF((o) => ({ ...o, [k]: d.value }));
  const totals = b.registrations.reduce((t, r) => ({ paid: t.paid + Number(r.amp_amountpaid ?? 0), remaining: t.remaining + Math.max(0, Number(r.amp_remaining ?? 0)) }), { paid: 0, remaining: 0 });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <Text weight="semibold">Registrations ({b.registrations.length}) · paid {fmtMoney(totals.paid)} · remaining {fmtMoney(totals.remaining)}</Text>
        {editable && <Button size="small" icon={<Add24Regular />} onClick={() => start()}>Add offline registration</Button>}
      </div>
      <Text size={200}>Offline registrations are people the operations team registered directly (for example at a university visit). Online registrations come from the Marketing CRM. A person can only be registered once per program (same email or phone).</Text>
      <DataTable<Rec> rows={b.registrations} rowKey={(r) => r.amp_registrationid} empty="No registrations yet."
        onRowClick={editable ? (r) => offline(r) && start(r) : undefined}
        columns={[
          { key: "n", label: "Participant", render: (r) => r.amp_name },
          { key: "e", label: "Email / phone", render: (r) => [r.amp_email, r.amp_phone].filter(Boolean).join(" · ") },
          { key: "s", label: "Source", render: (r) => offline(r) ? "Offline / Operations" : "Online / CRM" },
          { key: "c", label: "Discount", render: (r) => choiceLabel("discountcategory", r.amp_discountcategory) || "—" },
          { key: "p", label: "Price", render: (r) => fmtMoney(r.amp_coursefee ?? r.amp_amountdue) },
          { key: "d", label: "Discount amount", render: (r) => fmtMoney(r.amp_discountamount) },
          { key: "pd", label: "Paid", render: (r) => fmtMoney(r.amp_amountpaid) },
          { key: "rm", label: "Remaining", render: (r) => fmtMoney(r.amp_remaining) },
          { key: "ps", label: "Payment", render: (r) => <StatusBadge value={choiceLabel("registrationpaymentstatus", r.amp_paymentstatus)} /> },
          { key: "rc", label: "Receipt", render: (r) => <LinkOut url={r.amp_receipt} text="Receipt" /> },
        ]} />
      <Dialog open={!!open} onOpenChange={(_, d) => !d.open && setOpen(null)}>
        <DialogSurface style={{ maxWidth: 680, width: "95vw" }}>
          <DialogBody>
            <DialogTitle>{existing ? "Edit offline registration" : "Add offline registration"}</DialogTitle>
            <DialogContent>
              <div className={st.formGrid}>
                <Field label="Participant" required><Input value={f.name} onChange={set("name")} /></Field>
                <Field label="Email" required><Input type="email" value={f.email} onChange={set("email")} /></Field>
                <Field label="Phone"><Input type="tel" value={f.phone} onChange={set("phone")} /></Field>
                <Field label="Discount category">
                  <Dropdown value={f.category} selectedOptions={f.category ? [f.category] : []} onOptionSelect={(_, d) => setF((o) => ({ ...o, category: d.optionValue ?? "" }))}>
                    <Option value="" text="None">None</Option>
                    {choiceOptions("discountcategory").map((o) => <Option key={o.value} value={o.label} text={`${o.label} (${discountPercent(b, o.label)}%)`}>{`${o.label} (${discountPercent(b, o.label)}%)`}</Option>)}
                  </Dropdown>
                </Field>
                <Field label="Amount paid"><Input type="number" min={0} value={f.paid} onChange={set("paid")} /></Field>
                <Field label="Payment receipt (link to the file or screenshot)" required={paid > 0}><Input type="url" value={f.receipt} onChange={set("receipt")} /></Field>
              </div>
              <Text size={200} style={{ display: "block", marginTop: 8 }}>
                Price {fmtMoney(calc.price)} − discount {fmtMoney(calc.discount)} − paid {fmtMoney(paid)} = remaining <b>{fmtMoney(calc.remaining)}</b> · {calc.status}
              </Text>
              {!calc.price && <MessageBar intent="warning"><MessageBarBody>Set the course price in Launch Planning first.</MessageBarBody></MessageBar>}
              {dup.length > 0 && <MessageBar intent="error"><MessageBarBody>{dup[0].amp_name} is already registered with the same email or phone ({offline(dup[0]) ? "offline" : "online / CRM"}).</MessageBarBody></MessageBar>}
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setOpen(null)} disabled={busy}>Cancel</Button>
              <Button appearance="primary" disabled={busy || dup.length > 0} onClick={() => act(async () => {
                await saveOfflineRegistration(b, { name: f.name, email: f.email, phone: f.phone, category: f.category || undefined, paid, receipt: f.receipt }, existing);
                setOpen(null);
              }, "Registration saved")}>Save</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
}

// ---- R25: delivery mode and location (replaces the Logistics & Place lane) ------------------------------------
export function DeliveryLocation({ b, editable }: { b: Bundle; editable: boolean }) {
  const refresh = useRefreshAll();
  return (
    <Section title="Delivery mode & location">
      <Text size={200}>Locations are created once (Locations page) and selected here. Tick "Held outside company venues" for courses at the client (for example B2B) and describe the place.</Text>
      <EntityForm table="program" record={b.program} only={["deliverymode", "offsite", "locationid", "locationdetails"]} readOnly={!editable}
        required={["deliverymode"]} extraValidate={(x) => (x.offsite && !String(x.locationdetails ?? "").trim() ? "Enter the location details for a course held outside our venues." : undefined)}
        onSaved={() => refresh()} />
    </Section>
  );
}

// ---- R17–R19: instructor candidate details, activities and contract ------------------------------------------
export function CandidateDialogs({ b, cand, mode, onClose, editable }: { b: Bundle; cand: Rec | null; mode: "edit" | "activity" | "contract" | null; onClose: () => void; editable: boolean }) {
  const refresh = useRefreshAll();
  if (!cand || !mode) return null;
  if (mode === "edit") return (
    <EntityDialog open title={`Candidate — ${lname(cand, "personid")}`} table="programinstructor" record={cand} readOnly={!editable}
      only={["internalinstructorid", "quotedfee", "agreedfee", "contractreference", "evaluation"]}
      labels={{ evaluation: "Evaluation Notes", internalinstructorid: "Internal Instructor (who inside the company)" }}
      extraValidate={(x) => (x.agreedfee !== "" && Number(x.agreedfee) < 0 ? "Agreed fee cannot be negative." : undefined)}
      onClose={onClose} onSaved={() => refresh()} />
  );
  if (mode === "activity") return (
    <ActivityDialog open onClose={onClose} program={b.program} regarding={{ kind: "faculty", id: cand.amp_programinstructorid }}
      title={`Log activity — ${lname(cand, "personid")}`} />
  );
  return <ContractDialog b={b} cand={cand} onClose={onClose} editable={editable} />;
}

function ContractDialog({ b, cand, onClose, editable }: { b: Bundle; cand: Rec; onClose: () => void; editable: boolean }) {
  const { busy, act } = useRun();
  const pid = lid(cand, "personid");
  const person = useQuery({ queryKey: ["person", pid], queryFn: () => get("person", pid!), enabled: !!pid });
  const p = person.data;
  const setup = b.rec.instructorsetup, cur = b.rec.curriculum;
  const fee = Number(cand.amp_agreedfee ?? setup?.amp_agreedfee ?? 0) || 0;
  const rows: [string, string][] = [
    ["Course name", b.program.amp_name],
    ["Program code", b.program.amp_programcode ?? ""],
    ["Dates", `${fmtDate(b.program.amp_startdate)} – ${fmtDate(b.program.amp_enddate)}`],
    ["Duration / hours", String(cur?.amp_durationdetails ?? cur?.amp_duration ?? "")],
    ["Agreed fee", fee ? fmtMoney(fee) : ""],
    ["Rate per hour", setup?.amp_rateperhour != null ? fmtMoney(setup.amp_rateperhour) : ""],
    ["Instructor", p?.amp_name ?? lname(cand, "personid")],
    ["Email", p?.amp_email ?? ""],
    ["Phone", p?.amp_phone ?? ""],
    ["Bank", [p?.amp_bankname, p?.amp_bankaccount].filter(Boolean).join(" · ")],
    ["IBAN", p?.amp_iban ?? ""],
  ];
  const missing = rows.filter(([, x]) => !String(x).trim()).map(([k]) => k);
  // TODO(BIZ): replace with Eng. Saif's contract template (Andalusia stamp and branding) when it is supplied.
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Instructor contract draft</title><style>body{font-family:Segoe UI,Arial,sans-serif;margin:40px;color:#222}
h1{font-size:20px}table{border-collapse:collapse;width:100%}td{border:1px solid #ccc;padding:6px 10px}td:first-child{width:35%;font-weight:600;background:#f6f6f6}
.note{margin-top:24px;font-size:12px;color:#666}</style></head><body><h1>Andalusia Academy — Instructor contract (draft)</h1><table>
${rows.map(([k, x]) => `<tr><td>${esc(k)}</td><td>${esc(x)}</td></tr>`).join("")}</table>
<p class="note">Draft generated by the Academy app. The final contract uses the approved Andalusia template.</p></body></html>`;
  const status = choiceLabel("contractstatus", cand.amp_contractstatus) || "Draft";
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 720, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>Instructor contract — {lname(cand, "personid")} <StatusBadge value={status} /></DialogTitle>
          <DialogContent style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <MessageBar intent="info"><MessageBarBody>Fields are filled from the program, the instructor stage and the instructor's People record. The branded template and the automatic approval emails (Dr. Hossam → Eng. Saif → instructor, operations owner in CC) are waiting on Eng. Saif's template.</MessageBarBody></MessageBar>
            <DataTable<[string, string]> rows={rows} rowKey={(r) => r[0]} columns={[
              { key: "k", label: "Field", render: (r) => <Text weight="semibold">{r[0]}</Text> },
              { key: "v", label: "Value", render: (r) => r[1] || <Badge color="warning" appearance="tint">Missing</Badge> },
            ]} />
            {missing.length > 0 && <Text size={200}>Missing: {missing.join(", ")}. Add bank details on the instructor's People record and the agreed fee on the candidate.</Text>}
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose}>Close</Button>
            <Button onClick={() => printHtml(html)}>Print draft</Button>
            {editable && status === "Draft" && (
              <Button appearance="primary" disabled={busy || missing.length > 0} onClick={() => act(async () => {
                await submitContractForApproval(cand);
                await update("programinstructor", cand.amp_programinstructorid, { amp_contractstatus: C("contractstatus", "Submitted for approval") });
                onClose();
              }, "Contract submitted for approval")}>Submit for approval</Button>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

// ---- R27: finance validation per function, dashboard and final finance tab --------------------------------------
export function FinanceValidation({ b, editable }: { b: Bundle; editable: boolean }) {
  const st = useStyles();
  const s = useSession();
  const { busy, act } = useRun();
  const [edit, setEdit] = useState<Rec | null>(null);
  const [judge, setJudge] = useState<{ r: Rec; status: "Validated" | "Wrong" | "Not applicable" } | null>(null);
  const [comment, setComment] = useState("");
  const rows = validationRows(b);
  const dash = functionDashboard(b);
  return (
    <>
      <Section title="Validation by function" actions={editable && <Button size="small" disabled={busy} onClick={() => act(() => refreshValidations(b), "Numbers refreshed from the app")}>Refresh from app data</Button>}>
        <Text size={200}>Each function's numbers come in from the app (operations registrations, instructor fees, B2B contract, marketing columns). Until the CRM and marketing integrations exist, enter the numbers by hand and put the link to the source sheet in "Source Sheet Link". Finance marks each line Validated or Wrong with a comment.</Text>
        <DataTable<Rec> rows={rows} rowKey={(r) => r.amp_financevalidationid} empty="Function lines are created when the supervisor approves operations. Press Refresh from app data to create them."
          onRowClick={editable ? (r) => setEdit(r) : undefined}
          columns={[
            { key: "f", label: "Function", render: (r) => <Text weight="semibold">{choiceLabel("financefunction", r.amp_function)}</Text> },
            { key: "sp", label: "Spend", render: (r) => fmtMoney(r.amp_spend) },
            { key: "l", label: "Leads", render: (r) => r.amp_leads ?? "—" },
            { key: "b", label: "Bookings / volume", render: (r) => r.amp_bookings ?? r.amp_registrations ?? "—" },
            { key: "rv", label: "Revenue / paid", render: (r) => fmtMoney(r.amp_revenue) },
            { key: "c", label: "Cost", render: (r) => fmtMoney(r.amp_cost) },
            { key: "src", label: "Source", render: (r) => <LinkOut url={r.amp_sourcelink} text="Sheet" /> },
            { key: "s", label: "Status", render: (r) => <StatusBadge value={choiceLabel("validationstatus", r.amp_validationstatus) || "Pending"} /> },
            { key: "cm", label: "Finance comment", render: (r) => r.amp_comment ? `${r.amp_comment}${lname(r, "validatedbyid") ? ` — ${lname(r, "validatedbyid")}` : ""}` : "—" },
            { key: "x", label: "", render: (r) => editable ? (
              <span style={{ display: "flex", gap: 4 }} onClick={(e) => e.stopPropagation()}>
                <Button size="small" onClick={() => { setComment(r.amp_comment ?? ""); setJudge({ r, status: "Validated" }); }}>Validate</Button>
                <Button size="small" onClick={() => { setComment(""); setJudge({ r, status: "Wrong" }); }}>Wrong</Button>
                <Button size="small" appearance="subtle" onClick={() => { setComment(r.amp_comment ?? ""); setJudge({ r, status: "Not applicable" }); }}>N/A</Button>
              </span>
            ) : null },
          ]} />
      </Section>
      <Section title="Program dashboard">
        <div className={st.grid}>
          <Stat label="Revenue" value={fmtMoney(dash.revenue)} hint={dash.sponsorship ? `incl. sponsorship ${fmtMoney(dash.sponsorship)}` : undefined} />
          <Stat label="Cost" value={fmtMoney(dash.cost)} hint={b.costLines.length ? "from the cost lines (actual)" : "from the functions"} />
          <Stat label="Profit" value={fmtMoney(dash.profit)} tone={dash.profit < 0 ? "danger" : "success"} />
          <Stat label="Registrations" value={b.registrations.length} />
        </div>
        <DataTable<(typeof dash.rows)[number]> rows={dash.rows} rowKey={(r) => r.fn} empty="No function numbers yet."
          columns={[
            { key: "f", label: "Function", render: (r) => r.fn },
            { key: "rv", label: "Revenue", render: (r) => fmtMoney(r.revenue) },
            { key: "v", label: "Volume", render: (r) => r.volume },
            { key: "c", label: "Cost", render: (r) => fmtMoney(r.cost) },
            { key: "p", label: "Profit", render: (r) => fmtMoney(r.profit) },
            { key: "s", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
          ]} />
      </Section>
      <EntityDialog open={!!edit} onClose={() => setEdit(null)} title={`Numbers — ${choiceLabel("financefunction", edit?.amp_function)}`} table="financevalidation" record={edit ?? undefined}
        only={["spend", "leads", "bookings", "registrations", "revenue", "cost", "sourcelink"]} onSaved={() => act(async () => {}, "Numbers saved")} />
      <Dialog open={!!judge} onOpenChange={(_, d) => !d.open && setJudge(null)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>{judge?.status === "Wrong" ? "Mark the numbers as wrong" : judge?.status === "Validated" ? "Validate the numbers" : "Not applicable"} — {choiceLabel("financefunction", judge?.r.amp_function)}</DialogTitle>
            <DialogContent>
              <Field label="Comment" required={judge?.status === "Wrong"}><Textarea value={comment} onChange={(_, d) => setComment(d.value)} rows={3} /></Field>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setJudge(null)}>Cancel</Button>
              <Button appearance="primary" disabled={busy} onClick={() => judge && act(async () => { await validateFunction(s, judge.r, judge.status, comment.trim()); setJudge(null); }, "Saved")}>Save</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}

/** Copy the calculated totals into the final finance record so Finance can adjust them. */
export async function applyCalculatedTotals(b: Bundle) {
  const f = b.rec.finance;
  if (!f) return;
  const d = functionDashboard(b);
  await update("finance", f.amp_financeid, {
    amp_actualrevenue: d.revenue - d.sponsorship, amp_sponsorshipamount: d.sponsorship, amp_actualcost: d.cost, amp_margin: d.profit,
  });
}

