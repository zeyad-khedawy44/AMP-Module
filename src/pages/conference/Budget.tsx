// Budget & costs — the financial layer (CLAUDE.md §4.9), behind the amp_FeatureFinance flag (F10).
import { RecordLink } from "../Details";
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Text, tokens } from "@fluentui/react-components";
import { useMemo, useState } from "react";
import { DataTable } from "../../components/DataTable";
import { EntityForm } from "../../components/EntityForm";
import { ErrorNote, Loading, PageHeader, Section, Stat, StatusBadge, fmtDate, useAction, useStyles } from "../../components/ui";
import { awardQuotation, computeTotals, currencyBind, isClosed, money, recalc, saveTotals, type ConfBundle } from "../../lib/conference/engine";
import { closingReportHtml, printHtml } from "../../lib/conference/print";
import { useTable } from "../../lib/dv";
import { useRefreshAll } from "../../lib/hooks";
import { bind, choiceLabel, lid, lname, type Rec } from "../../lib/model";
import { budgetLineColumns, budgetLineForm } from "./ConfPanels";
import { ConfPicker, Crud, useConf, useConfRef, useFeature, useSelectedConf } from "./common";

const lbl = (set: string, v: unknown) => choiceLabel(set, v as number);

function LineDialog({ cb, line, canEdit, onClose }: { cb: ConfBundle; line: Rec; canEdit: boolean; onClose: () => void }) {
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const quotes = useTable("quotation", { filter: `_amp_budgetlineid_value eq ${line.amp_budgetlineid}` });
  const pays = cb.payments.filter((p) => lid(p, "budgetlineid") === line.amp_budgetlineid);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 1000, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>{line.amp_name}</DialogTitle>
          <DialogContent>
            <EntityForm table="budgetline" record={line} {...budgetLineForm(cb)} readOnly={!canEdit} onSaved={() => refresh()} />
            <div style={{ height: 12 }} />
            <Crud title="Quotations" table="quotation" rows={quotes.data ?? []} canEdit={canEdit} addLabel="Add quotation" empty="No quotations yet."
              columns={[
                { key: "v", label: "Vendor", render: (r) => <RecordLink to={lid(r, "vendorid") && `/people/${lid(r, "vendorid")}`}>{lname(r, "vendorid")}</RecordLink> },
                { key: "a", label: "Amount", render: (r) => money(cb.program, r.amp_amount), sortValue: (r) => Number(r.amp_amount ?? 0) },
                { key: "u", label: "Valid until", render: (r) => fmtDate(r.amp_validuntil) },
                { key: "w", label: "Awarded", render: (r) => (r.amp_awarded ? "✔ Awarded" : canEdit ? <Button size="small" disabled={busy} onClick={(e) => { e.stopPropagation(); run(async () => { await awardQuotation(quotes.data ?? [], r, line); await refresh(); onClose(); }, "Quotation awarded"); }}>Award</Button> : "") },
              ]}
              form={{
                only: ["vendorid", "amount", "validuntil", "notes"], required: ["vendorid", "amount"],
                fixed: { ...bind("budgetlineid", "budgetline", line.amp_budgetlineid), ...currencyBind(cb.program), amp_awarded: false },
                transform: (p, v) => ({ ...p, amp_name: `${line.amp_name} · ${v.vendorid?.name ?? "Vendor"}` }),
              }} />
            <Section title="Payments for this line">
              <DataTable rows={pays} rowKey={(r) => r.amp_paymentid} empty="No payments."
                columns={[
                  { key: "t", label: "Type", render: (r) => lbl("paymenttype", r.amp_paymenttype) }, { key: "a", label: "Amount", render: (r) => money(cb.program, r.amp_amount) },
                  { key: "d", label: "Due", render: (r) => fmtDate(r.amp_duedate) }, { key: "p", label: "Paid", render: (r) => fmtDate(r.amp_paiddate) },
                  { key: "s", label: "Status", render: (r) => <StatusBadge value={lbl("paymentrecordstatus", r.amp_paymentstatus)} /> },
                ]} />
            </Section>
          </DialogContent>
          <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function BudgetPage() {
  const st = useStyles();
  const enabled = useFeature("amp_FeatureFinance", true);
  const { ref } = useConfRef();
  const sel = useSelectedConf();
  const { data: cb, isLoading, error } = useConf(sel.id);
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [line, setLine] = useState<Rec | null>(null);
  const t = useMemo(() => (cb ? computeTotals(cb) : undefined), [cb]);
  if (!enabled) return <div className={st.page}><PageHeader title="Budget & costs" /><Text>The financial layer is switched off (environment variable amp_FeatureFinance).</Text></div>;
  if (sel.isLoading) return <Loading />;
  const canEdit = !!cb && !isClosed(cb);
  const p = cb?.program;
  return (
    <div className={st.page}>
      <PageHeader title="Budget & costs" subtitle="Target budget per line, actuals, quotations, payments, partner share and net result — always in the conference's currency."
        actions={<>
          <ConfPicker {...sel} />
          {cb && <Button disabled={busy} onClick={() => run(async () => { await saveTotals(cb); await refresh(); }, "Totals recalculated")}>Recalculate totals</Button>}
          {cb && <Button onClick={() => printHtml(closingReportHtml(cb))}>Closing report</Button>}
        </>} />
      {error && <ErrorNote error={error} />}
      {isLoading && <Loading />}
      {cb && t && p && (
        <>
          <div className={st.grid}>
            <Stat label="Target budget" value={money(p, t.budget)} />
            <Stat label="Actual cost (done lines)" value={money(p, t.actual)} tone={t.actual > t.budget ? "danger" : undefined} hint={t.budget ? `${Math.round((t.actual / t.budget) * 100)}% of budget` : undefined} />
            <Stat label="Revenue received" value={money(p, t.revenue)} hint={p.amp_targetrevenue ? `Target ${money(p, p.amp_targetrevenue)}` : undefined} />
            <Stat label="Partner share" value={money(p, t.share)} hint={lbl("partnersharetype", p.amp_partnersharetype) === "Fixed amount" ? "Fixed amount" : `${p.amp_partnersharepercent ?? 0}% of revenue`} />
            <Stat label="Net result" value={money(p, t.net)} tone={t.net < 0 ? "danger" : "success"} />
          </div>
          <Section title="Revenue">
            <div className={st.grid}>
              <Stat label="Registrations" value={money(p, t.regRevenue)} /><Stat label="Sponsorship received" value={money(p, t.sponsorRevenue)} /><Stat label="Other income" value={money(p, t.otherIn)} />
            </div>
          </Section>
          {t.workshops.length > 0 && (
            <Section title="Workshops">
              <DataTable rows={t.workshops} rowKey={(r) => r.w.amp_workshopid}
                columns={[
                  { key: "n", label: "Workshop", render: (r) => r.w.amp_name }, { key: "rg", label: "Registered", render: (r) => r.registered },
                  { key: "b", label: "Budget", render: (r) => money(p, r.budget) }, { key: "a", label: "Actual cost", render: (r) => money(p, r.actual) },
                  { key: "rv", label: "Revenue", render: (r) => money(p, r.revenue) },
                  { key: "net", label: "Net", render: (r) => <span style={{ color: r.net < 0 ? tokens.colorPaletteRedForeground1 : undefined }}>{money(p, r.net)}</span> },
                ]} />
            </Section>
          )}
          <Crud title="Budget lines" table="budgetline" rows={cb.budgetlines} canEdit={canEdit} addLabel="Add budget line" onRow={setLine}
            empty="No budget lines yet. Set the target budget before the event, one line per cost item."
            columns={budgetLineColumns(cb)} form={budgetLineForm(cb)}
            search={(r) => [r.amp_name, lname(r, "vendorid"), lname(r, "costcategoryid"), lname(r, "producttypeid")].join(" ")}
            filters={[
              { key: "cat", label: "Category", value: (r) => lname(r, "costcategoryid") },
              { key: "status", label: "Status", value: (r) => lbl("linestatus", r.amp_linestatus) },
              { key: "done", label: "Done", value: (r) => (r.amp_isdone ? "Done" : "Plan only"), order: ["Done", "Plan only"] },
              { key: "pay", label: "Payment", value: (r) => lbl("linepaymentstatus", r.amp_paymentstatus) },
              { key: "ws", label: "Workshop", value: (r) => lname(r, "workshopid") || "Conference level" },
              { key: "vendor", label: "Vendor", value: (r) => lname(r, "vendorid") },
              { key: "due", label: "Due", kind: "date", value: (r) => r.amp_duedate },
            ]}
            actions={<Text size={200}>✔ done (contracted or later) · ○ plan only</Text>} />
          <Crud title="Payments" table="payment" rows={cb.payments} canEdit={canEdit} addLabel="Add payment"
            search={(r) => [r.amp_name, r.amp_invoicenumber, r.amp_ponumber, lname(r, "budgetlineid"), lname(r, "sponsorshipid"), lname(r, "partnerid")].join(" ")}
            filters={[
              { key: "dir", label: "Direction", value: (r) => lbl("paymentdirection", r.amp_direction) },
              { key: "type", label: "Type", value: (r) => lbl("paymenttype", r.amp_paymenttype) },
              { key: "status", label: "Status", value: (r) => lbl("paymentrecordstatus", r.amp_paymentstatus) },
              { key: "due", label: "Due", kind: "date", value: (r) => r.amp_duedate },
            ]}
            columns={[
              { key: "n", label: "Payment", render: (r) => r.amp_name },
              { key: "dir", label: "Direction", render: (r) => lbl("paymentdirection", r.amp_direction) },
              { key: "t", label: "Type", render: (r) => lbl("paymenttype", r.amp_paymenttype) },
              { key: "for", label: "For", render: (r) => lname(r, "budgetlineid") || lname(r, "sponsorshipid") || lname(r, "partnerid") },
              { key: "a", label: "Amount", render: (r) => money(p, r.amp_amount), sortValue: (r) => Number(r.amp_amount ?? 0) },
              { key: "d", label: "Due", render: (r) => fmtDate(r.amp_duedate), sortValue: (r) => r.amp_duedate ?? "" },
              { key: "pd", label: "Paid", render: (r) => fmtDate(r.amp_paiddate) },
              { key: "i", label: "Invoice / PO", render: (r) => [r.amp_invoicenumber, r.amp_ponumber].filter(Boolean).join(" / ") },
              { key: "s", label: "Status", render: (r) => <StatusBadge value={lbl("paymentrecordstatus", r.amp_paymentstatus)} /> },
            ]}
            form={{
              only: ["name", "direction", "paymenttype", "budgetlineid", "sponsorshipid", "partnerid", "amount", "duedate", "paiddate", "invoicenumber", "ponumber", "paymentstatus"],
              required: ["amount", "paymentstatus"],
              lookupFilters: { budgetlineid: (r) => lid(r, "programid") === p.amp_programid, sponsorshipid: (r) => lid(r, "programid") === p.amp_programid, partnerid: (r) => r.amp_partnerid === lid(p, "partnerid") },
              extraValidate: (v) => {
                const dir = lbl("paymentdirection", v.direction);
                if (dir === "In" && v.budgetlineid) return "An incoming payment cannot be for a budget line.";
                if (dir === "Out" && v.sponsorshipid) return "A sponsorship payment is incoming (direction In).";
                if ([v.budgetlineid, v.sponsorshipid, v.partnerid].filter(Boolean).length > 1) return "Link the payment to one budget line, sponsorship or partner.";
                if (lbl("paymentrecordstatus", v.paymentstatus) === "Paid" && !v.paiddate) return "Enter the paid date.";
                return undefined;
              },
              fixed: { ...bind("programid", "program", p.amp_programid), ...currencyBind(p) },
              transform: (pl, v) => ({ ...pl, amp_name: pl.amp_name ?? `${lbl("paymenttype", v.paymenttype) || "Payment"} · ${v.budgetlineid?.name ?? v.sponsorshipid?.name ?? v.partnerid?.name ?? ""}`.trim() }),
            }}
            onSaved={() => { void recalc(p.amp_programid, ref!).then(() => refresh()); }} />
          {line && <LineDialog cb={cb} line={line} canEdit={canEdit} onClose={() => setLine(null)} />}
        </>
      )}
    </div>
  );
}
