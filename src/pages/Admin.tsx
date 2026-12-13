import {
  Badge, Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, Tab, TabList, Text, Textarea, tokens,
} from "@fluentui/react-components";
import { Add24Regular, ArrowReset24Regular, Save24Regular, Star16Filled } from "@fluentui/react-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { DataTable } from "../components/DataTable";
import { Empty, Loading, PageHeader, Section, StatusBadge, useAction, useStyles } from "../components/ui";
import { POSITIONS } from "../lib/config";
import { create, update, useTable } from "../lib/dv";
import { useEntity } from "../lib/entity";
import { useSession } from "../lib/session";
import { useRefreshAll } from "../lib/hooks";
import { bind, choiceLabel, choiceOptions, choiceValue, entityOf, inEntity, lid, lname, type Rec } from "../lib/model";
import { RuleError } from "../lib/workflow";

const parseModules = (raw: unknown): number[] =>
  Array.isArray(raw) ? raw.map(Number) : typeof raw === "string" && raw ? raw.split(",").map(Number) : [];

// ---- Position Rules ----------------------------------------------------------
function PositionRules() {
  const s = useStyles();
  const qc = useQueryClient();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const { entity } = useEntity();
  const allPositions = useTable("position", { orderBy: ["amp_name asc"] });
  const positions = { ...allPositions, data: allPositions.data?.filter((p) => inEntity(p, entity)) };
  const [id, setId] = useState("");
  const pos = positions.data?.find((p) => p.amp_positionid === id);
  const [desc, setDesc] = useState("");
  const [mods, setMods] = useState<number[]>([]);
  const [actions, setActions] = useState("");
  useEffect(() => {
    if (!pos) return;
    setDesc(pos.amp_description ?? ""); setMods(parseModules(pos.amp_visiblemodules)); setActions(pos.amp_coreactions ?? "");
  }, [pos?.amp_positionid, pos?.modifiedon]);
  useEffect(() => { if (!id && positions.data?.length) setId(positions.data[0].amp_positionid); }, [positions.data]);

  const save = (payload: Rec, msg: string) => run(async () => {
    await update("position", id, payload);
    await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ["session"] })]);
  }, msg);

  const reset = () => {
    const d = POSITIONS.find((p) => p.name === pos?.amp_name);
    if (!d) { run(async () => { throw new RuleError("No default rule exists for this Position"); }); return; }
    save({ amp_description: d.description, amp_visiblemodules: d.modules.map((m) => choiceValue("module", m)).join(","), amp_coreactions: d.actions.join("\n"), amp_hasoverride: false }, "Position rule reset to default");
  };

  if (positions.isLoading) return <Loading />;
  return (
    <div className={s.grid2} style={{ gridTemplateColumns: "minmax(240px, 320px) 1fr" }}>
      <Section title="Positions">
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {(positions.data ?? []).map((p) => (
            <Button key={p.amp_positionid} appearance={p.amp_positionid === id ? "primary" : "subtle"} style={{ justifyContent: "flex-start", textAlign: "left" }} onClick={() => setId(p.amp_positionid)}>
              {p.amp_name}{p.amp_hasoverride ? " •" : ""}
            </Button>
          ))}
        </div>
        <Text size={100} style={{ color: tokens.colorNeutralForeground3 }}>• = edited (override active)</Text>
      </Section>
      {pos ? (
        <Section title={pos.amp_name} actions={<>
          {pos.amp_hasoverride && <Badge color="warning" appearance="tint">Override</Badge>}
          <Button icon={<ArrowReset24Regular />} disabled={busy} onClick={reset}>Reset Override</Button>
          <Button appearance="primary" icon={<Save24Regular />} disabled={busy}
            onClick={() => save({ amp_description: desc || null, amp_visiblemodules: mods.length ? mods.join(",") : null, amp_coreactions: actions || null, amp_hasoverride: true }, "Position rule saved")}>
            Save Position Rule
          </Button>
        </>}>
          <Field label="Description"><Textarea value={desc} onChange={(_, d) => setDesc(d.value)} rows={3} /></Field>
          <Field label="Visible modules">
            <Dropdown multiselect placeholder="Select modules" value={mods.map((m) => choiceLabel("module", m)).join(", ")} selectedOptions={mods.map(String)}
              onOptionSelect={(_, d) => setMods(d.selectedOptions.map(Number))}>
              {choiceOptions("module").map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
            </Dropdown>
          </Field>
          <Field label="Core actions" hint="One per line"><Textarea value={actions} onChange={(_, d) => setActions(d.value)} rows={8} /></Field>
          <div className={s.row}>
            <Badge appearance="outline">Can create program: {pos.amp_cancreateprogram ? "Yes" : "No"}</Badge>
            <Badge appearance="outline">Operations group: {pos.amp_isoperations ? "Yes" : "No"}</Badge>
            <Badge appearance="outline">Academy Manager: {pos.amp_ismanager ? "Yes" : "No"}</Badge>
          </div>
        </Section>
      ) : <Empty text="Select a Position." />}
    </div>
  );
}

