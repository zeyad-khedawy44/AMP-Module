// Detail pages for people (instructors, speakers, sponsors, vendors, venue contacts, guests…) and venues.
// Each page shows the record's details and everything linked to it across Academy and Conference.
import { Badge, Button, Link, Text } from "@fluentui/react-components";
import { ArrowLeft24Regular, Edit24Regular, Open16Regular } from "@fluentui/react-icons";
import { useMemo, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { DataTable, type Column } from "../components/DataTable";
import { EntityDialog } from "../components/EntityForm";
import { Empty, Loading, PageHeader, Section, Stat, StatusBadge, fmtDate, fmtDateTime, useStyles } from "../components/ui";
import { eqId, useTable } from "../lib/dv";
import { useRefreshAll } from "../lib/hooks";
import { choiceLabel, entityOf, fmt, lid, lname, personTypes, type Rec } from "../lib/model";
import { KV } from "./conference/common";
import { formHide } from "./People";
import { isSharePointLink, SHAREPOINT_MSG } from "../lib/conference/engine";

const ACTIVE = "statecode eq 0";
const and = (f: string) => `${ACTIVE} and (${f})`;
const anyOf = (short: string, ids: string[]) => ids.map((id) => eqId(short, id)).join(" or ");
const dims = (w?: number, d?: number) => (w && d ? `${w} × ${d} m` : "");
const sumBy = (rows: Rec[], f: (r: Rec) => number) => rows.reduce((a, r) => a + f(r), 0);

/** Programs, keyed by id, to show their code, entity and status next to any linked record. */
function usePrograms() {
  const q = useTable("program", { select: ["amp_programid", "amp_name", "amp_programcode", "amp_entity", "amp_programstatus", "amp_startdate"] });
  return useMemo(() => new Map((q.data ?? []).map((p) => [p.amp_programid as string, p])), [q.data]);
}

function ProgramCell({ r, programs }: { r: Rec; programs: Map<string, Rec> }) {
  const nav = useNavigate();
  const id = lid(r, "programid");
  if (!id) return <>—</>;
  const p = programs.get(id);
  const label = p ? [p.amp_programcode, p.amp_name].filter(Boolean).join(" · ") : lname(r, "programid");
  return <Link onClick={(e) => { e.stopPropagation(); nav(`/programs/${id}`); }}>{label}</Link>;
}

/** Link to another detail page from inside a table (does not trigger the row click). */
export function RecordLink({ to, children }: { to?: string; children: ReactNode }) {
  const nav = useNavigate();
  if (!to || !children) return <>{children || "—"}</>;
  return <Link onClick={(e) => { e.stopPropagation(); nav(to); }}>{children}</Link>;
}

const programCols = (programs: Map<string, Rec>): Column<Rec>[] => [
  { key: "prog", label: "Program / conference", render: (r) => <ProgramCell r={r} programs={programs} />, sortValue: (r) => lname(r, "programid") },
  { key: "ent", label: "Entity", render: (r) => { const p = programs.get(lid(r, "programid") ?? ""); return p ? entityOf(p) : "—"; } },
];

function ActivitiesSection({ filter, programs }: { filter: string | null; programs: Map<string, Rec> }) {
  const visits = useTable("visit", { filter: filter ? and(filter) : ACTIVE, orderBy: ["amp_visitdate desc"] }, !!filter);
  const rows = visits.data ?? [];
  return (
    <Section title={`Activities (${rows.length})`}>
      {visits.isLoading && filter ? <Loading /> : (
        <DataTable rows={rows} rowKey={(r) => r.amp_visitid} max={15} empty="No activities logged yet." columns={[
          { key: "d", label: "Date", render: (r) => fmtDateTime(r.amp_visitdate), sortValue: (r) => r.amp_visitdate ?? "" },
          { key: "n", label: "Activity Objective/Outcome", render: (r) => r.amp_name },
          ...programCols(programs).slice(0, 1),
          { key: "t", label: "Type", render: (r) => fmt(r, "amp_visittype") || "—" },
          { key: "o", label: "Outcome", render: (r) => (fmt(r, "amp_activityoutcome") ? <StatusBadge value={fmt(r, "amp_activityoutcome")} /> : "—") },
          { key: "f", label: "Follow-up", render: (r) => fmtDate(r.amp_followupdate), sortValue: (r) => r.amp_followupdate ?? "" },
        ]} />
      )}
    </Section>
  );
}

function Back({ to, label }: { to: string; label: string }) {
  const nav = useNavigate();
  return <Button appearance="subtle" icon={<ArrowLeft24Regular />} onClick={() => nav(to)}>{label}</Button>;
}

const external = (url?: string) => {
  if (!url) return "";
  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  return <Link href={href} target="_blank" rel="noopener noreferrer">{url.replace(/^https?:\/\/(www\.)?/i, "")} <Open16Regular style={{ verticalAlign: "middle" }} /></Link>;
};

// ---- Person ---------------------------------------------------------------------------------------
export function PersonDetailPage() {
  const { id = "" } = useParams();
  const s = useStyles();
  const nav = useNavigate();
  const refresh = useRefreshAll();
  const [editing, setEditing] = useState(false);
  const programs = usePrograms();
  const person = useTable("person", { filter: `amp_personid eq ${id}` });
  const by = (short: string) => ({ filter: and(eqId(short, id)) });
  const faculty = useTable("programinstructor", by("personid"));
  const sessions = useTable("deliverysession", { ...by("personid"), orderBy: ["amp_start desc"] });
  const sponsorships = useTable("sponsorship", by("sponsorid"));
  const partners = useTable("partner", by("personid"));
  const venues = useTable("venue", by("contactpersonid"));
  const venueOptions = useTable("venueoption", by("contactpersonid"));
  const lines = useTable("budgetline", by("vendorid"));
  const quotes = useTable("quotation", by("vendorid"));
  const guests = useTable("guest", by("personid"));

  const p = person.data?.[0];
  const loading = [person, faculty, sponsorships, partners, venues, venueOptions, lines, quotes, guests, sessions].some((q) => q.isLoading);
  // Activities about this person, or about their program roles and sponsorships.
  const activityFilter = loading ? null : [eqId("personid", id),
    anyOf("programinstructorid", (faculty.data ?? []).map((r) => r.amp_programinstructorid)),
    anyOf("sponsorshipid", (sponsorships.data ?? []).map((r) => r.amp_sponsorshipid)),
    anyOf("venueoptionid", (venueOptions.data ?? []).map((r) => r.amp_venueoptionid)),
  ].filter(Boolean).join(" or ");

  if (person.isLoading) return <div className={s.page}><Loading /></div>;
  if (!p) return <div className={s.page}><Back to="/people" label="People" /><Empty text="This person was not found or has been deactivated." /></div>;

  const types = personTypes(p);
  const fac = faculty.data ?? [], spons = sponsorships.data ?? [], gst = guests.data ?? [];
  const confirmedFac = fac.filter((r) => ["Confirmed"].includes(fmt(r, "amp_confirmationstatus")) || fmt(r, "amp_selectionstatus") === "Selected");
  const confirmedSp = spons.filter((r) => fmt(r, "amp_sponsorshipstatus") === "Confirmed");
  const programIds = new Set([...fac, ...(sessions.data ?? []), ...spons, ...gst, ...(venueOptions.data ?? []), ...(lines.data ?? [])].map((r) => lid(r, "programid")).filter(Boolean));
  const has = (t: string) => types.includes(t);
  const isFaculty = types.some((t) => ["Instructor", "Speaker", "Board member", "Chair / Moderator"].includes(t));

  return (
    <div className={s.page}>
      <PageHeader eyebrow="Person" title={p.amp_name} subtitle={[p.amp_title, p.amp_organization, lname(p, "specialtyid")].filter(Boolean).join(" · ") || undefined}
        badge={<span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>{types.map((t) => <Badge key={t} appearance="tint" shape="rounded">{t}</Badge>)}</span>}
        actions={<><Back to="/people" label="People" /><Button appearance="primary" icon={<Edit24Regular />} onClick={() => setEditing(true)}>Edit</Button></>} />

      <div className={s.grid}>
        <Stat label="Programs and conferences" value={programIds.size} />
        {(isFaculty || fac.length > 0) && <Stat label="Roles confirmed" value={`${confirmedFac.length} / ${fac.length}`} />}
        {(isFaculty || (sessions.data ?? []).length > 0) && <Stat label="Sessions" value={(sessions.data ?? []).length} />}
        {(has("Sponsor") || spons.length > 0) && <Stat label="Sponsorships confirmed" value={`${confirmedSp.length} / ${spons.length}`} tone={confirmedSp.length ? "success" : undefined} />}
        {(has("Vendor") || (lines.data ?? []).length > 0) && <Stat label="Budget lines supplied" value={(lines.data ?? []).length} />}
        {gst.length > 0 && <Stat label="Trips and stays" value={gst.length} />}
      </div>

      <Section title="Details">
        <div className={s.formGrid}>
          <KV label="Email" value={p.amp_email ? <Link href={`mailto:${p.amp_email}`}>{p.amp_email}</Link> : ""} />
          <KV label="Phone" value={p.amp_phone ? <Link href={`tel:${p.amp_phone}`}>{p.amp_phone}</Link> : ""} />
          <KV label="LinkedIn" value={external(p.amp_linkedin)} />
          <KV label="Photo" value={p.amp_photourl ? <Link href={p.amp_photourl} target="_blank" rel="noopener noreferrer">Open photo (SharePoint) <Open16Regular style={{ verticalAlign: "middle" }} /></Link> : ""} />
          <KV label="Company / organization" value={p.amp_organization} />
          <KV label="Title" value={p.amp_title} />
          <KV label="Specialty" value={lname(p, "specialtyid")} />
          <KV label="Location" value={[p.amp_city, choiceLabel("country", p.amp_country)].filter(Boolean).join(", ")} />
          {has("Vendor") && <KV label="Vendor category" value={lname(p, "vendorcategoryid")} />}
          {types.some((t) => t === "Instructor" || t === "Speaker") && <>
            <KV label="Level" value={fmt(p, "amp_level")} />
            <KV label="Source" value={fmt(p, "amp_source")} />
            <KV label="Work schedule" value={fmt(p, "amp_workschedule")} />
            <KV label="Availability" value={fmt(p, "amp_availability") ? <StatusBadge value={fmt(p, "amp_availability")} /> : ""} />
            <KV label="Region" value={lname(p, "regionid")} />
            <KV label="Bank" value={[p.amp_bankname, p.amp_bankaccount].filter(Boolean).join(" · ")} />
            <KV label="IBAN" value={p.amp_iban} />
          </>}
        </div>
        {p.amp_bio && <><Text weight="semibold">Bio</Text><Text style={{ whiteSpace: "pre-wrap" }}>{p.amp_bio}</Text></>}
        {p.amp_notes && <Text style={{ whiteSpace: "pre-wrap" }}>{p.amp_notes}</Text>}
      </Section>

      {loading ? <Loading /> : <>
        {(isFaculty || fac.length > 0) && (
          <Section title={`Programs and conferences (${fac.length})`}>
            <DataTable rows={fac} rowKey={(r) => r.amp_programinstructorid} empty="Not on any program or conference yet." onRowClick={(r) => nav(`/programs/${lid(r, "programid")}`)} columns={[
              ...programCols(programs),
              { key: "role", label: "Role", render: (r) => fmt(r, "amp_role") || "Instructor" },
              { key: "st", label: "Status", render: (r) => <StatusBadge value={fmt(r, "amp_confirmationstatus") || fmt(r, "amp_selectionstatus")} /> },
              { key: "w", label: "Workshop", render: (r) => lname(r, "workshopid") || "—" },
              { key: "fee", label: "Fee", render: (r) => fmt(r, "amp_fee") || "—" },
              { key: "start", label: "Starts", render: (r) => fmtDate(programs.get(lid(r, "programid") ?? "")?.amp_startdate), sortValue: (r) => programs.get(lid(r, "programid") ?? "")?.amp_startdate ?? "" },
            ]} />
          </Section>
        )}
        {(sessions.data ?? []).length > 0 && (
          <Section title={`Sessions (${(sessions.data ?? []).length})`}>
            <DataTable rows={sessions.data ?? []} rowKey={(r) => r.amp_deliverysessionid} max={10} columns={[
              { key: "d", label: "Start", render: (r) => fmtDateTime(r.amp_start), sortValue: (r) => r.amp_start ?? "" },
              { key: "n", label: "Session", render: (r) => r.amp_name },
              ...programCols(programs).slice(0, 1),
              { key: "m", label: "Mode / hall", render: (r) => fmt(r, "amp_deliverymode") || r.amp_hall || lname(r, "venueid") || "—" },
              { key: "s", label: "Status", render: (r) => (fmt(r, "amp_sessionstatus") ? <StatusBadge value={fmt(r, "amp_sessionstatus")} /> : "—") },
            ]} />
          </Section>
        )}
        {(has("Sponsor") || spons.length > 0) && (
          <Section title={`Sponsorships (${spons.length})`}>
            <DataTable rows={spons} rowKey={(r) => r.amp_sponsorshipid} empty="No sponsorships yet." onRowClick={(r) => nav(`/programs/${lid(r, "programid")}`)} columns={[
              ...programCols(programs).slice(0, 1),
              { key: "st", label: "Status", render: (r) => <StatusBadge value={fmt(r, "amp_sponsorshipstatus")} /> },
              { key: "pk", label: "Package", render: (r) => lname(r, "sponsorpackageid") || "—" },
              { key: "a", label: "Amount", render: (r) => fmt(r, "amp_amount") || "—", sortValue: (r) => r.amp_amount ?? 0 },
              { key: "rc", label: "Received", render: (r) => fmt(r, "amp_amountreceived") || "—", sortValue: (r) => r.amp_amountreceived ?? 0 },
              { key: "c", label: "Confirmed on", render: (r) => fmtDate(r.amp_confirmedon) },
              { key: "b", label: "Booth", render: (r) => dims(r.amp_boothwidth, r.amp_boothdepth) || "—" },
            ]} />
          </Section>
        )}
        {(partners.data ?? []).length > 0 && (
          <Section title="Partner records">
            <DataTable rows={partners.data ?? []} rowKey={(r) => r.amp_partnerid} onRowClick={() => nav("/conf/board")} columns={[
              { key: "n", label: "Partner", render: (r) => r.amp_name },
              { key: "t", label: "Partner type", render: (r) => lname(r, "partnertypeid") || "—" },
              { key: "c", label: "City", render: (r) => [r.amp_city, fmt(r, "amp_country")].filter(Boolean).join(", ") || "—" },
              { key: "r", label: "Returning", render: (r) => (r.amp_isreturning ? "Yes" : "No") },
            ]} />
          </Section>
        )}
        {((venues.data ?? []).length > 0 || (venueOptions.data ?? []).length > 0 || has("Venue contact")) && (
          <Section title="Venue contact for">
            <DataTable rows={[...(venues.data ?? []).map((v) => ({ key: v.amp_venueid, venueId: v.amp_venueid, venue: v.amp_name, what: "Main contact", r: v })),
              ...(venueOptions.data ?? []).map((o) => ({ key: o.amp_venueoptionid, venueId: lid(o, "venueid"), venue: lname(o, "venueid") || o.amp_name, what: "Venue option", r: o }))]}
              rowKey={(x) => x.key} empty="Not the contact for any venue yet." onRowClick={(x) => x.venueId && nav(`/venues/${x.venueId}`)} columns={[
                { key: "v", label: "Venue", render: (x) => x.venue },
                { key: "w", label: "As", render: (x) => x.what },
                { key: "p", label: "Conference", render: (x) => (x.what === "Venue option" ? <ProgramCell r={x.r} programs={programs} /> : "—") },
                { key: "s", label: "Option status", render: (x) => (x.what === "Venue option" ? <StatusBadge value={fmt(x.r, "amp_optionstatus")} /> : "—") },
              ]} />
          </Section>
        )}
        {(has("Vendor") || (lines.data ?? []).length > 0 || (quotes.data ?? []).length > 0) && (
          <Section title="Supplied as vendor">
            <div className={s.grid}>
              <Stat label="Awarded quotations" value={`${(quotes.data ?? []).filter((q) => q.amp_awarded).length} / ${(quotes.data ?? []).length}`} />
              <Stat label="Lines done" value={(lines.data ?? []).filter((l) => l.amp_isdone).length} />
            </div>
            <DataTable rows={lines.data ?? []} rowKey={(r) => r.amp_budgetlineid} empty="No budget lines with this vendor yet." onRowClick={(r) => nav(`/programs/${lid(r, "programid")}`)} columns={[
              { key: "n", label: "Item", render: (r) => r.amp_name },
              ...programCols(programs).slice(0, 1),
              { key: "c", label: "Category", render: (r) => lname(r, "costcategoryid") || "—" },
              { key: "b", label: "Budget", render: (r) => fmt(r, "amp_budgetamount") || "—", sortValue: (r) => r.amp_budgetamount ?? 0 },
              { key: "a", label: "Actual", render: (r) => fmt(r, "amp_actualamount") || "—", sortValue: (r) => r.amp_actualamount ?? 0 },
              { key: "s", label: "Status", render: (r) => <StatusBadge value={fmt(r, "amp_linestatus")} /> },
            ]} />
          </Section>
        )}
        {gst.length > 0 && (
          <Section title={`Travel and stays (${gst.length})`}>
            <DataTable rows={gst} rowKey={(r) => r.amp_guestid} onRowClick={(r) => nav(`/programs/${lid(r, "programid")}`)} columns={[
              ...programCols(programs).slice(0, 1),
              { key: "r", label: "Role", render: (r) => fmt(r, "amp_role") || "—" },
              { key: "a", label: "Arrival", render: (r) => fmtDate(r.amp_arrival), sortValue: (r) => r.amp_arrival ?? "" },
              { key: "d", label: "Departure", render: (r) => fmtDate(r.amp_departure) },
              { key: "h", label: "Hotel", render: (r) => <RecordLink to={lid(r, "hotelid") && `/venues/${lid(r, "hotelid")}`}>{lname(r, "hotelid")}</RecordLink> },
              { key: "t", label: "Ticket", render: (r) => (fmt(r, "amp_ticketstatus") ? <StatusBadge value={fmt(r, "amp_ticketstatus")} /> : "—") },
            ]} />
          </Section>
        )}
        <ActivitiesSection filter={activityFilter} programs={programs} />
      </>}

      {editing && <EntityDialog open title={`Edit ${p.amp_name}`} table="person" record={p} hide={formHide(types)} onClose={() => setEditing(false)} onSaved={() => refresh()}
        extraValidate={(vals) => (vals.photourl && !isSharePointLink(vals.photourl) ? `Photo: ${SHAREPOINT_MSG}` : undefined)} />}
    </div>
  );
}

// ---- Venue ----------------------------------------------------------------------------------------
export function VenueDetailPage() {
  const { id = "" } = useParams();
  const s = useStyles();
  const nav = useNavigate();
  const refresh = useRefreshAll();
  const [editing, setEditing] = useState(false);
  const programs = usePrograms();
  const venue = useTable("venue", { filter: `amp_venueid eq ${id}` });
  const options = useTable("venueoption", { filter: and(eqId("venueid", id)) });
  const stays = useTable("guest", { filter: and(eqId("hotelid", id)), orderBy: ["amp_arrival desc"] });
  const sessions = useTable("deliverysession", { filter: and(eqId("venueid", id)), orderBy: ["amp_start desc"] });
  const v = venue.data?.[0];
  const opts = options.data ?? [];

  // Everyone who is a contact for this venue: its main contact and the contact of each venue option.
  const contactIds = useMemo(() => [...new Set([lid(v, "contactpersonid"), ...opts.map((o) => lid(o, "contactpersonid"))].filter(Boolean) as string[])], [v, opts]);
  const contacts = useTable("person", { filter: contactIds.length ? and(contactIds.map((c) => `amp_personid eq ${c}`).join(" or ")) : ACTIVE }, contactIds.length > 0);
  const activityFilter = options.isLoading ? null : [eqId("venueid", id), anyOf("venueoptionid", opts.map((o) => o.amp_venueoptionid))].filter(Boolean).join(" or ");

  if (venue.isLoading) return <div className={s.page}><Loading /></div>;
  if (!v) return <div className={s.page}><Back to="/venues" label="Venues" /><Empty text="This venue was not found or has been deactivated." /></div>;

  const agreed = opts.filter((o) => fmt(o, "amp_optionstatus") === "Agreed");
  const confIds = new Set(opts.map((o) => lid(o, "programid")).filter(Boolean));
  const nights = sumBy(stays.data ?? [], (g) => Number(g.amp_nights ?? 0));
  const isHotel = /hotel/i.test(fmt(v, "amp_venuetype"));
  const sockets = (() => { try { const a = JSON.parse(v.amp_sockets ?? "[]"); return Array.isArray(a) ? a.length : 0; } catch { return 0; } })();
  const contactRole = (pid: string) => [
    lid(v, "contactpersonid") === pid && "Main contact",
    ...opts.filter((o) => lid(o, "contactpersonid") === pid).map((o) => `Contact for ${programs.get(lid(o, "programid") ?? "")?.amp_name ?? lname(o, "programid") ?? "a conference"}`),
  ].filter(Boolean).join("; ");

  return (
    <div className={s.page}>
      <PageHeader eyebrow={fmt(v, "amp_venuetype") || "Venue"} title={v.amp_name}
        subtitle={[v.amp_address, v.amp_city, choiceLabel("country", v.amp_country)].filter(Boolean).join(", ") || undefined}
        actions={<><Back to="/venues" label="Venues" /><Button appearance="primary" icon={<Edit24Regular />} onClick={() => setEditing(true)}>Edit</Button></>} />

      <div className={s.grid}>
        <Stat label="Conferences considered" value={confIds.size} />
        <Stat label="Agreed as venue" value={agreed.length} tone={agreed.length ? "success" : undefined} />
        {(isHotel || (stays.data ?? []).length > 0) && <Stat label="Guest stays" value={(stays.data ?? []).length} hint={nights ? `${nights} nights` : undefined} />}
        <Stat label="Contacts" value={contactIds.length} />
      </div>

      <Section title="Details">
          <div className={s.formGrid}>
            <KV label="Type" value={fmt(v, "amp_venuetype")} />
            <KV label="Phone" value={v.amp_phone ? <Link href={`tel:${v.amp_phone}`}>{v.amp_phone}</Link> : ""} />
            <KV label="Email" value={v.amp_email ? <Link href={`mailto:${v.amp_email}`}>{v.amp_email}</Link> : ""} />
            <KV label="Address" value={v.amp_address} />
            <KV label="Hall" value={dims(v.amp_hallwidth, v.amp_halldepth)} />
            <KV label="Exhibition area" value={dims(v.amp_expowidth, v.amp_expodepth)} />
            <KV label="Power sockets mapped" value={sockets || ""} />
          </div>
          {v.amp_powernotes && <KV label="Power socket notes" value={<span style={{ whiteSpace: "pre-wrap" }}>{v.amp_powernotes}</span>} />}
          {v.amp_notes && <KV label="Notes" value={<span style={{ whiteSpace: "pre-wrap" }}>{v.amp_notes}</span>} />}
        </Section>
        <Section title={`Contacts (${contactIds.length})`}>
          {contacts.isLoading && contactIds.length ? <Loading /> : (
            <DataTable rows={contacts.data && contactIds.length ? contacts.data : []} rowKey={(r) => r.amp_personid} empty="No contact person yet. Select Edit to set the main contact."
              onRowClick={(r) => nav(`/people/${r.amp_personid}`)} columns={[
                { key: "n", label: "Name", render: (r) => r.amp_name },
                { key: "r", label: "Role", render: (r) => contactRole(r.amp_personid) },
                { key: "e", label: "Email", render: (r) => (r.amp_email ? <Link href={`mailto:${r.amp_email}`} onClick={(e) => e.stopPropagation()}>{r.amp_email}</Link> : "—") },
                { key: "p", label: "Phone", render: (r) => r.amp_phone ?? "—" },
              ]} />
          )}
        </Section>

      <Section title={`Conferences using this venue (${opts.length})`}>
        {options.isLoading ? <Loading /> : (
          <DataTable rows={opts} rowKey={(r) => r.amp_venueoptionid} empty="No conference has considered this venue yet." onRowClick={(r) => nav(`/programs/${lid(r, "programid")}`)} columns={[
            ...programCols(programs).slice(0, 1),
            { key: "st", label: "Option status", render: (r) => <StatusBadge value={fmt(r, "amp_optionstatus")} /> },
            { key: "d", label: "Starts", render: (r) => fmtDate(programs.get(lid(r, "programid") ?? "")?.amp_startdate), sortValue: (r) => programs.get(lid(r, "programid") ?? "")?.amp_startdate ?? "" },
            { key: "pr", label: "Price", render: (r) => fmt(r, "amp_price") || "—", sortValue: (r) => r.amp_price ?? 0 },
            { key: "h", label: "Hall", render: (r) => dims(r.amp_hallwidth, r.amp_halldepth) || "—" },
            { key: "e", label: "Exhibition", render: (r) => dims(r.amp_expowidth, r.amp_expodepth) || "—" },
            { key: "c", label: "Contact", render: (r) => <RecordLink to={lid(r, "contactpersonid") && `/people/${lid(r, "contactpersonid")}`}>{lname(r, "contactpersonid")}</RecordLink> },
          ]} />
        )}
      </Section>

      {(isHotel || (stays.data ?? []).length > 0) && (
        <Section title={`Guest stays (${(stays.data ?? []).length})`}>
          <DataTable rows={stays.data ?? []} rowKey={(r) => r.amp_guestid} empty="No guests booked here yet." onRowClick={(r) => nav(`/programs/${lid(r, "programid")}`)} columns={[
            { key: "g", label: "Guest", render: (r) => <RecordLink to={lid(r, "personid") && `/people/${lid(r, "personid")}`}>{lname(r, "personid") || r.amp_name}</RecordLink> },
            ...programCols(programs).slice(0, 1),
            { key: "a", label: "Arrival", render: (r) => fmtDate(r.amp_arrival), sortValue: (r) => r.amp_arrival ?? "" },
            { key: "d", label: "Departure", render: (r) => fmtDate(r.amp_departure) },
            { key: "n", label: "Nights", render: (r) => r.amp_nights ?? "—" },
            { key: "rt", label: "Room", render: (r) => lname(r, "roomtypeid") || "—" },
          ]} />
        </Section>
      )}

      {(sessions.data ?? []).length > 0 && (
        <Section title={`Sessions held here (${(sessions.data ?? []).length})`}>
          <DataTable rows={sessions.data ?? []} rowKey={(r) => r.amp_deliverysessionid} max={10} columns={[
            { key: "d", label: "Start", render: (r) => fmtDateTime(r.amp_start), sortValue: (r) => r.amp_start ?? "" },
            { key: "n", label: "Session", render: (r) => r.amp_name },
            ...programCols(programs).slice(0, 1),
            { key: "h", label: "Hall", render: (r) => r.amp_hall || "—" },
          ]} />
        </Section>
      )}

      <ActivitiesSection filter={activityFilter} programs={programs} />

      {editing && <EntityDialog open title={`Edit ${v.amp_name}`} table="venue" record={v} onClose={() => setEditing(false)} onSaved={() => refresh()} />}
    </div>
  );
}
