// Marketing & Recruitment course.
// - MarketingCourseCard: request the course and show that it is Requested / Created (Academy stage 4 after Go,
//   Conference overview at any stage).
// - MarketingCourseMonitor: leads of the course (Marketing & Recruitment leads table) and the program's registration
//   payments, shown in the Marketing & Studio monitor of both entities.
// Logic lives in lib/integrations/marketingCourse.
import { useEffect, useMemo, useState } from "react";
import { Button, Combobox, Field as FField, Input, MessageBar, MessageBarBody, Option, Text } from "@fluentui/react-components";
import { useQueryClient } from "@tanstack/react-query";
import { FieldInput } from "./EntityForm";
import { DataTable } from "./DataTable";
import { Loading, Section, Stat, StatusBadge, fmtDate, fmtDateTime, useAction, useStyles } from "./ui";
import { entityOf, field, lid, lname, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import { useRefreshAll } from "../lib/hooks";
import {
  COURSE_NAME_MAX, checkCourseName, cleanName, courseStatus, requestCourse, resetCourseRequest, suggestCourseName,
  leadPacing, paymentSummary, useCourseLeads, useExistingCourses, useProgramRegistrations,
} from "../lib/integrations/marketingCourse";
import { money } from "../lib/conference/engine";

type Owner = { id: string; name: string };
const ownerOf = (p: Rec, short: string): Owner | null => { const id = lid(p, short); return id ? { id, name: lname(p, short) } : null; };

export function MarketingCourseCard({ program, editable, onRequested, note }: {
  program: Rec; editable: boolean; onRequested?: () => Promise<unknown>; note?: string;
}) {
  const st = useStyles();
  const s = useSession();
  const qc = useQueryClient();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const status = courseStatus(program);
  const canForm = editable && (status === "Not requested" || status === "Failed");
  const ex = useExistingCourses(canForm);

  const [name, setName] = useState("");
  // Lookup pickers work with { id, name }; only the id is sent to Dataverse.
  const [mkOwner, setMkOwner] = useState<Owner | null>(null);
  const [rcOwner, setRcOwner] = useState<Owner | null>(null);
  const [jobFamily, setJobFamily] = useState("");
  useEffect(() => {
    setName(program.amp_coursename || suggestCourseName(program));
    setMkOwner(ownerOf(program, "coursemarketingownerid"));
    setRcOwner(ownerOf(program, "courserecruitmentownerid"));
    setJobFamily(program.amp_coursejobfamily ?? "");
  }, [program.amp_programid, program.amp_coursestatus]);

  // While the flow works, re-read the program every 15 seconds for up to 5 minutes.
  useEffect(() => {
    if (status !== "Requested") return;
    let n = 0;
    const t = setInterval(() => { if (++n > 20) clearInterval(t); else refresh(); }, 15_000);
    return () => clearInterval(t);
  }, [status, program.amp_programid]);

  const chk = useMemo(() => checkCourseName(name, program.amp_programid, ex.data), [name, program.amp_programid, ex.data]);
  const fams = (ex.data?.jobFamilies ?? []).filter((f) => !jobFamily || f.toLowerCase().includes(jobFamily.toLowerCase()));
  const after = async () => { await qc.invalidateQueries({ queryKey: ["mr"] }); await refresh(); };

  const submit = () => run(async () => {
    await requestCourse(s.userId, program, { name, marketingOwnerId: mkOwner?.id ?? "", recruitmentOwnerId: rcOwner?.id ?? "", jobFamily });
    await onRequested?.();
    await after();
  }, "Course requested — the flow will create it in Marketing & Recruitment");

  return (
    <Section title={<span>Marketing and recruitment course <StatusBadge value={status} /></span>}>
      <Text size={200} className={st.muted}>
        One course per {entityOf(program) === "Conference" ? "conference" : "Academy run"} in the Marketing & Recruitment app, in both Course Owners and Course Owners Recruitment.
        Leads, Landingi forms and recruitment match on the exact course name, so it must be unique.{note ? ` ${note}` : ""}
      </Text>

      {status === "Requested" && (
        <MessageBar intent="info"><MessageBarBody>
          Requested{program.amp_courserequestedon ? ` on ${fmtDateTime(program.amp_courserequestedon)}` : ""}{lname(program, "courserequestedbyid") ? ` by ${lname(program, "courserequestedbyid")}` : ""}.
          The flow is creating <b>{program.amp_coursename}</b> in Marketing & Recruitment; this card updates when it is done.
        </MessageBarBody></MessageBar>
      )}
      {status === "Failed" && (
        <MessageBar intent="error"><MessageBarBody>
          The course was not created: {String(program.amp_courseerror || "no reason was returned").replace(/[.\s]+$/, "")}. Correct the details below and request it again.
        </MessageBarBody></MessageBar>
      )}
      {status === "Created" && (
        <>
          <ol className="mk-steps mk-steps-2" aria-label="Course request progress">
            <li className="is-done">Requested{program.amp_courserequestedon ? ` · ${fmtDateTime(program.amp_courserequestedon)}` : ""}{lname(program, "courserequestedbyid") ? ` · ${lname(program, "courserequestedbyid")}` : ""}</li>
            <li className="is-done">Created in Marketing & Recruitment{program.amp_coursecreatedon ? ` · ${fmtDateTime(program.amp_coursecreatedon)}` : ""}</li>
          </ol>
          <MessageBar intent="success"><MessageBarBody>
            Use this exact name in Landingi and every campaign: <b>{program.amp_coursename}</b>
          </MessageBarBody></MessageBar>
          <Text size={300}>
            Marketing lead owner: <b>{lname(program, "coursemarketingownerid") || "—"}</b> · Recruitment lead owner: <b>{lname(program, "courserecruitmentownerid") || "—"}</b> · Job family: <b>{program.amp_coursejobfamily || "—"}</b>
          </Text>
          <Text size={200} className={st.muted}>Leads and payments are followed in <b>Marketing & Studio</b>.</Text>
        </>
      )}

      {canForm && (
        <>
          <div className={st.grid2}>
            <FField label={`Course name (${cleanName(name).length}/${COURSE_NAME_MAX})`} required
              validationState={chk.errors.length ? "error" : chk.warnings.length ? "warning" : "none"}
              validationMessage={chk.errors[0] ?? chk.warnings[0]}>
              <Input value={name} maxLength={COURSE_NAME_MAX + 20} onChange={(_, d) => setName(d.value)} />
            </FField>
            <FField label="Job family (recruitment)" required>
              <Combobox freeform value={jobFamily} placeholder="Type or pick an existing job family"
                onInput={(e) => setJobFamily((e.target as HTMLInputElement).value)}
                onOptionSelect={(_, d) => setJobFamily(d.optionText ?? "")}>
                {fams.map((f) => <Option key={f}>{f}</Option>)}
              </Combobox>
            </FField>
            <FField label="Marketing lead owner" required>
              <FieldInput f={field("program", "coursemarketingownerid")} value={mkOwner} onChange={(x) => setMkOwner((x as Owner | null) ?? null)} />
            </FField>
            <FField label="Recruitment lead owner" required>
              <FieldInput f={field("program", "courserecruitmentownerid")} value={rcOwner} onChange={(x) => setRcOwner((x as Owner | null) ?? null)} />
            </FField>
          </div>
          {ex.error && <Text size={200} className={st.muted}>The existing course names could not be read; the flow will still check the name before creating it.</Text>}
          <div style={{ display: "flex", gap: 8 }}>
            <Button appearance="primary" disabled={busy || !chk.ok || !mkOwner?.id || !rcOwner?.id || !cleanName(jobFamily) || ex.isLoading} onClick={submit}>
              {status === "Failed" ? "Request again" : "Request course"}
            </Button>
          </div>
        </>
      )}
      {editable && status === "Requested" && (
        <div><Button disabled={busy} onClick={() => run(async () => { await resetCourseRequest(program); await after(); }, "Request withdrawn")}>Withdraw request</Button></div>
      )}
      {!editable && status === "Not requested" && <Text size={200} className={st.muted}>Not requested yet.</Text>}
    </Section>
  );
}

// ---- Monitoring: course leads + registration payments ---------------------------------------
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

export function MarketingCourseMonitor({ program }: { program: Rec }) {
  return (
    <>
      <CourseLeadsSection program={program} />
      <PaymentsSection program={program} />
    </>
  );
}

function CourseLeadsSection({ program: p }: { program: Rec }) {
  const st = useStyles();
  const status = courseStatus(p);
  const q = useCourseLeads(p);
  const where = entityOf(p) === "Conference" ? "on the Overview tab" : "in stage 4 after Go";
  const title = <>Marketing & Recruitment · leads <StatusBadge value={status} /></>;
  if (status !== "Created") {
    return (
      <Section title={title}>
        <MessageBar intent="info"><MessageBarBody>
          {status === "Requested" ? <>The course <b>{p.amp_coursename}</b> is requested; leads show here once it is created.</>
            : status === "Failed" ? <>The course was not created. Correct it and request it again {where}.</>
            : <>No marketing course yet. Request it {where}; its leads then show here.</>}
        </MessageBarBody></MessageBar>
      </Section>
    );
  }
  if (q.isLoading) return <Section title={title}><Loading label="Loading leads…" /></Section>;
  if (q.error || !q.data) {
    return <Section title={title}><Text size={200}>The leads could not be read from Marketing & Recruitment. Ask for read access to its Leads table.</Text></Section>;
  }
  const m = q.data;
  const pace = leadPacing(p, m.total);
  const regTarget = Number(p.amp_registrationtarget) || 0;
  const maxDay = Math.max(1, ...m.days.map((d) => d.leads));
  const maxSrc = Math.max(1, ...m.sources.map((x) => x.leads));
  return (
    <Section title={title} actions={<Text size={200} className={st.muted}>{p.amp_coursename}{m.lastLeadOn ? ` · last lead ${fmtDateTime(m.lastLeadOn)}` : ""}</Text>}>
      <div className={st.grid}>
        <Stat label="Leads" value={m.total} hint={pace ? `Target ${pace.target}${pace.duration ? ` · to date ${pace.toDate}` : ""}` : `${m.today} today`}
          tone={pace ? (pace.behind ? "warning" : "success") : undefined} />
        <Stat label="Reached" value={m.reached} hint={`${m.notReached} not reached · ${m.notCalled} not called yet`} />
        <Stat label="Booked" value={m.booked} hint={`${pct(m.booked, m.total)}% of leads`} />
        <Stat label="Enrolled" value={m.enrolled} hint={regTarget ? `Target ${regTarget} · ${pct(m.enrolled, regTarget)}%` : `${pct(m.enrolled, m.total)}% of leads`}
          tone={regTarget && m.enrolled >= regTarget ? "success" : undefined} />
      </div>
      {pace && pace.duration > 0 && (
        <div className="mk-pace">
          <div className="mk-pace-head">
            <span>Campaign {fmtDate(pace.start)} – {fmtDate(pace.end)} · day {pace.elapsed} of {pace.duration}</span>
            <b className={pace.behind ? "is-behind" : "is-ahead"}>{pace.behind ? `${pace.toDate - m.total} leads behind plan` : "On or ahead of plan"}</b>
          </div>
          <div className="mk-bar" role="img" aria-label={`${m.total} of ${pace.target} leads; plan to date ${pace.toDate}`}>
            <span className="mk-bar-fill" style={{ width: `${Math.min(100, pct(m.total, pace.target))}%` }} />
            <span className="mk-bar-mark" style={{ left: `${Math.min(100, pct(pace.toDate, pace.target))}%` }} title="Plan to date" />
          </div>
        </div>
      )}
      {!pace && <Text size={200} className={st.muted}>Set the lead target, campaign start date and duration in the campaign details to see pacing against plan.</Text>}
      <div className={st.grid2}>
        <div>
          <Text weight="semibold">Leads per day · last 14 days</Text>
          <div className="mk-cols" role="img" aria-label="Leads per day for the last 14 days">
            {m.days.map((d) => (
              <div key={d.date} className="mk-col" title={`${fmtDate(d.date)}: ${d.leads} leads`}>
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
            {m.sources.length ? m.sources.map((x) => (
              <div key={x.source} className="mk-row">
                <span>{x.source}</span>
                <span className="mk-row-track"><span style={{ width: `${(x.leads / maxSrc) * 100}%` }} /></span>
                <b>{x.leads}</b>
              </div>
            )) : <Text size={200} className={st.muted}>No leads yet.</Text>}
          </div>
        </div>
      </div>
      <Text weight="semibold">Latest leads</Text>
      <DataTable rows={m.recent} rowKey={(r) => r.id} empty="No leads yet."
        columns={[
          { key: "n", label: "Lead", render: (r) => r.name },
          { key: "s", label: "Source", render: (r) => r.source },
          { key: "c", label: "Last call", render: (r) => r.call ? <StatusBadge value={r.call} /> : "Not called" },
          { key: "b", label: "Booked", render: (r) => (r.booked ? "Yes" : "—") },
          { key: "e", label: "Enrolled", render: (r) => (r.enrolled ? "Yes" : "—") },
          { key: "o", label: "Owner", render: (r) => r.owner || "—" },
          { key: "d", label: "Received", render: (r) => fmtDateTime(r.createdOn), sortValue: (r) => r.createdOn },
        ]} />
      {m.byNameOnly > 0 && (
        <Text size={200} className={st.muted}>
          {m.byNameOnly} of {m.total} leads are matched by course name only; the rest are linked to the course by lookup.
        </Text>
      )}
    </Section>
  );
}

function PaymentsSection({ program: p }: { program: Rec }) {
  const st = useStyles();
  const q = useProgramRegistrations(p.amp_programid);
  const title = "Registrations · payments";
  if (q.isLoading) return <Section title={title}><Loading label="Loading payments…" /></Section>;
  const s = paymentSummary(q.data ?? []);
  const $ = (n: number) => money(p, n);
  if (!s.registrations) return <Section title={title}><Text size={200}>No registrations yet. Payments show here as soon as people register.</Text></Section>;
  const paidW = pct(s.collected, s.expected), partlyLeftW = pct(s.partly.remaining, s.expected);
  return (
    <Section title={title} actions={<Text size={200} className={st.muted}>{s.registrations} registrations</Text>}>
      <div className={st.grid}>
        <Stat label="Collected" value={$(s.collected)} hint={`${s.collectedPct}% of ${$(s.expected)} expected`} tone={s.collectedPct >= 100 ? "success" : undefined} />
        <Stat label="Still to collect" value={$(s.outstanding)} tone={s.outstanding > 0 ? "warning" : "success"}
          hint={`${$(s.partly.remaining)} from partly paid · ${$(s.unpaid.remaining)} from unpaid`} />
        <Stat label="Paid in full" value={s.paid.count} hint={$(s.paid.paid)} tone={s.paid.count ? "success" : undefined} />
        <Stat label="Partly paid" value={s.partly.count} hint={`${$(s.partly.paid)} paid · ${$(s.partly.remaining)} left`} tone={s.partly.count ? "warning" : undefined} />
        <Stat label="Unpaid" value={s.unpaid.count} hint={`${$(s.unpaid.due)} due`} tone={s.unpaid.count ? "danger" : undefined} />
        {(s.complimentary.count > 0 || s.refunded.count > 0) && (
          <Stat label="Complimentary / refunded" value={`${s.complimentary.count} / ${s.refunded.count}`} hint="Not counted in the amounts" />
        )}
      </div>
      {s.expected > 0 && (
        <div className="mk-pace">
          <div className="mk-pace-head">
            <span>Collected {$(s.collected)} of {$(s.expected)}</span>
            <b className={s.outstanding > 0 ? "is-behind" : "is-ahead"}>{s.outstanding > 0 ? `${$(s.outstanding)} still to collect` : "Fully collected"}</b>
          </div>
          <div className="mk-bar mk-bar-split" role="img" aria-label={`Collected ${paidW}%, still to collect from partly paid ${partlyLeftW}%`}>
            <span className="mk-bar-fill" style={{ width: `${Math.min(100, paidW)}%` }} title="Collected" />
            <span className="mk-bar-part" style={{ left: `${Math.min(100, paidW)}%`, width: `${Math.min(100 - Math.min(100, paidW), partlyLeftW)}%` }} title="Still to collect from partly paid" />
          </div>
          <div className="mk-legend">
            <span><i className="mk-dot mk-dot-paid" /> Collected</span>
            <span><i className="mk-dot mk-dot-part" /> Still to collect from partly paid</span>
            <span><i className="mk-dot mk-dot-open" /> Still to collect from unpaid</span>
          </div>
        </div>
      )}
      <Text weight="semibold">Partly paid · what is still to collect</Text>
      <DataTable rows={s.partlyRows} rowKey={(r) => r.id} empty="No partly paid registrations."
        columns={[
          { key: "n", label: "Registration", render: (r) => r.name },
          { key: "d", label: "Due", render: (r) => $(r.due), sortValue: (r) => r.due },
          { key: "p", label: "Paid", render: (r) => $(r.paid), sortValue: (r) => r.paid },
          { key: "r", label: "Still to pay", render: (r) => <b>{$(r.remaining)}</b>, sortValue: (r) => r.remaining },
          { key: "x", label: "Paid %", render: (r) => `${pct(r.paid, r.due)}%`, sortValue: (r) => pct(r.paid, r.due) },
        ]} />
    </Section>
  );
}
