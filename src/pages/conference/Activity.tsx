// One activity log for partners, speakers, sponsors and venue options (aca_visit, CLAUDE.md §6.6).
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, Textarea,
} from "@fluentui/react-components";
import { useState } from "react";
import { DataTable } from "../../components/DataTable";
import { StatusBadge, fmtDate, fmtDateTime, useAction, useStyles } from "../../components/ui";
import { logActivity, type Regarding } from "../../lib/conference/engine";
import { useRefreshAll } from "../../lib/hooks";
import { C, choiceLabel, choiceOptions, lname, type Rec } from "../../lib/model";

const localNow = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

export function ActivityDialog({ open, onClose, program, regarding, title, onLogged }: {
  open: boolean; onClose: () => void; program?: Rec; regarding: Regarding | null; title: string; onLogged?: (outcome: string) => void;
}) {
  const st = useStyles();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [f, setF] = useState({ name: "", date: localNow(), type: "", outcome: "Follow-up", followup: "", amount: "", notes: "" });
  const set = (k: keyof typeof f) => (_: unknown, d: { value: string }) => setF((o) => ({ ...o, [k]: d.value }));
  const save = () => regarding && run(async () => {
    await logActivity(program, regarding, {
      amp_name: f.name.trim(), amp_visitdate: new Date(f.date).toISOString(),
      ...(f.type ? { amp_visittype: C("visittype", f.type) } : {}),
      amp_activityoutcome: C("activityoutcome", f.outcome),
      amp_followupdate: f.followup || null, amp_notes: f.notes || null,
      ...(f.amount ? { amp_amount: Number(f.amount) } : {}),
    });
    await refresh();
    onLogged?.(f.outcome);
    setF({ name: "", date: localNow(), type: "", outcome: "Follow-up", followup: "", amount: "", notes: "" });
    onClose();
  }, "Activity logged");
  return (
    <Dialog open={open} onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 680, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent>
            <div className={st.formGrid}>
              <Field label="Purpose" required className={st.full}><Input value={f.name} onChange={set("name")} /></Field>
              <Field label="Date" required><Input type="datetime-local" value={f.date} onChange={set("date")} /></Field>
              <Field label="Type">
                <Dropdown value={f.type} selectedOptions={f.type ? [f.type] : []} onOptionSelect={(_, d) => setF((o) => ({ ...o, type: d.optionValue ?? "" }))}>
                  {choiceOptions("visittype").map((o) => <Option key={o.value} value={o.label}>{o.label}</Option>)}
                </Dropdown>
              </Field>
              <Field label="Outcome" required>
                <Dropdown value={f.outcome} selectedOptions={[f.outcome]} onOptionSelect={(_, d) => setF((o) => ({ ...o, outcome: d.optionValue ?? "Follow-up" }))}>
                  {choiceOptions("activityoutcome").map((o) => <Option key={o.value} value={o.label}>{o.label}</Option>)}
                </Dropdown>
              </Field>
              {f.outcome === "Follow-up" && <Field label="Next follow-up date" required><Input type="date" value={f.followup} onChange={set("followup")} /></Field>}
              {regarding?.kind === "sponsorship" && <Field label="Sponsorship amount" required={f.outcome === "Yes"}><Input type="number" value={f.amount} onChange={set("amount")} /></Field>}
              <Field label="Notes" className={st.full}><Textarea value={f.notes} onChange={set("notes")} rows={3} /></Field>
            </div>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose} disabled={busy}>Cancel</Button>
            <Button appearance="primary" onClick={save} disabled={busy}>Log activity</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function ActivityList({ visits, max }: { visits: Rec[]; max?: number }) {
  return (
    <DataTable rows={visits} rowKey={(r) => r.amp_visitid} max={max} empty="No activities yet."
      columns={[
        { key: "d", label: "Date", render: (r) => fmtDateTime(r.amp_visitdate), sortValue: (r) => r.amp_visitdate ?? "" },
        { key: "n", label: "Purpose", render: (r) => r.amp_name },
        { key: "t", label: "Type", render: (r) => choiceLabel("visittype", r.amp_visittype) || "—" },
        { key: "o", label: "Outcome", render: (r) => <StatusBadge value={choiceLabel("activityoutcome", r.amp_activityoutcome)} /> },
        { key: "f", label: "Next follow-up", render: (r) => fmtDate(r.amp_followupdate) },
        { key: "b", label: "Done by", render: (r) => lname(r, "createdby") || r["_createdby_value@OData.Community.Display.V1.FormattedValue"] || "" },
      ]} />
  );
}
