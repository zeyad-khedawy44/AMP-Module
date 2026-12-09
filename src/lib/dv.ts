// Generic Dataverse access through the Power Apps SDK client, plus React Query hooks.
import { getClient } from "@microsoft/power-apps/data";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { dataSourcesInfo } from "../../.power/schemas/appschemas/dataSourcesInfo";
import { entitySet, pk, type AnyTable, type Rec } from "./model";

const client = getClient(dataSourcesInfo);

function unwrap<T>(r: { success: boolean; data: T; error?: unknown }, what: string): T {
  if (!r.success) {
    const e: any = r.error;
    const msg = e?.message || e?.error?.message || (typeof e === "string" ? e : JSON.stringify(e));
    throw new Error(`${what}: ${msg}`);
  }
  return r.data;
}

export interface ListOptions { filter?: string; select?: string[]; orderBy?: string[]; top?: number }

export async function list(t: AnyTable, o: ListOptions = {}): Promise<Rec[]> {
  const out: Rec[] = [];
  let skipToken: string | undefined;
  do {
    const r = await client.retrieveMultipleRecordsAsync<Rec>(entitySet(t), { ...o, maxPageSize: 500, skipToken } as any);
    out.push(...unwrap(r, `Load ${t}`));
    skipToken = (r as any).skipToken || undefined;
    if (o.top && out.length >= o.top) break;
  } while (skipToken);
  return out;
}

export async function get(t: AnyTable, id: string): Promise<Rec> {
  return unwrap(await client.retrieveRecordAsync<Rec>(entitySet(t), id), `Load ${t}`);
}

export async function create(t: AnyTable, rec: Rec): Promise<Rec> {
  const r = unwrap(await client.createRecordAsync<Rec, Rec>(entitySet(t), rec), `Create ${t}`);
  return r ?? {};
}

export async function update(t: AnyTable, id: string, changes: Rec): Promise<Rec> {
  return unwrap(await client.updateRecordAsync<Rec, Rec>(entitySet(t), id, changes), `Update ${t}`) ?? {};
}

export async function remove(t: AnyTable, id: string): Promise<void> {
  unwrap(await client.deleteRecordAsync(entitySet(t), id), `Delete ${t}`);
}

export const newId = (t: AnyTable, r: Rec) => r?.[pk(t)] as string;

// ---- React Query --------------------------------------------------------
export const qk = (t: AnyTable, o?: ListOptions) => (o ? ["dv", t, o] : ["dv", t]);

/** Load a whole table (small reference & working tables) and keep it cached. */
export function useTable(t: AnyTable, o: ListOptions = {}, enabled = true) {
  return useQuery({ queryKey: qk(t, o), queryFn: () => list(t, o), enabled, staleTime: 30_000 });
}

export function invalidate(qc: QueryClient, ...ts: AnyTable[]) {
  return Promise.all(ts.map((t) => qc.invalidateQueries({ queryKey: ["dv", t] })));
}

export function useInvalidate() {
  const qc = useQueryClient();
  return (...ts: AnyTable[]) => invalidate(qc, ...ts);
}

// OData helpers
export const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
export const eqId = (lookupShort: string, id: string) => `_amp_${lookupShort}_value eq ${id}`;
