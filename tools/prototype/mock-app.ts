// Stakeholder prototype only: stands in for @microsoft/power-apps/app (never part of the pushed app).
import { DEMO_USER_ID } from "./mock-data";

export async function getContext() {
  return { user: { systemUserId: DEMO_USER_ID, fullName: "Mona Adel", userPrincipalName: "conference.manager@demo.local", objectId: "" } };
}
