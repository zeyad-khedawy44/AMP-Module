import { Dropdown, Option, Text } from "@fluentui/react-components";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Empty, ErrorNote, Loading, PageHeader, Section, StatusBadge, useStyles } from "../components/ui";
import { programLabel, useBundle, useRefData } from "../lib/hooks";
import { choiceLabel } from "../lib/model";
import { activeLanes, stageStatus } from "../lib/workflow";
import { LanePanel } from "./StagePanels";
import { usePrograms } from "../lib/hooks";

export function OperationsPage() {
  const st = useStyles();
  const nav = useNavigate();
  const { data: programs = [], isLoading } = usePrograms("Academy", { orderBy: ["createdon desc"] });
  const [pid, setPid] = useState<string>();
  useEffect(() => { if (!pid && programs.length) setPid(programs[0].amp_programid); }, [programs, pid]);
  const { ref } = useRefData();
  const { data: b, isLoading: loadingB, error } = useBundle(pid, ref);
  const program = programs.find((p) => p.amp_programid === pid);

  return (
    <div className={st.page}>
      <PageHeader title="Operations" subtitle="Operational activities for a program: Instructors, Attendees, and Sponsorships for workshops. Delivery mode and location are on the program." />
      <div className={st.row}>
        <Dropdown placeholder="Select a program" value={programLabel(program)} onOptionSelect={(_, d) => setPid(d.optionValue)} style={{ minWidth: 320 }}>
          {programs.map((p) => <Option key={p.amp_programid} value={p.amp_programid} text={programLabel(p)}>{programLabel(p)}</Option>)}
        </Dropdown>
        {program && <StatusBadge value={choiceLabel("programstatus", program.amp_programstatus)} />}
        {program && <Text as="span" style={{ cursor: "pointer", textDecoration: "underline" }} onClick={() => nav(`/programs/${pid}`)}>Open workspace</Text>}
      </div>
      {isLoading || loadingB ? <Loading /> : error ? <ErrorNote error={error} /> : !programs.length ? <Empty text="No programs yet." /> : b && ref && (
        <Section title={`Operational activities — Stage 4 is ${stageStatus(b, 4) || "not started"}`}>
          {choiceLabel("recordstatus", b.rec.commercial?.amp_recordstatus) !== "Completed" && (
            <Text>Operational activities open after Commercial is completed in Stage 4. Lanes are shown read-only until then.</Text>
          )}
          {activeLanes(b).map((l) => <LanePanel key={l.amp_operationalactivityid} b={b} ref={ref} lane={l} />)}
        </Section>
      )}
    </div>
  );
}
