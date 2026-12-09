import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Input, Text, tokens,
} from "@fluentui/react-components";
import { Add24Regular, ArrowUpload24Regular } from "@fluentui/react-icons";
import { useMemo, useRef, useState } from "react";
import { DataTable } from "../components/DataTable";
import { EntityDialog } from "../components/EntityForm";
import { Empty, Loading, PageHeader, Section, Stat, StatusBadge, useAction, useStyles } from "../components/ui";
import { create, update, useTable } from "../lib/dv";
import { useRefreshAll } from "../lib/hooks";
import { bind, choiceLabel, choiceOptions, lid, lname, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import { RuleError } from "../lib/workflow";

const DENIED = "Only the Academy Manager can manage the instructor directory";

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') inQ = false;
      else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === "," || c === ";") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/^﻿/, "");

interface ImportRow { idx?: number; name: string; payload: Rec; existing?: Rec; skipReason?: string }

function Bars({ data }: { data: [string, number][] }) {
  const max = Math.max(1, ...data.map((d) => d[1]));
  if (!data.length) return <Empty text="No data yet." />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {data.map(([label, n]) => (
        <div key={label} style={{ display: "grid", gridTemplateColumns: "140px 1fr 32px", gap: 8, alignItems: "center" }}>
          <Text size={200} truncate wrap={false}>{label}</Text>
          <div style={{ height: 10, borderRadius: 5, background: tokens.colorNeutralBackground3 }}>
            <div style={{ width: `${(n / max) * 100}%`, height: "100%", borderRadius: 5, background: tokens.colorBrandBackground }} />
          </div>
          <Text size={200} weight="semibold">{n}</Text>
        </div>
      ))}
    </div>
  );
}

