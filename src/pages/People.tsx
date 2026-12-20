import {
  Button, Dialog, Link, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Input, Text, tokens,
} from "@fluentui/react-components";
import { Add24Regular, ArrowUpload24Regular } from "@fluentui/react-icons";
import { Tab, TabList } from "@fluentui/react-components";
import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { emptyText, useFilters } from "../components/FilterPane";
import { EntityDialog } from "../components/EntityForm";
import { Empty, Loading, PageHeader, Section, Stat, StatusBadge, useAction, useStyles } from "../components/ui";
import { create, update, useTable } from "../lib/dv";
import { useRefreshAll } from "../lib/hooks";
import { bind, choiceLabel, choiceOptions, choiceValue, isPersonType, lid, lname, personTypes, type Rec } from "../lib/model";
import { RuleError } from "../lib/workflow";
import { isSharePointLink, SHAREPOINT_MSG } from "../lib/conference/engine";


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

// Columns that only make sense for some person types (hidden in the form otherwise)
const INSTRUCTOR_COLS = ["level", "source", "workschedule", "availability", "regionid", "bankname", "bankaccount", "iban"]; // bank details: instructor contract auto-fill (R18)
const isInstructorLike = (types: string[]) => types.some((t) => t === "Instructor" || t === "Speaker");
export const formHide = (types: string[]) => [
  ...(isInstructorLike(types) ? [] : INSTRUCTOR_COLS),
  ...(types.includes("Vendor") ? [] : ["vendorcategoryid"]),
];

