// UI preview only: stands in for @microsoft/power-apps/data, serving a JSON copy of DT New from memory.
// Supports the OData $filter shapes the app uses (eq / ne / null, and / or, contains); anything else is treated as true.
// @ts-ignore - injected by vite.preview.config.ts
import fixture from "virtual:fixture";
const db: Record<string, any[]> = fixture;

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
const val = (s: string): any => {
  s = s.trim();
  if (s === "null") return null; if (s === "true") return true; if (s === "false") return false;
  if (s.startsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : s;
};
function test(r: any, f: string): boolean {
  f = f.trim();
  while (f.startsWith("(") && f.endsWith(")") && split(f.slice(1, -1), "or").length >= 1 && balanced(f.slice(1, -1))) f = f.slice(1, -1).trim();
  const ors = split(f, "or"); if (ors.length > 1) return ors.some((x) => test(r, x));
  const ands = split(f, "and"); if (ands.length > 1) return ands.every((x) => test(r, x));
  if (f.toLowerCase().startsWith("not ")) return !test(r, f.slice(4));
  let m = /^contains\((\w+),\s*('.*')\)$/i.exec(f);
  if (m) return String(r[m[1]] ?? "").toLowerCase().includes(String(val(m[2])).toLowerCase());
  m = /^([\w/]+)\s+(eq|ne|lt|le|gt|ge)\s+(.+)$/.exec(f);
  if (!m || m[1].includes("/")) return true;
  const a = r[m[1]], b = val(m[3]);
  const A = typeof a === "string" && typeof b === "string" ? a.toLowerCase() : a, B = typeof b === "string" ? b.toLowerCase() : b;
  switch (m[2]) { case "eq": return (A ?? null) === B; case "ne": return (A ?? null) !== B; case "lt": return A < B; case "le": return A <= B; case "gt": return A > B; default: return A >= B; }
}
function balanced(s: string) { let d = 0, q = false; for (const c of s) { if (c === "'") q = !q; if (!q) { if (c === "(") d++; if (c === ")") d--; if (d < 0) return false; } } return d === 0; }
const pkOf = (set: string) => (set === "systemusers" ? "systemuserid" : set === "transactioncurrencies" ? "transactioncurrencyid" : Object.keys(db[set]?.[0] ?? {}).find((k) => k.endsWith("id") && !k.startsWith("_")) ?? "id");
const ok = <T,>(data: T) => ({ success: true, data });
const uuid = () => crypto.randomUUID();

function applyBinds(set: string, rec: any) {
  const out: any = {};
  for (const [k, v] of Object.entries(rec)) {
    const m = /^(.+)@odata\.bind$/.exec(k);
    if (m) { const id = /\(([^)]+)\)/.exec(String(v ?? ""))?.[1] ?? null; out[`_${m[1]}_value`] = id; }
    else out[k] = v;
  }
  return out;
}

export function getClient() {
  return {
    async retrieveMultipleRecordsAsync(set: string, o: any = {}) {
      let rows = (db[set] ?? []).filter((r) => !o.filter || test(r, o.filter));
      for (const ob of [...(o.orderBy ?? [])].reverse()) {
        const [k, dir] = ob.split(" ");
        rows = [...rows].sort((a, b) => String(a[k] ?? "").localeCompare(String(b[k] ?? "")) * (dir === "desc" ? -1 : 1));
      }
      if (o.top) rows = rows.slice(0, o.top);
      return ok(rows.map((r) => ({ ...r })));
    },
    async retrieveRecordAsync(set: string, id: string) { return ok({ ...(db[set] ?? []).find((r) => r[pkOf(set)] === id) }); },
    async createRecordAsync(set: string, rec: any) {
      const pk = pkOf(set); const row = { [pk]: uuid(), statecode: 0, createdon: new Date().toISOString(), ...applyBinds(set, rec) };
      (db[set] ??= []).push(row); return ok({ ...row });
    },
    async updateRecordAsync(set: string, id: string, rec: any) {
      console.info("[mock] update", set, JSON.stringify(rec)); // visible to the smoke scripts
      const r = (db[set] ?? []).find((x) => x[pkOf(set)] === id); if (r) Object.assign(r, applyBinds(set, rec)); return ok({ ...r });
    },
    async deleteRecordAsync(set: string, id: string) { db[set] = (db[set] ?? []).filter((x) => x[pkOf(set)] !== id); return ok(undefined); },
  };
}