// ---- Workflow Rules -------------------------------------------------------------
function WorkflowRules() {
  const { entity } = useEntity();
  const all = useTable("stagedefinition", { orderBy: ["amp_sequence asc"] });
  const stages = { ...all, data: all.data?.filter((d) => entityOf(d) === entity) };
  if (stages.isLoading) return <Loading />;
  return (
    <Section title="Workflow rules (read-only)">
      <DataTable rows={stages.data ?? []} rowKey={(r) => r.amp_stagedefinitionid} columns={[
        { key: "amp_sequence", label: "#", sortValue: (r) => r.amp_sequence },
        { key: "amp_name", label: "Stage" },
        { key: "amp_shortname", label: "Short name" },
        { key: "o", label: "Owners", render: (r) => r.amp_ownerpositions ?? "" },
        { key: "r", label: "Completion requirement", render: (r) => r.amp_requirement ?? "" },
        ...(entity === "Conference"
          ? [{ key: "p", label: "Requires", render: (r: Rec) => r.amp_prerequisites || "—" }, { key: "g", label: "Flags", render: (r: Rec) => [r.amp_isoptional && "Optional", r.amp_isongoing && "Ongoing"].filter(Boolean).join(", ") }]
          : [{ key: "n", label: "Next stage", render: (r: Rec) => lname(r, "nextstageid") || "Completed" }]),
      ]} />
    </Section>
  );
}

