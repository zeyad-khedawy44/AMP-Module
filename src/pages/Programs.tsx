import {
  Button, Dialog, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Option, ProgressBar, Radio, RadioGroup, Text,
} from "@fluentui/react-components";
import { Dismiss24Regular } from "@fluentui/react-icons";
import { Add24Regular } from "@fluentui/react-icons";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { emptyText, useFilters } from "../components/FilterPane";
import { EntityForm } from "../components/EntityForm";
import { useTable } from "../lib/dv";
import { ErrorNote, Loading, PageHeader, StatusBadge, fmtDate, fmtMoney, useAction, useStyles } from "../components/ui";
import { allowedCountries, useRefData, useRefreshAll } from "../lib/hooks";
import { bind, C, choiceLabel, choiceOptions, lid, lname, type Rec } from "../lib/model";
import { useSession } from "../lib/session";
import { createProgram, RuleError } from "../lib/workflow";
import { usePrograms } from "../lib/hooks";

/** Request fields (R2, R3, R6, R7, R28). Name, type and specialty come from the master program for an Old activity. */
export const NEW_PROGRAM_FIELDS = ["name", "programtypeid", "route", "includesinternal", "country", "regionid", "specialtyid", "startdate", "enddate", "expectedattendees",
  "preliminarybudget", "priority", "objective", "targetsegment", "demandevidence", "marketresearchlink", "hasaccreditation", "accreditationfees"];
const FROM_MASTER = ["name", "programtypeid", "specialtyid"];

