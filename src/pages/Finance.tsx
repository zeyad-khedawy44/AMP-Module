import {
  Button, Dialog, DialogBody, DialogContent, DialogSurface, DialogTitle, Text, tokens,
} from "@fluentui/react-components";
import { ArrowDownload24Regular } from "@fluentui/react-icons";
import { useMemo, useState } from "react";
import { DataTable } from "../components/DataTable";
import { EntityForm } from "../components/EntityForm";
import { Empty, Loading, PageHeader, Section, Stat, StatusBadge, downloadCsv, fmtMoney, useStyles } from "../components/ui";
import { POS } from "../lib/config";
import { useTable } from "../lib/dv";
import { programLabel, useRefreshAll } from "../lib/hooks";
import { choiceLabel, lid, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import { usePrograms } from "../lib/hooks";

const PMB = ["actualrevenue", "actualcost", "pnlclosed", "comment"];
const TREASURY = ["sponsorshipcollected", "instructorpaid", "vendorpaid", "paymentproof"];
const n = (x: unknown) => (x == null || x === "" ? 0 : Number(x));

function PairBars({ rows }: { rows: { label: string; a: number; b: number }[] }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.a, r.b]));
  if (!rows.length) return <Empty text="No finance data yet." />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 16 }}>
        <Text size={200}><span style={{ display: "inline-block", width: 10, height: 10, background: tokens.colorBrandBackground, borderRadius: 2, marginRight: 4 }} />Revenue</Text>
        <Text size={200}><span style={{ display: "inline-block", width: 10, height: 10, background: tokens.colorNeutralForeground3, borderRadius: 2, marginRight: 4 }} />Cost</Text>
      </div>
      {rows.map((r) => (
        <div key={r.label} style={{ display: "grid", gridTemplateColumns: "minmax(120px, 220px) 1fr", gap: 8, alignItems: "center" }}>
          <Text size={200} truncate wrap={false}>{r.label}</Text>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ width: `${(r.a / max) * 100}%`, minWidth: 2, height: 9, borderRadius: 4, background: tokens.colorBrandBackground }} />
              <Text size={100}>{fmtMoney(r.a)}</Text>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ width: `${(r.b / max) * 100}%`, minWidth: 2, height: 9, borderRadius: 4, background: tokens.colorNeutralForeground3 }} />
              <Text size={100}>{fmtMoney(r.b)}</Text>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function FinancePage() {
  const s = useStyles();
  const session = useSession();
  const refresh = useRefreshAll();
  const fin = useTable("finance", { filter: "statecode eq 0" });
  const lps = useTable("launchplan", { filter: "statecode eq 0" });
  const coms = useTable("commercial", { filter: "statecode eq 0" });
  const programs = usePrograms("Academy", { filter: "statecode eq 0" });
  const [edit, setEdit] = useState<Rec | null>(null);

  const byProg = (rows: Rec[] | undefined) => new Map((rows ?? []).map((r) => [lid(r, "programid"), r]));
  const lpMap = useMemo(() => byProg(lps.data), [lps.data]);
  const comMap = useMemo(() => byProg(coms.data), [coms.data]);
  const progMap = useMemo(() => new Map((programs.data ?? []).map((p) => [p.amp_programid, p])), [programs.data]);

  const rows = useMemo(() => (fin.data ?? []).map((f) => {
    const pid = lid(f, "programid")!;
    const lp = lpMap.get(pid), c = comMap.get(pid), p = progMap.get(pid);
    const rev = n(f.amp_actualrevenue), cost = n(f.amp_actualcost);
    return {
      f, pid, label: programLabel(p) || f.amp_name, program: p,
      rev, cost, margin: rev - cost, marginPct: rev ? ((rev - cost) / rev) * 100 : null,
      expRev: n(lp?.amp_expectedrevenue), budget: n(lp?.amp_budget) || n(p?.amp_preliminarybudget),
      b2c: n(c?.amp_b2cfee) * n(c?.amp_b2cpaid), b2b: n(c?.amp_b2bvalue),
      outstanding: [!f.amp_sponsorshipcollected && "Sponsorship collection", !f.amp_instructorpaid && "Instructor payment", !f.amp_vendorpaid && "Vendor payment", !f.amp_paymentproof && "Payment proof"].filter(Boolean) as string[],
    };
  }), [fin.data, lpMap, comMap, progMap]);

  const tot = rows.reduce((a, r) => ({ rev: a.rev + r.rev, cost: a.cost + r.cost, exp: a.exp + r.expRev, budget: a.budget + r.budget, b2c: a.b2c + r.b2c, b2b: a.b2b + r.b2b }),
    { rev: 0, cost: 0, exp: 0, budget: 0, b2c: 0, b2b: 0 });
  const collected = rows.filter((r) => r.f.amp_sponsorshipcollected).length;
  const instrPaid = rows.filter((r) => r.f.amp_instructorpaid).length;
  const vendPaid = rows.filter((r) => r.f.amp_vendorpaid).length;
  const pnlClosed = rows.filter((r) => r.f.amp_pnlclosed).length;
  const outstanding = rows.filter((r) => r.outstanding.length);
  const mixTotal = tot.b2c + tot.b2b;

  const canPmb = session.has(POS.FIN_PMB);
  const canTr = session.has(POS.FIN_TR);
  const readOnly = [...(canPmb ? [] : PMB), ...(canTr ? [] : TREASURY)];
  const loading = fin.isLoading || lps.isLoading || coms.isLoading || programs.isLoading;

  const exportCsv = () => downloadCsv("program-finance.csv", [
    ["Program", "Expected revenue", "Budget", "Actual revenue", "Actual cost", "Margin", "Margin %", "Sponsorship collected", "Instructor paid", "Vendor paid", "Payment proof", "P&L closed", "Status"],
    ...rows.map((r) => [r.label, r.expRev, r.budget, r.rev, r.cost, r.margin, r.marginPct == null ? "" : r.marginPct.toFixed(1), r.f.amp_sponsorshipcollected ? "Yes" : "No",
      r.f.amp_instructorpaid ? "Yes" : "No", r.f.amp_vendorpaid ? "Yes" : "No", r.f.amp_paymentproof ?? "", r.f.amp_pnlclosed ? "Yes" : "No", choiceLabel("recordstatus", r.f.amp_recordstatus)]),
  ]);

  return (
    <div className={s.page}>
      <PageHeader title="Finance" subtitle="Program revenue, cost, settlements and P&L closure"
        actions={<Button icon={<ArrowDownload24Regular />} onClick={exportCsv} disabled={!rows.length}>Export Excel (CSV)</Button>} />
      {loading ? <Loading /> : <>
        <div className={s.grid}>
          <Stat label="Actual revenue" value={fmtMoney(tot.rev)} hint={`Expected ${fmtMoney(tot.exp)}`} />
          <Stat label="Actual cost" value={fmtMoney(tot.cost)} hint={`Budget ${fmtMoney(tot.budget)}`} />
          <Stat label="Margin" value={fmtMoney(tot.rev - tot.cost)} tone={tot.rev - tot.cost < 0 ? "danger" : "success"}
            hint={tot.rev ? `${(((tot.rev - tot.cost) / tot.rev) * 100).toFixed(1)}%` : undefined} />
          <Stat label="Budget utilization" value={tot.budget ? `${Math.round((tot.cost / tot.budget) * 100)}%` : "—"} tone={tot.budget && tot.cost > tot.budget ? "danger" : undefined} />
          <Stat label="Outstanding settlements" value={outstanding.length} tone={outstanding.length ? "warning" : "success"} />
          <Stat label="P&L closed" value={`${pnlClosed} / ${rows.length}`} />
        </div>
        <div className={s.grid2}>
          <Section title="Revenue & cost by program">
            <PairBars rows={rows.filter((r) => r.rev || r.cost || r.expRev || r.budget).map((r) => ({ label: r.label, a: r.rev || r.expRev, b: r.cost || r.budget }))} />
            <Text size={100} style={{ color: tokens.colorNeutralForeground3 }}>Actuals when recorded, otherwise launch-plan expected revenue and budget.</Text>
          </Section>
          <Section title="Cash flow summary">
            {[["Sponsorship collected", collected], ["Instructor paid", instrPaid], ["Vendor paid", vendPaid], ["P&L closed", pnlClosed]].map(([l, c]) => (
              <div key={l as string} style={{ display: "grid", gridTemplateColumns: "160px 1fr 60px", gap: 8, alignItems: "center" }}>
                <Text size={200}>{l}</Text>
                <div style={{ height: 10, borderRadius: 5, background: tokens.colorNeutralBackground3 }}>
                  <div style={{ width: `${rows.length ? ((c as number) / rows.length) * 100 : 0}%`, height: "100%", borderRadius: 5, background: tokens.colorPaletteGreenBackground3 }} />
                </div>
                <Text size={200} weight="semibold">{c} / {rows.length}</Text>
              </div>
            ))}
          </Section>
          <Section title="Revenue mix">
            {mixTotal === 0 ? <Empty text="No commercial revenue recorded yet." /> : <>
              <div style={{ display: "flex", height: 18, borderRadius: 9, overflow: "hidden" }}>
                <div style={{ width: `${(tot.b2c / mixTotal) * 100}%`, background: tokens.colorBrandBackground }} />
                <div style={{ width: `${(tot.b2b / mixTotal) * 100}%`, background: tokens.colorPaletteTealBackground2 }} />
              </div>
              <Text size={200}>B2C (fee × paid): {fmtMoney(tot.b2c)} · {Math.round((tot.b2c / mixTotal) * 100)}%</Text>
              <Text size={200}>B2B (contract value): {fmtMoney(tot.b2b)} · {Math.round((tot.b2b / mixTotal) * 100)}%</Text>
            </>}
          </Section>
          <Section title="Outstanding settlements">
            <DataTable rows={outstanding} rowKey={(r) => r.f.amp_financeid} max={8} empty="All settlements are complete." onRowClick={(r) => setEdit(r.f)} columns={[
              { key: "p", label: "Program", render: (r) => r.label },
              { key: "o", label: "Outstanding", render: (r) => r.outstanding.join(", ") },
            ]} />
          </Section>
        </div>
        <Section title="Program profitability & settlement">
          <DataTable rows={rows} rowKey={(r) => r.f.amp_financeid} onRowClick={(r) => setEdit(r.f)} empty="No program finance records yet." columns={[
            { key: "p", label: "Program", render: (r) => r.label, sortValue: (r) => r.label },
            { key: "rev", label: "Revenue", render: (r) => fmtMoney(r.rev), sortValue: (r) => r.rev },
            { key: "cost", label: "Cost", render: (r) => fmtMoney(r.cost), sortValue: (r) => r.cost },
            { key: "m", label: "Margin", render: (r) => <span style={{ color: r.margin < 0 ? "#B10E1C" : undefined }}>{fmtMoney(r.margin)}</span>, sortValue: (r) => r.margin },
            { key: "mp", label: "Margin %", render: (r) => (r.marginPct == null ? "—" : `${r.marginPct.toFixed(1)}%`), sortValue: (r) => r.marginPct ?? -1e9 },
            { key: "tr", label: "Treasury", render: (r) => (r.outstanding.length ? <StatusBadge value="Open" /> : <StatusBadge value="Completed" />) },
            { key: "pnl", label: "P&L", render: (r) => <StatusBadge value={r.f.amp_pnlclosed ? "Completed" : "Open"} /> },
            { key: "st", label: "Record", render: (r) => <StatusBadge value={choiceLabel("recordstatus", r.f.amp_recordstatus)} /> },
          ]} />
        </Section>
      </>}
      <Dialog open={!!edit} onOpenChange={(_, d) => !d.open && setEdit(null)}>
        <DialogSurface style={{ maxWidth: 820, width: "95vw" }}>
          <DialogBody>
            <DialogTitle>Program finance — {edit?.amp_name}</DialogTitle>
            <DialogContent>
              {!canPmb && !canTr && <Text block style={{ marginBottom: 8, color: tokens.colorNeutralForeground3 }}>Read only: Finance — PMB and Finance — Treasury maintain these records.</Text>}
              {edit && (
                <EntityForm table="finance" record={edit} only={[...TREASURY, ...PMB]} readOnly={canPmb || canTr ? readOnly : true}
                  transform={(payload, vals) => {
                    if ("amp_actualrevenue" in payload || "amp_actualcost" in payload) {
                      payload.amp_margin = n(vals.actualrevenue) - n(vals.actualcost);
                    }
                    return payload;
                  }}
                  onCancel={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />
              )}
            </DialogContent>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
}
