import { Button, Dropdown, Input, Link, MessageBar, MessageBarBody, Option } from "@fluentui/react-components";
import { Add24Regular, Delete24Regular, Open16Regular } from "@fluentui/react-icons";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DataTable } from "../components/DataTable";
import { emptyText, useFilters } from "../components/FilterPane";
import { EntityDialog } from "../components/EntityForm";
import { Confirm, Loading, PageHeader, Section, Stat, fmtDate, useAction, useStyles } from "../components/ui";
import { remove, useTable } from "../lib/dv";
import { programLabel, useRefreshAll } from "../lib/hooks";
import { choiceLabel, choiceOptions, lid, lname, v, type Rec } from "../lib/model";
import { usePrograms } from "../lib/hooks";
import { useEntity } from "../lib/entity";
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
  const [adding, setAdding] = useState(params.get("new") === "1");
  const [edit, setEdit] = useState<Rec | null>(null);
  const [del, setDel] = useState<Rec | null>(null);

  const mine = useMemo(() => (docs.data ?? []).filter((d) => progIds.has(lid(d, "programid")!)), [docs.data, progIds]);
  const filters = useFilters<Rec>(`documents:${entity}`, mine, [
    { key: "program", label: "Program", value: (r) => lname(r, "programid") },
    { key: "stage", label: "Stage", value: (r) => lname(r, "stagedefinitionid") },
    { key: "type", label: "Type", value: (r) => choiceLabel("documenttype", r.amp_documenttype) },
    { key: "link", label: "Link", value: (r) => (r.amp_url ? "Has link" : "No link") },
    { key: "added", label: "Added", kind: "date", value: (r) => r.createdon },
  ], (r) => [r.amp_name, r.amp_notes, lname(r, "programid")].join(" "), { placeholder: "Search document name or notes" });
  const rows = filters.rows;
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
      <Section title="Document records">
        {filters.pane}
        {docs.isLoading ? <Loading /> : (
          <DataTable rows={rows} rowKey={(r) => r.amp_documentid} onRowClick={setEdit} empty={emptyText(filters.active, "No document records yet.")} columns={[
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
