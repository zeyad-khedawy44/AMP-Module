import { Button, Tab, TabList, Text, tokens } from "@fluentui/react-components";
import { ChevronLeft24Regular, ChevronRight24Regular } from "@fluentui/react-icons";
import { useMemo, useState } from "react";
import { DataTable } from "../components/DataTable";
import { Empty, Loading, PageHeader, Section, Stat, StatusBadge, fmtDate, useStyles } from "../components/ui";
import { useTable } from "../lib/dv";
import { choiceLabel, lname, type Rec } from "../lib/model";
import { usePrograms } from "../lib/hooks";
import { useEntity } from "../lib/entity";

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const localDay = (iso?: string) => (iso ? dayKey(new Date(iso)) : "");
const time = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : "");
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function SessionLine({ r }: { r: Rec }) {
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${tokens.colorNeutralStroke3}` }}>
      <Text weight="semibold" style={{ minWidth: 110 }}>{time(r.amp_start)}{r.amp_end ? `–${time(r.amp_end)}` : ""}</Text>
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        <Text weight="semibold">{r.amp_name}</Text>
        <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
          {lname(r, "programid")}{choiceLabel("deliverymode", r.amp_deliverymode) ? ` · ${choiceLabel("deliverymode", r.amp_deliverymode)}` : lname(r, "venueid") ? ` · ${lname(r, "venueid")}` : ""}{lname(r, "personid") ? ` · ${lname(r, "personid")}` : ""}
        </Text>
      </div>
      <StatusBadge value={choiceLabel("sessionstatus", r.amp_sessionstatus) || "Scheduled"} />
    </div>
  );
}

export function SchedulePage() {
  const s = useStyles();
  const { entity } = useEntity();
  const programs = usePrograms(entity);
  const sessionsAll = useTable("deliverysession", { filter: "statecode eq 0", orderBy: ["amp_start asc"] });
  const progIds = new Set((programs.data ?? []).map((p) => p.amp_programid));
  const sessions = { ...sessionsAll, data: (sessionsAll.data ?? []).filter((r) => progIds.has(r._amp_programid_value)) };
  const [view, setView] = useState<"calendar" | "agenda">("calendar");
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const all = sessions.data ?? [];
  const todayKey = dayKey(new Date());
  const todays = all.filter((r) => localDay(r.amp_start) === todayKey);
  const upcoming = all.filter((r) => r.amp_start && localDay(r.amp_start) > todayKey && choiceLabel("sessionstatus", r.amp_sessionstatus) !== "Cancelled");

  const byDay = useMemo(() => {
    const m = new Map<string, Rec[]>();
    for (const r of all) { const k = localDay(r.amp_start); if (!k) continue; m.set(k, [...(m.get(k) ?? []), r]); }
    return m;
  }, [all]);

  const cells = useMemo(() => {
    const start = new Date(month);
    start.setDate(1 - start.getDay());
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }, [month]);

  const agendaRows = all.filter((r) => { const d = r.amp_start ? new Date(r.amp_start) : null; return d && d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth(); });

  return (
    <div className={s.page}>
      <PageHeader title="Schedule" subtitle="Delivery sessions across programs" />
      {sessions.isLoading ? <Loading /> : <>
        <div className={s.grid}>
          <Stat label="Sessions today" value={todays.length} />
          <Stat label="Upcoming" value={upcoming.length} />
          <Stat label="Completed" value={all.filter((r) => choiceLabel("sessionstatus", r.amp_sessionstatus) === "Completed").length} tone="success" />
          <Stat label="Cancelled" value={all.filter((r) => choiceLabel("sessionstatus", r.amp_sessionstatus) === "Cancelled").length} />
        </div>
        <div className={s.grid2}>
          <Section title={`Today's schedule — ${fmtDate(todayKey)}`}>
            {todays.length === 0 ? <Empty text="No sessions today." /> : todays.map((r) => <SessionLine key={r.amp_deliverysessionid} r={r} />)}
          </Section>
          <Section title="Upcoming sessions">
            {upcoming.length === 0 ? <Empty text="No upcoming sessions." /> : upcoming.slice(0, 8).map((r) => (
              <div key={r.amp_deliverysessionid}><Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>{fmtDate(r.amp_start)}</Text><SessionLine r={r} /></div>
            ))}
          </Section>
        </div>
        <Section
          title={month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          actions={<>
            <TabList size="small" selectedValue={view} onTabSelect={(_, d) => setView(d.value as any)}>
              <Tab value="calendar">Calendar</Tab>
              <Tab value="agenda">Agenda</Tab>
            </TabList>
            <Button icon={<ChevronLeft24Regular />} aria-label="Previous month" onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))} />
            <Button onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Current</Button>
            <Button icon={<ChevronRight24Regular />} aria-label="Next month" onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))} />
          </>}>
          {view === "calendar" ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 4 }}>
              {WEEKDAYS.map((w) => <Text key={w} size={200} weight="semibold" align="center">{w}</Text>)}
              {cells.map((d) => {
                const k = dayKey(d);
                const items = byDay.get(k) ?? [];
                const inMonth = d.getMonth() === month.getMonth();
                const weekend = d.getDay() === 5 || d.getDay() === 6;
                return (
                  <div key={k} style={{
                    minHeight: 86, padding: 4, borderRadius: 6, border: `1px solid ${k === todayKey ? tokens.colorBrandStroke1 : tokens.colorNeutralStroke3}`,
                    background: weekend ? tokens.colorNeutralBackground3 : tokens.colorNeutralBackground1, opacity: inMonth ? 1 : 0.5, overflow: "hidden",
                  }}>
                    <Text size={200} weight={k === todayKey ? "bold" : "regular"}>{d.getDate()}</Text>
                    {items.slice(0, 3).map((r) => (
                      <div key={r.amp_deliverysessionid} title={`${r.amp_name} — ${lname(r, "programid")}`} style={{
                        fontSize: 11, marginTop: 2, padding: "1px 4px", borderRadius: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                        background: choiceLabel("sessionstatus", r.amp_sessionstatus) === "Cancelled" ? tokens.colorNeutralBackground4 : tokens.colorBrandBackground2,
                      }}>{time(r.amp_start)} {r.amp_name}</div>
                    ))}
                    {items.length > 3 && <Text size={100}>+{items.length - 3} more</Text>}
                  </div>
                );
              })}
            </div>
          ) : (
            <DataTable rows={agendaRows} rowKey={(r) => r.amp_deliverysessionid} empty="No sessions this month." columns={[
              { key: "d", label: "Date", render: (r) => fmtDate(r.amp_start), sortValue: (r) => r.amp_start ?? "" },
              { key: "t", label: "Time", render: (r) => `${time(r.amp_start)}${r.amp_end ? `–${time(r.amp_end)}` : ""}` },
              { key: "n", label: "Session", render: (r) => r.amp_name },
              { key: "p", label: "Program", render: (r) => lname(r, "programid") },
              { key: "v", label: "Mode / venue", render: (r) => choiceLabel("deliverymode", r.amp_deliverymode) || lname(r, "venueid") || "—" },
              { key: "i", label: "Instructor", render: (r) => lname(r, "personid") || "—" },
              { key: "a", label: "Attendance", render: (r) => r.amp_attendance ?? "—" },
              { key: "s", label: "Status", render: (r) => <StatusBadge value={choiceLabel("sessionstatus", r.amp_sessionstatus) || "Scheduled"} /> },
            ]} />
          )}
        </Section>
      </>}
    </div>
  );
}
