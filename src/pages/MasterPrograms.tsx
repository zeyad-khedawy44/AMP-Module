// Master programs (R6–R9): the course list. Each course is entered once; every run of it is an amp_program that copies its data.
import { Button, MessageBar, MessageBarBody, Text } from "@fluentui/react-components";
import { Add24Regular } from "@fluentui/react-icons";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { EntityDialog } from "../components/EntityForm";
import { emptyText, useFilters } from "../components/FilterPane";
import { Loading, PageHeader, Section, Stat, fmtDate, useAction, useStyles } from "../components/ui";
import { useTable } from "../lib/dv";
import { useAcademySettings, usePrograms, useRefreshAll } from "../lib/hooks";
import { C, choiceLabel, lid, lname, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import { canEditMasters, saveMasterProgram } from "../lib/workflow";
import { NewProgramDialog } from "./Programs";

const MASTER_FIELDS = ["name", "programtypeid", "specialtyid", "objectives", "duration", "competences", "competenceslink", "learningoutcomes", "outcomeslink",
  "structure", "structurelink", "assessmentblueprint", "blueprintlink", "curriculumreference"];
const MASTER_LABELS: Record<string, string> = { name: "Course Name", duration: "Duration (free text)" };

export function MasterProgramsPage() {
  const st = useStyles();
  const s = useSession();
  const nav = useNavigate();
  const refresh = useRefreshAll();
  const { run } = useAction();
  const settings = useAcademySettings();
  const editor = canEditMasters(s, settings);
  const masters = useTable("masterprogram", { filter: "statecode eq 0", orderBy: ["amp_name asc"] });
  const programs = usePrograms("Academy", { select: ["amp_programid", "_amp_masterprogramid_value", "amp_startdate", "amp_programstatus"] });
  const [edit, setEdit] = useState<Rec | "new" | null>(null);
  const [runOf, setRunOf] = useState<string | null>(null);

  const runs = useMemo(() => {
    const m = new Map<string, Rec[]>();
    for (const p of programs.data ?? []) { const id = lid(p, "masterprogramid"); if (id) m.set(id, [...(m.get(id) ?? []), p]); }
    return m;
  }, [programs.data]);
  const all = masters.data ?? [];
  const filters = useFilters<Rec>("masterprograms", all, [
    { key: "type", label: "Program type", value: (r) => lname(r, "programtypeid") },
    { key: "specialty", label: "Specialty", value: (r) => lname(r, "specialtyid") },
    { key: "runs", label: "Runs", value: (r) => ((runs.get(r.amp_masterprogramid)?.length ?? 0) ? "Has runs" : "No runs yet") },
  ], (r) => r.amp_name ?? "", { placeholder: "Search course name" });
  const lastRun = (id: string) => (runs.get(id) ?? []).map((p) => p.amp_startdate).filter(Boolean).sort().pop();

  return (
    <div className={st.page}>
      <PageHeader title="Master programs" subtitle="The course list. A course is entered once; each run copies its data and can then be changed for that run only."
        actions={editor && <Button appearance="primary" icon={<Add24Regular />} onClick={() => setEdit("new")}>Add course</Button>} />
      {!editor && <MessageBar intent="info"><MessageBarBody>You can view the course list and start a new run. Only the master program editors can change course data.</MessageBarBody></MessageBar>}
      <div className={st.grid}>
        <Stat label="Courses" value={all.length} />
        <Stat label="Runs" value={[...runs.values()].reduce((n, r) => n + r.length, 0)} />
        <Stat label="Courses with no run" value={all.filter((m) => !runs.get(m.amp_masterprogramid)?.length).length} />
      </div>
      <Section title="Course list">
        {filters.pane}
        {masters.isLoading ? <Loading /> : (
          <DataTable<Rec> rows={filters.rows} rowKey={(r) => r.amp_masterprogramid} empty={emptyText(filters.active, "No courses yet. Courses are added when a New program request is created.")}
            onRowClick={(r) => setEdit(r)}
            columns={[
              { key: "n", label: "Course", render: (r) => <Text weight="semibold">{r.amp_name}</Text>, sortValue: (r) => r.amp_name ?? "" },
              { key: "t", label: "Program type", render: (r) => lname(r, "programtypeid") || "—" },
              { key: "s", label: "Specialty", render: (r) => lname(r, "specialtyid") || "—" },
              { key: "r", label: "Runs", render: (r) => runs.get(r.amp_masterprogramid)?.length ?? 0, sortValue: (r) => runs.get(r.amp_masterprogramid)?.length ?? 0 },
              { key: "l", label: "Latest run start", render: (r) => fmtDate(lastRun(r.amp_masterprogramid)), sortValue: (r) => lastRun(r.amp_masterprogramid) ?? "" },
              { key: "x", label: "", render: (r) => (
                <span style={{ display: "flex", gap: 4 }} onClick={(e) => e.stopPropagation()}>
                  <Button size="small" onClick={() => setRunOf(r.amp_masterprogramid)}>New run</Button>
                  {(runs.get(r.amp_masterprogramid)?.length ?? 0) > 0 && <Button size="small" onClick={() => nav(`/programs?master=${r.amp_masterprogramid}`)}>Runs</Button>}
                </span>
              ) },
            ]} />
        )}
      </Section>
      {edit && (
        <EntityDialog open title={edit === "new" ? "Add course" : `Course — ${edit.amp_name}`} table="masterprogram" record={edit === "new" ? undefined : edit}
          only={MASTER_FIELDS} labels={MASTER_LABELS} readOnly={!editor} onClose={() => setEdit(null)}
          submit={async (payload) => {
            const id = edit === "new" ? undefined : edit.amp_masterprogramid;
            const r = await saveMasterProgram(s, settings, id, payload);
            await refresh();
            return r ?? { amp_masterprogramid: id };
          }} />
      )}
      {runOf && <NewProgramDialog open masterId={runOf} onClose={() => setRunOf(null)} onCreated={(id) => run(async () => nav(`/programs/${id}`), "Program request created")} />}
      <Text size={200} className={st.muted}>Runs are counted for the countries you can see.</Text>
    </div>
  );
}

/** R25: training locations (the shared venue list, type Training location). */
export function LocationsPage() {
  const st = useStyles();
  const refresh = useRefreshAll();
  const nav = useNavigate();
  const venues = useTable("venue", { filter: "statecode eq 0", orderBy: ["amp_name asc"] });
  const [adding, setAdding] = useState(false);
  const all = (venues.data ?? []).filter((r) => choiceLabel("venuetype", r.amp_venuetype) === "Training location");
  return (
    <div className={st.page}>
      <PageHeader title="Locations" subtitle="Places where Academy programs are delivered. Choose one on a program when delivery is in person or off-site."
        actions={<Button appearance="primary" icon={<Add24Regular />} onClick={() => setAdding(true)}>Add location</Button>} />
      <Section title="Location list">
        {venues.isLoading ? <Loading /> : (
          <DataTable<Rec> rows={all} rowKey={(r) => r.amp_venueid} onRowClick={(r) => nav(`/venues/${r.amp_venueid}`)} empty="No locations yet. Select Add location."
            columns={[
              { key: "amp_name", label: "Name" },
              { key: "c", label: "City", render: (r) => [r.amp_city, choiceLabel("country", r.amp_country)].filter(Boolean).join(", ") || "—" },
              { key: "a", label: "Address", render: (r) => r.amp_address ?? "—" },
              { key: "p", label: "Contact person", render: (r) => lname(r, "contactpersonid") || "—" },
              { key: "ph", label: "Phone", render: (r) => r.amp_phone ?? "—" },
            ]} />
        )}
      </Section>
      {adding && <EntityDialog open title="Add location" table="venue" onClose={() => setAdding(false)} onSaved={() => refresh()}
        hide={["venuetype", "hallwidth", "halldepth", "expowidth", "expodepth", "sockets"]}
        fixed={{ amp_venuetype: C("venuetype", "Training location") }} labels={{ name: "Location name" }}
        extraValidate={(v) => ((venues.data ?? []).some((r) => r.amp_name?.trim().toLowerCase() === String(v.name ?? "").trim().toLowerCase()) ? "A venue or location with this name already exists." : undefined)} />}
    </div>
  );
}
