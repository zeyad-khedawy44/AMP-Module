import { Button, Dropdown, Input, Link, MessageBar, MessageBarBody, Option } from "@fluentui/react-components";
import { Add24Regular, Delete24Regular, Open16Regular } from "@fluentui/react-icons";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { EntityDialog } from "../components/EntityForm";
import { Confirm, Loading, PageHeader, Section, Stat, fmtDate, useAction, useStyles } from "../components/ui";
import { remove, useTable } from "../lib/dv";
import { programLabel, useRefreshAll } from "../lib/hooks";
import { choiceLabel, choiceOptions, lid, lname, v, type Rec } from "../lib/model";
import { usePrograms } from "../lib/hooks";
import { ofEntity, useEntity, useIsManager } from "../lib/entity";
import { entityOf } from "../lib/model";

// Only list operational activities of the program chosen in the form.
const ACTIVITY_FILTER = { activityid: (r: Rec, vals: Record<string, any>) => !vals.programid || lid(r, "programid") === vals.programid.id };

export function DocumentsPage() {
  const s = useStyles();
  const refresh = useRefreshAll();
  const { run } = useAction();
  const [params, setParams] = useSearchParams();
  const docs = useTable("document", { filter: "statecode eq 0", orderBy: ["createdon desc"] });
  const { entity } = useEntity();
  const programs = usePrograms(entity, { filter: "statecode eq 0" });
  const stagesAll = useTable("stagedefinition", { filter: "statecode eq 0" });
  const stages = { ...stagesAll, data: (stagesAll.data ?? []).filter((d) => entityOf(d) === entity) };
  const progIds = useMemo(() => new Set((programs.data ?? []).map((p) => p.amp_programid)), [programs.data]);
  const [programId, setProgramId] = useState("");
  const [stageId, setStageId] = useState("");
  const [type, setType] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(params.get("new") === "1");
  const [edit, setEdit] = useState<Rec | null>(null);
  const [del, setDel] = useState<Rec | null>(null);

  const rows = useMemo(() => (docs.data ?? [])
    .filter((d) => progIds.has(lid(d, "programid")!))
    .filter((d) => !programId || lid(d, "programid") === programId)
    .filter((d) => !stageId || lid(d, "stagedefinitionid") === stageId)
    .filter((d) => type == null || d.amp_documenttype === type)
    .filter((d) => !search || JSON.stringify([d.amp_name, d.amp_notes]).toLowerCase().includes(search.toLowerCase())), [docs.data, programId, stageId, type, search, progIds]);
  const sortedStages = [...(stages.data ?? [])].sort((a, b) => v(a, "sequence") - v(b, "sequence"));
  const noPrograms = !programs.isLoading && (programs.data ?? []).length === 0;
  const closeAdd = () => { setAdding(false); if (params.get("new")) { params.delete("new"); setParams(params, { replace: true }); } };
  const ONLY = ["programid", "stagedefinitionid", "activityid", "documenttype", "name", "url", "notes"];

  return (
    <div className={s.page}>
      <PageHeader title="Documents" subtitle="Program document records (links to SharePoint or other locations)"
        actions={<Button appearance="primary" icon={<Add24Regular />} disabled={noPrograms} onClick={() => setAdding(true)}>Add Document</Button>} />
      {noPrograms && <MessageBar intent="warning"><MessageBarBody>Create a Program before adding a document</MessageBarBody></MessageBar>}
      <div className={s.grid}>
        <Stat label="Document records" value={docs.data?.length ?? 0} />
        <Stat label="Programs with documents" value={new Set((docs.data ?? []).map((d) => lid(d, "programid"))).size} />
        <Stat label="Added this month" value={(docs.data ?? []).filter((d) => String(d.createdon ?? "").slice(0, 7) === new Date().toISOString().slice(0, 7)).length} />
      </div>
      <Section title="Document records" actions={<>
        <Input placeholder="Search" value={search} onChange={(_, d) => setSearch(d.value)} />
        <Dropdown value={programId ? programLabel(programs.data?.find((p) => p.amp_programid === programId)) : "All programs"} selectedOptions={[programId]}
          onOptionSelect={(_, d) => setProgramId(d.optionValue ?? "")}>
          <Option value="">All programs</Option>
          {(programs.data ?? []).map((p) => <Option key={p.amp_programid} value={p.amp_programid} text={programLabel(p)}>{programLabel(p)}</Option>)}
        </Dropdown>
        <Dropdown value={stageId ? sortedStages.find((x) => x.amp_stagedefinitionid === stageId)?.amp_name : "All stages"} selectedOptions={[stageId]}
          onOptionSelect={(_, d) => setStageId(d.optionValue ?? "")}>
          <Option value="">All stages</Option>
          {sortedStages.map((x) => <Option key={x.amp_stagedefinitionid} value={x.amp_stagedefinitionid} text={x.amp_name}>{`${x.amp_sequence}. ${x.amp_name}`}</Option>)}
        </Dropdown>
        <Dropdown value={type == null ? "All types" : choiceLabel("documenttype", type)} selectedOptions={[type == null ? "" : String(type)]}
          onOptionSelect={(_, d) => setType(d.optionValue ? Number(d.optionValue) : null)}>
          <Option value="">All types</Option>
          {choiceOptions("documenttype").map((o) => <Option key={o.value} value={String(o.value)}>{o.label}</Option>)}
        </Dropdown>
      </>}>
        {docs.isLoading ? <Loading /> : (
          <DataTable rows={rows} rowKey={(r) => r.amp_documentid} onRowClick={setEdit} empty="No document records yet." columns={[
            { key: "n", label: "Document", render: (r) => r.amp_name, sortValue: (r) => r.amp_name ?? "" },
            { key: "t", label: "Type", render: (r) => choiceLabel("documenttype", r.amp_documenttype) },
            { key: "p", label: "Program", render: (r) => lname(r, "programid") },
            { key: "s", label: "Stage", render: (r) => lname(r, "stagedefinitionid") },
            { key: "a", label: "Activity", render: (r) => lname(r, "activityid") || "Program / stage level" },
            { key: "d", label: "Added", render: (r) => fmtDate(r.createdon), sortValue: (r) => r.createdon ?? "" },
            { key: "u", label: "Link", render: (r) => r.amp_url ? (
              <Link href={r.amp_url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>Open <Open16Regular /></Link>
            ) : "—" },
            { key: "x", label: "", render: (r) => (
              <Button size="small" appearance="subtle" icon={<Delete24Regular />} aria-label="Remove" onClick={(e) => { e.stopPropagation(); setDel(r); }} />
            ) },
          ]} />
        )}
      </Section>
      <EntityDialog open={adding} title="Add Document Record" table="document" only={ONLY} required={["programid"]} lookupFilters={ACTIVITY_FILTER} onClose={closeAdd} onSaved={() => refresh()} />
      <EntityDialog open={!!edit} title="Edit Document Record" table="document" record={edit ?? undefined} only={ONLY} required={["programid"]} lookupFilters={ACTIVITY_FILTER} onClose={() => setEdit(null)} onSaved={() => refresh()} />
      <Confirm open={!!del} title="Remove document record" danger confirmLabel="Remove"
        text={`Remove the document record "${del?.amp_name ?? ""}"? The linked file itself is not deleted.`}
        onClose={() => setDel(null)}
        onConfirm={() => { const d = del!; run(async () => { await remove("document", d.amp_documentid); await refresh(); }, "Document record removed"); }} />
    </div>
  );
}
