// Generic, schema-driven form for any amp_ table.
import {
  Button, Combobox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field as FField,
  Input, Option, Switch, Textarea,
} from "@fluentui/react-components";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { create, list, q, update, useTable } from "../lib/dv";
import {
  bind, choiceLabel, choiceOptions, fields as tableFields, lid, lname, MASTER_CATEGORY, pk, type AnyTable, type Field, type Rec, type TableName,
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
const SEARCHABLE: AnyTable[] = ["systemuser", "account", "contact"];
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

function ListLookup({ field, value, onChange, disabled, filterRecords }: { field: Field; value: LookupVal | null; onChange: (v: LookupVal | null) => void; disabled?: boolean; filterRecords?: (r: Rec) => boolean }) {
  const target = field.target as TableName;
  const { data = [] } = useTable(target, { filter: "statecode eq 0" });
  const cat = target === "masterdata" ? MASTER_CATEGORY[field.short] : undefined;
  const items = data
    .filter((r) => !cat || choiceLabel("masterdatacategory", r.amp_category) === cat)
    .filter((r) => !filterRecords || filterRecords(r))
    .map((r) => ({ id: r[pk(target)], name: (target === "program" && r.amp_programcode ? `${r.amp_programcode} · ` : "") + (r.amp_name ?? "") }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Dropdown
      disabled={disabled}
      placeholder="Select…"
      value={value?.name ?? ""}
      selectedOptions={value ? [value.id] : []}
      onOptionSelect={(_, d) => onChange(d.optionValue === "" ? null : { id: d.optionValue!, name: d.optionText ?? "" })}
    >
      <Option value="" text="—">—</Option>
      {items.map((i) => <Option key={i.id} value={i.id} text={i.name}>{i.name}</Option>)}
    </Dropdown>
  );
}

// ---- Single field --------------------------------------------------------------
export function FieldInput({ f, value, onChange, disabled, lookupFilter }: { f: Field; value: Val; onChange: (v: Val) => void; disabled?: boolean; lookupFilter?: (r: Rec) => boolean }) {
  switch (f.type) {
    case "memo": return <Textarea disabled={disabled} value={value} onChange={(_, d) => onChange(d.value)} resize="vertical" rows={3} />;
    case "int": case "dec": case "money":
      return <Input disabled={disabled} type="number" value={value} onChange={(_, d) => onChange(d.value)} min={f.opts.min} max={f.opts.max} step={f.type === "int" ? 1 : "any"} />;
    case "date": return <Input disabled={disabled} type="date" value={value} onChange={(_, d) => onChange(d.value)} />;
    case "dt": return <Input disabled={disabled} type="datetime-local" value={value} onChange={(_, d) => onChange(d.value)} />;
    case "bool": return <Switch disabled={disabled} checked={!!value} onChange={(_, d) => onChange(d.checked)} label={value ? "Yes" : "No"} />;
    case "auto": return <Input disabled value={value || "(assigned on save)"} />;
    case "choice": {
      const opts = choiceOptions(f.opts.set!);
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
  onSaved?: (r: Rec) => void;
  onCancel?: () => void;
  submitLabel?: string;
  footer?: ReactNode;
  transform?: (payload: Rec, vals: Record<string, Val>) => Rec;
  /** Replace the default create/update with custom logic (e.g. the workflow engine). */
  submit?: (payload: Rec) => Promise<Rec | void>;
}

export function useFormFields(table: TableName, only?: string[], hide?: string[], labels?: Record<string, string>, required?: string[]) {
  return useMemo(() => {
    const all = tableFields(table);
    let fs = only ? (only.map((n) => all.find((f) => f.short === n)).filter(Boolean) as Field[]) : all.filter((f) => !(f.short === "programid" && f.opts.parental) && f.short !== "recordstatus");
    if (hide) fs = fs.filter((f) => !hide.includes(f.short));
    return fs.map((f) => ({ ...f, label: labels?.[f.short] ?? f.label, opts: { ...f.opts, req: f.opts.req || required?.includes(f.short) } }));
  }, [table, only?.join(), hide?.join(), JSON.stringify(labels), required?.join()]);
}

export function EntityForm(p: EntityFormProps) {
  const s = useStyles();
  const fs = useFormFields(p.table, p.only, p.hide, p.labels, p.required);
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

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className={s.formGrid}>
        {fs.map((f) => (
          <FField key={f.short} label={f.label} required={!!f.opts.req && f.type !== "bool"} className={f.type === "memo" ? s.full : undefined}>
            <FieldInput f={f} value={vals[f.short]} disabled={ro(f) || busy} lookupFilter={p.lookupFilters?.[f.short] ? (r) => p.lookupFilters![f.short](r, vals) : undefined}
              onChange={(nv) => setVals((o) => ({ ...o, [f.short]: nv }))} />
          </FField>
        ))}
      </div>
      {err && <div style={{ color: "#B10E1C" }}>{err}</div>}
      {p.readOnly !== true && (
        <div className={s.row}>
          <Button appearance="primary" disabled={busy || (!!p.record && !dirty)} onClick={save}>{p.submitLabel ?? (p.record ? "Save changes" : "Create")}</Button>
          {p.onCancel && <Button onClick={p.onCancel} disabled={busy}>Cancel</Button>}
          {p.footer}
        </div>
      )}
    </div>
  );
}

export function EntityDialog({ open, title, onClose, ...p }: EntityFormProps & { open: boolean; title: string; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={{ maxWidth: 820, width: "95vw" }}>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent>
            {open && <EntityForm {...p} onCancel={onClose} onSaved={(r) => { p.onSaved?.(r); onClose(); }} />}
          </DialogContent>
          <DialogActions />
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
