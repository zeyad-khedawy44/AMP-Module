// Current user, their Positions and derived permissions.
import { getContext } from "@microsoft/power-apps/app";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, type ReactNode } from "react";
import { CAN_CREATE_PROGRAM, OPERATIONS_GROUP, POS } from "./config";
import { list, q } from "./dv";
import { CPOS } from "./conference/config";
import { choiceLabel, entityOf, lid, v, type Entity, type Rec } from "./model";
import { provisionEmployee } from "./setup";

export interface Session {
  userId: string;
  fullName: string;
  upn: string;
  profile?: Rec;
  positions: Rec[]; // active amp_position records held by the user
  positionNames: string[];
  primaryPositionId?: string;
  primaryPositionName?: string;
  employeePositions: Rec[];
  isManager: boolean;
  canCreateProgram: boolean;
  isOperations: boolean;
  modules: Set<string>;
  theme: string;
  defaultView?: string;
  has: (...names: string[]) => boolean; // holds any of these Positions (manager always true)
  /** Entities the user's Positions belong to (CLAUDE.md §3.1). Shared Positions give both. */
  entities: Entity[];
  isConfManager: boolean;
  /** Conference: holds any of these Positions (Conference Manager always true). Academy Manager has no implicit conference rights. */
  confHas: (...names: string[]) => boolean;
}

export type SessionState =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "setup"; userId: string; fullName: string; upn: string } // no configuration yet
  | { status: "ready"; session: Session };

async function resolveUser() {
  const ctx = await getContext();
  let userId = ctx.user.systemUserId || "";
  if (!userId && ctx.user.objectId) {
    const users = await list("systemuser", { filter: `azureactivedirectoryobjectid eq ${ctx.user.objectId}`, select: ["systemuserid"] });
    userId = users[0]?.systemuserid ?? "";
  }
  if (!userId) throw new Error("Could not identify your Dataverse user. Make sure you have access to the DT New environment.");
  return { userId, fullName: ctx.user.fullName || "", upn: ctx.user.userPrincipalName || "" };
}

export async function loadSession(provisioned = false): Promise<SessionState> {
  const u = await resolveUser();
  const positions = await list("position", { filter: "statecode eq 0" });
  if (positions.length === 0) return { status: "setup", ...u };

  const [profiles, eps] = await Promise.all([
    list("employeeprofile", { filter: `_amp_userid_value eq ${u.userId}` }),
    list("employeeposition", { filter: `_amp_userid_value eq ${u.userId} and amp_isactive eq true and statecode eq 0` }),
  ]);
  // No registration step: the Microsoft sign-in is the identity, and the profile is created on first sign-in.
  if (!profiles[0]) {
    if (provisioned) throw new Error("Your employee profile was created but could not be read back. Check that your Dataverse security role can read the Academy tables.");
    await provisionEmployee(u, positions);
    return loadSession(true);
  }
  const profile = profiles[0];

  const held = eps.map((ep) => positions.find((p) => p.amp_positionid === lid(ep, "positionid"))).filter(Boolean) as Rec[];
  const names = held.map((p) => v(p, "name") as string);
  const primary = eps.find((ep) => ep.amp_isprimary);
  const primaryPos = held.find((p) => p.amp_positionid === lid(primary, "positionid")) ?? held[0];
  const isManager = names.includes(POS.AM) || held.some((p) => p.amp_ismanager);
  const modules = new Set<string>();
  for (const p of held) {
    const raw: string | number[] | null = p.amp_visiblemodules;
    const vals = Array.isArray(raw) ? raw : typeof raw === "string" && raw ? raw.split(",").map(Number) : [];
    for (const val of vals) modules.add(choiceLabel("module", val));
  }
  const session: Session = {
    ...u,
    fullName: u.fullName || (v(profile, "name") as string),
    profile,
    positions: held,
    positionNames: names,
    employeePositions: eps,
    primaryPositionId: primaryPos?.amp_positionid,
    primaryPositionName: primaryPos ? (v(primaryPos, "name") as string) : undefined,
    isManager,
    canCreateProgram: isManager || names.some((n) => CAN_CREATE_PROGRAM.includes(n)) || held.some((p) => p.amp_cancreateprogram),
    isOperations: isManager || names.some((n) => OPERATIONS_GROUP.includes(n)) || held.some((p) => p.amp_isoperations),
    modules,
    theme: choiceLabel("theme", profile.amp_theme) || "Terracotta",
    defaultView: choiceLabel("module", profile.amp_defaultview) || undefined,
    has: (...ns: string[]) => isManager || ns.some((n) => names.includes(n)),
    entities: entitiesOf(held),
    isConfManager: names.includes(CPOS.CM),
    confHas: (...ns: string[]) => names.includes(CPOS.CM) || ns.some((n) => names.includes(n)),
  };
  return { status: "ready", session };
}

function entitiesOf(held: Rec[]): Entity[] {
  const set = new Set<Entity>();
  for (const p of held) {
    const e = entityOf(p);
    if (e === "Shared") { set.add("Academy"); set.add("Conference"); } else set.add(e);
  }
  if (!set.size) set.add("Academy");
  return (["Academy", "Conference"] as Entity[]).filter((e) => set.has(e));
}

export function useSessionQuery() {
  return useQuery({ queryKey: ["session"], queryFn: () => loadSession(), staleTime: Infinity, retry: 1 });
}

const Ctx = createContext<Session | null>(null);
export const SessionProvider = ({ session, children }: { session: Session; children: ReactNode }) => (
  <Ctx.Provider value={session}>{children}</Ctx.Provider>
);
export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error("No session");
  return s;
}

export const userFilterByName = (text: string) => `contains(fullname,${q(text)}) and isdisabled eq false`;
