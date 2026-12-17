// Registration & attendance desk (CLAUDE.md §4.7): price list → registration → QR → badge → survey → certificate.
import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, Text, Textarea, tokens,
} from "@fluentui/react-components";
import { useEffect, useMemo, useRef, useState } from "react";
import { DataTable } from "../../components/DataTable";
import { emptyText, useFilters } from "../../components/FilterPane";
import { FieldInput } from "../../components/EntityForm";
import { ErrorNote, Loading, PageHeader, Section, Stat, StatusBadge, downloadCsv, fmtDateTime, useAction, useStyles } from "../../components/ui";
import {
  certificateEligible, computeTotals, feeFor, lastEventDay, money, recordPayment, recordSurvey, registerAttendee, sendSurvey, todayIso, type ConfBundle,
} from "../../lib/conference/engine";
import { badgesHtml, certificateHtml, printHtml, qrDataUrl } from "../../lib/conference/print";
import { update } from "../../lib/dv";
import { useRefreshAll } from "../../lib/hooks";
import { choiceLabel, choiceOptions, field, lid, lname, type Rec } from "../../lib/model";
import { useSession } from "../../lib/session";
import { ConfPicker, KV, useConf, useSelectedConf } from "./common";

const lbl = (set: string, v: unknown) => choiceLabel(set, v as number);

function RegisterDialog({ cb, onClose }: { cb: ConfBundle; onClose: () => void }) {
  const s = useSession();
  const st = useStyles();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [f, setF] = useState({ fullName: "", email: "", phone: "", source: "Manual entry", crmReference: "", includeConference: true, amountPaid: "" });
  const [cat, setCat] = useState<{ id: string; name: string } | null>(null);
  const [method, setMethod] = useState<{ id: string; name: string } | null>(null);
  const [ws, setWs] = useState<string[]>([]);
  const due = (f.includeConference ? feeFor(cb, cat?.id, null) : 0) + ws.reduce((a, w) => a + feeFor(cb, cat?.id, w), 0);
  const save = () => run(async () => {
    await registerAttendee(s, cb, { ...f, categoryId: cat?.id, paymentMethodId: method?.id, workshopIds: ws, amountPaid: f.amountPaid ? Number(f.amountPaid) : 0 });
    await refresh();
    onClose();
  }, "Registered");
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 760, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>Register attendee</DialogTitle>
          <DialogContent>
            <div className={st.formGrid}>
              <Field label="Full name" required><Input value={f.fullName} onChange={(_, d) => setF({ ...f, fullName: d.value })} /></Field>
              <Field label="Email" required hint="Matched to an existing person by email."><Input type="email" value={f.email} onChange={(_, d) => setF({ ...f, email: d.value })} /></Field>
              <Field label="Phone"><Input type="tel" value={f.phone} onChange={(_, d) => setF({ ...f, phone: d.value })} /></Field>
              <Field label="Attendee category"><FieldInput f={field("registration", "categoryid")} value={cat} onChange={setCat} /></Field>
              <Field label="Source">
                <Dropdown value={f.source} selectedOptions={[f.source]} onOptionSelect={(_, d) => setF({ ...f, source: d.optionValue ?? "Manual entry" })}>
                  {choiceOptions("registrationsource").map((o) => <Option key={o.value} value={o.label}>{o.label}</Option>)}
                </Dropdown>
              </Field>
              {f.source === "Marketing CRM" && <Field label="CRM reference"><Input value={f.crmReference} onChange={(_, d) => setF({ ...f, crmReference: d.value })} /></Field>}
              <Field label="Book" className={st.full}>
                <Checkbox label={`Conference (${money(cb.program, feeFor(cb, cat?.id, null))})`} checked={f.includeConference} onChange={(_, d) => setF({ ...f, includeConference: !!d.checked })} />
                {cb.workshops.map((w) => (
                  <Checkbox key={w.amp_workshopid} label={`${w.amp_name} (${money(cb.program, feeFor(cb, cat?.id, w.amp_workshopid))})`} checked={ws.includes(w.amp_workshopid)}
                    onChange={(_, d) => setWs((o) => (d.checked ? [...o, w.amp_workshopid] : o.filter((x) => x !== w.amp_workshopid)))} />
                ))}
              </Field>
              <Field label="Payment method"><FieldInput f={field("registration", "paymentmethodid")} value={method} onChange={setMethod} /></Field>
              <Field label={`Amount paid (due ${money(cb.program, due)})`}><Input type="number" value={f.amountPaid} onChange={(_, d) => setF({ ...f, amountPaid: d.value })} /></Field>
            </div>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose} disabled={busy}>Cancel</Button>
            <Button appearance="primary" onClick={save} disabled={busy}>Register</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** CSV upload (F8): name,email,phone,category,workshops(;-separated),amountpaid */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

