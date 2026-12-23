// "Marketing and recruitment course" card: request the course in the Marketing & Recruitment app,
// follow the flow's result and show the course's lead numbers. Used by Academy stage 4 (after Go)
// and by the Conference overview (any stage). Logic lives in lib/integrations/marketingCourse.
import { useEffect, useMemo, useState } from "react";
import { Button, Combobox, Field as FField, Input, MessageBar, MessageBarBody, Option, Text } from "@fluentui/react-components";
import { useQueryClient } from "@tanstack/react-query";
import { FieldInput } from "./EntityForm";
import { Section, Stat, StatusBadge, fmtDateTime, useAction, useStyles } from "./ui";
import { entityOf, field, lid, lname, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import { useRefreshAll } from "../lib/hooks";
import {
  COURSE_NAME_MAX, checkCourseName, cleanName, courseStatus, requestCourse, resetCourseRequest, suggestCourseName,
  useExistingCourses, useLeadStats,
} from "../lib/integrations/marketingCourse";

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
  const leads = useLeadStats(program.amp_coursename, status === "Created");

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
          <MessageBar intent="success"><MessageBarBody>
            Created{program.amp_coursecreatedon ? ` on ${fmtDateTime(program.amp_coursecreatedon)}` : ""}. Use this exact name in Landingi and every campaign: <b>{program.amp_coursename}</b>
          </MessageBarBody></MessageBar>
          <div className={st.grid}>
            <Stat label="Marketing lead owner" value={lname(program, "coursemarketingownerid") || "—"} />
            <Stat label="Recruitment lead owner" value={lname(program, "courserecruitmentownerid") || "—"} />
            <Stat label="Job family" value={program.amp_coursejobfamily || "—"} />
          </div>
          <div className={st.grid}>
            <Stat label="Leads" value={leads.data?.total ?? (leads.isLoading ? "…" : "—")} hint={leads.data?.lastLeadOn ? `Last ${fmtDateTime(leads.data.lastLeadOn)}` : undefined} />
            <Stat label="Reached" value={leads.data?.reached ?? "—"} hint={leads.data ? `${leads.data.notReached} not reached` : undefined} />
            <Stat label="Booked" value={leads.data?.booked ?? "—"} />
            <Stat label="Enrolled" value={leads.data?.enrolled ?? "—"} tone={leads.data?.enrolled ? "success" : undefined} />
          </div>
          {leads.error && <Text size={200} className={st.muted}>Lead numbers could not be read from Marketing & Recruitment; ask for read access to its leads table.</Text>}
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
