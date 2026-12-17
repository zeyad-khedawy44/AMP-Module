import { Avatar, Text } from "@fluentui/react-components";
import { useQueryClient } from "@tanstack/react-query";
import { EntityForm } from "../components/EntityForm";
import { Empty, Loading, PageHeader, Section, useStyles } from "../components/ui";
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
  const rec = profile.data?.[0];

  return (
    <div className={s.page}>
      <PageHeader title="Profile" subtitle="Your employee information and preferences. Access is managed by DevOps through Dataverse security roles." />
      <Section>
        <div className={s.row} style={{ gap: 16 }}>
          <Avatar name={session.fullName} size={64} color="brand" />
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Text size={600} weight="semibold">{session.fullName}</Text>
            <Text className={s.muted}>{session.upn || (session.fullName ? `${session.fullName.toLowerCase().replace(/\s+/g, ".")}${EMAIL_DOMAIN}` : "")}</Text>
          </div>
        </div>
      </Section>
      <div className={s.grid2}>
        <Section title="Employee information">
          {profile.isLoading ? <Loading /> : rec ? (
            <EntityForm table="employeeprofile" record={rec}
              only={["name", "employeenumber", "department", "jobtitle", "phone", "defaultview"]}
              labels={{ name: "Full Name", defaultview: "Default View" }}
              onSaved={async () => { await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ["session"] })]); }} />
          ) : <Empty text="No profile found." />}
        </Section>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Section title="Working calendar">
            <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 6 }}>
              <Text size={200} weight="semibold">Working week</Text><Text size={200}>Sunday – Thursday</Text>
              <Text size={200} weight="semibold">Weekend</Text><Text size={200}>Friday – Saturday</Text>
              <Text size={200} weight="semibold">Dataverse user</Text><Text size={200}>{rec ? lname(rec, "userid") || lid(rec, "userid") : session.userId}</Text>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
