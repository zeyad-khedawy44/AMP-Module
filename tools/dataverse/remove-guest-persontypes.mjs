// Removes "Guest" and "Organising team" from the global choice amp_persontype (decision 2026-12-16: guests and the
// organising team are entered per conference in amp_guest, not in People). Refuses if any person uses them.
// No publish step.  node remove-guest-persontypes.mjs [--apply]
import { api } from "./dv.mjs";
const APPLY = process.argv.includes("--apply");
const log = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
const VALUES = [749320009, 749320010];
const people = await api("GET", "amp_persons?$select=amp_persontypes");
if (people.value.some((p) => String(p.amp_persontypes ?? "").split(",").map(Number).some((v) => VALUES.includes(v)))) throw new Error("Stopping: a person uses one of these types.");
const os = await api("GET", "GlobalOptionSetDefinitions(Name='amp_persontype')");
const found = os.Options.filter((o) => VALUES.includes(o.Value)).map((o) => `${o.Value} ${o.Label?.UserLocalizedLabel?.Label}`);
log(`found: ${found.join(", ") || "none"}`);
if (!APPLY) { log("Dry run: nothing deleted."); process.exit(0); }
for (const v of VALUES.filter((v) => os.Options.some((o) => o.Value === v))) {
  await api("POST", "DeleteOptionValue", { OptionSetName: "amp_persontype", Value: v });
  log(`deleted option ${v}`);
}
