// Read-only monitor for one program: Marketing & Recruitment leads and registration payments (live, components/MarketingCourse)
// and the Studio event request (demo until the Studio link is built). Shared by the Academy workspace and Conference stage 12.
import { MessageBar, MessageBarBody, Text } from "@fluentui/react-components";
import { DataTable } from "./DataTable";
import { Loading, Section, Stat, StatusBadge, fmtDate, fmtDateTime, useStyles } from "./ui";
import { useMarketingStudio, type RequestStatus, type StudioSnapshot } from "../lib/integrations/marketingStudio";
import { MarketingCourseMonitor } from "./MarketingCourse";
import type { Rec } from "../lib/model";

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const STEPS: RequestStatus[] = ["Requested", "Accepted", "In production", "Delivered"];

export function MarketingStudioMonitor({ program }: { program: Rec }) {
  const { studio, isLoading, live } = useMarketingStudio(program);
  return (
    <>
      <MarketingCourseMonitor program={program} />
      {isLoading || !studio ? <Loading label="Loading Studio…" /> : (
        <>
          {!live && (
            <MessageBar intent="info">
              <MessageBarBody>
                <b>Studio: demo data.</b> The Studio event request below is sample data until the Studio app link is built.
              </MessageBarBody>
            </MessageBar>
          )}
          <StudioSection s={studio} />
        </>
      )}
    </>
  );
}

function StudioSection({ s }: { s: StudioSnapshot }) {
  const st = useStyles();
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const delivered = s.assets.filter((a) => a.status === "Delivered").length;
  const done = s.tasks.filter((t) => t.done).length;
  const late = s.assets.filter((a) => a.status !== "Delivered" && a.dueDate < today);
  const dueSoon = s.assets.filter((a) => a.status !== "Delivered" && a.dueDate >= today && a.dueDate <= tomorrow);
  const stepAt = STEPS.indexOf(s.requestStatus);
  return (
    <Section title={<>Studio · event request <StatusBadge value={s.requestStatus} /></>}
      actions={<Text size={200} className={st.muted}>{s.eventId} · requested {fmtDate(s.requestedOn)} · synced {fmtDateTime(s.syncedOn)}</Text>}>
      <ol className="mk-steps" aria-label="Studio request progress">
        {STEPS.map((x, i) => <li key={x} className={i < stepAt ? "is-done" : i === stepAt ? "is-current" : ""}>{x}</li>)}
      </ol>
      <div className={st.grid}>
        <Stat label="Assets delivered" value={`${delivered} / ${s.assets.length}`} tone={delivered === s.assets.length ? "success" : undefined} />
        <Stat label="Studio tasks done" value={`${done} / ${s.tasks.length}`} hint={`${pct(done, s.tasks.length)}%`} />
        <Stat label="Late assets" value={late.length} tone={late.length ? "danger" : "success"} />
        <Stat label="All assets due" value={fmtDate(s.dueDate)} />
      </div>
      {[...late, ...dueSoon].map((a) => (
        <MessageBar key={a.name} intent={late.includes(a) ? "error" : "warning"}>
          <MessageBarBody>
            <b>{a.name}</b> {late.includes(a) ? `was due ${fmtDate(a.dueDate)}` : `is due ${a.dueDate === today ? "today" : "tomorrow"}`} and is not delivered ({a.status.toLowerCase()}).
            {a.delayOwner && <> Delay is on <b>{a.delayOwner}</b>.</>}
          </MessageBarBody>
        </MessageBar>
      ))}
      <div className={st.grid2}>
        <div>
          <Text weight="semibold">Requested assets</Text>
          <DataTable rows={s.assets} rowKey={(r) => r.name}
            columns={[
              { key: "n", label: "Asset", render: (r) => r.name },
              { key: "t", label: "Type", render: (r) => r.type },
              { key: "q", label: "Qty", render: (r) => r.quantity },
              { key: "d", label: "Due", render: (r) => fmtDate(r.dueDate), sortValue: (r) => r.dueDate },
              { key: "s", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
            ]} />
        </div>
        <div>
          <Text weight="semibold">Studio tasks</Text>
          <ul className="mk-tasks">
            {s.tasks.map((t) => (
              <li key={t.name} className={t.done ? "is-done" : ""}>
                <span className="mk-check" aria-hidden>{t.done ? "✓" : ""}</span>
                <span><span className="mk-task-name">{t.name}</span><span className="mk-task-sub">{t.assignee}{t.doneOn ? ` · done ${fmtDate(t.doneOn)}` : " · open"}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}