// ---- Master Data ----------------------------------------------------------------
function MasterData() {
  const s = useStyles();
  const refresh = useRefreshAll();
  const { busy, run } = useAction();
  const md = useTable("masterdata", { orderBy: ["amp_sortorder asc", "amp_name asc"] });
  const cats = choiceOptions("masterdatacategory");
  const [cat, setCat] = useState(cats[0].value);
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
    <Section title="Master data" actions={
      <Dropdown value={choiceLabel("masterdatacategory", cat)} selectedOptions={[String(cat)]} onOptionSelect={(_, d) => setCat(Number(d.optionValue))}>
        {cats.map((c) => <Option key={c.value} value={String(c.value)}>{`${c.label} (${(md.data ?? []).filter((r) => r.amp_category === c.value).length})`}</Option>)}
      </Dropdown>
    }>
      {choiceLabel("masterdatacategory", cat) === "Instructors" && (
        <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>Instructors are maintained in the Instructors directory; this category is kept for compatibility.</Text>
      )}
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

// ---- Employee Registry ------------------------------------------------------------
function EmployeeRegistry() {
  const refresh = useRefreshAll();
  const qc = useQueryClient();
  const { busy, run } = useAction();
  const profiles = useTable("employeeprofile", { orderBy: ["amp_name asc"] });
  const eps = useTable("employeeposition");
  const { entity } = useEntity();
  const session = useSession();
  const allPositions = useTable("position", { filter: "statecode eq 0", orderBy: ["amp_name asc"] });
  // The Academy Manager can hand out any Position (so the first Conference Manager can be appointed); otherwise the selected entity's.
  const positions = { ...allPositions, data: allPositions.data?.filter((p) => (session.isManager && entity === "Academy") || inEntity(p, entity)) };
  const [sel, setSel] = useState<Rec | null>(null);
  const [addPos, setAddPos] = useState("");

  const epsFor = (p: Rec) => (eps.data ?? []).filter((e) => lid(e, "userid") === lid(p, "userid") && e.statecode === 0);
  const selEps = sel ? epsFor(sel) : [];
  const after = async () => { await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ["session"] })]); };

  const add = () => run(async () => {
    if (!sel || !addPos) throw new RuleError("Select a Position to add");
    const existing = selEps.find((e) => lid(e, "positionid") === addPos);
    if (existing) {
      if (existing.amp_isactive) throw new RuleError("The employee already holds this Position");
      await update("employeeposition", existing.amp_employeepositionid, { amp_isactive: true });
    } else {
      const posName = positions.data?.find((p) => p.amp_positionid === addPos)?.amp_name ?? "";
      await create("employeeposition", {
        amp_name: `${sel.amp_name} · ${posName}`,
        ...bind("userid", "systemuser", lid(sel, "userid")!),
        ...bind("positionid", "position", addPos),
        amp_isprimary: selEps.filter((e) => e.amp_isactive).length === 0,
        amp_isactive: true,
      });
    }
    setAddPos("");
    await after();
  }, "Position added");

  const makePrimary = (ep: Rec) => run(async () => {
    if (!ep.amp_isactive) throw new RuleError("Activate the Position before making it primary");
    for (const e of selEps) if (e.amp_isprimary && e.amp_employeepositionid !== ep.amp_employeepositionid) await update("employeeposition", e.amp_employeepositionid, { amp_isprimary: false });
    await update("employeeposition", ep.amp_employeepositionid, { amp_isprimary: true });
    await after();
  }, "Primary Position updated");

  const toggleActive = (ep: Rec) => run(async () => {
    if (ep.amp_isactive && ep.amp_isprimary) throw new RuleError("Make another Position primary before deactivating the primary Position");
    await update("employeeposition", ep.amp_employeepositionid, { amp_isactive: !ep.amp_isactive });
    await after();
  }, ep.amp_isactive ? "Position deactivated" : "Position activated");

  if (profiles.isLoading || eps.isLoading) return <Loading />;
  return (
    <Section title="Employee registry">
      <DataTable rows={profiles.data ?? []} rowKey={(r) => r.amp_employeeprofileid} onRowClick={setSel} empty="No employees have signed in yet." columns={[
        { key: "amp_name", label: "Employee" },
        { key: "amp_employeenumber", label: "Employee ID" },
        { key: "d", label: "Department", render: (r) => choiceLabel("department", r.amp_department) },
        { key: "u", label: "User", render: (r) => lname(r, "userid") },
        { key: "j", label: "Job title", render: (r) => r.amp_jobtitle ?? "—" },
        { key: "p", label: "Positions", render: (r) => (
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {epsFor(r).filter((e) => e.amp_isactive).map((e) => (
              <Badge key={e.amp_employeepositionid} appearance={e.amp_isprimary ? "filled" : "outline"} icon={e.amp_isprimary ? <Star16Filled /> : undefined}>{lname(e, "positionid")}</Badge>
            ))}
          </div>
        ) },
      ]} />
      <Dialog open={!!sel} onOpenChange={(_, d) => !d.open && setSel(null)}>
        <DialogSurface style={{ maxWidth: 760, width: "95vw" }}>
          <DialogBody>
            <DialogTitle>{sel?.amp_name} — Positions</DialogTitle>
            <DialogContent>
              <DataTable rows={selEps} rowKey={(r) => r.amp_employeepositionid} empty="No Positions yet." columns={[
                { key: "p", label: "Position", render: (r) => lname(r, "positionid") },
                { key: "pr", label: "Primary", render: (r) => (r.amp_isprimary ? <Badge icon={<Star16Filled />}>Primary</Badge> : "") },
                { key: "a", label: "Status", render: (r) => <StatusBadge value={r.amp_isactive ? "Active" : "Cancelled"} /> },
                { key: "x", label: "", render: (r) => (
                  <div style={{ display: "flex", gap: 4 }}>
                    {!r.amp_isprimary && <Button size="small" disabled={busy} onClick={() => makePrimary(r)}>Make primary</Button>}
                    <Button size="small" disabled={busy} onClick={() => toggleActive(r)}>{r.amp_isactive ? "Deactivate" : "Activate"}</Button>
                  </div>
                ) },
              ]} />
              <div style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "flex-end" }}>
                <Field label="Add Position" style={{ flex: 1 }}>
                  <Dropdown placeholder="Select…" value={positions.data?.find((p) => p.amp_positionid === addPos)?.amp_name ?? ""} selectedOptions={[addPos]}
                    onOptionSelect={(_, d) => setAddPos(d.optionValue ?? "")}>
                    {(positions.data ?? []).map((p) => <Option key={p.amp_positionid} value={p.amp_positionid}>{p.amp_name}</Option>)}
                  </Dropdown>
                </Field>
                <Button appearance="primary" icon={<Add24Regular />} disabled={busy || !addPos} onClick={add}>Add</Button>
              </div>
            </DialogContent>
            <DialogActions><Button onClick={() => setSel(null)}>Close</Button></DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </Section>
  );
}

