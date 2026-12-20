// Generic, schema-driven form for any amp_ table.
import {
  Button, Combobox, Dialog, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field as FField,
  Input, Option, Switch, Textarea,
} from "@fluentui/react-components";
import { Dismiss24Regular, ErrorCircle20Regular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { create, list, q, update, useTable } from "../lib/dv";
import {
  bind, choiceLabel, choiceOptions, choiceValue, isPersonType, isVenueType, fields as tableFields, lid, lname, masterCategoryMatches, pk, type AnyTable, type Field, type Rec, type TableName,
} from "../lib/model";
import { useAction, useStyles } from "./ui";

type Val = any;
interface LookupVal { id: string; name: string }

const toLocalInput = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function initialValue(f: Field, r?: Rec): Val {
  if (!r) {
    if (f.type === "bool") return !!f.opts.def;
    if (f.type === "mchoice") return [];
    if (f.type === "lookup") return null;
    return f.type === "choice" ? null : "";
  }
  const raw = r[f.name];
  switch (f.type) {
    case "lookup": { const id = lid(r, f.short); return id ? { id, name: lname(r, f.short) } : null; }
    case "bool": return !!raw;
    case "choice": return raw ?? null;
    case "mchoice": return Array.isArray(raw) ? raw : typeof raw === "string" && raw ? raw.split(",").map(Number) : [];
    case "dt": return toLocalInput(raw);
    case "date": return raw ? String(raw).slice(0, 10) : "";
    default: return raw == null ? "" : String(raw);
  }
}

function toPayload(f: Field, val: Val): Rec {
  switch (f.type) {
    case "auto": return {};
    case "lookup": return bind(f.short, f.target as AnyTable, (val as LookupVal | null)?.id ?? null);
    case "bool": return { [f.name]: !!val };
    case "choice": return { [f.name]: val ?? null };
    case "mchoice": return { [f.name]: (val as number[]).length ? (val as number[]).join(",") : null };
    case "int": return { [f.name]: val === "" ? null : parseInt(val, 10) };
    case "dec": case "money": return { [f.name]: val === "" ? null : parseFloat(val) };
    case "dt": return { [f.name]: val ? new Date(val).toISOString() : null };
    default: return { [f.name]: val === "" ? null : val };
  }
}

const isEmpty = (f: Field, val: Val) =>
  val === null || val === undefined || val === "" || (f.type === "mchoice" && (val as number[]).length === 0);

export function validate(fs: Field[], vals: Record<string, Val>): string | undefined {
  for (const f of fs) {
    const val = vals[f.short];
    if (f.opts.req && f.type !== "bool" && f.type !== "auto" && isEmpty(f, val)) return `${f.label} is required.`;
    if ((f.type === "int" || f.type === "dec" || f.type === "money") && val !== "" && val != null) {
      const n = Number(val);
      if (Number.isNaN(n)) return `${f.label} must be a number.`;
      if (f.opts.min != null && n < f.opts.min) return f.opts.min === 1 ? `${f.label} must be greater than zero.` : `${f.label} must be at least ${f.opts.min}.`;
      if (f.opts.max != null && n > f.opts.max) return `${f.label} must be at most ${f.opts.max}.`;
    }
  }
  return undefined;
}

// ---- Lookup inputs ----------------------------------------------------------
const SEARCHABLE: AnyTable[] = ["systemuser", "account"];
const NAME_COL: Partial<Record<AnyTable, string>> = { systemuser: "fullname", account: "name", contact: "fullname" };

function SearchLookup({ target, value, onChange, disabled }: { target: AnyTable; value: LookupVal | null; onChange: (v: LookupVal | null) => void; disabled?: boolean }) {
  const [text, setText] = useState(value?.name ?? "");
  useEffect(() => setText(value?.name ?? ""), [value?.id]);
  const col = NAME_COL[target]!;
  const { data = [] } = useQuery({
    queryKey: ["search", target, text],
    queryFn: () => list(target, {
      filter: `${text ? `contains(${col},${q(text)})` : `${col} ne null`}${target === "systemuser" ? " and isdisabled eq false and accessmode ne 3" : " and statecode eq 0"}`,
      select: [pk(target), col], orderBy: [`${col} asc`], top: 25,
    }),
    staleTime: 60_000,
  });
  return (
    <Combobox
      disabled={disabled}
      value={text}
      placeholder="Search…"
      freeform
      onChange={(e) => { setText(e.target.value); if (!e.target.value) onChange(null); }}
      onOptionSelect={(_, d) => {
        const r = data.find((x) => x[pk(target)] === d.optionValue);
        if (r) { onChange({ id: r[pk(target)], name: r[col] }); setText(r[col]); }
      }}
    >
      {data.slice(0, 25).map((r) => <Option key={r[pk(target)]} value={r[pk(target)]}>{r[col]}</Option>)}
    </Combobox>
  );
}

const NEW = "__new__";

function ListLookup({ field, value, onChange, disabled, filterRecords }: { field: Field; value: LookupVal | null; onChange: (v: LookupVal | null) => void; disabled?: boolean; filterRecords?: (r: Rec) => boolean }) {
  const target = field.target as TableName;
  const { data = [], refetch } = useTable(target, { filter: "statecode eq 0" });
  const [adding, setAdding] = useState(false);
  const items = data
    .filter((r) => target !== "masterdata" || masterCategoryMatches(field.short, r.amp_category))
    .filter((r) => target !== "person" || !field.opts.ptype || isPersonType(r, field.opts.ptype))
    .filter((r) => target !== "venue" || !field.opts.vtype || isVenueType(r, field.opts.vtype))
    .filter((r) => !filterRecords || filterRecords(r))
    .map((r) => ({ id: r[pk(target)], name: (target === "program" && r.amp_programcode ? `${r.amp_programcode} · ` : "") + (r.amp_name ?? "") + (target === "person" && r.amp_organization ? ` (${r.amp_organization})` : "") }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const canAdd = target === "person" || target === "venue";
  // Quick add: a new person gets the first type the field asks for (e.g. "Sponsor"); a new venue gets the field's venue type.
  const firstType = (field.opts.ptype ?? "").split("|")[0];
  const fixed: Rec = target === "person"
    ? { amp_persontypes: String(choiceValue("persontype", firstType || "Doctor")) }
    : { amp_venuetype: choiceValue("venuetype", field.opts.vtype || "Venue") };
  return (
    <>
      <Dropdown
        disabled={disabled}
        placeholder="Select…"
        value={value?.name ?? ""}
        selectedOptions={value ? [value.id] : []}
        onOptionSelect={(_, d) => {
          if (d.optionValue === NEW) { setAdding(true); return; }
          onChange(d.optionValue === "" ? null : { id: d.optionValue!, name: d.optionText ?? "" });
        }}
      >
        <Option value="" text="—">—</Option>
        {items.map((i) => <Option key={i.id} value={i.id} text={i.name}>{i.name}</Option>)}
        {canAdd && <Option value={NEW} text="">{target === "person" ? `＋ Add new ${firstType ? firstType.toLowerCase() : "person"}…` : "＋ Add new venue…"}</Option>}
      </Dropdown>
      {adding && (
        <EntityDialog open title={target === "person" ? `New ${firstType ? firstType.toLowerCase() : "person"}` : "New venue"} table={target}
          only={target === "person" ? ["name", "title", "organization", "email", "phone", "city"] : ["name", "city", "address", "phone", "email"]}
          fixed={fixed} onClose={() => setAdding(false)}
          onSaved={async (r) => {
            setAdding(false);
            await refetch();
            const id = r?.[pk(target)];
            if (id) onChange({ id, name: r.amp_name ?? "" });
          }} />
      )}
    </>
  );
}

// ---- Single field --------------------------------------------------------------
export function FieldInput({ f, value, onChange, disabled, lookupFilter, choiceFilter }: { f: Field; value: Val; onChange: (v: Val) => void; disabled?: boolean; lookupFilter?: (r: Rec) => boolean; choiceFilter?: (label: string) => boolean }) {
  switch (f.type) {
    case "memo": return <Textarea disabled={disabled} value={value} onChange={(_, d) => onChange(d.value)} resize="vertical" rows={3} />;
    case "int": case "dec": case "money":
      return <Input disabled={disabled} type="number" value={value} onChange={(_, d) => onChange(d.value)} min={f.opts.min} max={f.opts.max} step={f.type === "int" ? 1 : "any"} />;
    case "date": return <Input disabled={disabled} type="date" value={value} onChange={(_, d) => onChange(d.value)} />;
    case "dt": return <Input disabled={disabled} type="datetime-local" value={value} onChange={(_, d) => onChange(d.value)} />;
    case "bool": return <Switch disabled={disabled} checked={!!value} onChange={(_, d) => onChange(d.checked)} label={value ? "Yes" : "No"} />;
    case "auto": return <Input disabled value={value || "(assigned on save)"} />;
    case "choice": {
      const opts = choiceOptions(f.opts.set!).filter((o) => !choiceFilter || choiceFilter(o.label) || o.value === value);
      return (
        <Dropdown disabled={disabled} placeholder="Select…" value={choiceLabel(f.opts.set!, value)} selectedOptions={value != null ? [String(value)] : []}
          onOptionSelect={(_, d) => onChange(d.optionValue ? Number(d.optionValue) : null)}>
          <Option value="" text="—">—</Option>
          {opts.map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
        </Dropdown>
      );
    }
    case "mchoice": {
      const opts = choiceOptions(f.opts.set!);
      const sel = (value as number[]).map(String);
      return (
        <Dropdown multiselect disabled={disabled} placeholder="Select…" value={(value as number[]).map((x) => choiceLabel(f.opts.set!, x)).join(", ")} selectedOptions={sel}
          onOptionSelect={(_, d) => onChange(d.selectedOptions.map(Number))}>
          {opts.map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
        </Dropdown>
      );
    }
    case "lookup":
      return SEARCHABLE.includes(f.target as AnyTable)
        ? <SearchLookup target={f.target as AnyTable} value={value} onChange={onChange} disabled={disabled} />
        : <ListLookup field={f} value={value} onChange={onChange} disabled={disabled} filterRecords={lookupFilter} />;
    default: {
      const type = f.opts.fmt === "Url" ? "url" : f.opts.fmt === "Email" ? "email" : f.opts.fmt === "Phone" ? "tel" : "text";
      return <Input disabled={disabled} type={type} value={value} maxLength={f.opts.len} onChange={(_, d) => onChange(d.value)} />;
    }
  }
}

// ---- Form -------------------------------------------------------------------
export interface EntityFormProps {
  table: TableName;
  record?: Rec; // edit when provided
  only?: string[]; // short names to show, in order
  hide?: string[];
  fixed?: Rec; // payload always sent on create (e.g. program bind)
  readOnly?: boolean | string[];
  labels?: Record<string, string>;
  required?: string[];
  extraValidate?: (vals: Record<string, Val>) => string | undefined;
  /** Filter lookup options; receives the current form values so lookups can depend on each other. */
  lookupFilters?: Record<string, (r: Rec, vals: Record<string, any>) => boolean>;
  /** Limit the values a choice field offers (by label); the record's current value always stays visible. */
  choiceFilters?: Record<string, (label: string) => boolean>;
  /** Person lookups: override the Person Types offered (and given to a quick-added person), e.g. { personid: "Speaker" }. */
  ptypes?: Record<string, string>;
  onSaved?: (r: Rec) => void;
  onCancel?: () => void;
  submitLabel?: string;
  footer?: ReactNode;
  transform?: (payload: Rec, vals: Record<string, Val>) => Rec;
  /** Replace the default create/update with custom logic (e.g. the workflow engine). */
  submit?: (payload: Rec) => Promise<Rec | void>;
}

export function useFormFields(table: TableName, only?: string[], hide?: string[], labels?: Record<string, string>, required?: string[], ptypes?: Record<string, string>) {
  return useMemo(() => {
    const all = tableFields(table);
    let fs = only ? (only.map((n) => all.find((f) => f.short === n)).filter(Boolean) as Field[]) : all.filter((f) => !(f.short === "programid" && f.opts.parental) && f.short !== "recordstatus");
    if (hide) fs = fs.filter((f) => !hide.includes(f.short));
    return fs.map((f) => ({ ...f, label: labels?.[f.short] ?? f.label, opts: { ...f.opts, req: f.opts.req || required?.includes(f.short), ...(ptypes?.[f.short] ? { ptype: ptypes[f.short] } : {}) } }));
  }, [table, only?.join(), hide?.join(), JSON.stringify(labels), required?.join(), JSON.stringify(ptypes)]);
}

export function EntityForm(p: EntityFormProps) {
  const s = useStyles();
  const fs = useFormFields(p.table, p.only, p.hide, p.labels, p.required, p.ptypes);
  const init = useMemo(() => Object.fromEntries(fs.map((f) => [f.short, initialValue(f, p.record)])), [fs, p.record]);
  const [vals, setVals] = useState<Record<string, Val>>(init);
  useEffect(() => setVals(init), [init]);
  const [err, setErr] = useState<string>();
  const { busy, run } = useAction();
  const ro = (f: Field) => p.readOnly === true || (Array.isArray(p.readOnly) && p.readOnly.includes(f.short)) || f.type === "auto";
  const dirty = fs.some((f) => JSON.stringify(vals[f.short]) !== JSON.stringify(init[f.short]));

  const save = () => {
    const e = validate(fs, vals) ?? p.extraValidate?.(vals);
    setErr(e);
    if (e) return;
    run(async () => {
      let payload: Rec = {};
      for (const f of fs) {
        if (ro(f)) continue;
        if (p.record && JSON.stringify(vals[f.short]) === JSON.stringify(init[f.short])) continue;
        Object.assign(payload, toPayload(f, vals[f.short]));
      }
      if (p.transform) payload = p.transform(payload, vals);
      const id = p.record?.[pk(p.table)];
      if (!id) for (const k of Object.keys(payload)) if (payload[k] === null) delete payload[k]; // nothing to clear on create
      const r = p.submit
        ? (await p.submit({ ...payload, ...(id ? {} : p.fixed) })) ?? {}
        : id ? await update(p.table, id, payload) : await create(p.table, { ...payload, ...p.fixed });
      p.onSaved?.(r);
    }, "Saved");
  };

  const field = (f: Field) => (
    <FField key={f.short} label={f.label} required={!!f.opts.req && f.type !== "bool"} className={f.type === "memo" ? s.full : undefined}>
      <FieldInput f={f} value={vals[f.short]} disabled={ro(f) || busy} lookupFilter={p.lookupFilters?.[f.short] ? (r) => p.lookupFilters![f.short](r, vals) : undefined}
        choiceFilter={p.choiceFilters?.[f.short]}
        onChange={(nv) => { setVals((o) => ({ ...o, [f.short]: nv })); if (err) setErr(undefined); }} />
    </FField>
  );
  const groups = groupFields(fs);
  const hasReq = fs.some((f) => f.opts.req && f.type !== "bool");

  return (
    <form className="entity-form" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (p.readOnly !== true) save(); }} noValidate>
      {groups.length === 1
        ? <div className={s.formGrid}>{groups[0].fields.map(field)}</div>
        : groups.map((g) => (
          <section key={g.title} className="form-group" aria-label={g.title}>
            <div className="form-group-title">{g.title}</div>
            <div className={s.formGrid}>{g.fields.map(field)}</div>
          </section>
        ))}
      {err && <div className="form-error" role="alert"><ErrorCircle20Regular />{err}</div>}
      {p.readOnly !== true && (
        <div className="form-actions">
          <Button appearance="primary" type="submit" disabled={busy || (!!p.record && !dirty)}>{busy ? "Saving…" : p.submitLabel ?? (p.record ? "Save changes" : "Create")}</Button>
          {p.onCancel && <Button onClick={p.onCancel} disabled={busy}>Cancel</Button>}
          {p.footer}
          {hasReq && <span className="form-req"><b>*</b> Required</span>}
        </div>
      )}
    </form>
  );
}

/** Split a long form into titled groups by kind of field; short forms stay one grid. */
function groupFields(fs: Field[]): { title: string; fields: Field[] }[] {
  if (fs.length <= 6) return [{ title: "", fields: fs }];
  const kind = (f: Field) =>
    f.type === "memo" ? "Notes" : f.type === "bool" ? "Options" : f.type === "date" || f.type === "dt" ? "Dates" : f.type === "money" || f.type === "dec" || f.type === "int" ? "Amounts and numbers" : "Details";
  const order = ["Details", "Dates", "Amounts and numbers", "Options", "Notes"];
  const m = new Map<string, Field[]>();
  for (const f of fs) { const k = kind(f); m.set(k, [...(m.get(k) ?? []), f]); }
  // Fold a group of one field into Details so the form does not get a heading per field.
  // A single switch sits best next to the dates (e.g. Follow-up date + Follow-up completed).
  const one = m.get("Options");
  if (one?.length === 1 && m.has("Dates")) { m.get("Dates")!.push(...one); m.delete("Options"); }
  for (const k of ["Dates", "Amounts and numbers", "Options"]) {
    const g = m.get(k);
    if (g && g.length === 1 && m.has("Details")) { m.get("Details")!.push(...g); m.delete(k); }
  }
  const out = order.filter((k) => m.has(k)).map((k) => ({ title: k, fields: m.get(k)! }));
  return out.length > 1 ? out : [{ title: "", fields: fs }];
}

export function EntityDialog({ open, title, onClose, ...p }: EntityFormProps & { open: boolean; title: string; onClose: () => void }) {
  const n = useFormFields(p.table, p.only, p.hide).length;
  return (
    <Dialog open={open} onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface className="entity-dialog" style={{ maxWidth: n <= 4 ? 560 : 860, width: "95vw" }}>
        <DialogBody>
          <DialogTitle action={<Button appearance="subtle" aria-label="Close" icon={<Dismiss24Regular />} onClick={onClose} />}>{title}</DialogTitle>
          <DialogContent>
            {open && <EntityForm {...p} onCancel={onClose} onSaved={(r) => { p.onSaved?.(r); onClose(); }} />}
          </DialogContent>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
