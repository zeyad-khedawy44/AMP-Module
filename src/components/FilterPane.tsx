// Filter pane shared by every list page: a search box, one dropdown per facet (options come from the data,
// with counts), date presets, active-filter chips and a "Clear all" link. State is kept per page for the session.
import { Button, Dropdown, Input, Option } from "@fluentui/react-components";
import { Dismiss12Regular, Filter20Regular, Search20Regular } from "@fluentui/react-icons";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { today } from "../lib/workflow";

type Val = string | number | boolean | null | undefined;
export interface Facet<T> {
  key: string;
  label: string;
  /** Label(s) of the row for this facet. Empty values are grouped under "(none)". */
  value: (r: T) => Val | Val[];
  /** "date": value() returns an ISO date; the dropdown offers date presets instead of values. */
  kind?: "list" | "date";
  /** Fixed option order (labels). Default: by count, then alphabetical. */
  order?: string[];
}

const NONE = "(none)";
const DATE_PRESETS = ["Past", "Today", "Past 7 days", "Past 30 days", "This month", "Next 7 days", "Next 30 days", "Upcoming"] as const;
type DatePreset = (typeof DATE_PRESETS)[number];

const addDays = (iso: string, n: number) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
function inPreset(v: string, p: DatePreset): boolean {
  if (!v) return false;
  const d = v.slice(0, 10), t = today();
  switch (p) {
    case "Past": return d < t;
    case "Today": return d === t;
    case "Past 7 days": return d <= t && d >= addDays(t, -7);
    case "Past 30 days": return d <= t && d >= addDays(t, -30);
    case "This month": return d.slice(0, 7) === t.slice(0, 7);
    case "Next 7 days": return d >= t && d <= addDays(t, 7);
    case "Next 30 days": return d >= t && d <= addDays(t, 30);
    case "Upcoming": return d >= t;
  }
}

const labels = (v: Val | Val[]): string[] => {
  const arr = (Array.isArray(v) ? v : [v]).map((x) => (x == null || x === "" ? "" : typeof x === "boolean" ? (x ? "Yes" : "No") : String(x)));
  const out = arr.filter(Boolean);
  return out.length ? out : [NONE];
};

interface State { q: string; sel: Record<string, string[]> }
const EMPTY: State = { q: "", sel: {} };

function load(id: string): State {
  try { return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(`filters:${id}`) ?? "{}") }; } catch { return EMPTY; }
}