// ---- System -----------------------------------------------------------------------
function SystemInfo() {
  const s = useStyles();
  const rows: [string, string][] = [
    ["Environment", "DT New (9ce6fb09-5b63-e9f4-9185-b707b4b3425e)"],
    ["Dataverse URL", "https://org319b4ea9.crm4.dynamics.com/"],
    ["Solution", "AMP-Module (AMPModule), publisher prefix amp"],
    ["Data model", "47 custom tables (29 Academy + 18 shared Conference tables), standard User / Account / Contact; amp_entity separates Academy and Conference"],
    ["Application", "Power Apps code app (React + Fluent UI) using the Power Apps SDK"],
    ["Working week", "Sunday – Thursday"],
  ];
  const next = [
    "Security roles per Position group and one owner team per Position, so Dataverse enforces the same rules as the app.",
    "Column security profiles: Finance — PMB, Finance — Treasury, Manager decisions, Curriculum QA & Lock.",
    "Plug-ins for the cross-table gates: stage completion, readiness Go, delivery completion, assessment counts, one primary Position per employee.",
    "Power Automate: Approvals for Greenlight, Launch Go/No-Go, Readiness and Final Closure; Teams/email notifications for new assignments; nightly overdue reminders.",
    "Rollup / calculated columns: open follow-ups, interactions logged, open incidents, open actions, Is Overdue, Margin.",
    "SharePoint document management on Program for real file storage.",
  ];
  return (
    <div className={s.grid2}>
      <Section title="System">
        {rows.map(([k, val]) => (
          <div key={k} style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: 8 }}>
            <Text weight="semibold" size={200}>{k}</Text><Text size={200}>{val}</Text>
          </div>
        ))}
      </Section>
      <Section title="Production boundary">
        <Text size={200}>Permission checks currently run in the app. Recommended next steps from the data model:</Text>
        <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
          {next.map((n) => <li key={n}><Text size={200}>{n}</Text></li>)}
        </ul>
      </Section>
    </div>
  );
}

export function AdminPage() {
  const s = useStyles();
  const { entity } = useEntity();
  const [tab, setTab] = useState("positions");
  const body = useMemo(() => ({
    positions: <PositionRules />, workflow: <WorkflowRules />, master: <MasterData />, employees: <EmployeeRegistry />, system: <SystemInfo />,
  } as Record<string, React.ReactNode>)[tab], [tab, entity]);
  return (
    <div className={s.page}>
      <PageHeader title="Administration" subtitle={entity === "Conference" ? "Conference Manager — conference and shared Positions" : "Academy Manager only"} />
      <TabList selectedValue={tab} onTabSelect={(_, d) => setTab(d.value as string)}>
        <Tab value="positions">Position Rules</Tab>
        <Tab value="workflow">Workflow Rules</Tab>
        <Tab value="master">Master Data</Tab>
        <Tab value="employees">Employee Registry</Tab>
        <Tab value="system">System</Tab>
      </TabList>
      {body}
    </div>
  );
}

