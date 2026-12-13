// Selected entity (Academy / Conference) for the app shell — CLAUDE.md §3.1.
import { createContext, useContext, useState, type ReactNode } from "react";
import { entityFilter, inEntity, type Entity, type Rec } from "./model";
import { useSession } from "./session";

const KEY = "amp.entity";
interface EntityCtx { entity: Entity; entities: Entity[]; setEntity: (e: Entity) => void }
const Ctx = createContext<EntityCtx | null>(null);

export function EntityProvider({ children }: { children: ReactNode }) {
  const s = useSession();
  const saved = (typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null) as Entity | null;
  const [entity, set] = useState<Entity>(saved && s.entities.includes(saved) ? saved : s.entities[0]);
  const setEntity = (e: Entity) => { if (!s.entities.includes(e)) return; set(e); try { localStorage.setItem(KEY, e); } catch { /* storage blocked */ } };
  return <Ctx.Provider value={{ entity, entities: s.entities, setEntity }}>{children}</Ctx.Provider>;
}

export function useEntity(): EntityCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("No entity context");
  return c;
}

/** Combine an OData filter with the entity filter. */
export const withEntity = (e: Entity, filter?: string) => (filter ? `${filter} and ${entityFilter(e)}` : entityFilter(e));
/** Client-side entity filter for rows (tasks, assignments). */
export const ofEntity = <T extends Rec>(rows: T[] | undefined, e: Entity) => (rows ?? []).filter((r) => inEntity(r, e));

/** "Manager" for the selected entity: Academy Manager in Academy, Conference Manager in Conference. */
export function useIsManager() {
  const s = useSession();
  const { entity } = useEntity();
  return entity === "Conference" ? s.isConfManager : s.isManager;
}
