// Shared pieces for the Conference screens.
import { Button, Dropdown, Option, Text, tokens } from "@fluentui/react-components";
import { Add20Regular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { DataTable, type Column } from "../../components/DataTable";
import { EntityDialog, type EntityFormProps } from "../../components/EntityForm";
import { emptyText, useFilters, type Facet } from "../../components/FilterPane";
import { Section } from "../../components/ui";
import { list } from "../../lib/dv";
import { programLabel, readEnvVar, usePrograms, useRefData, useRefreshAll } from "../../lib/hooks";
import { choiceLabel, type Rec, type TableName } from "../../lib/model";
import { loadConf, type ConfSettings } from "../../lib/conference/engine";

/** Conference settings for open business decisions (TODO(BIZ)); defaults when a variable cannot be read. */
export function useConfSettings(): ConfSettings {
  const { data } = useQuery({
    queryKey: ["conf-settings"], staleTime: Infinity, retry: 0,
    queryFn: async (): Promise<ConfSettings> => {
      const raw = await readEnvVar("amp_FinanceValidators").catch(() => null);
      return { financeValidators: String(raw ?? "").split(/[;,\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean) };
    },
  });
  return data ?? { financeValidators: [] };
}

export const useConfRef = () => useRefData("Conference");

export function useConf(id: string | undefined) {
  const { ref } = useConfRef();
  return useQuery({ queryKey: ["conf", id], queryFn: () => loadConf(id!, ref!), enabled: !!id && !!ref, staleTime: 10_000 });
}

export const useConferences = () => usePrograms("Conference", { filter: "statecode eq 0", orderBy: ["createdon desc"] });

/** Selected conference for module pages (Registration, Scanner, Budget): kept in ?c= */
export function useSelectedConf() {
  const [params, setParams] = useSearchParams();
  const { data: confs = [], isLoading } = useConferences();
  const open = confs.filter((c) => !["Cancelled", "Completed"].includes(choiceLabel("programstatus", c.amp_programstatus)));
  const id = params.get("c") ?? open[0]?.amp_programid ?? confs[0]?.amp_programid;
  const set = (c: string) => { const p = new URLSearchParams(params); p.set("c", c); setParams(p, { replace: true }); };
  return { id, set, confs, isLoading };
}

export function ConfPicker({ id, set, confs }: { id?: string; set: (id: string) => void; confs: Rec[] }) {
  const cur = confs.find((c) => c.amp_programid === id);
  return (
    <Dropdown style={{ minWidth: 320 }} placeholder="Choose a conference" value={cur ? programLabel(cur) : ""} selectedOptions={id ? [id] : []}
      onOptionSelect={(_, d) => d.optionValue && set(d.optionValue)}>
      {confs.map((c) => <Option key={c.amp_programid} value={c.amp_programid} text={programLabel(c)}>{programLabel(c)}</Option>)}
    </Dropdown>
  );
}

export function KV({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>{label}</Text>
      <Text>{value === "" || value == null ? "—" : value}</Text>
    </div>
  );
}

/** Feature flag / setting from a Dataverse environment variable (CLAUDE.md §11). Falls back to the default if it cannot be read. */
export function useFeature(schema: string, def = true): boolean {
  const { data } = useQuery({
    queryKey: ["feature", schema],
    staleTime: Infinity, retry: 0,
    queryFn: async () => {
      try {
        const defs = await list("environmentvariabledefinition", { filter: `schemaname eq '${schema}'`, select: ["environmentvariabledefinitionid", "defaultvalue"] });
        if (!defs[0]) return def;
        const vals = await list("environmentvariablevalue", { filter: `_environmentvariabledefinitionid_value eq ${defs[0].environmentvariabledefinitionid}`, select: ["value"] });
        const raw = vals[0]?.value ?? defs[0].defaultvalue;
        return raw == null ? def : ["yes", "true", "1"].includes(String(raw).toLowerCase());
      } catch { return def; }
    },
  });
  return data ?? def;
}

/** A table of child records with add / edit dialogs. */
export function Crud({ title, table, rows, columns, canEdit, addLabel, actions, empty, form, rowKey, onRow, onSaved, filters, search, filterKey }: {
  title?: ReactNode; table: TableName; rows: Rec[]; columns: Column<Rec>[]; canEdit: boolean; addLabel?: string; actions?: ReactNode; empty?: string;
  form: Omit<EntityFormProps, "table" | "record">; rowKey?: (r: Rec) => string; onRow?: (r: Rec) => void; onSaved?: (r: Rec) => void;
  /** Optional filter pane over the rows (shown once there are more than a few rows). */
  filters?: Facet<Rec>[]; search?: (r: Rec) => string;
  /** Keeps the filter state of two lists on the same table apart. */
  filterKey?: string;
}) {
  const refresh = useRefreshAll();
  const f = useFilters<Rec>(`crud:${filterKey ?? table}`, rows, filters ?? [], search);
  const showPane = !!(filters || search) && (rows.length > 3 || f.active);
  const [editing, setEditing] = useState<Rec | null>(null);
  const [adding, setAdding] = useState(false);
  const key = rowKey ?? ((r: Rec) => r[`amp_${table}id`]);
  return (
    <Section title={title} actions={<>{actions}{canEdit && <Button appearance="primary" icon={<Add20Regular />} onClick={() => setAdding(true)}>{addLabel ?? "Add"}</Button>}</>}>
      {showPane && f.pane}
      <DataTable rows={showPane ? f.rows : rows} columns={columns} rowKey={key} empty={showPane ? emptyText(f.active, empty ?? "No records yet.") : empty} onRowClick={onRow ?? ((r) => setEditing(r))} />
      <EntityDialog open={adding} title={addLabel ?? "Add"} table={table} {...form} onClose={() => setAdding(false)} onSaved={(r) => { refresh(); onSaved?.(r); }} />
      <EntityDialog open={!!editing} title={editing?.amp_name ?? "Edit"} table={table} record={editing ?? undefined} {...form}
        readOnly={!canEdit || form.readOnly} onClose={() => setEditing(null)} onSaved={(r) => { refresh(); onSaved?.(r); }} />
    </Section>
  );
}

export const ConfStatusTone: Record<string, string> = { Confirmed: "Completed", Declined: "Rejected", "In discussion": "In Progress", Invited: "Planned", "Not contacted": "Not Started" };
