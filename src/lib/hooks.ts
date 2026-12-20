import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { list, useTable, type ListOptions } from "./dv";
import { withEntity } from "./entity";
import { choiceLabel, entityOf, v, type Entity, type Rec } from "./model";
import { useSession, type Session } from "./session";
import { DEFAULT_SETTINGS, loadBundle, type AcademySettings, type Ref } from "./workflow";

/** Raw value of a Dataverse environment variable (current value, else default). */
export async function readEnvVar(schema: string): Promise<string | null> {
  const defs = await list("environmentvariabledefinition", { filter: `schemaname eq '${schema}'`, select: ["environmentvariabledefinitionid", "defaultvalue"] });
  if (!defs[0]) return null;
  const vals = await list("environmentvariablevalue", { filter: `_environmentvariabledefinitionid_value eq ${defs[0].environmentvariabledefinitionid}`, select: ["value"] });
  return vals[0]?.value ?? defs[0].defaultvalue ?? null;
}

/** Academy settings for open business decisions (TODO(BIZ)); defaults when a variable cannot be read. */
export function useAcademySettings(): AcademySettings {
  const { data } = useQuery({
    queryKey: ["academy-settings"], staleTime: Infinity, retry: 0,
    queryFn: async (): Promise<AcademySettings> => {
      const safe = (p: Promise<string | null>) => p.catch(() => null);
      const [min, editors] = await Promise.all([safe(readEnvVar("amp_CurriculumSummaryMinLength")), safe(readEnvVar("amp_MasterProgramEditors"))]);
      return {
        curriculumMinLength: Math.max(0, Number(min ?? 0) || 0),
        masterEditors: String(editors ?? "").split(/[;,\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean),
      };
    },
  });
  return data ?? DEFAULT_SETTINGS;
}

/** Stage definitions of one entity. Academy (default) feeds the Academy workflow engine. */
export function useRefData(entity: Entity = "Academy"): { ref: Ref | undefined; loading: boolean } {
  const st = useTable("stagedefinition", { filter: "statecode eq 0" });
  const settings = useAcademySettings();
  const ref = useMemo(
    () => (st.data ? { stages: st.data.filter((d) => entityOf(d) === entity).sort((a, b) => v(a, "sequence") - v(b, "sequence")), settings } : undefined),
    [st.data, entity, settings],
  );
  return { ref, loading: st.isLoading };
}

// ---- Country visibility (R1) ------------------------------------------------
/** Countries the user may see (Employee Profile → Country Access). Empty = every country (not restricted yet).
 *  This filters what the app shows; enforcement for other tools needs Dataverse business units / teams (DevOps). */
export const allowedCountries = (s: Session): number[] =>
  String(s.profile?.amp_countryaccess ?? "").split(",").filter(Boolean).map(Number);
export const countryLabels = (s: Session) => allowedCountries(s).map((c) => choiceLabel("country", c));
export function countryFilter(s: Session): string | undefined {
  const cs = allowedCountries(s);
  return cs.length ? `(${cs.map((c) => `amp_country eq ${c}`).join(" or ")})` : undefined;
}
/** True when the user may open this program. */
export const canSeeProgram = (s: Session, p?: Rec) => { const cs = allowedCountries(s); return !cs.length || (p?.amp_country != null && cs.includes(Number(p.amp_country))); };


/** Programs of one entity (Academy includes rows created before the entity column existed), limited to the user's countries (R1). */
export function usePrograms(entity: Entity, o: ListOptions = {}) {
  const s = useSession();
  const cf = countryFilter(s);
  const filter = [o.filter, cf].filter(Boolean).join(" and ") || undefined;
  return useTable("program", { ...o, filter: withEntity(entity, filter) });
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
