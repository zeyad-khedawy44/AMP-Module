// Current user and profile. What a user may see and change is governed by Dataverse security roles
// (assigned by DevOps), so the app shows every module to everyone and does not check roles itself.
import { getContext } from "@microsoft/power-apps/app";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, type ReactNode } from "react";
import { list, q } from "./dv";
import { choiceLabel, v, type Entity, type Rec } from "./model";
import { provisionEmployee } from "./setup";

export interface Session {
  userId: string;
  fullName: string;
  upn: string;
  profile?: Rec;
  defaultView?: string;
  /** Both entities are open to every user. */
  entities: Entity[];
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
  const stages = await list("stagedefinition", { filter: "statecode eq 0", select: ["amp_stagedefinitionid"], top: 1 });
  if (stages.length === 0) return { status: "setup", ...u };

  const profiles = await list("employeeprofile", { filter: `_amp_userid_value eq ${u.userId}` });
  // No registration step: the Microsoft sign-in is the identity, and the profile is created on first sign-in.
  if (!profiles[0]) {
    if (provisioned) throw new Error("Your employee profile was created but could not be read back. Check that your Dataverse security role can read the Academy tables.");
    await provisionEmployee(u);
    return loadSession(true);
  }
  const profile = profiles[0];
  const session: Session = {
    ...u,
    fullName: u.fullName || (v(profile, "name") as string),
    profile,
    defaultView: choiceLabel("module", profile.amp_defaultview) || undefined,
    entities: ["Academy", "Conference"],
  };
  return { status: "ready", session };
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
