// Stakeholder prototype only: stands in for @microsoft/power-apps/data. Never part of the pushed app.
// An in-memory copy of the app's tables, saved to the browser's localStorage so a visitor's changes survive a reload.
// It mirrors what the app relies on from Dataverse: OData $filter (eq/ne/lt/gt, and/or/not, contains, one-hop
// navigation such as amp_registrationid/_amp_programid_value), orderBy, top, lookup binds, alternate keys,
// auto-numbers and the formatted values (lookup names, choice labels, money, dates).
import { choices, tables } from "../../src/lib/schemaDef";
import { entitySet } from "../../src/lib/model";

const STORE = "amp.prototype.db.v1";
const FV = "@OData.Community.Display.V1.FormattedValue";
const OPT = 749320000;
export const DEMO_USER_ID = "7d3c2a10-0000-4000-8000-00000000d001";

type Row = Record<string, any>;
let db: Record<string, Row[]> = {};
let paused = false;

// ---- Persistence ---------------------------------------------------------------------
export function loadDb(): boolean {
  try { const raw = localStorage.getItem(STORE); if (raw) { db = JSON.parse(raw); reindex(); return true; } } catch { /* storage blocked */ }
  db = {}; reindex(); return false;
}
let timer: ReturnType<typeof setTimeout> | undefined;
export function saveDb() {
  if (paused) return;
  clearTimeout(timer);
  timer = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(db)); } catch { /* full or blocked: changes stay for this visit */ } }, 250);
}
export function saveNow() { clearTimeout(timer); try { localStorage.setItem(STORE, JSON.stringify(db)); } catch { /* ignore */ } }
export function pauseSaving(p: boolean) { paused = p; }
export function resetDb() { try { localStorage.removeItem(STORE); } catch { /* ignore */ } }
export function dbCounts() { return Object.fromEntries(Object.entries(db).map(([k, v]) => [k, v.length])); }

// ---- Schema metadata for formatted values and keys --------------------------------------
interface SetMeta { choice: Record<string, string>; mchoice: Record<string, string>; bool: Set<string>; money: Set<string>; date: Set<string>; dt: Set<string>; keys: string[][]; auto: Record<string, string> }
const META: Record<string, SetMeta> = {};
for (const t of tables) {
  const m: SetMeta = { choice: {}, mchoice: {}, bool: new Set(), money: new Set(), date: new Set(), dt: new Set(), keys: [], auto: {} };
  for (const c of t.cols) {
    const [short, , type, o = {}] = c as [string, string, string, any];
    const n = `amp_${short}`;
    if (type === "choice" && o.set) m.choice[n] = o.set;
    if (type === "mchoice" && o.set) m.mchoice[n] = o.set;
    if (type === "bool") m.bool.add(n);
    if (type === "money") m.money.add(n);
    if (type === "date") m.date.add(n);
    if (type === "dt") m.dt.add(n);
    if (type === "auto") m.auto[n] = o.format ?? "{SEQNUM:4}";
  }
  const isLookup = (short: string) => t.cols.some((c) => c[0] === short && c[2] === "lookup");
  for (const k of t.keys ?? []) m.keys.push(k[2].map((s) => (isLookup(s) ? `_amp_${s}_value` : `amp_${s}`)));
  META[entitySet(t.name as any)] = m;
}

// ---- Id index (lookup names, navigation filters) ----------------------------------------
let idx = new Map<string, Row>();
const pkOf = (set: string) => (set === "systemusers" ? "systemuserid" : set === "transactioncurrencies" ? "transactioncurrencyid"
  : `${set.replace(/ies$/, "y").replace(/sses$/, "ss").replace(/s$/, "")}id`);
const pkFor = (set: string): string => {
  const first = db[set]?.[0];
  const guess = pkOf(set);
  if (!first || guess in first) return guess;
  return Object.keys(first).find((k) => k.endsWith("id") && !k.startsWith("_")) ?? guess;
};
function reindex() { idx = new Map(); for (const [set, rows] of Object.entries(db)) { const pk = pkFor(set); for (const r of rows) if (r[pk]) idx.set(r[pk], r); } }
const nameOf = (id: string) => { const r = idx.get(id); return r ? (r.amp_name ?? r.fullname ?? r.currencyname ?? r.name ?? "") : ""; };

