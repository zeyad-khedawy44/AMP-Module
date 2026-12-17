// Stage rail shared by the Academy program and the Conference workspaces: one card per stage, wrapping to new rows.
export interface RailStage { seq: number; name: string; status: string; pct: number; note?: string; title?: string; mark?: string }

const TONE: Record<string, string> = { Completed: "done", Active: "active", Upcoming: "upcoming", "N/A": "na", Monitoring: "active" };

export function StageRail({ stages, selected, onSelect }: { stages: RailStage[]; selected: number; onSelect: (seq: number) => void }) {
  return (
    <nav className="stage-rail" aria-label="Stages" style={{ ["--cols" as string]: stages.length <= 8 ? stages.length : Math.ceil(stages.length / 2) }}>
      {stages.map((s) => {
        const tone = TONE[s.status] ?? "upcoming";
        return (
          <button key={s.seq} type="button" className={`stage-card is-${tone}${selected === s.seq ? " is-selected" : ""}`}
            onClick={() => onSelect(s.seq)} title={s.title ?? s.name} aria-current={selected === s.seq ? "step" : undefined}>
            <span className="stage-num">{s.mark ?? (tone === "done" ? "✓" : s.seq)}</span>
            <span className="stage-text">
              <span className="stage-name">{s.name}</span>
              <span className="stage-status">{s.status || "—"}{s.note ? `\u00a0· ${s.note}` : ""}</span>
            </span>
            <span className="stage-bar"><span style={{ width: `${Math.max(0, Math.min(100, s.pct))}%` }} /></span>
          </button>
        );
      })}
    </nav>
  );
}