export function NewProgramDialog({ open, onClose, onCreated, masterId: presetMaster }: {
  open: boolean; onClose: () => void; onCreated: (id: string) => void; masterId?: string;
}) {
  const s = useSession();
  const { ref } = useRefData();
  const refresh = useRefreshAll();
  const masters = useTable("masterprogram", { filter: "statecode eq 0", orderBy: ["amp_name asc"] });
  const [kind, setKind] = useState<"New" | "Old">(presetMaster ? "Old" : "New");
  const [masterId, setMasterId] = useState<string | undefined>(presetMaster);
  const master = (masters.data ?? []).find((m) => m.amp_masterprogramid === masterId);
  const countries = allowedCountries(s);
  const oneCountry = countries.length === 1 ? countries[0] : undefined;
  const fixed: Rec = {
    amp_activitytype: C("activitytype", kind),
    ...(oneCountry != null ? { amp_country: oneCountry } : {}),
    ...(kind === "Old" && master ? {
      amp_name: master.amp_name,
      ...(lid(master, "programtypeid") ? bind("programtypeid", "masterdata", lid(master, "programtypeid")!) : {}),
      ...(lid(master, "specialtyid") ? bind("specialtyid", "masterdata", lid(master, "specialtyid")!) : {}),
    } : {}),
  };
  const hide = [...(kind === "Old" ? FROM_MASTER : []), ...(oneCountry != null ? ["country"] : [])];
  return (
    <Dialog open={open} onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface className="entity-dialog" style={{ maxWidth: 860, width: "95vw" }}>
        <DialogBody>
          <DialogTitle action={<Button appearance="subtle" aria-label="Close" icon={<Dismiss24Regular />} onClick={onClose} />}>New Program</DialogTitle>
          <DialogContent>
            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 12 }}>
              <Field label="Activity Type" required hint={kind === "Old" ? "A new run of a course already in the list: its curriculum is copied in." : "A course that is not in the list yet: it is added to the list with this name."}>
                <RadioGroup layout="horizontal" value={kind} onChange={(_, d) => setKind(d.value as "New" | "Old")}>
                  <Radio value="New" label="New course" /><Radio value="Old" label="Old (existing course)" />
                </RadioGroup>
              </Field>
              {kind === "Old" && (
                <Field label="Course" required>
                  <Dropdown placeholder={masters.isLoading ? "Loading the course list…" : "Choose the course"} value={master?.amp_name ?? ""}
                    onOptionSelect={(_, d) => setMasterId(d.optionValue)}>
                    {(masters.data ?? []).map((m) => <Option key={m.amp_masterprogramid} value={m.amp_masterprogramid}>{m.amp_name}</Option>)}
                  </Dropdown>
                </Field>
              )}
              {oneCountry != null && <Text size={200}>Country: {choiceLabel("country", oneCountry)}</Text>}
            </div>
            {open && (kind === "New" || master) && (
              <EntityForm key={`${kind}:${masterId ?? ""}`} table="program" only={NEW_PROGRAM_FIELDS} hide={hide} fixed={fixed}
                labels={{ name: "Course Name", route: "Delivery Type", includesinternal: "Includes Internal Staff (mixed internal + external)", objective: "Objectives" }}
                required={["objective", "demandevidence", "route", ...(oneCountry != null ? [] : ["country"])]}
                submitLabel="Create program request" onCancel={onClose}
                extraValidate={(v) => (v.startdate && v.enddate && v.enddate < v.startdate ? "Program end date cannot be before start date" : undefined)}
                submit={async (payload) => {
                  if (!ref) throw new RuleError("Configuration is still loading — try again in a moment");
                  const data = { ...payload, ...fixed };
                  if (countries.length && !countries.includes(Number(data.amp_country))) throw new RuleError("You can only create programs for your own country.");
                  const id = await createProgram(s, ref, data, kind === "Old" ? masterId : undefined);
                  await refresh();
                  onCreated(id);
                  return { amp_programid: id };
                }}
                onSaved={() => onClose()} />
            )}
          </DialogContent>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function ProgramsPage() {
  const st = useStyles();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const master = params.get("master");
  const { data: all = [], isLoading, error } = usePrograms("Academy", { orderBy: ["createdon desc"] });
  const data = master ? all.filter((r) => lid(r, "masterprogramid") === master) : all;
  const { ref } = useRefData();
  const [newOpen, setNewOpen] = useState(params.get("new") === "1");
  const { run } = useAction();

  const stageOrder = (ref?.stages ?? []).map((x) => x.amp_name as string);
  const filters = useFilters<Rec>("programs", data, [
    { key: "status", label: "Status", value: (r) => choiceLabel("programstatus", r.amp_programstatus), order: choiceOptions("programstatus").map((o) => o.label) },
    { key: "stage", label: "Stage", value: (r) => lname(r, "currentstageid"), order: stageOrder },
    { key: "type", label: "Type", value: (r) => lname(r, "programtypeid") },
    { key: "route", label: "Delivery Type", value: (r) => choiceLabel("route", r.amp_route) },
    { key: "country", label: "Country", value: (r) => choiceLabel("country", r.amp_country) },
    { key: "region", label: "Region", value: (r) => lname(r, "regionid") },
    { key: "specialty", label: "Specialty", value: (r) => lname(r, "specialtyid") },
    { key: "start", label: "Start date", kind: "date", value: (r) => r.amp_startdate },
  ], (r) => `${r.amp_programcode} ${r.amp_name} ${lname(r, "programtypeid")}`, { placeholder: "Search code or name" });
  const rows = filters.rows;

  return (
    <div className={st.page}>
      <PageHeader
        title="Programs"
        subtitle={master && data[0] ? `Runs of "${lname(data[0], "masterprogramid")}".` : "Every Academy program moves through the 8-stage lifecycle."}
        actions={(
          <Button appearance="primary" icon={<Add24Regular />} onClick={() => setNewOpen(true)}>New Program</Button>
        )}
      />
      {filters.pane}
      {isLoading ? <Loading /> : error ? <ErrorNote error={error} /> : (
        <DataTable<Rec>
          rows={rows}
          rowKey={(r) => r.amp_programid}
          onRowClick={(r) => nav(`/programs/${r.amp_programid}`)}
          empty={emptyText(filters.active, "No programs yet. Create the first program request.")}
          columns={[
            { key: "code", label: "Code", render: (r) => r.amp_programcode, sortValue: (r) => r.amp_programcode ?? "" },
            { key: "name", label: "Program", render: (r) => <Text weight="semibold">{r.amp_name}</Text>, sortValue: (r) => r.amp_name },
            { key: "type", label: "Type", render: (r) => lname(r, "programtypeid") || "—" },
            { key: "route", label: "Delivery Type", render: (r) => choiceLabel("route", r.amp_route) || "—" },
            { key: "country", label: "Country", render: (r) => choiceLabel("country", r.amp_country) || "—" },
            { key: "run", label: "Run", render: (r) => r.amp_runnumber ?? "—", sortValue: (r) => r.amp_runnumber ?? 0 },
            { key: "dates", label: "Dates", render: (r) => `${fmtDate(r.amp_startdate)} – ${fmtDate(r.amp_enddate)}`, sortValue: (r) => r.amp_startdate ?? "" },
            { key: "stage", label: "Current stage", render: (r) => lname(r, "currentstageid") || "—" },
            { key: "status", label: "Status", render: (r) => <StatusBadge value={choiceLabel("programstatus", r.amp_programstatus)} />, sortValue: (r) => r.amp_programstatus ?? 0 },
            { key: "progress", label: "Progress", width: 140, sortValue: (r) => r.amp_overallprogress ?? 0,
              render: (r) => <div style={{ minWidth: 110 }}><ProgressBar value={(r.amp_overallprogress ?? 0) / 100} /><Text size={200}>{Math.round(r.amp_overallprogress ?? 0)}%</Text></div> },
            { key: "budget", label: "Budget", render: (r) => fmtMoney(r.amp_preliminarybudget), sortValue: (r) => r.amp_preliminarybudget ?? 0 },
          ]}
        />
      )}
      <NewProgramDialog
        open={newOpen}
        onClose={() => { setNewOpen(false); if (params.get("new")) setParams({}); }}
        onCreated={(id) => run(async () => nav(`/programs/${id}`), "Program request created")}
      />
    </div>
  );
}
