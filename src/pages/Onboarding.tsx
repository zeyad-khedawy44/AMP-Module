// First-run setup and employee registration screens.
import { Button, Card, Dropdown, Field, Input, MessageBar, MessageBarBody, Option, Text, tokens } from "@fluentui/react-components";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { DEPARTMENTS, EMAIL_DOMAIN, POS, THEMES } from "../lib/config";
import { useTable } from "../lib/dv";
import { C, choiceOptions } from "../lib/model";
import { registerEmployee, seedConfiguration } from "../lib/setup";

const wrap: React.CSSProperties = { minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: tokens.colorNeutralBackground2, padding: 16 };
const card: React.CSSProperties = { width: "min(640px, 100%)", padding: 28, display: "flex", flexDirection: "column", gap: 14 };

export function SetupScreen({ fullName }: { fullName: string }) {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<string>();
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  return (
    <div style={wrap}>
      <Card style={card}>
        <Text size={700} weight="semibold">Set up Andalusia Academy WMS</Text>
        <Text>
          Welcome{fullName ? `, ${fullName}` : ""}. The Academy tables are empty. Setup loads the default configuration from the
          specification: the 8 lifecycle stages, the 20 Positions with their modules and core actions, and the standard master data
          (program types, regions, payment methods, visit types). You can edit all of it later in Administration.
        </Text>
        {msg && <MessageBar><MessageBarBody>{msg}</MessageBarBody></MessageBar>}
        {err && <MessageBar intent="error"><MessageBarBody>{err}</MessageBarBody></MessageBar>}
        <div>
          <Button appearance="primary" disabled={busy} onClick={async () => {
            setBusy(true); setErr(undefined);
            try { await seedConfiguration(setMsg); await qc.invalidateQueries(); }
            catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
            finally { setBusy(false); }
          }}>{busy ? "Setting up…" : "Load default configuration"}</Button>
        </div>
      </Card>
    </div>
  );
}

export function RegisterScreen({ userId, fullName, upn, hasManager }: { userId: string; fullName: string; upn: string; hasManager: boolean }) {
  const qc = useQueryClient();
  const { data: positions = [] } = useTable("position", { filter: "statecode eq 0", orderBy: ["amp_name asc"] });
  const [f, setF] = useState({
    fullName, emailUser: (upn.split("@")[0] || "").toLowerCase(), employeeId: "", department: 0, primaryPositionId: "", jobTitle: "", phone: "", theme: C("theme", "Terracotta"),
  });
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, val: any) => setF((o) => ({ ...o, [k]: val }));
  // The Academy Manager Position can only be self-selected when nobody holds it yet (bootstrap); afterwards the Manager assigns it.
  const available = positions.filter((p) => hasManager ? p.amp_name !== POS.AM : true);
  const posName = positions.find((p) => p.amp_positionid === f.primaryPositionId)?.amp_name ?? "";

  return (
    <div style={wrap}>
      <Card style={card}>
        <Text size={700} weight="semibold">Register employee information</Text>
        <Text style={{ color: tokens.colorNeutralForeground3 }}>
          Your Position decides what you can see and do. {hasManager
            ? "The Academy Manager can add further Positions for you in Administration."
            : "No Academy Manager is registered yet, so you can register as the Academy Manager."}
        </Text>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
          <Field label="Full Name" required><Input value={f.fullName} onChange={(_, d) => set("fullName", d.value)} /></Field>
          <Field label="Academy Email" required hint="Username only">
            <Input value={f.emailUser} onChange={(_, d) => set("emailUser", d.value)} contentAfter={<Text size={200}>{EMAIL_DOMAIN}</Text>} />
          </Field>
          <Field label="Employee ID" required><Input value={f.employeeId} onChange={(_, d) => set("employeeId", d.value)} /></Field>
          <Field label="Department" required>
            <Dropdown placeholder="Select…" value={f.department ? DEPARTMENTS[f.department - C("department", DEPARTMENTS[0])] : ""}
              onOptionSelect={(_, d) => set("department", Number(d.optionValue))}>
              {choiceOptions("department").map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
            </Dropdown>
          </Field>
          <Field label="Primary Position" required>
            <Dropdown placeholder="Select…" value={posName} onOptionSelect={(_, d) => set("primaryPositionId", d.optionValue)}>
              {available.map((p) => <Option key={p.amp_positionid} value={p.amp_positionid}>{p.amp_name}</Option>)}
            </Dropdown>
          </Field>
          <Field label="Job Title"><Input value={f.jobTitle} onChange={(_, d) => set("jobTitle", d.value)} /></Field>
          <Field label="Phone"><Input type="tel" value={f.phone} onChange={(_, d) => set("phone", d.value)} /></Field>
          <Field label="Application Theme">
            <Dropdown value={Object.keys(THEMES)[f.theme - C("theme", "Terracotta")]} onOptionSelect={(_, d) => set("theme", Number(d.optionValue))}>
              {choiceOptions("theme").map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
            </Dropdown>
          </Field>
        </div>
        {err && <MessageBar intent="error"><MessageBarBody>{err}</MessageBarBody></MessageBar>}
        <div>
          <Button appearance="primary" disabled={busy} onClick={async () => {
            setBusy(true); setErr(undefined);
            try { await registerEmployee(userId, { ...f, emailUser: f.emailUser.trim() }); await qc.invalidateQueries(); }
            catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
            finally { setBusy(false); }
          }}>{busy ? "Registering…" : "Register"}</Button>
        </div>
      </Card>
    </div>
  );
}
