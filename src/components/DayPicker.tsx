// Month calendar where the user clicks the individual days to select (conference days are specific dates, not a range).
import { Button, Text, tokens } from "@fluentui/react-components";
import { ChevronLeft20Regular, ChevronRight20Regular } from "@fluentui/react-icons";
import { useState } from "react";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const WEEK = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"]; // week starts on Saturday (Egypt / KSA)

export function DayPicker({ value, onChange, disabled, locked = [] }: {
  value: string[]; onChange: (days: string[]) => void; disabled?: boolean;
  /** Days that cannot be removed (e.g. sessions or scans already use them). */
  locked?: string[];
}) {
  const first = value.length ? [...value].sort()[0] : undefined;
  const start = first ? new Date(`${first}T00:00:00`) : new Date();
  const [ym, setYm] = useState({ y: start.getFullYear(), m: start.getMonth() });
  const days = new Date(ym.y, ym.m + 1, 0).getDate();
  const lead = (new Date(ym.y, ym.m, 1).getDay() + 1) % 7; // Saturday = 0
  const selected = new Set(value);
  const toggle = (d: string) => {
    if (disabled) return;
    if (selected.has(d)) { if (!locked.includes(d)) onChange(value.filter((x) => x !== d)); }
    else onChange([...value, d].sort());
  };
  const move = (n: number) => setYm(({ y, m }) => { const t = new Date(y, m + n, 1); return { y: t.getFullYear(), m: t.getMonth() }; });
  const cell = { height: 34, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center" } as const;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, width: "100%", maxWidth: 380 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Button appearance="subtle" icon={<ChevronLeft20Regular />} onClick={() => move(-1)} aria-label="Previous month" />
        <Text weight="semibold">{new Date(ym.y, ym.m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Text>
        <Button appearance="subtle" icon={<ChevronRight20Regular />} onClick={() => move(1)} aria-label="Next month" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {WEEK.map((w) => <Text key={w} size={200} align="center" style={{ color: tokens.colorNeutralForeground3 }}>{w}</Text>)}
        {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = iso(ym.y, ym.m, i + 1);
          const on = selected.has(d);
          return (
            <button key={d} type="button" disabled={disabled} onClick={() => toggle(d)} aria-pressed={on}
              title={on && locked.includes(d) ? "Used by sessions or scans; cannot be removed" : undefined}
              style={{
                ...cell, border: `1px solid ${on ? tokens.colorBrandBackground : tokens.colorNeutralStroke2}`, cursor: disabled ? "default" : "pointer",
                background: on ? tokens.colorBrandBackground : tokens.colorNeutralBackground1, color: on ? tokens.colorNeutralForegroundOnBrand : tokens.colorNeutralForeground1,
                fontWeight: on ? 600 : 400, font: "inherit",
              }}>
              {i + 1}
            </button>
          );
        })}
      </div>
      <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
        {value.length ? `${value.length} day${value.length > 1 ? "s" : ""}: ${value.map((d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })).join(", ")}` : "Click the days of the conference."}
      </Text>
    </div>
  );
}
