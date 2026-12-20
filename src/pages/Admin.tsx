// Master data: the configurable value lists (categories, types, bodies…) used by Academy and Conference forms.
// Users, roles and permissions are managed by DevOps through Dataverse security roles, not in this app.
import { Button, Dropdown, Input, Option, Tab, TabList, Text, tokens } from "@fluentui/react-components";
import { Add24Regular } from "@fluentui/react-icons";
import { useState } from "react";
import { DataTable } from "../components/DataTable";
import { Loading, PageHeader, Section, StatusBadge, useAction, useStyles } from "../components/ui";
import { create, update, useTable } from "../lib/dv";
import { useRefreshAll } from "../lib/hooks";
import { choiceLabel, choiceOptions, choiceValue, v, type Rec } from "../lib/model";
import { RuleError } from "../lib/workflow";
import { STAGE_DOC_TYPES } from "../lib/conference/config";
import { useConfRef } from "./conference/common";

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

/** R1: which countries each employee may see. Empty = every country. The app filters by this; Dataverse business units / teams (DevOps) enforce it elsewhere. */
function CountryAccess() {
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const profiles = useTable("employeeprofile", { filter: "statecode eq 0", orderBy: ["amp_name asc"] });
  const countries = choiceOptions("country");
  const sel = (r: Rec) => String(r.amp_countryaccess ?? "").split(",").filter(Boolean);
  return (
    <Section title="Country access">
      <Text size={200}>Choose the countries each person may see. Leave it empty to see every country (for example, managers who work across Egypt and KSA).</Text>{/* TODO(BIZ): list of cross-country users from Dr. Hossam */}
      {profiles.isLoading ? <Loading /> : (
        <DataTable<Rec> rows={profiles.data ?? []} rowKey={(r) => r.amp_employeeprofileid} empty="No employee profiles yet."
          columns={[
            { key: "n", label: "Employee", render: (r) => r.amp_name },
            { key: "d", label: "Department", render: (r) => choiceLabel("department", r.amp_department) || "—" },
            { key: "c", label: "Countries", render: (r) => (
              <Dropdown multiselect size="small" disabled={busy} placeholder="All countries" style={{ minWidth: 200 }}
                value={sel(r).map((x) => choiceLabel("country", Number(x))).join(", ")} selectedOptions={sel(r)}
                onOptionSelect={(_, d) => run(async () => {
                  await update("employeeprofile", r.amp_employeeprofileid, { amp_countryaccess: d.selectedOptions.length ? d.selectedOptions.join(",") : null });
                  await refresh();
                }, "Country access saved — it applies at the person's next sign-in")}>
                {countries.map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
              </Dropdown>
            ) },
          ]} />
      )}
    </Section>
  );
}

/** Conference R6: the document types each stage offers. Empty = the default list. */
function StageDocTypes() {
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const { ref, loading } = useConfRef();
  const all = choiceOptions("documenttype").map((o) => o.label);
  const own = (d: Rec) => String(d.amp_documenttypes ?? "").split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
  const save = (d: Rec, labels: string[]) => run(async () => {
    await update("stagedefinition", d.amp_stagedefinitionid, { amp_documenttypes: labels.length ? labels.join("; ") : null });
    await refresh();
  }, "Document types saved");
  return (
    <Section title="Document types per conference stage">
      <Text size={200}>Each stage offers only the document types chosen here. Leave a stage empty to use its default list. Documents are always saved as SharePoint links.</Text>{/* TODO(BIZ) D1: confirm the lists */}
      {loading || !ref ? <Loading /> : (
        <DataTable<Rec> rows={ref.stages} rowKey={(r) => r.amp_stagedefinitionid} empty="The conference stages are not configured yet."
          columns={[
            { key: "s", label: "Stage", render: (r) => `${v(r, "sequence")}. ${r.amp_name}` },
            { key: "t", label: "Document types", render: (r) => {
              const sel = own(r).length ? own(r) : STAGE_DOC_TYPES[v(r, "sequence")] ?? [];
              return (
                <Dropdown multiselect size="small" disabled={busy} style={{ minWidth: 320 }} value={sel.join(", ")} selectedOptions={sel}
                  onOptionSelect={(_, d) => save(r, d.selectedOptions)}>
                  {all.map((l) => <Option key={l} value={l}>{l}</Option>)}
                </Dropdown>
              );
            } },
            { key: "d", label: "", render: (r) => (own(r).length ? <Button size="small" disabled={busy} onClick={() => save(r, [])}>Use default</Button> : <Text size={200}>Default</Text>) },
          ]} />
      )}
    </Section>
  );
}

const TABS = [
  { key: "production", label: "Production items" },
  { key: "costs", label: "Cost categories" },
  { key: "accreditation", label: "Accreditation types" },
  { key: "stagedocs", label: "Document types per stage" },
  { key: "lists", label: "All value lists" },
  { key: "countries", label: "Country access" },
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
      {tab === "accreditation" && <MasterData fixed="Accreditation Types" title="Accreditation types (add or disable; types are never deleted)" />}
      {tab === "stagedocs" && <StageDocTypes />}
      {tab === "lists" && <MasterData />}
      {tab === "countries" && <CountryAccess />}
    </div>
  );
}
