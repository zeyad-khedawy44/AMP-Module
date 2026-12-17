// Venues: one table for every venue and hotel used by Academy and Conference (decision 2026-12-16).
import { Button } from "@fluentui/react-components";
import { Add24Regular } from "@fluentui/react-icons";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { emptyText, useFilters } from "../components/FilterPane";
import { EntityDialog } from "../components/EntityForm";
import { Loading, PageHeader, Section, Stat, useStyles } from "../components/ui";
import { useTable } from "../lib/dv";
import { useRefreshAll } from "../lib/hooks";
import { choiceLabel, isVenueType, lid, lname, type Rec } from "../lib/model";

const dims = (w?: number, d?: number) => (w && d ? `${w} × ${d} m` : "—");

export function VenuesPage() {
  const s = useStyles();
  const refresh = useRefreshAll();
  const venues = useTable("venue", { filter: "statecode eq 0", orderBy: ["amp_name asc"] });
  const options = useTable("venueoption", { filter: "statecode eq 0", select: ["amp_venueoptionid", "_amp_venueid_value", "amp_optionstatus"] });
  const sessions = useTable("deliverysession", { filter: "statecode eq 0", select: ["amp_deliverysessionid", "_amp_venueid_value"] });
  const [adding, setAdding] = useState(false);
  const nav = useNavigate();
  const all = venues.data ?? [];

  const used = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of [...(options.data ?? []), ...(sessions.data ?? [])]) { const id = lid(r, "venueid"); if (id) m.set(id, (m.get(id) ?? 0) + 1); }
    return m;
  }, [options.data, sessions.data]);
  const filters = useFilters<Rec>("venues", all, [
    { key: "type", label: "Type", value: (r) => choiceLabel("venuetype", r.amp_venuetype) },
    { key: "country", label: "Country", value: (r) => choiceLabel("country", r.amp_country) },
    { key: "city", label: "City", value: (r) => r.amp_city },
    { key: "expo", label: "Exhibition area", value: (r) => (r.amp_expowidth && r.amp_expodepth ? "Has exhibition area" : "No exhibition area") },
    { key: "used", label: "Usage", value: (r) => (used.get(r.amp_venueid) ? "Used" : "Not used yet") },
  ], (r) => [r.amp_name, r.amp_city, r.amp_address, lname(r, "contactpersonid")].join(" "), { placeholder: "Search name, city, address" });
  const rows = filters.rows;

  return (
    <div className={s.page}>
      <PageHeader title="Venues" subtitle="All venues and hotels. Conferences pick their venue options and guest hotels from here; Academy sessions and logistics use the same list."
        actions={<Button appearance="primary" icon={<Add24Regular />} onClick={() => setAdding(true)}>Add venue</Button>} />
      <div className={s.grid}>
        <Stat label="Venues" value={all.filter((r) => isVenueType(r, "Venue")).length} />
        <Stat label="Hotels" value={all.filter((r) => isVenueType(r, "Hotel")).length} />
        <Stat label="With exhibition area" value={all.filter((r) => r.amp_expowidth && r.amp_expodepth).length} />
      </div>
      <Section title="Venue list">
        {filters.pane}
        {venues.isLoading ? <Loading /> : (
          <DataTable rows={rows} rowKey={(r) => r.amp_venueid} onRowClick={(r) => nav(`/venues/${r.amp_venueid}`)} empty={emptyText(filters.active, "No venues yet. Select Add venue.")} columns={[
            { key: "amp_name", label: "Name" },
            { key: "t", label: "Type", render: (r) => choiceLabel("venuetype", r.amp_venuetype) || "—" },
            { key: "c", label: "City", render: (r) => [r.amp_city, choiceLabel("country", r.amp_country)].filter(Boolean).join(", ") || "—" },
            { key: "p", label: "Contact person", render: (r) => lname(r, "contactpersonid") || "—" },
            { key: "ph", label: "Phone", render: (r) => r.amp_phone ?? "—" },
            { key: "h", label: "Hall", render: (r) => dims(r.amp_hallwidth, r.amp_halldepth) },
            { key: "e", label: "Exhibition area", render: (r) => dims(r.amp_expowidth, r.amp_expodepth) },
            { key: "u", label: "Used", sortValue: (r) => used.get(r.amp_venueid) ?? 0, render: (r) => used.get(r.amp_venueid) ?? 0 },
          ]} />
        )}
      </Section>
      {adding && <EntityDialog open title="Add venue" table="venue" onClose={() => setAdding(false)} onSaved={() => refresh()}
        labels={{ name: "Venue name" }}
        extraValidate={(v) => (all.some((r) => r.amp_name?.trim().toLowerCase() === String(v.name ?? "").trim().toLowerCase()) ? "A venue with this name already exists." : undefined)} />}
    </div>
  );
}
