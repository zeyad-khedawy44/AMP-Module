import { Badge, Button, Card, ProgressBar, Text, tokens } from "@fluentui/react-components";
import { useState } from "react";
import { PageHeader, Section, useStyles } from "../components/ui";
import { STAGES } from "../lib/config";

const KEY = "amp-training-step";

const INPUTS: Record<number, string> = {
  1: "Program name, type, route, specialty, region, dates, expected attendees, preliminary budget, objective and demand evidence.",
  2: "Outline, topic, competences, duration, learning outcomes, program structure, assessment blueprint and the curriculum pack reference.",
  3: "Instructor shortlist and selection, rate per hour, project basis, work schedule, level, assigned groups, source, agreed fee, contract and onboarding references.",
  4: "Launch plan (workshop, price, participants, research, marketing brief, P&L inputs, schedule, studio), commercial route data (B2C and/or B2B), the four operational lanes with interactions, and Treasury / PMB finance controls.",
  5: "Readiness checklist (8 items), the Manager's readiness decision, delivery sessions, attendance, incidents, execution evidence, assessment results and certificates.",
  6: "Graduate funnel counts (eligible, consented, job ready, placement pool, shortlisted, placed) and outcome evidence — or N/A.",
  7: "Performance report, course review and improvement actions assigned to Positions.",
  8: "Operational and financial closure approvals and lessons learned.",
};

export function TrainingPage() {
  const st = useStyles();
  const [step, setStep] = useState<number>(() => Math.min(STAGES.length, Math.max(1, Number(localStorage.getItem(KEY)) || 1)));
  const [done, setDone] = useState<boolean>(() => localStorage.getItem(KEY) === "done");
  const go = (n: number | "done") => {
    if (n === "done") { setDone(true); localStorage.setItem(KEY, "done"); return; }
    setDone(false); setStep(n); localStorage.setItem(KEY, String(n));
  };
  const stage = STAGES[step - 1];
  const next = STAGES[step];

  return (
    <div className={st.page}>
      <PageHeader title="Training" subtitle="Guided walkthrough of the 8-stage program lifecycle" />
      <ProgressBar value={done ? 1 : (step - 1) / STAGES.length} thickness="large" />
      <div className={st.row}>
        {STAGES.map((s) => (
          <Badge key={s.seq} appearance={s.seq === step && !done ? "filled" : s.seq < step || done ? "tint" : "outline"}
            color={s.seq < step || done ? "success" : "brand"} style={{ cursor: "pointer" }} onClick={() => go(s.seq)}>
            {s.seq}. {s.short}
          </Badge>
        ))}
      </div>
      {done ? (
        <Section title="Training complete">
          <Text>You have walked through all 8 lifecycle stages. Open a program from Programs to see the stages in action.</Text>
          <div><Button appearance="primary" onClick={() => go(1)}>Restart Training</Button></div>
        </Section>
      ) : (
        <Card style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>Step {step} of {STAGES.length}</Text>
          <Text size={700} weight="semibold">{stage.name}</Text>
          <Text>{stage.purpose}</Text>
          <div className={st.grid2}>
            <Section title="Owner"><Text>{stage.owners}</Text></Section>
            <Section title="Inputs"><Text>{INPUTS[stage.seq]}</Text></Section>
            <Section title="Completion checks"><Text>{stage.requirement}</Text><Text size={200} className={st.muted}>The Academy Manager performs the final completion of every stage.</Text></Section>
            <Section title="Next stage"><Text>{next ? `${next.seq}. ${next.name}` : "Program Completed"}</Text></Section>
          </div>
          <div className={st.row}>
            <Button disabled={step === 1} onClick={() => go(step - 1)}>Previous</Button>
            <Button appearance="primary" onClick={() => go(step < STAGES.length ? step + 1 : "done")}>Complete Step</Button>
            <Button appearance="subtle" onClick={() => go(1)}>Restart Training</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