const fmtDate = (s: string) => { const d = new Date(String(s).length <= 10 ? `${s}T00:00:00` : s); return Number.isNaN(+d) ? String(s) : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };
const fmtDt = (s: string) => { const d = new Date(s); return Number.isNaN(+d) ? String(s) : d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); };

function annotate(set: string, r: Row): Row {
  const out: Row = { ...r };
  const m = META[set];
  for (const [k, val] of Object.entries(r)) {
    if (val == null || k.includes("@")) continue;
    if (/^_.+_value$/.test(k)) { out[`${k}${FV}`] = nameOf(String(val)); continue; }
    if (k === "statecode") { out[`${k}${FV}`] = val === 0 ? "Active" : "Inactive"; continue; }
    if (!m) continue;
    if (m.choice[k]) out[`${k}${FV}`] = (choices[m.choice[k]] ?? [])[Number(val) - OPT] ?? "";
    else if (m.mchoice[k]) out[`${k}${FV}`] = String(val).split(",").filter(Boolean).map((x) => (choices[m.mchoice[k]] ?? [])[Number(x) - OPT] ?? "").join("; ");
    else if (m.bool.has(k)) out[`${k}${FV}`] = val ? "Yes" : "No";
    else if (m.money.has(k)) {
      const cur = idx.get(r._transactioncurrencyid_value);
      out[`${k}${FV}`] = `${cur?.isocurrencycode ?? ""} ${Number(val).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim();
    } else if (m.date.has(k)) out[`${k}${FV}`] = fmtDate(String(val));
    else if (m.dt.has(k)) out[`${k}${FV}`] = fmtDt(String(val));
  }
  for (const k of ["createdon", "modifiedon"]) if (r[k]) out[`${k}${FV}`] = fmtDt(r[k]);
  return out;
}

// ---- OData $filter ---------------------------------------------------------------
function split(expr: string, op: string): string[] {
  const parts: string[] = []; let depth = 0, inQ = false, cur = "";
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (c === "'") inQ = !inQ;
    if (!inQ) { if (c === "(") depth++; if (c === ")") depth--; }
    if (!inQ && depth === 0 && expr.slice(i, i + op.length + 2).toLowerCase() === ` ${op} `) { parts.push(cur); cur = ""; i += op.length + 1; continue; }
    cur += c;
  }
  parts.push(cur); return parts.map((p) => p.trim());
}
function balanced(s: string) { let d = 0, q = false; for (const c of s) { if (c === "'") q = !q; if (!q) { if (c === "(") d++; if (c === ")") d--; if (d < 0) return false; } } return d === 0; }
const val = (s: string): any => {
  s = s.trim();
  if (s === "null") return null; if (s === "true") return true; if (s === "false") return false;
  if (s.startsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : s;
};
function field(r: Row, path: string) {
  if (!path.includes("/")) return r[path];
  const [nav, rest] = path.split("/", 2);
  const target = idx.get(r[`_${nav}_value`]);
  return target ? target[rest] : undefined;
}
function test(r: Row, f: string): boolean {
  f = f.trim();
  while (f.startsWith("(") && f.endsWith(")") && balanced(f.slice(1, -1))) f = f.slice(1, -1).trim();
  const ors = split(f, "or"); if (ors.length > 1) return ors.some((x) => test(r, x));
  const ands = split(f, "and"); if (ands.length > 1) return ands.every((x) => test(r, x));
  if (f.toLowerCase().startsWith("not ")) return !test(r, f.slice(4));
  let m = /^contains\(([\w/]+),\s*('.*')\)$/i.exec(f);
  if (m) return String(field(r, m[1]) ?? "").toLowerCase().includes(String(val(m[2])).toLowerCase());
  m = /^(startswith|endswith)\(([\w/]+),\s*('.*')\)$/i.exec(f);
  if (m) { const a = String(field(r, m[2]) ?? "").toLowerCase(), b = String(val(m[3])).toLowerCase(); return m[1].toLowerCase() === "startswith" ? a.startsWith(b) : a.endsWith(b); }
  m = /^([\w/]+)\s+(eq|ne|lt|le|gt|ge)\s+(.+)$/.exec(f);
  if (!m) return true;
  const a = field(r, m[1]), b = val(m[3]);
  const A = typeof a === "string" && typeof b === "string" ? a.toLowerCase() : a, B = typeof b === "string" ? b.toLowerCase() : b;
  switch (m[2]) { case "eq": return (A ?? null) === B; case "ne": return (A ?? null) !== B; case "lt": return A < B; case "le": return A <= B; case "gt": return A > B; default: return A >= B; }
}

// ---- Writes ---------------------------------------------------------------------------
const ok = <T,>(data: T) => ({ success: true, data });
const bad = (message: string) => ({ success: false, data: undefined as any, error: { message } });
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16)));

function applyBinds(rec: Row) {
  const out: Row = {};
  for (const [k, v] of Object.entries(rec)) {
    const m = /^(.+)@odata\.bind$/.exec(k);
    if (m) { const id = /\(([^)]+)\)/.exec(String(v ?? ""))?.[1] ?? null; out[`_${m[1]}_value`] = id; }
    else if (!k.includes("@")) out[k] = v;
  }
  return out;
}
function keyClash(set: string, row: Row, selfId?: string) {
  const pk = pkFor(set);
  for (const key of META[set]?.keys ?? []) {
    const vals = key.map((k) => row[k]);
    if (vals.some((x) => x == null || x === "")) continue;
    const norm = (x: any) => (typeof x === "string" ? x.toLowerCase() : x);
    if ((db[set] ?? []).some((o) => o[pk] !== selfId && key.every((k, i) => norm(o[k]) === norm(vals[i])))) return true;
  }
  return false;
}
function autoNumber(set: string, row: Row) {
  for (const [col, format] of Object.entries(META[set]?.auto ?? {})) {
    if (row[col]) continue;
    const n = (db[set] ?? []).length + 1001;
    row[col] = format.replace(/\{SEQNUM:(\d+)\}/, (_, w) => String(n).padStart(Number(w), "0"));
  }
}

export function getClient() {
  return {
    async retrieveMultipleRecordsAsync(set: string, o: any = {}) {
      let rows = (db[set] ?? []).filter((r) => !o.filter || test(r, o.filter));
      for (const ob of [...(o.orderBy ?? [])].reverse()) {
        const [k, dir] = String(ob).split(" ");
        rows = [...rows].sort((a, b) => {
          const x = a[k], y = b[k];
          const c = typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""));
          return dir === "desc" ? -c : c;
        });
      }
      if (o.top) rows = rows.slice(0, o.top);
      return ok(rows.map((r) => annotate(set, r)));
    },
    async retrieveRecordAsync(set: string, id: string) {
      const r = (db[set] ?? []).find((x) => x[pkFor(set)] === id);
      return r ? ok(annotate(set, r)) : bad("The record does not exist.");
    },
    async createRecordAsync(set: string, rec: Row) {
      const now = new Date().toISOString();
      const row: Row = {
        [pkOf(set)]: uuid(), statecode: 0, statuscode: 1, createdon: now, modifiedon: now,
        _createdby_value: DEMO_USER_ID, _modifiedby_value: DEMO_USER_ID, _ownerid_value: DEMO_USER_ID, ...applyBinds(rec),
      };
      autoNumber(set, row);
      if (keyClash(set, row)) return bad("A record with matching key values already exists (duplicate key).");
      (db[set] ??= []).push(row); idx.set(row[pkOf(set)], row); saveDb();
      return ok(annotate(set, row));
    },
    async updateRecordAsync(set: string, id: string, rec: Row) {
      const r = (db[set] ?? []).find((x) => x[pkFor(set)] === id);
      if (!r) return bad("The record does not exist.");
      const next = { ...r, ...applyBinds(rec), modifiedon: new Date().toISOString() };
      if (keyClash(set, next, id)) return bad("A record with matching key values already exists (duplicate key).");
      Object.assign(r, next); saveDb();
      return ok(annotate(set, r));
    },
    async deleteRecordAsync(set: string, id: string) {
      db[set] = (db[set] ?? []).filter((x) => x[pkFor(set)] !== id); idx.delete(id); saveDb();
      return ok(undefined);
    },
  };
}

/** Seeding helper: write a row as-is (reference tables that the app never creates, such as users and currencies). */
export function putRow(set: string, row: Row) { (db[set] ??= []).push(row); idx.set(row[pkFor(set)], row); }
