// Shared UI primitives.
import {
  Button, Card, FluentProvider, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, MessageBar, MessageBarBody,
  ProgressBar, Spinner, Text, Toast, ToastBody, ToastTitle, makeStyles, tokens, useToastController,
} from "@fluentui/react-components";
import { useContext, useState, type ReactNode } from "react";
import mark from "../assets/andalusia-mark.png?inline";
import { EntityContext } from "../lib/entity";
import { onBrandTheme } from "../lib/theme";
import { RuleError } from "../lib/workflow";

export const TOASTER_ID = "app-toaster";

export const useStyles = makeStyles({
  page: { display: "flex", flexDirection: "column", gap: "20px", padding: "24px clamp(16px, 2.5vw, 48px) 48px", maxWidth: "1440px", margin: "0 auto", width: "100%", minWidth: 0, boxSizing: "border-box" },
  header: { display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" },
  grid: { display: "grid", gap: "16px", gridTemplateColumns: "repeat(auto-fit, minmax(min(150px, 100%), 1fr))" },
  grid2: { display: "grid", gap: "16px", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))" },
  row: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" },
  card: {
    padding: "20px 24px", display: "flex", flexDirection: "column", gap: "12px", borderRadius: "16px",
    border: "1px solid var(--ds-color-border)", boxShadow: "var(--ds-shadow-sm)", background: "var(--ds-color-surface-raised)",
  },
  sectionTitle: { fontSize: "18px", fontWeight: 700, lineHeight: 1.3 },
  muted: { color: tokens.colorNeutralForeground3 },
  tableWrap: { overflowX: "auto" },
  formGrid: { display: "grid", gap: "12px 16px", gridTemplateColumns: "repeat(auto-fill, minmax(min(240px, 100%), 1fr))" },
  full: { gridColumn: "1 / -1" },
});

/** Teal page banner with the Andalusia watermark (AAMS design system). The eyebrow defaults to the selected entity. */
export function PageHeader({ title, subtitle, actions, eyebrow, badge }: { title: string; subtitle?: string; actions?: ReactNode; eyebrow?: string; badge?: ReactNode }) {
  const entity = useContext(EntityContext)?.entity;
  return (
    <header className="page-header ds-on-inverse" style={{ ["--page-mark" as string]: `url(${mark})` }}>
      <span className="page-header-mark" aria-hidden="true" />
      <div className="page-header-text">
        {(eyebrow ?? entity) && <div className="page-eyebrow">{eyebrow ?? entity}</div>}
        <div className="page-title-row"><h1>{title}</h1>{badge}</div>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <FluentProvider theme={onBrandTheme} className="page-header-actions">{actions}</FluentProvider>}
    </header>
  );
}

export function Section({ title, actions, children }: { title?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const s = useStyles();
  return (
    <Card className={s.card}>
      {(title || actions) && (
        <div className={s.header} style={{ alignItems: "center" }}>
          {title && <Text className={s.sectionTitle}>{title}</Text>}
          {actions && <div className={s.row}>{actions}</div>}
        </div>
      )}
      {children}
    </Card>
  );
}

/** KPI tile: gold analytics lane. */
export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: "danger" | "warning" | "success" }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className={`stat-value${tone ? ` tone-${tone}` : ""}`}>{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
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

type FluentTone = "success" | "brand" | "warning" | "danger" | "informative" | "subtle";
const TONES: Record<string, FluentTone> = {
  Completed: "success", Done: "success", Approved: "success", Go: "success", Resolved: "success", Won: "success", Contracted: "success", Ready: "success", Delivered: "success", Available: "success", Healthy: "success", Selected: "success",
  Active: "brand", "In Progress": "brand", Preparing: "brand", Submitted: "brand", "Ready for Manager": "brand", Open: "brand", Scheduled: "brand",
  "On Hold": "warning", "Conditional Go": "warning", Returned: "warning", Limited: "warning", "Below Target": "warning", Medium: "warning", Shortlisted: "warning", Overdue: "danger",
  Yes: "success", Confirmed: "success", Agreed: "success", Obtained: "success", Paid: "success", Accepted: "success", Complimentary: "success",
  No: "danger", Declined: "danger", "Follow-up": "warning", "In discussion": "brand", "Yes from contact": "brand", Considering: "informative", Invited: "informative",
  "Not contacted": "informative", "Not started": "informative", "Partly paid": "warning", Unpaid: "warning", "Deposit paid": "warning", Quoted: "informative", Ordered: "brand",
  Live: "success", Ended: "subtle", New: "informative", Contacted: "brand", Qualified: "brand", Registered: "success",
  "In production": "brand", "In review": "warning", Monitoring: "brand", Created: "success", Failed: "danger", "Not requested": "informative", Reached: "success", "Not Reached": "danger",
  Requested: "warning", Booked: "success", "Not needed": "subtle", Invoiced: "brand", Postponed: "warning", Refunded: "subtle",
  Cancelled: "subtle", "N/A": "subtle", Upcoming: "informative", Planned: "informative", Draft: "informative", "Not Started": "informative",
  "No-Go": "danger", High: "danger", Critical: "danger", Unavailable: "danger", Negative: "danger", Rejected: "danger", Lost: "danger", Blocked: "danger",
};
/** Fluent-style tone → design-system badge tone. */
const BADGE_CLASS: Record<FluentTone, string> = { success: "success", brand: "confirmed", warning: "pending", danger: "urgent", informative: "info", subtle: "draft" };
export function StatusBadge({ value }: { value?: string }) {
  if (!value) return <Text size={200}>—</Text>;
  return <span className={`badge badge-${BADGE_CLASS[TONES[value] ?? "informative"]}`}>{value}</span>;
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
