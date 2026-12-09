import { Avatar, Badge, Text, tokens } from "@fluentui/react-components";
import { Star16Filled } from "@fluentui/react-icons";
import { useQueryClient } from "@tanstack/react-query";
import { EntityForm } from "../components/EntityForm";
import { Empty, Loading, PageHeader, Section, StatusBadge, fmtDate, useStyles } from "../components/ui";
import { EMAIL_DOMAIN } from "../lib/config";
import { useTable } from "../lib/dv";
import { useRefreshAll } from "../lib/hooks";
import { lid, lname } from "../lib/model";
import { useSession } from "../lib/session";

export function ProfilePage() {
  const s = useStyles();
  const session = useSession();
  const qc = useQueryClient();
  const refresh = useRefreshAll();
  const profile = useTable("employeeprofile", { filter: `_amp_userid_value eq ${session.userId}` });
  const eps = useTable("employeeposition", { filter: `_amp_userid_value eq ${session.userId} and statecode eq 0` });
  const rec = profile.data?.[0];
  const sorted = [...(eps.data ?? [])].sort((a, b) => Number(!!b.amp_isprimary) - Number(!!a.amp_isprimary) || Number(!!b.amp_isactive) - Number(!!a.amp_isactive));

  return (
    <div className={s.page}>
      <PageHeader title="Profile" subtitle="Your employee information, Positions and preferences" />
      <Section>
        <div className={s.row} style={{ gap: 16 }}>
          <Avatar name={session.fullName} size={64} color="brand" />
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Text size={600} weight="semibold">{session.fullName}</Text>
            <Text className={s.muted}>{session.upn || (session.fullName ? `${session.fullName.toLowerCase().replace(/\s+/g, ".")}${EMAIL_DOMAIN}` : "")}</Text>
            <div className={s.row}>
              {session.primaryPositionName && <Badge appearance="filled" icon={<Star16Filled />}>{session.primaryPositionName}</Badge>}
              <Badge appearance="outline">Theme: {session.theme}</Badge>
            </div>
          </div>
        </div>
      </Section>
      <div className={s.grid2}>
        <Section title="Employee information">
          {profile.isLoading ? <Loading /> : rec ? (
            <EntityForm table="employeeprofile" record={rec}
              only={["name", "employeenumber", "department", "jobtitle", "phone", "defaultview", "theme"]}
              labels={{ name: "Full Name", defaultview: "Default View", theme: "Application Theme" }}
              onSaved={async () => { await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ["session"] })]); }} />
          ) : <Empty text="No profile found." />}
        </Section>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Section title="Positions">
            <Text size={200} className={s.muted}>Your permissions are the union of your active Positions. The Academy Manager manages Positions in Administration → Employee Registry.</Text>
            {eps.isLoading ? <Loading /> : sorted.length === 0 ? <Empty text="No Positions assigned." /> : sorted.map((e) => (
              <div key={e.amp_employeepositionid} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${tokens.colorNeutralStroke3}` }}>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <Text weight="semibold">{lname(e, "positionid")}</Text>
                  <Text size={200} className={s.muted}>{e.amp_isprimary ? "Primary Position" : "Additional Position"} · since {fmtDate(e.createdon)}</Text>
                </div>
                <StatusBadge value={e.amp_isactive ? "Active" : "Cancelled"} />
              </div>
            ))}
          </Section>
          <Section title="Working calendar">
            <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 6 }}>
              <Text size={200} weight="semibold">Working week</Text><Text size={200}>Sunday – Thursday</Text>
              <Text size={200} weight="semibold">Weekend</Text><Text size={200}>Friday – Saturday</Text>
              <Text size={200} weight="semibold">Dataverse user</Text><Text size={200}>{rec ? lname(rec, "userid") || lid(rec, "userid") : session.userId}</Text>
            </div>
          </Section>
          <Section title="Modules you can see">
            <div className={s.row}>
              {session.isManager ? <Badge appearance="tint">All modules (Academy Manager)</Badge> : [...session.modules].filter(Boolean).map((m) => <Badge key={m} appearance="tint">{m}</Badge>)}
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