const countBy = (rows: Rec[], key: (r: Rec) => string): [string, number][] => {
  const m = new Map<string, number>();
  for (const r of rows) { const k = key(r) || "Not set"; m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

export function InstructorsPage() {
  const s = useStyles();
  const session = useSession();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const instructors = useTable("instructor", { filter: "statecode eq 0", orderBy: ["amp_name asc"] });
  const master = useTable("masterdata", { filter: "statecode eq 0" });
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<Rec | null>(null);
  const [review, setReview] = useState<ImportRow[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const all = instructors.data ?? [];

  const rows = useMemo(() => all.filter((r) => !search || JSON.stringify([r.amp_name, r.amp_email, lname(r, "specialtyid")]).toLowerCase().includes(search.toLowerCase())), [all, search]);
  const needsAttention = all.filter((r) => choiceLabel("availability", r.amp_availability) === "Unavailable" || !r.amp_email || !r.amp_phone);

  const guard = (fn: () => void) => () => {
    if (!session.isManager) { run(async () => { throw new RuleError(DENIED); }); return; }
    fn();
  };

  const nameTaken = (name: string, exceptId?: string) =>
    all.some((r) => norm(r.amp_name ?? "") === norm(name) && r.amp_instructorid !== exceptId);

  const onFile = async (file: File) => {
    const text = await file.text();
    const table = parseCsv(text);
    if (table.length < 2) { run(async () => { throw new RuleError("The file has no instructor rows"); }); return; }
    const header = table[0].map(norm);
    const col = (r: string[], h: string) => { const i = header.indexOf(norm(h)); return i >= 0 ? (r[i] ?? "").trim() : ""; };
    const choice = (set: string, label: string): number | null | undefined => {
      if (!label) return null;
      const o = choiceOptions(set).find((x) => norm(x.label) === norm(label));
      return o ? o.value : undefined; // undefined = invalid
    };
    const md = (cat: string, name: string) => (master.data ?? []).find((m) => choiceLabel("masterdatacategory", m.amp_category) === cat && norm(m.amp_name ?? "") === norm(name));
    const seen = new Set<string>();
    const out: ImportRow[] = table.slice(1).map((r): ImportRow => {
      const name = col(r, "Full Name");
      if (!name) return { name: "(blank)", payload: {}, skipReason: "No name" };
      if (seen.has(norm(name))) return { name, payload: {}, skipReason: "Duplicate row in file" };
      seen.add(norm(name));
      const level = choice("instructorlevel", col(r, "Level"));
      const source = choice("source", col(r, "Source"));
      const ws = choice("workschedule", col(r, "Work Schedule"));
      const av = choice("availability", col(r, "Availability"));
      const bad = [["Level", level], ["Source", source], ["Work Schedule", ws], ["Availability", av]].find(([, x]) => x === undefined);
      if (bad) return { name, payload: {}, skipReason: `Invalid ${bad[0]}` };
      const payload: Rec = { amp_name: name };
      if (col(r, "Email")) payload.amp_email = col(r, "Email");
      if (col(r, "Phone")) payload.amp_phone = col(r, "Phone");
      if (col(r, "Notes")) payload.amp_notes = col(r, "Notes");
      if (level != null) payload.amp_level = level;
      if (source != null) payload.amp_source = source;
      if (ws != null) payload.amp_workschedule = ws;
      if (av != null) payload.amp_availability = av;
      const sp = col(r, "Specialty") && md("Specialties", col(r, "Specialty"));
      if (sp) Object.assign(payload, bind("specialtyid", "masterdata", sp.amp_masterdataid));
      const rg = col(r, "Region") && md("Regions", col(r, "Region"));
      if (rg) Object.assign(payload, bind("regionid", "masterdata", rg.amp_masterdataid));
      const existing = all.find((x) => norm(x.amp_name ?? "") === norm(name));
      return { name, payload, existing };
    });
    setReview(out.map((r, i) => ({ ...r, idx: i })));
  };

  const applyImport = () => run(async () => {
    for (const r of review ?? []) {
      if (r.skipReason) continue;
      if (r.existing) await update("instructor", r.existing.amp_instructorid, r.payload);
      else await create("instructor", r.payload);
    }
    setReview(null);
    await refresh();
  }, "Instructor import applied");

  const added = review?.filter((r) => !r.skipReason && !r.existing).length ?? 0;
  const updated = review?.filter((r) => !r.skipReason && r.existing).length ?? 0;
  const skipped = review?.filter((r) => r.skipReason).length ?? 0;

  return (
    <div className={s.page}>
      <PageHeader title="Instructors" subtitle="Instructor directory and readiness"
        actions={<>
          <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: "none" }}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
          <Button icon={<ArrowUpload24Regular />} onClick={guard(() => fileRef.current?.click())}>Import (CSV)</Button>
          <Button appearance="primary" icon={<Add24Regular />} onClick={guard(() => setAdding(true))}>Add Instructor</Button>
        </>} />
      <div className={s.grid}>
        <Stat label="Instructors" value={all.length} />
        {choiceOptions("availability").map((o) => (
          <Stat key={o.value} label={o.label} value={all.filter((r) => r.amp_availability === o.value).length}
            tone={o.label === "Unavailable" ? "danger" : o.label === "Available" ? "success" : "warning"} />
        ))}
        <Stat label="Needs attention" value={needsAttention.length} tone={needsAttention.length ? "warning" : "success"} />
      </div>
      <div className={s.grid2}>
        <Section title="Expertise distribution"><Bars data={countBy(all, (r) => lname(r, "specialtyid"))} /></Section>
        <Section title="Readiness overview">
          <Text size={200} weight="semibold">Level</Text>
          <Bars data={countBy(all, (r) => choiceLabel("instructorlevel", r.amp_level))} />
          <Text size={200} weight="semibold">Source</Text>
          <Bars data={countBy(all, (r) => choiceLabel("source", r.amp_source))} />
          <Text size={200} weight="semibold">Work schedule</Text>
          <Bars data={countBy(all, (r) => choiceLabel("workschedule", r.amp_workschedule))} />
        </Section>
      </div>
      <Section title="Needs attention">
        <DataTable rows={needsAttention} rowKey={(r) => r.amp_instructorid} max={10} empty="Every instructor is available and has contact details."
          onRowClick={session.isManager ? setEdit : undefined} columns={[
            { key: "amp_name", label: "Instructor" },
            { key: "why", label: "Reason", render: (r) => [choiceLabel("availability", r.amp_availability) === "Unavailable" && "Unavailable", !r.amp_email && "No email", !r.amp_phone && "No phone"].filter(Boolean).join(", ") },
          ]} />
      </Section>
      <Section title="Instructor directory" actions={<Input placeholder="Search instructors" value={search} onChange={(_, d) => setSearch(d.value)} />}>
        {instructors.isLoading ? <Loading /> : (
          <DataTable rows={rows} rowKey={(r) => r.amp_instructorid} onRowClick={session.isManager ? setEdit : undefined} empty="No instructors yet." columns={[
            { key: "amp_name", label: "Full name" },
            { key: "sp", label: "Specialty", render: (r) => lname(r, "specialtyid") || "—" },
            { key: "lv", label: "Level", render: (r) => choiceLabel("instructorlevel", r.amp_level) || "—" },
            { key: "src", label: "Source", render: (r) => choiceLabel("source", r.amp_source) || "—" },
            { key: "ws", label: "Work schedule", render: (r) => choiceLabel("workschedule", r.amp_workschedule) || "—" },
            { key: "av", label: "Availability", render: (r) => <StatusBadge value={choiceLabel("availability", r.amp_availability)} /> },
            { key: "rg", label: "Region", render: (r) => lname(r, "regionid") || "—" },
            { key: "em", label: "Email", render: (r) => r.amp_email ?? "—" },
            { key: "user", label: "Linked user", render: (r) => (lid(r, "userid") ? lname(r, "userid") : "—") },
          ]} />
        )}
      </Section>

      <EntityDialog open={adding} title="Add Instructor" table="instructor" onClose={() => setAdding(false)} onSaved={() => refresh()}
        extraValidate={(vals) => (nameTaken(String(vals.name ?? "")) ? "An instructor with this name already exists" : undefined)} />
      <EntityDialog open={!!edit} title="Edit Instructor" table="instructor" record={edit ?? undefined} onClose={() => setEdit(null)} onSaved={() => refresh()}
        extraValidate={(vals) => (nameTaken(String(vals.name ?? ""), edit?.amp_instructorid) ? "An instructor with this name already exists" : undefined)} />

      <Dialog open={!!review} onOpenChange={(_, d) => !d.open && setReview(null)}>
        <DialogSurface style={{ maxWidth: 820, width: "95vw" }}>
          <DialogBody>
            <DialogTitle>Review instructor import</DialogTitle>
            <DialogContent>
              <div className={s.grid}>
                <Stat label="Added" value={added} tone="success" />
                <Stat label="Updated" value={updated} />
                <Stat label="Skipped" value={skipped} tone={skipped ? "warning" : undefined} />
              </div>
              <div style={{ marginTop: 12, maxHeight: 340, overflowY: "auto" }}>
                <DataTable rows={review ?? []} rowKey={(r) => String(r.idx)} columns={[
                  { key: "name", label: "Full name" },
                  { key: "action", label: "Result", render: (r) => <StatusBadge value={r.skipReason ? "Rejected" : r.existing ? "In Progress" : "Completed"} /> },
                  { key: "note", label: "Note", render: (r) => r.skipReason ?? (r.existing ? "Will update the existing record" : "Will be added") },
                ]} />
              </div>
              <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>Specialty and Region are matched to master data by name; unknown values are left empty.</Text>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setReview(null)} disabled={busy}>Cancel</Button>
              <Button appearance="primary" disabled={busy || added + updated === 0} onClick={applyImport}>Apply import</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
}
