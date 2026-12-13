// First-run setup screen (shown once, while the Academy configuration tables are empty).
import { Button, Card, MessageBar, MessageBarBody, Text, tokens } from "@fluentui/react-components";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { seedConfiguration } from "../lib/setup";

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
