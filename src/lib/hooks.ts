import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTable, type ListOptions } from "./dv";
import { withEntity } from "./entity";
import { entityOf, v, type Entity } from "./model";
import { loadBundle, type Ref } from "./workflow";

/** Stage definitions + Positions of one entity. Academy (default) feeds the Academy workflow engine unchanged. */
export function useRefData(entity: Entity = "Academy"): { ref: Ref | undefined; loading: boolean } {
  const st = useTable("stagedefinition", { filter: "statecode eq 0" });
  const pos = useTable("position", { filter: "statecode eq 0" });
  const ref = useMemo(
    () => (st.data && pos.data ? {
      stages: st.data.filter((d) => entityOf(d) === entity).sort((a, b) => v(a, "sequence") - v(b, "sequence")),
      positions: pos.data,
    } : undefined),
    [st.data, pos.data, entity],
  );
  return { ref, loading: st.isLoading || pos.isLoading };
}

/** Programs of one entity (Academy includes rows created before the entity column existed). */
export function usePrograms(entity: Entity, o: ListOptions = {}) {
  return useTable("program", { ...o, filter: withEntity(entity, o.filter) });
}

export function useBundle(programId: string | undefined, ref: Ref | undefined) {
  return useQuery({
    queryKey: ["bundle", programId],
    queryFn: () => loadBundle(programId!, ref!),
    enabled: !!programId && !!ref,
    staleTime: 10_000,
  });
}

/** Refresh everything a workflow action may have touched. */
export function useRefreshAll() {
  const qc = useQueryClient();
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: ["bundle"] }),
    qc.invalidateQueries({ queryKey: ["conf"] }),
    qc.invalidateQueries({ queryKey: ["dv"] }),
  ]);
}

export const programLabel = (p: any) => (p ? `${p.amp_programcode ? p.amp_programcode + " · " : ""}${p.amp_name ?? ""}` : "");
