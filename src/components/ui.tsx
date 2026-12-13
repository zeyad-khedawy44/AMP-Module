// Shared UI primitives.
import {
  Badge, Button, Card, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, MessageBar, MessageBarBody,
  ProgressBar, Spinner, Text, Toast, ToastBody, ToastTitle, makeStyles, tokens, useToastController, type BadgeProps,
} from "@fluentui/react-components";
import { useState, type ReactNode } from "react";
import { RuleError } from "../lib/workflow";

export const TOASTER_ID = "app-toaster";

export const useStyles = makeStyles({
  page: { display: "flex", flexDirection: "column", gap: "16px", padding: "20px 24px 40px", maxWidth: "1400px", margin: "0 auto", width: "100%", boxSizing: "border-box" },
  header: { display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" },
  grid: { display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))" },
  grid2: { display: "grid", gap: "16px", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))" },
  row: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" },
  card: { padding: "16px", display: "flex", flexDirection: "column", gap: "10px" },
  stat: { padding: "14px 16px", display: "flex", flexDirection: "column", gap: "4px" },
  muted: { color: tokens.colorNeutralForeground3 },
  tableWrap: { overflowX: "auto" },
  formGrid: { display: "grid", gap: "12px 16px", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" },
  full: { gridColumn: "1 / -1" },
});

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  const s = useStyles();
  return (
    <div className={s.header}>
      <div>
        <Text as="h1" size={700} weight="semibold" block>{title}</Text>
        {subtitle && <Text className={s.muted}>{subtitle}</Text>}
      </div>
      {actions && <div className={s.row}>{actions}</div>}
    </div>
  );
}

export function Section({ title, actions, children }: { title?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const s = useStyles();
  return (
    <Card className={s.card}>
      {(title || actions) && (
        <div className={s.header} style={{ alignItems: "center" }}>
          {title && <Text size={500} weight="semibold">{title}</Text>}
          {actions && <div className={s.row}>{actions}</div>}
        </div>
      )}
      {children}
    </Card>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: "danger" | "warning" | "success" }) {
  const s = useStyles();
  const color = tone === "danger" ? tokens.colorPaletteRedForeground1 : tone === "warning" ? tokens.colorPaletteDarkOrangeForeground1 : tone === "success" ? tokens.colorPaletteGreenForeground1 : tokens.colorBrandForeground1;
  return (
    <Card className={s.stat}>
      <Text size={200} className={s.muted}>{label}</Text>
      <Text size={700} weight="semibold" style={{ color }}>{value}</Text>
      {hint && <Text size={200} className={s.muted}>{hint}</Text>}
    </Card>
  );
}

export function Meter({ label, value }: { label: string; value: number }) {
  const s = useStyles();
  return (
    <div>
      <div className={s.header}><Text size={200}>{label}</Text><Text size={200} weight="semibold">{Math.round(value)}%</Text></div>
      <ProgressBar value={Math.max(0, Math.min(1, value / 100))} thickness="large" />
    </div>
  );
}

const TONES: Record<string, BadgeProps["color"]> = {
  Completed: "success", Done: "success", Approved: "success", Go: "success", Resolved: "success", Won: "success", Contracted: "success", Ready: "success", Delivered: "success", Available: "success", Healthy: "success", Selected: "success",
  Active: "brand", "In Progress": "brand", Preparing: "brand", Submitted: "brand", "Ready for Manager": "brand", Open: "brand", Scheduled: "brand",
  "On Hold": "warning", "Conditional Go": "warning", Returned: "warning", Limited: "warning", "Below Target": "warning", Medium: "warning", Shortlisted: "warning", Overdue: "danger",
  Yes: "success", Confirmed: "success", Agreed: "success", Obtained: "success", Paid: "success", Accepted: "success", Complimentary: "success",
  No: "danger", Declined: "danger", "Follow-up": "warning", "In discussion": "brand", "Yes from contact": "brand", Considering: "informative", Invited: "informative",
  "Not contacted": "informative", "Not started": "informative", "Partly paid": "warning", Unpaid: "warning", "Deposit paid": "warning", Quoted: "informative", Ordered: "brand",
  Requested: "warning", Booked: "success", "Not needed": "subtle", Invoiced: "brand", Postponed: "warning", Refunded: "subtle",
  Cancelled: "subtle", "N/A": "subtle", Upcoming: "informative", Planned: "informative", Draft: "informative", "Not Started": "informative",
  "No-Go": "danger", High: "danger", Critical: "danger", Unavailable: "danger", Negative: "danger", Rejected: "danger", Lost: "danger", Blocked: "danger",
};
export function StatusBadge({ value }: { value?: string }) {
  if (!value) return <Text size={200}>—</Text>;
  return <Badge appearance="tint" color={TONES[value] ?? "informative"}>{value}</Badge>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <div style={{ padding: 40, display: "flex", justifyContent: "center" }}><Spinner label={label} /></div>;
}

export function ErrorNote({ error }: { error: unknown }) {
  return (
    <MessageBar intent="error"><MessageBarBody>{error instanceof Error ? error.message : String(error)}</MessageBarBody></MessageBar>
  );
}

export function Empty({ text }: { text: string }) {
  const s = useStyles();
  return <Text className={s.muted} style={{ padding: "12px 0" }}>{text}</Text>;
}

/** Wrap an async action: busy state, toast on success, rule/error message on failure. */
export function useAction() {
  const { dispatchToast } = useToastController(TOASTER_ID);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await fn();
      if (success) dispatchToast(<Toast><ToastTitle>{success}</ToastTitle></Toast>, { intent: "success" });
      return true;
    } catch (e) {
      const rule = e instanceof RuleError;
      dispatchToast(
        <Toast><ToastTitle>{rule ? "Action blocked" : "Something went wrong"}</ToastTitle><ToastBody>{e instanceof Error ? e.message : String(e)}</ToastBody></Toast>,
        { intent: rule ? "warning" : "error", timeout: 7000 },
      );
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export function Confirm({ open, title, text, confirmLabel = "Confirm", onConfirm, onClose, danger }: {
  open: boolean; title: string; text: ReactNode; confirmLabel?: string; onConfirm: () => void; onClose: () => void; danger?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent>{text}</DialogContent>
          <DialogActions>
            <Button onClick={onClose}>Cancel</Button>
            <Button appearance="primary" style={danger ? { background: tokens.colorPaletteRedBackground3 } : undefined} onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export const fmtDate = (d?: string | null) => (d ? new Date(d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }) : "—");
export const fmtDateTime = (d?: string | null) => (d ? new Date(d).toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
export const fmtMoney = (n?: number | null) => (n == null ? "—" : new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(n));

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const csv = rows.map((r) => r.map((c) => { const s = c == null ? "" : String(c); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