export function useFilters<T>(id: string, rows: T[], facets: Facet<T>[], searchText?: (r: T) => string, opts?: { placeholder?: string; extra?: ReactNode }) {
  const [st, setSt] = useState<State>(() => load(id));
  const [open, setOpen] = useState(false); // phones: facets fold behind a "Filters" button
  useEffect(() => { sessionStorage.setItem(`filters:${id}`, JSON.stringify(st)); }, [id, st]);

  const match = (r: T, f: Facet<T>) => {
    const sel = st.sel[f.key];
    if (!sel?.length) return true;
    if (f.kind === "date") { const v = f.value(r); return sel.some((p) => inPreset(String(v ?? ""), p as DatePreset)); }
    const ls = labels(f.value(r));
    return sel.some((x) => ls.includes(x));
  };
  const q = st.q.trim().toLowerCase();
  const matchQ = (r: T) => !q || !searchText || searchText(r).toLowerCase().includes(q);

  const filtered = useMemo(() => rows.filter((r) => matchQ(r) && facets.every((f) => match(r, f))), [rows, st, facets]); // eslint-disable-line react-hooks/exhaustive-deps

  // Options per facet, counted over the rows that pass every other filter.
  const options = useMemo(() => Object.fromEntries(facets.map((f) => {
    const base = rows.filter((r) => matchQ(r) && facets.every((g) => g === f || match(r, g)));
    if (f.kind === "date") return [f.key, DATE_PRESETS.map((p) => ({ label: p as string, count: base.filter((r) => inPreset(String(f.value(r) ?? ""), p)).length }))];
    const m = new Map<string, number>();
    for (const r of base) for (const l of labels(f.value(r))) m.set(l, (m.get(l) ?? 0) + 1);
    for (const l of st.sel[f.key] ?? []) if (!m.has(l)) m.set(l, 0); // keep selected values visible
    let list = [...m.entries()].map(([label, count]) => ({ label, count }));
    if (f.order) list.sort((a, b) => (f.order!.indexOf(a.label) + 1 || 999) - (f.order!.indexOf(b.label) + 1 || 999));
    else list.sort((a, b) => (a.label === NONE ? 1 : b.label === NONE ? -1 : b.count - a.count || a.label.localeCompare(b.label)));
    return [f.key, list];
  })), [rows, st, facets]); // eslint-disable-line react-hooks/exhaustive-deps

  const chips = facets.flatMap((f) => (st.sel[f.key] ?? []).map((v) => ({ f, v })));
  const active = !!q || chips.length > 0;
  const setSel = (k: string, v: string[]) => setSt((o) => ({ ...o, sel: { ...o.sel, [k]: v } }));
  const clear = () => setSt(EMPTY);

  const pane = (
    <div className={`filter-pane${open ? " is-open" : ""}`} role="search">
      <div className="filter-row">
        {searchText && (
          <Input className="filter-search" contentBefore={<Search20Regular />} placeholder={opts?.placeholder ?? "Search"} value={st.q}
            onChange={(_, d) => setSt((o) => ({ ...o, q: d.value }))} aria-label="Search" />
        )}
        {facets.length > 0 && (
          <Button className="filter-toggle" icon={<Filter20Regular />} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {chips.length ? `Filters (${chips.length})` : "Filters"}
          </Button>
        )}
        {facets.map((f) => {
          const sel = st.sel[f.key] ?? [];
          const list = options[f.key] ?? [];
          const date = f.kind === "date";
          return (
            <Dropdown key={f.key} className={`filter-facet${sel.length ? " is-on" : ""}`} multiselect={!date} aria-label={f.label}
              placeholder={f.label} value={sel.length ? `${f.label}: ${sel.length > 1 ? `${sel.length} selected` : sel[0]}` : ""}
              selectedOptions={sel} onOptionSelect={(_, d) => setSel(f.key, date ? (d.optionValue && !sel.includes(d.optionValue) ? [d.optionValue] : []) : d.selectedOptions)}>
              {list.length === 0 && <Option value="" disabled text="No values">No values</Option>}
              {list.map((o) => (
                <Option key={o.label} value={o.label} text={o.label}>
                  <span className="filter-opt"><span>{o.label}</span><span className="filter-count">{o.count}</span></span>
                </Option>
              ))}
            </Dropdown>
          );
        })}
        {opts?.extra}
        <span className="filter-summary">
          <Filter20Regular aria-hidden />
          {active ? <><b>{filtered.length}</b>&nbsp;of {rows.length}</> : <>{rows.length} record{rows.length === 1 ? "" : "s"}</>}
        </span>
      </div>
      {active && (
        <div className="filter-chips">
          {q && <button type="button" className="filter-chip" onClick={() => setSt((o) => ({ ...o, q: "" }))}>“{st.q}” <Dismiss12Regular /></button>}
          {chips.map(({ f, v }) => (
            <button type="button" key={f.key + v} className="filter-chip" onClick={() => setSel(f.key, (st.sel[f.key] ?? []).filter((x) => x !== v))}>
              <span className="filter-chip-key">{f.label}:</span> {v} <Dismiss12Regular />
            </button>
          ))}
          <Button appearance="transparent" size="small" onClick={clear}>Clear all</Button>
        </div>
      )}
    </div>
  );
  return { rows: filtered, pane, active, clear };
}

/** Empty-table text that explains when filters hide everything. */
export const emptyText = (active: boolean, text: string) => (active ? "No records match these filters. Clear a filter to see more." : text);
