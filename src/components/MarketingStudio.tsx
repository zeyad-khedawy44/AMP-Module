// Read-only monitor of the Marketing CRM (leads) and the Studio (event request, assets, tasks) for one program.
// Shared by the Academy workspace and Conference stage 12. Data comes from lib/integrations/marketingStudio.
import { MessageBar, MessageBarBody, Text } from "@fluentui/react-components";
import { DataTable } from "./DataTable";
import { Loading, Section, Stat, StatusBadge, fmtDate, fmtDateTime, useStyles } from "./ui";
import { useMarketingStudio, type MarketingSnapshot, type RequestStatus, type StudioSnapshot } from "../lib/integrations/marketingStudio";
import type { Rec } from "../lib/model";

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const STEPS: RequestStatus[] = ["Requested", "Accepted", "In production", "Delivered"];

export function MarketingStudioMonitor({ program }: { program: Rec }) {
  const { marketing, studio, isLoading, live } = useMarketingStudio(program);
  if (isLoading || !marketing || !studio) return <Loading label="Loading Marketing and Studio…" />;
  return (
    <>
      {!live && (
        <MessageBar intent="info">
          <MessageBarBody>
            <b>Demo data.</b> Creating a program will create its lead-tracking program in the Marketing CRM and its event in the Studio app; once that link is built, this page shows their live figures.
          </MessageBarBody>
        </MessageBar>
      )}
      <MarketingSection m={marketing} />
      <StudioSection s={studio} />
    </>
  );
}

function MarketingSection({ m }: { m: MarketingSnapshot }) {
  const st = useStyles();
  const start = Date.parse(m.startDate), end = Date.parse(m.endDate);
  const dur = Math.max(1, Math.round((end - start) / 86_400_000));
  const elapsed = Math.max(0, Math.min(dur, Math.round((Date.now() - start) / 86_400_000)));
  const targetToDate = Math.round((m.leadTarget * elapsed) / dur);
  const behind = m.leads < targetToDate;
  const maxDay = Math.max(1, ...m.days.map((d) => d.leads));
  const maxSrc = Math.max(1, ...m.sources.map((x) => x.leads));
  return (
    <Section title={<>Marketing CRM · leads <StatusBadge value={m.status} /></>}
      actions={<Text size={200} className={st.muted}>{m.campaignName} · {m.crmProgramId} · synced {fmtDateTime(m.syncedOn)}</Text>}>
      <div className={st.grid}>
        <Stat label="Leads generated" value={m.leads} hint={`Target ${m.leadTarget} · to date ${targetToDate}`} tone={behind ? "warning" : "success"} />
        <Stat label="New today" value={m.leadsToday} />
        <Stat label="Qualified" value={m.qualified} hint={`${pct(m.qualified, m.leads)}% of leads`} />
        <Stat label="Registered" value={m.registrations} hint={`Target ${m.registrationTarget}`} tone={m.registrations >= m.registrationTarget ? "success" : undefined} />
        <Stat label="Lead → registration" value={`${pct(m.registrations, m.leads)}%`} />
      </div>
      <div className="mk-pace">
        <div className="mk-pace-head">
          <span>Campaign {fmtDate(m.startDate)} – {fmtDate(m.endDate)} · day {elapsed} of {dur}</span>
          <b className={behind ? "is-behind" : "is-ahead"}>{behind ? `${targetToDate - m.leads} leads behind plan` : "On or ahead of plan"}</b>
        </div>
        <div className="mk-bar" role="img" aria-label={`${m.leads} of ${m.leadTarget} leads; plan to date ${targetToDate}`}>
          <span className="mk-bar-fill" style={{ width: `${Math.min(100, pct(m.leads, m.leadTarget))}%` }} />
          <span className="mk-bar-mark" style={{ left: `${Math.min(100, pct(targetToDate, m.leadTarget))}%` }} title="Plan to date" />
        </div>
      </div>
      <div className={st.grid2}>
        <div>
          <Text weight="semibold">Leads per day · last 14 days</Text>
          <div className="mk-cols" role="img" aria-label="Leads per day for the last 14 days">
            {m.days.map((d) => (
              <div key={d.date} className="mk-col" title={`${fmtDate(d.date)}: ${d.leads} leads, ${d.registrations} registered`}>
                <span className="mk-col-n">{d.leads || ""}</span>
                <span className="mk-col-bar" style={{ height: `${(d.leads / maxDay) * 100}%` }} />
                <span className="mk-col-d">{new Date(d.date + "T00:00:00").getDate()}</span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <Text weight="semibold">Leads by source</Text>
          <div className="mk-rows">
            {m.sources.map((x) => (
              <div key={x.source} className="mk-row">
                <span>{x.source}</span>
                <span className="mk-row-track"><span style={{ width: `${(x.leads / maxSrc) * 100}%` }} /></span>
                <b>{x.leads}</b>
              </div>
            ))}
          </div>
        </div>
      </div>
      <Text weight="semibold">Latest leads</Text>
      <DataTable rows={m.recent} rowKey={(r) => r.name + r.createdOn} empty="No leads yet."
        columns={[
          { key: "n", label: "Lead", render: (r) => r.name },
          { key: "s", label: "Source", render: (r) => r.source },
          { key: "st", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
          { key: "o", label: "Owner", render: (r) => r.owner },
          { key: "d", label: "Received", render: (r) => fmtDateTime(r.createdOn), sortValue: (r) => r.createdOn },
        ]} />
    </Section>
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
