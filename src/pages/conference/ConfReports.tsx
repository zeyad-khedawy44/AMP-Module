// Conference reports (CLAUDE.md §4.12): by doctor, people per conference, partners, sponsorship, marketing pacing.
import { Button, Dropdown, Input, Option, Tab, TabList } from "@fluentui/react-components";
import { useMemo, useState } from "react";
import { DataTable } from "../../components/DataTable";
import { Loading, PageHeader, Section, Stat, downloadCsv, useStyles } from "../../components/ui";
import { useTable } from "../../lib/dv";
import { programLabel } from "../../lib/hooks";
import { choiceLabel, lid, lname, type Rec } from "../../lib/model";
import { money } from "../../lib/conference/engine";
import { useConferences } from "./common";

const year = String(new Date().getFullYear());
const lbl = (set: string, v: unknown) => choiceLabel(set, v as number);
const yearOf = (p?: Rec) => String(p?.amp_startdate ?? p?.createdon ?? "").slice(0, 4);

export function ConfReportsPage() {
  const st = useStyles();
  const { data: confs = [], isLoading } = useConferences();
  const faculty = useTable("programinstructor", { filter: "statecode eq 0" });
  const sponsorships = useTable("sponsorship", { filter: "statecode eq 0" });
  const partners = useTable("partner", { filter: "statecode eq 0" });
  const plans = useTable("marketingplan", { filter: "statecode eq 0" });
  const dailies = useTable("marketingdaily", { filter: "statecode eq 0" });
  const [tab, setTab] = useState("doctors");
  const [q, setQ] = useState("");
  const [partner, setPartner] = useState("");
  const ids = new Set(confs.map((c) => c.amp_programid));
  const progOf = (r: Rec) => confs.find((c) => c.amp_programid === lid(r, "programid"));
  const confFaculty = (faculty.data ?? []).filter((f) => ids.has(lid(f, "programid")) && ["Confirmed"].includes(lbl("confirmationstatus", f.amp_confirmationstatus)));
  const shown = confs.filter((c) => (!partner || lid(c, "partnerid") === partner) && (!q || `${c.amp_name} ${c.amp_series ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const shownIds = new Set(shown.map((c) => c.amp_programid));

  const byDoctor = useMemo(() => {
    const m = new Map<string, { name: string; thisYear: number; all: number; roles: Set<string>; confs: string[] }>();
    for (const f of confFaculty) {
      if (!shownIds.has(lid(f, "programid"))) continue;
      const id = lid(f, "instructorid") ?? f.amp_name;
      const e = m.get(id) ?? { name: lname(f, "instructorid") || f.amp_name, thisYear: 0, all: 0, roles: new Set<string>(), confs: [] as string[] };
      e.all++; if (yearOf(progOf(f)) === year) e.thisYear++;
      e.roles.add(lbl("facultyrole", f.amp_role)); e.confs.push(progOf(f)?.amp_name ?? "");
      m.set(id, e);
    }
    return [...m.entries()].map(([id, v]) => ({ id, ...v, roles: [...v.roles].join(", "), confs: v.confs.join("; ") }));
  }, [confFaculty, shownIds]);

  const partnerRows = (partners.data ?? []).map((p) => {
    const cs = confs.filter((c) => lid(c, "partnerid") === p.amp_partnerid);
    const ty = cs.filter((c) => yearOf(c) === year).length;
    const before = cs.filter((c) => yearOf(c) < year).length;
    return { p, ty, before, status: ty ? (before || p.amp_isreturning ? "Kept" : "New") : before ? "Not this year" : "Prospect" };
  });

  if (isLoading || faculty.isLoading) return <Loading />;
  return (
    <div className={st.page}>
      <PageHeader title="Conference reports" subtitle="Filter by doctor, partner and conference name (or series). TODO(BIZ): grouping of repeated conferences."
        actions={<>
          <Input placeholder="Conference name or series" value={q} onChange={(_, d) => setQ(d.value)} />
          <Dropdown placeholder="All partners" value={partners.data?.find((p) => p.amp_partnerid === partner)?.amp_name ?? ""} selectedOptions={partner ? [partner] : []}
            onOptionSelect={(_, d) => setPartner(d.optionValue ?? "")}>
            <Option value="" text="All partners">All partners</Option>
            {(partners.data ?? []).map((p) => <Option key={p.amp_partnerid} value={p.amp_partnerid} text={p.amp_name}>{p.amp_name}</Option>)}
          </Dropdown>
        </>} />
      <TabList selectedValue={tab} onTabSelect={(_, d) => setTab(String(d.value))}>
        <Tab value="doctors">By doctor</Tab><Tab value="people">People per conference</Tab><Tab value="partners">Partners</Tab>
        <Tab value="sponsors">Sponsorship</Tab><Tab value="marketing">Marketing pacing</Tab><Tab value="results">Results</Tab>
      </TabList>
      {tab === "doctors" && (
        <Section title="Speakers and board by doctor (confirmed)" actions={<Button size="small" onClick={() => downloadCsv("by-doctor.csv", [["Doctor", "This year", "All time", "Roles", "Conferences"], ...byDoctor.map((r) => [r.name, r.thisYear, r.all, r.roles, r.confs])])}>Export</Button>}>
          <DataTable rows={byDoctor} rowKey={(r) => r.id} empty="No confirmed speakers yet."
            columns={[
              { key: "n", label: "Doctor", render: (r) => r.name }, { key: "y", label: `In ${year}`, render: (r) => r.thisYear, sortValue: (r) => r.thisYear },
              { key: "a", label: "All time", render: (r) => r.all, sortValue: (r) => r.all }, { key: "r", label: "Roles", render: (r) => r.roles },
              { key: "c", label: "Conferences", render: (r) => r.confs },
            ]} />
        </Section>
      )}
      {tab === "people" && (
        <Section title="People per conference">
          <DataTable rows={shown} rowKey={(r) => r.amp_programid}
            columns={[
              { key: "n", label: "Conference", render: (r) => programLabel(r) },
              ...["Speaker", "Chair", "Moderator", "Panelist", "Board member"].map((role) => ({
                key: role, label: role, render: (r: Rec) => confFaculty.filter((f) => lid(f, "programid") === r.amp_programid && lbl("facultyrole", f.amp_role) === role).length,
              })),
              { key: "names", label: "People", render: (r) => confFaculty.filter((f) => lid(f, "programid") === r.amp_programid).map((f) => lname(f, "instructorid")).join(", ") },
            ]} />
        </Section>
      )}
      {tab === "partners" && (
        <>
          <div className={st.grid}>
            <Stat label={`Worked with in ${year}`} value={partnerRows.filter((r) => r.ty).length} />
            <Stat label="Kept from before" value={partnerRows.filter((r) => r.status === "Kept").length} tone="success" />
            <Stat label="New" value={partnerRows.filter((r) => r.status === "New").length} />
          </div>
          <Section>
            <DataTable rows={partnerRows} rowKey={(r) => r.p.amp_partnerid}
              columns={[
                { key: "n", label: "Partner", render: (r) => r.p.amp_name }, { key: "t", label: "Type", render: (r) => lname(r.p, "partnertypeid") },
                { key: "y", label: `Conferences ${year}`, render: (r) => r.ty }, { key: "b", label: "Before", render: (r) => r.before }, { key: "s", label: "Status", render: (r) => r.status },
              ]} />
          </Section>
        </>
      )}
      {tab === "sponsors" && (
        <Section title="Sponsorship by conference (each in its own currency)">
          <DataTable rows={shown} rowKey={(r) => r.amp_programid}
            columns={[
              { key: "n", label: "Conference", render: (r) => programLabel(r) },
              { key: "c", label: "Confirmed", render: (r) => (sponsorships.data ?? []).filter((x) => lid(x, "programid") === r.amp_programid && lbl("sponsorshipstatus", x.amp_sponsorshipstatus) === "Confirmed").length },
              { key: "o", label: "Open", render: (r) => (sponsorships.data ?? []).filter((x) => lid(x, "programid") === r.amp_programid && !["Confirmed", "Declined"].includes(lbl("sponsorshipstatus", x.amp_sponsorshipstatus))).length },
              { key: "a", label: "Confirmed amount", render: (r) => money(r, (sponsorships.data ?? []).filter((x) => lid(x, "programid") === r.amp_programid && lbl("sponsorshipstatus", x.amp_sponsorshipstatus) === "Confirmed").reduce((a, x) => a + Number(x.amp_amount ?? 0), 0)) },
              { key: "rc", label: "Received", render: (r) => money(r, (sponsorships.data ?? []).filter((x) => lid(x, "programid") === r.amp_programid).reduce((a, x) => a + Number(x.amp_amountreceived ?? 0), 0)) },
            ]} />
        </Section>
      )}
      {tab === "marketing" && (
        <Section title="Marketing pacing (target to date = target × days elapsed ÷ duration)">
          <DataTable rows={(plans.data ?? []).filter((m) => shownIds.has(lid(m, "programid")))} rowKey={(r) => r.amp_marketingplanid} empty="No marketing plans."
            columns={[
              { key: "n", label: "Conference", render: (r) => programLabel(progOf(r)) },
              ...(["leads", "registrations"] as const).map((k) => ({
                key: k, label: k === "leads" ? "Leads (actual / to date / target)" : "Registrations (actual / to date / target)",
                render: (r: Rec) => {
                  const start = r.amp_startdate ? Date.parse(String(r.amp_startdate).slice(0, 10)) : NaN, dur = Number(r.amp_durationdays ?? 0);
                  const el = Number.isNaN(start) || !dur ? 0 : Math.max(0, Math.min(dur, Math.floor((Date.now() - start) / 86_400_000) + 1));
                  const target = Number(k === "leads" ? r.amp_leadtarget : r.amp_registrationtarget) || 0;
                  const act = (dailies.data ?? []).filter((d) => lid(d, "marketingplanid") === r.amp_marketingplanid).reduce((a, d) => a + Number(d[`amp_${k}`] ?? 0), 0);
                  return `${act} / ${dur ? Math.round((target * el) / dur) : 0} / ${target}`;
                },
              })),
              { key: "s", label: "Spend / budget", render: (r) => `${money(progOf(r), (dailies.data ?? []).filter((d) => lid(d, "marketingplanid") === r.amp_marketingplanid).reduce((a, d) => a + Number(d.amp_spend ?? 0), 0))} / ${money(progOf(r), r.amp_budget)}` },
            ]} />
        </Section>
      )}
      {tab === "results" && (
        <Section title="Results by conference (stored totals; recalculate in the conference to refresh)">
          <DataTable rows={shown} rowKey={(r) => r.amp_programid}
            columns={[
              { key: "n", label: "Conference", render: (r) => programLabel(r) }, { key: "s", label: "Status", render: (r) => lbl("programstatus", r.amp_programstatus) },
              { key: "rg", label: "Registered / attended / target", render: (r) => `${r.amp_registeredcount ?? 0} / ${r.amp_attendedcount ?? 0} / ${r.amp_targetcapacity ?? "—"}` },
              { key: "rv", label: "Revenue", render: (r) => money(r, r.amp_totalrevenue) }, { key: "c", label: "Cost", render: (r) => money(r, r.amp_totalactualcost) },
              { key: "net", label: "Net", render: (r) => money(r, r.amp_netresult) },
            ]} />
        </Section>
      )}
    </div>
  );
}
