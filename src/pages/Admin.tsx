// Master data: the configurable value lists (categories, types, bodies…) used by Academy and Conference forms.
// Users, roles and permissions are managed by DevOps through Dataverse security roles, not in this app.
import { Button, Dropdown, Input, Option, Tab, TabList, Text, tokens } from "@fluentui/react-components";
import { Add24Regular } from "@fluentui/react-icons";
import { useState } from "react";
import { DataTable } from "../components/DataTable";
import { Loading, PageHeader, Section, StatusBadge, useAction, useStyles } from "../components/ui";
import { create, update, useTable } from "../lib/dv";
import { useRefreshAll } from "../lib/hooks";
import { choiceLabel, choiceOptions, choiceValue, type Rec } from "../lib/model";
import { RuleError } from "../lib/workflow";

// ---- Master Data ----------------------------------------------------------------
function MasterData({ fixed, title = "Value lists" }: { fixed?: string; title?: string }) {
  const s = useStyles();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const md = useTable("masterdata", { orderBy: ["amp_sortorder asc", "amp_name asc"] });
  // Venues, Sponsors and Instructors are retired: People and Venues pages replace them (decision 2026-12-16)
  const cats = choiceOptions("masterdatacategory").filter((c) => !["Venues", "Sponsors", "Instructors"].includes(c.label));
  const [picked, setCat] = useState(cats[0].value);
  const cat = fixed ? choiceValue("masterdatacategory", fixed) : picked;
  const [name, setName] = useState("");
  const [order, setOrder] = useState("");
  const rows = (md.data ?? []).filter((r) => r.amp_category === cat);

  const add = () => run(async () => {
    const val = name.trim();
    if (!val) throw new RuleError("Value is required");
    if (rows.some((r) => String(r.amp_name ?? "").trim().toLowerCase() === val.toLowerCase())) throw new RuleError("This master-data record already exists");
    await create("masterdata", { amp_name: val, amp_category: cat, amp_sortorder: order ? parseInt(order, 10) : rows.length + 1 });
    setName(""); setOrder("");
    await refresh();
  }, "Master-data record added");

  const toggle = (r: Rec) => run(async () => {
    await update("masterdata", r.amp_masterdataid, r.statecode === 0 ? { statecode: 1, statuscode: 2 } : { statecode: 0, statuscode: 1 });
    await refresh();
  }, r.statecode === 0 ? "Record deactivated" : "Record activated");

  return (
    <Section title={title} actions={fixed ? undefined :
      <Dropdown value={choiceLabel("masterdatacategory", cat)} selectedOptions={[String(cat)]} onOptionSelect={(_, d) => setCat(Number(d.optionValue))}>
        {cats.map((c) => <Option key={c.value} value={String(c.value)}>{`${c.label} (${(md.data ?? []).filter((r) => r.amp_category === c.value).length})`}</Option>)}
      </Dropdown>
    }>
      <div className={s.row}>
        <Input placeholder="New value" value={name} onChange={(_, d) => setName(d.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <Input placeholder="Sort order" type="number" value={order} style={{ width: 120 }} onChange={(_, d) => setOrder(d.value)} />
        <Button appearance="primary" icon={<Add24Regular />} disabled={busy} onClick={add}>Add</Button>
      </div>
      {md.isLoading ? <Loading /> : (
        <DataTable rows={rows} rowKey={(r) => r.amp_masterdataid} empty="No values in this category yet." columns={[
          { key: "amp_name", label: "Value" },
          { key: "amp_sortorder", label: "Sort order", sortValue: (r) => r.amp_sortorder ?? 0, render: (r) => r.amp_sortorder ?? "—" },
          { key: "st", label: "Status", render: (r) => <StatusBadge value={r.statecode === 0 ? "Active" : "Cancelled"} /> },
          { key: "x", label: "", render: (r) => <Button size="small" disabled={busy} onClick={() => toggle(r)}>{r.statecode === 0 ? "Deactivate" : "Activate"}</Button> },
        ]} />
      )}
    </Section>
  );
}

const TABS = [
  { key: "production", label: "Production items" },
  { key: "costs", label: "Cost categories" },
  { key: "lists", label: "All value lists" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

export function AdminPage() {
  const s = useStyles();
  const [tab, setTab] = useState<TabKey>("production");
  return (
    <div className={s.page}>
      <PageHeader title="Master data" subtitle="The value lists used in forms across Academy and Conference. Deactivate a value to hide it from new records; existing records keep it. People and venues have their own pages." />
      <TabList selectedValue={tab} onTabSelect={(_, d) => setTab(d.value as TabKey)}>
        {TABS.map((t) => <Tab key={t.key} value={t.key}>{t.label}</Tab>)}
      </TabList>
      {tab === "production" && <MasterData fixed="Product Types" title="Production items (product types)" />}
      {tab === "costs" && <MasterData fixed="Cost Categories" title="Cost categories" />}
      {tab === "lists" && <MasterData />}
    </div>
  );
}
