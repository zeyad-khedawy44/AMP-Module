import { Text, tokens } from "@fluentui/react-components";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Empty, Loading, PageHeader, Section, StatusBadge, fmtDate, useStyles } from "../components/ui";
import { useTable } from "../lib/dv";
import { programLabel } from "../lib/hooks";
import { choiceLabel, lname, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import { usePrograms } from "../lib/hooks";
import { ofEntity, useEntity, useIsManager } from "../lib/entity";

interface Hit { id: string; title: string; sub: string; badge?: string; to?: string; href?: string }

function Group({ title, hits }: { title: string; hits: Hit[] }) {
  const nav = useNavigate();
  if (!hits.length) return null;
  return (
    <Section title={`${title} (${hits.length})`}>
      {hits.slice(0, 25).map((h) => (
        <div key={h.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 4px", borderBottom: `1px solid ${tokens.colorNeutralStroke3}`, cursor: h.to || h.href ? "pointer" : undefined }}
          onClick={() => (h.to ? nav(h.to) : h.href ? window.open(h.href, "_blank") : undefined)}>
          <div>
            <Text weight="semibold" block>{h.title}</Text>
            <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>{h.sub}</Text>
          </div>
          {h.badge && <StatusBadge value={h.badge} />}
        </div>
      ))}
    </Section>
  );
}

export function SearchPage() {
  const st = useStyles();
  const s = useSession();
  const [params] = useSearchParams();
  const term = (params.get("q") ?? "").trim().toLowerCase();
  const { entity } = useEntity();
  const isMgr = useIsManager();
  const programs = usePrograms(entity);
  const tasks = useTable("task", isMgr ? {} : { filter: `_ownerid_value eq ${s.userId}` });
  const assignments = useTable("assignment");
  const instructors = useTable("instructor");
  const documents = useTable("document");
  const visits = useTable("visit");
  if (programs.isLoading || tasks.isLoading) return <Loading />;

  const m = (...vals: (string | undefined | null)[]) => !!term && vals.some((x) => (x ?? "").toLowerCase().includes(term));
  const progHits: Hit[] = (programs.data ?? []).filter((p) => m(p.amp_name, p.amp_programcode, p.amp_objective))
    .map((p) => ({ id: p.amp_programid, title: programLabel(p), sub: `${lname(p, "currentstageid")} · ${fmtDate(p.amp_startdate)} – ${fmtDate(p.amp_enddate)}`, badge: choiceLabel("programstatus", p.amp_programstatus), to: `/programs/${p.amp_programid}` }));
  const taskHits: Hit[] = ofEntity(tasks.data, entity).filter((t) => m(t.amp_name, t.amp_notes))
    .map((t) => ({ id: t.amp_taskid, title: t.amp_name, sub: `Due ${fmtDate(t.amp_duedate)} · ${lname(t, "programid") || choiceLabel("taskproject", t.amp_project)}`, badge: choiceLabel("taskstatus", t.amp_taskstatus), to: "/tasks" }));
  const assignHits: Hit[] = ofEntity(assignments.data, entity).filter((a) => m(a.amp_name, lname(a, "programid")))
    .map((a: Rec) => ({ id: a.amp_assignmentid, title: a.amp_name, sub: `${lname(a, "programid")} · ${a["_amp_ownerpositionid_value@OData.Community.Display.V1.FormattedValue"] ?? ""}`, badge: choiceLabel("assignmentstatus", a.amp_assignmentstatus), to: `/programs/${a._amp_programid_value}` }));
  const instHits: Hit[] = (instructors.data ?? []).filter((i) => m(i.amp_name, i.amp_email, lname(i, "specialtyid")))
    .map((i) => ({ id: i.amp_instructorid, title: i.amp_name, sub: [lname(i, "specialtyid"), choiceLabel("instructorlevel", i.amp_level), i.amp_email].filter(Boolean).join(" · "), badge: choiceLabel("availability", i.amp_availability), to: "/instructors" }));
  const docHits: Hit[] = (documents.data ?? []).filter((d) => m(d.amp_name, d.amp_notes))
    .map((d) => ({ id: d.amp_documentid, title: d.amp_name, sub: `${choiceLabel("documenttype", d.amp_documenttype)} · ${lname(d, "programid")}`, href: d.amp_url, to: d.amp_url ? undefined : "/documents" }));
  const visitHits: Hit[] = (visits.data ?? []).filter((x) => m(x.amp_name, lname(x, "contactid"), x.amp_outcome))
    .map((x) => ({ id: x.amp_visitid, title: x.amp_name, sub: `${lname(x, "contactid")} · ${fmtDate(x.amp_visitdate)}`, badge: choiceLabel("visitstatus", x.amp_visitstatus), to: "/visits" }));
  const total = progHits.length + taskHits.length + assignHits.length + instHits.length + docHits.length + visitHits.length;

  return (
    <div className={st.page}>
      <PageHeader title="Search" subtitle={term ? `${total} result(s) for "${params.get("q")}"` : "Type in the search box at the top and press Enter"} />
      {term && total === 0 && <Empty text="Nothing matched your search." />}
      <Group title="Programs" hits={progHits} />
      <Group title="Assignments" hits={assignHits} />
      <Group title="Tasks" hits={taskHits} />
      <Group title="Instructors" hits={instHits} />
      <Group title="Documents" hits={docHits} />
      <Group title="Visits" hits={visitHits} />
    </div>
  );
}