function UploadDialog({ cb, onClose }: { cb: ConfBundle; onClose: () => void }) {
  const s = useSession();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [rows, setRows] = useState<string[][]>([]);
  const [log, setLog] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const cats = cb.masterdata.filter((m) => lbl("masterdatacategory", m.amp_category) === "Attendee Categories");
  const go = () => run(async () => {
    const out: string[] = [];
    let ok = 0;
    for (const [i, r] of rows.entries()) {
      const [name, email, phone, category, workshops, paid] = r.map((x) => (x ?? "").trim());
      try {
        const wIds = (workshops || "").split(";").map((x) => x.trim()).filter(Boolean).map((n) => {
          const w = cb.workshops.find((x) => String(x.amp_name).toLowerCase() === n.toLowerCase());
          if (!w) throw new Error(`unknown workshop "${n}"`);
          return w.amp_workshopid as string;
        });
        await registerAttendee(s, cb, {
          fullName: name, email, phone, source: "Upload", includeConference: true, workshopIds: wIds,
          categoryId: cats.find((c) => String(c.amp_name).toLowerCase() === (category || "").toLowerCase())?.amp_masterdataid, amountPaid: paid ? Number(paid) : 0,
        });
        ok++;
      } catch (e) { out.push(`Row ${i + 2} (${email || name}): ${e instanceof Error ? e.message : String(e)}`); }
    }
    setLog([`${ok} registered, ${out.length} not registered.`, ...out]);
    await refresh();
  });
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 760, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>Upload registrations (CSV)</DialogTitle>
          <DialogContent>
            <Text block>Columns, with a header row: <b>name, email, phone, category, workshops, amountpaid</b>. Separate several workshops with “;”. Everyone is booked for the conference.</Text>
            <div style={{ display: "flex", gap: 8, margin: "12px 0" }}>
              <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setRows(parseCsv(await file.text()).slice(1)); }} />
              <Button size="small" onClick={() => downloadCsv("registrations-template.csv", [["name", "email", "phone", "category", "workshops", "amountpaid"], ["Sample Doctor", "sample@example.com", "", "Doctor", "", "0"]])}>Template</Button>
            </div>
            {rows.length > 0 && <Text block>{rows.length} row(s) ready.</Text>}
            {log.map((l) => <Text key={l} block size={200}>{l}</Text>)}
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose} disabled={busy}>Close</Button>
            <Button appearance="primary" disabled={busy || !rows.length} onClick={go}>Register {rows.length} people</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function AttendeeDialog({ cb, reg, onClose }: { cb: ConfBundle; reg: Rec; onClose: () => void }) {
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [qr, setQr] = useState("");
  const [paid, setPaid] = useState(String(reg.amp_amountpaid ?? 0));
  const [score, setScore] = useState("");
  const [comments, setComments] = useState("");
  useEffect(() => { qrDataUrl(reg.amp_qrtoken ?? "", 240).then(setQr); }, [reg.amp_qrtoken]);
  const items = cb.items.filter((i) => lid(i, "registrationid") === reg.amp_registrationid);
  const eligible = certificateEligible(cb.program, reg);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 860, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>{reg.amp_name}</DialogTitle>
          <DialogContent>
            <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
              <div style={{ textAlign: "center" }}>
                {qr && <img src={qr} alt="QR code" width={200} height={200} />}
                <Text block size={100} style={{ color: tokens.colorNeutralForeground3 }}>The QR holds only a random token.</Text>
              </div>
              <div style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(170px, 100%), 1fr))", gap: 12, alignContent: "start" }}>
                <KV label="Email" value={reg.amp_email} /><KV label="Phone" value={reg.amp_phone} /><KV label="Category" value={lname(reg, "categoryid")} />
                <KV label="Source" value={lbl("registrationsource", reg.amp_source)} />
                <KV label="Booked" value={items.map((i) => lname(i, "workshopid") || "Conference").join(", ")} />
                <KV label="Amount due" value={money(cb.program, reg.amp_amountdue)} />
                <KV label="Payment" value={<StatusBadge value={lbl("registrationpaymentstatus", reg.amp_paymentstatus)} />} />
                <KV label="Present" value={reg.amp_ispresent ? "Yes" : "No"} />
                <KV label="Badge printed" value={fmtDateTime(reg.amp_badgeprintedon)} />
                <KV label="Survey" value={lbl("surveystatus", reg.amp_surveystatus)} />
                <KV label="Certificate" value={fmtDateTime(reg.amp_certificateissuedon)} />
              </div>
            </div>
            {(
              <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 16 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                  <Field label="Amount paid"><Input type="number" value={paid} onChange={(_, d) => setPaid(d.value)} /></Field>
                  <Button disabled={busy} onClick={() => run(async () => { await recordPayment(cb, reg, Number(paid || 0)); await refresh(); onClose(); }, "Payment recorded")}>Record payment</Button>
                </div>
                {lbl("surveystatus", reg.amp_surveystatus) !== "Completed" && (
                  <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
                    <Field label="Survey score (0–5)"><Input type="number" min={0} max={5} value={score} onChange={(_, d) => setScore(d.value)} style={{ width: 120 }} /></Field>
                    <Field label="Comments" style={{ flex: 1 }}><Textarea value={comments} onChange={(_, d) => setComments(d.value)} rows={1} /></Field>
                    <Button disabled={busy || score === ""} onClick={() => run(async () => { await recordSurvey(cb, reg, Number(score), comments); await refresh(); onClose(); }, "Survey recorded")}>Record survey</Button>
                  </div>
                )}
              </div>
            )}
          </DialogContent>
          <DialogActions>
            {<Button disabled={busy} onClick={() => run(async () => {
              printHtml(await badgesHtml(cb.program, [reg]));
              await update("registration", reg.amp_registrationid, { amp_badgeprintedon: new Date().toISOString() });
              await refresh();
            })}>Print badge</Button>}
            {eligible && <Button appearance="primary" disabled={busy} onClick={() => run(async () => {
              printHtml(certificateHtml(cb, reg));
              if (!reg.amp_certificateissuedon) await update("registration", reg.amp_registrationid, { amp_certificateissuedon: new Date().toISOString() });
              await refresh();
            })}>Certificate</Button>}
            <Button onClick={onClose}>Close</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function RegistrationPage() {
  const st = useStyles();
  const sel = useSelectedConf();
  const { data: cb, isLoading, error } = useConf(sel.id);
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [upload, setUpload] = useState(false);
  const [open, setOpen] = useState<Rec | null>(null);
  const booked = (r: Rec) => (cb?.items ?? []).filter((i) => lid(i, "registrationid") === r.amp_registrationid).map((i) => lname(i, "workshopid") || "Conference");
  const filters = useFilters<Rec>(`registrations:${sel.id ?? ""}`, cb?.registrations ?? [], [
    { key: "cat", label: "Category", value: (r) => lname(r, "categoryid") },
    { key: "booked", label: "Booked", value: booked },
    { key: "pay", label: "Payment", value: (r) => lbl("registrationpaymentstatus", r.amp_paymentstatus) },
    { key: "src", label: "Source", value: (r) => lbl("registrationsource", r.amp_source) },
    { key: "present", label: "Attendance", value: (r) => (r.amp_ispresent ? "Present" : "Not yet present") },
    { key: "badge", label: "Badge", value: (r) => (r.amp_badgeprintedon ? "Printed" : "Not printed") },
    { key: "survey", label: "Survey", value: (r) => lbl("surveystatus", r.amp_surveystatus) },
    { key: "cert", label: "Certificate", value: (r) => (r.amp_certificateissuedon ? "Issued" : cb && certificateEligible(cb.program, r) ? "Ready to issue" : "Not eligible yet") },
  ], (r) => [r.amp_name, r.amp_email, r.amp_phone, r.amp_crmreference].join(" "), { placeholder: "Search name, email, phone" });
  const rows = filters.rows;
  if (sel.isLoading) return <Loading />;
  const t = cb ? computeTotals(cb) : undefined;
  const cap = cb?.program.amp_targetcapacity;
  const regOpen = cb && cb.pricelists.some((x) => !lid(x, "workshopid"));
  return (
    <div className={st.page}>
      <PageHeader title="Registration & attendance" subtitle="Registrations, QR codes, badges, survey and certificates. Target capacity never blocks a registration."
        actions={<ConfPicker {...sel} />} />
      {error && <ErrorNote error={error} />}
      {!sel.id && <Text>No conferences yet.</Text>}
      {isLoading && <Loading />}
      {cb && t && (
        <>
          <div className={st.grid}>
            <Stat label="Registered" value={t.registered} hint={cap ? `${Math.round((t.registered / cap) * 100)}% of target ${cap}` : "No target capacity"} />
            <Stat label="Paid" value={cb.registrations.filter((r) => lbl("registrationpaymentstatus", r.amp_paymentstatus) === "Paid").length} />
            <Stat label="Present" value={t.present} hint={cap ? `${Math.round((t.present / cap) * 100)}% of target` : undefined} tone="success" />
            <Stat label="Registration revenue" value={money(cb.program, t.regRevenue)} />
            <Stat label="Surveys completed" value={cb.registrations.filter((r) => lbl("surveystatus", r.amp_surveystatus) === "Completed").length} />
            {cb.workshops.map((w) => {
              const n = cb.items.filter((i) => lid(i, "workshopid") === w.amp_workshopid).length;
              return <Stat key={w.amp_workshopid} label={w.amp_name} value={n} hint={w.amp_targetcapacity ? `of target ${w.amp_targetcapacity}` : undefined} />;
            })}
          </div>
          {!regOpen && <Text style={{ color: tokens.colorPaletteDarkOrangeForeground1 }}>Set the conference fee in stage 7 (price list) before registering attendees.</Text>}
          <Section title="Registrations" actions={<>
            {<Button disabled={busy || !cb.registrations.some((r) => !r.amp_badgeprintedon)} onClick={() => run(async () => {
              const todo = cb.registrations.filter((r) => !r.amp_badgeprintedon && lbl("registrationsource", r.amp_source) !== "Walk-in");
              printHtml(await badgesHtml(cb.program, todo));
              const now = new Date().toISOString();
              for (const r of todo) await update("registration", r.amp_registrationid, { amp_badgeprintedon: now });
              await refresh();
            }, "Badges sent to the printer")}>Print badges (pre-registered)</Button>}
            {<Button disabled={busy || !lastEventDay(cb) || todayIso() <= lastEventDay(cb)!} onClick={() => run(async () => { const n = await sendSurvey(cb); await refresh(); return n; }, "Survey marked as sent to everyone present")}>Send survey</Button>}
            <Button onClick={() => downloadCsv(`registrations-${cb.program.amp_programcode ?? ""}.csv`, [
              ["Name", "Email", "Phone", "Category", "Source", "Amount due", "Amount paid", "Payment", "Present", "Survey", "Certificate"],
              ...cb.registrations.map((r) => [r.amp_name, r.amp_email, r.amp_phone, lname(r, "categoryid"), lbl("registrationsource", r.amp_source), r.amp_amountdue, r.amp_amountpaid,
                lbl("registrationpaymentstatus", r.amp_paymentstatus), r.amp_ispresent ? "Yes" : "No", lbl("surveystatus", r.amp_surveystatus), r.amp_certificateissuedon ? "Issued" : ""]),
            ])}>Export</Button>
            {regOpen && <Button onClick={() => setUpload(true)}>Upload CSV</Button>}
            {regOpen && <Button appearance="primary" onClick={() => setAdding(true)}>Register</Button>}
          </>}>
            {filters.pane}
            <DataTable rows={rows} rowKey={(r) => r.amp_registrationid} onRowClick={setOpen} empty={emptyText(filters.active, "No registrations yet.")}
              columns={[
                { key: "n", label: "Name", render: (r) => r.amp_name },
                { key: "e", label: "Email", render: (r) => r.amp_email },
                { key: "c", label: "Category", render: (r) => lname(r, "categoryid") },
                { key: "i", label: "Booked", render: (r) => booked(r).join(", ") },
                { key: "d", label: "Due", render: (r) => money(cb.program, r.amp_amountdue) },
                { key: "pd", label: "Paid", render: (r) => money(cb.program, r.amp_amountpaid) },
                { key: "ps", label: "Payment", render: (r) => <StatusBadge value={lbl("registrationpaymentstatus", r.amp_paymentstatus)} /> },
                { key: "pr", label: "Present", render: (r) => (r.amp_ispresent ? "✔" : "") },
                { key: "b", label: "Badge", render: (r) => (r.amp_badgeprintedon ? "✔" : "") },
                { key: "sv", label: "Survey", render: (r) => lbl("surveystatus", r.amp_surveystatus) },
                { key: "ce", label: "Certificate", render: (r) => (r.amp_certificateissuedon ? "✔" : certificateEligible(cb.program, r) ? "Ready" : "") },
              ]} />
            <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
              Confirmation, survey and certificate emails will be sent automatically once the shared mailbox is connected; until then, open an attendee to show their QR code or print their certificate.
            </Text>
          </Section>
          {adding && <RegisterDialog cb={cb} onClose={() => setAdding(false)} />}
          {upload && <UploadDialog cb={cb} onClose={() => setUpload(false)} />}
          {open && <AttendeeDialog cb={cb} reg={open} onClose={() => setOpen(null)} />}
        </>
      )}
    </div>
  );
}