/** People: one directory for everyone (decision 2026-12-16), with a tab per Person Type. */
export function PeoplePage() {
  const s = useStyles();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const [type, setType] = useState<string>("All");
  const people = useTable("person", { filter: "statecode eq 0", orderBy: ["amp_name asc"] });
  const everyone = people.data ?? [];
  const instructors = { ...people, data: type === "All" ? everyone : everyone.filter((r) => isPersonType(r, type)) };
  const isInstructorTab = type === "Instructor";
  const master = useTable("masterdata", { filter: "statecode eq 0" });
  const [adding, setAdding] = useState(false);
  const [review, setReview] = useState<ImportRow[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nav = useNavigate();
  const open = (r: Rec) => nav(`/people/${r.amp_personid}`);
  const all = instructors.data ?? [];

  const contact = (r: Rec) => (r.amp_email && r.amp_phone ? "Email and phone" : r.amp_email ? "Email only" : r.amp_phone ? "Phone only" : "No contact details");
  const filters = useFilters<Rec>(`people:${type}`, all, isInstructorTab ? [
    { key: "sp", label: "Specialty", value: (r) => lname(r, "specialtyid") },
    { key: "lv", label: "Level", value: (r) => choiceLabel("instructorlevel", r.amp_level) },
    { key: "src", label: "Source", value: (r) => choiceLabel("source", r.amp_source) },
    { key: "ws", label: "Work schedule", value: (r) => choiceLabel("workschedule", r.amp_workschedule) },
    { key: "av", label: "Availability", value: (r) => choiceLabel("availability", r.amp_availability) },
    { key: "rg", label: "Region", value: (r) => lname(r, "regionid") },
  ] : [
    ...(type === "All" ? [{ key: "type", label: "Type", value: (r: Rec) => personTypes(r), order: choiceOptions("persontype").map((o) => o.label) }] : []),
    { key: "sp", label: "Specialty", value: (r) => lname(r, "specialtyid") },
    { key: "org", label: "Organization", value: (r) => r.amp_organization },
    { key: "country", label: "Country", value: (r) => choiceLabel("country", r.amp_country) },
    { key: "city", label: "City", value: (r) => r.amp_city },
    { key: "contact", label: "Contact details", value: contact, order: ["Email and phone", "Email only", "Phone only", "No contact details"] },
  ], (r) => [r.amp_name, r.amp_email, r.amp_phone, r.amp_organization, r.amp_title, lname(r, "specialtyid")].join(" "), { placeholder: "Search name, email, organization" });
  const rows = filters.rows;
  const needsAttention = all.filter((r) => choiceLabel("availability", r.amp_availability) === "Unavailable" || !r.amp_email || !r.amp_phone);

  const guard = (fn: () => void) => () => {
    fn();
  };

  // One record per person: the same name with the same (or no) email is the same person, who gets another type instead.
  const nameTaken = (name: string, email: string, exceptId?: string) =>
    everyone.some((r) => norm(r.amp_name ?? "") === norm(name) && norm(r.amp_email ?? "") === norm(email) && r.amp_personid !== exceptId);
  const newType = type === "All" ? "Instructor" : type;

  const onFile = async (file: File) => {
    const text = await file.text();
    const table = parseCsv(text);
    if (table.length < 2) { run(async () => { throw new RuleError("The file has no rows"); }); return; }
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
      const existing = everyone.find((x) => norm(x.amp_name ?? "") === norm(name));
      const types = new Set((existing ? String(existing.amp_persontypes ?? "").split(",").filter(Boolean) : []).map(Number));
      types.add(choiceValue("persontype", newType));
      payload.amp_persontypes = [...types].join(",");
      return { name, payload, existing };
    });
    setReview(out.map((r, i) => ({ ...r, idx: i })));
  };

  const applyImport = () => run(async () => {
    for (const r of review ?? []) {
      if (r.skipReason) continue;
      if (r.existing) await update("person", r.existing.amp_personid, r.payload);
      else await create("person", r.payload);
    }
    setReview(null);
    await refresh();
  }, "Import applied");

  const added = review?.filter((r) => !r.skipReason && !r.existing).length ?? 0;
  const updated = review?.filter((r) => !r.skipReason && r.existing).length ?? 0;
  const skipped = review?.filter((r) => r.skipReason).length ?? 0;

  return (
    <div className={s.page}>
      <PageHeader title="People" subtitle="Everyone Academy and Conference work with. One record per person; a person can have several types (for example Instructor and Speaker)."
        actions={<>
          <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: "none" }}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
          <Button icon={<ArrowUpload24Regular />} onClick={guard(() => fileRef.current?.click())}>Import (CSV)</Button>
          <Button appearance="primary" icon={<Add24Regular />} onClick={guard(() => setAdding(true))}>{type === "All" ? "Add person" : `Add ${newType.toLowerCase()}`}</Button>
        </>} />
      <TabList selectedValue={type} onTabSelect={(_, d) => setType(String(d.value))}>
        <Tab value="All">{`All (${everyone.length})`}</Tab>
        {choiceOptions("persontype").map((o) => <Tab key={o.value} value={o.label}>{`${o.label} (${everyone.filter((r) => isPersonType(r, o.label)).length})`}</Tab>)}
      </TabList>
      {isInstructorTab && <>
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
      </>}
      {isInstructorTab && <Section title="Needs attention">
        <DataTable rows={needsAttention} rowKey={(r) => r.amp_personid} max={10} empty="Every instructor is available and has contact details."
          onRowClick={open} columns={[
            { key: "amp_name", label: "Instructor" },
            { key: "why", label: "Reason", render: (r) => [choiceLabel("availability", r.amp_availability) === "Unavailable" && "Unavailable", !r.amp_email && "No email", !r.amp_phone && "No phone"].filter(Boolean).join(", ") },
          ]} />
      </Section>}
      <Section title={type === "All" ? "People" : `${type} directory`}>
        {filters.pane}
        {instructors.isLoading ? <Loading /> : (
          <DataTable rows={rows} rowKey={(r) => r.amp_personid} onRowClick={open} empty={emptyText(filters.active, "No people of this type yet.")} columns={isInstructorTab ? [
            { key: "amp_name", label: "Full name" },
            { key: "sp", label: "Specialty", render: (r) => lname(r, "specialtyid") || "—" },
            { key: "lv", label: "Level", render: (r) => choiceLabel("instructorlevel", r.amp_level) || "—" },
            { key: "src", label: "Source", render: (r) => choiceLabel("source", r.amp_source) || "—" },
            { key: "ws", label: "Work schedule", render: (r) => choiceLabel("workschedule", r.amp_workschedule) || "—" },
            { key: "av", label: "Availability", render: (r) => <StatusBadge value={choiceLabel("availability", r.amp_availability)} /> },
            { key: "rg", label: "Region", render: (r) => lname(r, "regionid") || "—" },
            { key: "em", label: "Email", render: (r) => r.amp_email ?? "—" },
            { key: "li", label: "LinkedIn", render: (r) => (r.amp_linkedin ? <Link href={/^https?:\/\//i.test(r.amp_linkedin) ? r.amp_linkedin : `https://${r.amp_linkedin}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>Profile</Link> : "—") },
          ] : [
            { key: "amp_name", label: "Full name" },
            { key: "types", label: "Types", render: (r) => personTypes(r).join(", ") },
            { key: "org", label: "Company / organization", render: (r) => r.amp_organization ?? "—" },
            { key: "title", label: "Title", render: (r) => r.amp_title ?? "—" },
            { key: "sp", label: "Specialty", render: (r) => lname(r, "specialtyid") || "—" },
            { key: "city", label: "City", render: (r) => r.amp_city ?? "—" },
            { key: "em", label: "Email", render: (r) => r.amp_email ?? "—" },
            { key: "ph", label: "Phone", render: (r) => r.amp_phone ?? "—" },
          ]} />
        )}
      </Section>

      {adding && <EntityDialog open title={type === "All" ? "Add person" : `Add ${newType.toLowerCase()}`} table="person" onClose={() => setAdding(false)} onSaved={() => refresh()}
        hide={type === "All" ? [] : ["persontypes", ...formHide([newType])]} fixed={type === "All" ? undefined : { amp_persontypes: String(choiceValue("persontype", newType)) }}
        extraValidate={(vals) => (nameTaken(String(vals.name ?? ""), String(vals.email ?? "")) ? "This person already exists. Open them in the All tab and add the type instead."
          : vals.photourl && !isSharePointLink(vals.photourl) ? `Photo: ${SHAREPOINT_MSG}` : undefined)} />}

      <Dialog open={!!review} onOpenChange={(_, d) => !d.open && setReview(null)}>
        <DialogSurface style={{ maxWidth: 820, width: "95vw" }}>
          <DialogBody>
            <DialogTitle>{`Review import (${newType.toLowerCase()})`}</DialogTitle>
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
