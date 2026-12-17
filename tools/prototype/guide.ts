// Stakeholder prototype only: the guided tour, the user guide panel and the demo controls.
// Plain DOM (no React) so it sits on top of the real app without touching its code.
import { CONF_STAGES } from "../../src/lib/conference/config";
import { getClient, resetDb } from "./mock-data";

const db = getClient();
const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T & Element>(sel) as unknown as T | null;
const h = (tag: string, attrs: Record<string, string> = {}, html = "") => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.innerHTML = html; return e; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

async function programId(name: string) {
  const r = await db.retrieveMultipleRecordsAsync("amp_programs", { filter: `amp_name eq '${name.replace(/'/g, "''")}'` });
  return (r.data as any[])[0]?.amp_programid as string | undefined;
}
function go(path: string) { if (location.hash !== `#${path}`) location.hash = `#${path}`; }
/** The element whose text is exactly `text` (inside the page), lifted to its button, link, tab or row. */
function byText(text: string, scope = "#main-content", lift = "button, a, [role=tab], tr, [role=row]") {
  const all = Array.from(document.querySelectorAll<HTMLElement>(`${scope} *`)).filter((e) => e.offsetParent !== null || e.getClientRects().length);
  const exact = all.filter((e) => (e.textContent ?? "").trim() === text);
  const deepest = exact.find((e) => !Array.from(e.children).some((c) => (c.textContent ?? "").trim() === text)) ?? exact[0];
  return (deepest?.closest(lift) as HTMLElement | null) ?? deepest ?? null;
}
function rowWith(text: string) {
  return Array.from(document.querySelectorAll<HTMLElement>("#main-content tr, #main-content [role=row]")).find((r) => (r.textContent ?? "").includes(text)) ?? null;
}
async function waitFor(fn: () => Element | null, ms = 5000) {
  const t = Date.now();
  while (Date.now() - t < ms) { const e = fn(); if (e) return e; await sleep(120); }
  return null;
}

// ---- Tour ----------------------------------------------------------------------------------------
interface Step { title: string; body: string; route?: () => Promise<string | undefined> | string; target?: () => Element | null; before?: () => Promise<void> | void; wide?: boolean }
const PAIN = "Pain Medicine Conference";
const steps: Step[] = [
  { title: "Welcome to the Conference prototype", wide: true, route: () => "/conferences",
    body: `This is the <b>Conference part</b> of the Andalusia Work Management System, with the same screens and rules as the real app.<br><br>
      All data is <b>invented demo data</b>: six conferences at different points of their life, from a partner's first Yes to the financial close.
      You can click, add and change anything. Changes stay in <b>this browser</b> only; use <b>Reset demo</b> to start again.<br><br>
      This tour takes about 3 minutes. Use <b>Next</b>, or close it and open it again from the <b>Tour</b> button at the bottom right.` },
  { title: "The menu", target: () => $(".side-nav"),
    body: "Every module of the Conference side. <b>Workspace</b>: Conferences, Board, My Tasks and Planner. <b>Operations</b>: People, Venues, Registration, Scanner and Schedule. <b>Finance</b>: Budget & costs. <b>Settings</b>: Master data (the value lists)." },
  { title: "1 · Board — potential clients", route: () => "/conf/board", target: () => $("[role=tablist]", document.querySelector("#main-content") ?? document),
    body: "Every conference starts here. Partners are doctors, boards, societies, associations and universities in Egypt and KSA. <b>Acquisition</b> lists new clients to win; <b>Retention</b> lists existing clients to keep. Each call, meeting or email is logged as an activity with an outcome: <b>Yes</b>, <b>No</b> or <b>Follow-up</b>." },
  { title: "A partner said Yes", route: () => "/conf/board", target: () => rowWith("Dr. Laila Hassan"),
    body: "Dr. Laila Hassan's latest activity is a <b>Yes</b> and no conference exists for it yet. Open the partner to see the <b>Create conference</b> button: this is the <b>only</b> way a conference is created. It creates the 13 stages, copies the partner's share, sets the currency from the country, and loads every earlier sponsor as Not contacted." },
  { title: "2 · All conferences", route: () => "/conferences", target: () => $("#main-content table") ?? $("#main-content"),
    body: `Six demo conferences cover the whole cycle:<ul>
      <li><b>Pediatric Update Conference</b> — held 2½ months ago, closed (Completed).</li>
      <li><b>Alexandria Cardiology Summit</b> — held last week; financial close in progress.</li>
      <li><b>Pain Medicine Conference</b> — in two weeks; four workshops, production and floor plan in progress.</li>
      <li><b>Diabetes Spring Symposium</b> — KSA, in SAR; speakers and sponsors still being worked.</li>
      <li><b>Red Sea Dermatology Forum</b> — KSA; just created from the university's Yes.</li>
      <li><b>Giza Orthopedic Day</b> — postponed, with the reason and the new date.</li></ul>` },
  { title: "3 · The conference workspace", route: async () => { const id = await programId(PAIN); return id ? `/conferences/${id}` : "/conferences"; }, target: () => $(".stage-rail"),
    body: "Each conference has <b>13 stages</b>. Unlike the Academy, stages run <b>in parallel</b>: a stage opens as soon as its prerequisite stages are complete (for example Licence and Production wait for Venue). A <b>✓</b> marks a completed stage, a <b>dark number</b> an active one, and a <b>grey</b> card a stage that is not open yet. The bar shows how many completion checks pass." },
  { title: "Overview: what is blocking progress", target: () => byText("What is blocking progress", "#main-content", "section, div") ?? $("#main-content"),
    body: "The Overview lists the checks still failing on the active stages, the open assignments, the conference days and the conference details. A stage can only be completed when all its checks pass; the app tells you exactly what is missing." },
  { title: "Open any stage", target: () => $(".stage-card:nth-child(6)"), before: () => { (document.querySelector(".stage-card:nth-child(6)") as HTMLElement | null)?.click(); },
    body: "Click a stage card to work on it. Here: <b>Sponsors</b>, with the packages (booth area and price), each sponsor's activities, and the confirmed amount by week. Every stage panel works the same way: the data of the stage, its activity log, its documents, and the <b>Complete stage</b> button." },
  { title: "Floor plan and logistics", target: () => $(".stage-card:nth-child(11)"), before: () => { (document.querySelector(".stage-card:nth-child(11)") as HTMLElement | null)?.click(); },
    body: "Stage 11 places every confirmed sponsor on the venue's exhibition area. The app refuses booths outside the area or overlapping another booth, and warns when a booth that needs power has no socket within 1 m. One sponsor of this conference is not placed yet, and one guest flight is still requested: that is why the stage is not complete." },
  { title: "4 · Registration & attendance", route: async () => `/conf/registration?c=${await programId(PAIN) ?? ""}`, target: () => $("#main-content"),
    body: "The conference is chosen at the top (here the Pain Medicine Conference). Registrations come from the Marketing CRM, manual entry, a CSV upload or walk-ins. Registered and paid are tracked separately. Open an attendee to see their <b>QR code</b> (it holds only a random token), print the <b>badge</b>, record the survey and issue the <b>certificate</b>." },
  { title: "5 · Scanner", route: async () => `/conf/scanner?c=${await programId(PAIN) ?? ""}`, target: () => $("#main-content"),
    body: "Used on an ordinary phone at the venue: choose the point (<b>Entry</b>, <b>Lunch</b> or <b>Workshop</b>) and the day, then scan or type a code. A second lunch scan the same day is <b>rejected</b>. It works offline and syncs later. Try it: the <b>Guide</b> gives you sample codes to type in." },
  { title: "6 · Budget & costs", route: async () => `/conf/budget?c=${await programId(PAIN) ?? ""}`, target: () => $("#main-content"),
    body: "The financial layer: a target budget per cost line, the actual amount, quotations compared before a line is awarded, payments out (vendors, partner share) and in (sponsors), and the result: revenue − cost − partner share, for the conference and for each workshop. Every amount stays in the conference's own currency." },
  { title: "People and Venues", route: () => "/people", target: () => $(".side-nav a[href='#/venues']") ?? $(".side-nav"),
    body: "<b>People</b> holds everyone once: speakers, board members, partner doctors, sponsors, vendors and venue contacts. <b>Venues</b> holds venues and hotels. Click any name, here or inside a conference, to open its page with every conference it is linked to." },
  { title: "My Tasks", route: () => "/tasks", target: () => $("#main-content"),
    body: "When a stage opens, the app creates its assignments (for example <i>Contact every sponsor until Confirmed or Declined</i>); they close when the stage is completed. Your personal tasks sit next to them." },
  { title: "Master data", route: () => "/admin", target: () => $("#main-content"),
    body: "The value lists used in the forms (partner types, cost categories, product types, attendee categories, session types and more). The business can change them here without a new release." },
  { title: "You're ready", wide: true, target: () => $("#proto-dock"), route: () => "/conferences",
    body: "Open the <b>Guide</b> for the full user guide: the 13 stages, how each module works, and short exercises to try (create a conference, confirm a speaker, register and scan an attendee, close a stage). <b>Reset demo</b> puts all data back as it was." },
];

let tourIdx = -1;
let layer: HTMLElement | null = null;
function endTour() { tourIdx = -1; layer?.remove(); layer = null; window.removeEventListener("resize", place); document.removeEventListener("scroll", place, true); try { localStorage.setItem("amp.prototype.toured", "1"); } catch { /* ignore */ } }
let currentTarget: Element | null = null;
function place() {
  if (!layer) return;
  const spot = $(".pt-spot", layer)!, card = $(".pt-card", layer)!;
  const r = currentTarget?.getBoundingClientRect();
  if (!r || (r.width === 0 && r.height === 0)) {
    spot.style.cssText = "display:none";
    layer.classList.add("pt-dim");
    card.style.cssText = `left:50%;top:50%;transform:translate(-50%,-50%)`;
    return;
  }
  layer.classList.remove("pt-dim");
  const pad = 6, vw = innerWidth, vh = innerHeight;
  const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad), w = Math.min(vw - 8, r.width + pad * 2), hh = Math.min(vh - 8, r.height + pad * 2);
  spot.style.cssText = `display:block;left:${x}px;top:${y}px;width:${w}px;height:${hh}px`;
  const cw = card.offsetWidth, ch = card.offsetHeight;
  let cx: number, cy: number;
  if (x + w + 16 + cw < vw) { cx = x + w + 16; cy = Math.min(Math.max(8, y), vh - ch - 8); }
  else if (y + hh + 16 + ch < vh) { cx = Math.min(Math.max(8, x), vw - cw - 8); cy = y + hh + 16; }
  else if (y - 16 - ch > 0) { cx = Math.min(Math.max(8, x), vw - cw - 8); cy = y - 16 - ch; }
  else if (x - 16 - cw > 0) { cx = x - 16 - cw; cy = Math.min(Math.max(8, y), vh - ch - 8); }
  else { cx = vw - cw - 16; cy = vh - ch - 16; }
  card.style.cssText = `left:${cx}px;top:${cy}px`;
}
async function show(i: number) {
  tourIdx = i;
  const st = steps[i];
  if (!layer) {
    layer = h("div", { class: "pt-layer", role: "dialog", "aria-modal": "false", "aria-label": "Guided tour" },
      `<div class="pt-spot"></div><div class="pt-card"><div class="pt-step"></div><h3></h3><div class="pt-body"></div>
       <div class="pt-actions"><button class="pt-btn pt-ghost" data-a="close">Close tour</button><span style="flex:1"></span>
       <button class="pt-btn" data-a="back">Back</button><button class="pt-btn pt-primary" data-a="next">Next</button></div></div>`);
    document.body.append(layer);
    layer.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest("[data-a]")?.getAttribute("data-a");
      if (a === "close") endTour(); if (a === "back" && tourIdx > 0) void show(tourIdx - 1); if (a === "next") (tourIdx < steps.length - 1 ? void show(tourIdx + 1) : endTour());
    });
    window.addEventListener("resize", place); document.addEventListener("scroll", place, true);
  }
  const card = $(".pt-card", layer)!;
  card.classList.toggle("pt-wide", !!st.wide);
  $(".pt-step", card)!.textContent = `Step ${i + 1} of ${steps.length}`;
  $("h3", card)!.textContent = st.title;
  $(".pt-body", card)!.innerHTML = `<span class="pt-wait">Loading…</span>`;
  ($("[data-a=back]", card) as HTMLButtonElement).disabled = i === 0;
  $("[data-a=next]", card)!.textContent = i === steps.length - 1 ? "Finish" : "Next";
  currentTarget = null; place();
  const route = st.route ? await st.route() : undefined;
  if (route) go(route);
  if (tourIdx !== i) return;
  await sleep(route ? 350 : 60);
  if (st.before) { await waitFor(() => (st.target ? st.target() : document.body), 4000); await st.before(); await sleep(400); }
  currentTarget = st.target ? await waitFor(st.target, 5000) : null;
  if (tourIdx !== i) return;
  currentTarget?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  $(".pt-body", card)!.innerHTML = st.body;
  place();
  requestAnimationFrame(place);
}
export function startTour() { closeGuide(); void show(0); }

// ---- User guide ------------------------------------------------------------------------------------
const STAGE_ROWS = CONF_STAGES.map((s) => `<tr><td>${s.seq}</td><td><b>${esc(s.name)}</b><br><span class="pg-muted">${esc(s.purpose)}</span></td>
  <td>${s.prerequisites.length ? (s.prerequisites.length > 6 ? "All other stages" : s.prerequisites.join(", ")) : "—"}</td><td>${esc(s.requirement)}</td></tr>`).join("");

const GUIDE = `
<section><h2>What this prototype is</h2>
<p>The Conference side of the Andalusia Work Management System, running in your browser with invented demo data. Screens, rules and messages are the real app's; only the data store is replaced. Nothing is sent anywhere.</p>
<ul><li>Your changes are saved in this browser only. Another person opening the file starts from the same demo data.</li>
<li><b>Reset demo</b> (bottom right) restores the original demo data.</li>
<li>Emails (confirmation with QR, survey, certificate) and the Marketing CRM and Studio links are shown as they will appear; they are not sent or connected in the prototype.</li></ul></section>

<section><h2>The life of a conference</h2>
<ol class="pg-flow"><li><b>Board:</b> log activities with a partner until they say Yes.</li><li><b>Create conference</b> from that Yes: 13 stages, currency, partner share, earlier sponsors.</li>
<li>Work the stages <b>in parallel</b>: speakers, agenda, workshops, accreditation, sponsors, registration, venue, licence, production, logistics, marketing.</li>
<li><b>Event days:</b> scan entry, lunch and workshops; print badges.</li><li><b>After the event:</b> survey, certificates, pay every line, settle the partner share, closing report.</li></ol>
<table class="pg-table"><thead><tr><th>#</th><th>Stage</th><th>Opens after</th><th>Complete when</th></tr></thead><tbody>${STAGE_ROWS}</tbody></table>
<p class="pg-muted">Registration and Marketing & Studio are <i>ongoing</i>: they stay editable after completion. Workshops can be closed as "No workshops". Stage 13 (Financial close) is proposed and still to be confirmed by the business.</p></section>

<section><h2>The demo conferences</h2>
<table class="pg-table"><thead><tr><th>Conference</th><th>Where</th><th>Shows</th></tr></thead><tbody>
<tr><td><b>Pediatric Update Conference</b></td><td>Cairo · EGP</td><td>The full cycle done: all 13 stages completed, attendance scans, survey, certificates, every line paid, partner share settled, closing report.</td></tr>
<tr><td><b>Alexandria Cardiology Summit</b></td><td>Alexandria · EGP</td><td>Event held last week; stage 13 open with unpaid lines and sponsor balances; no workshops (stage 4 = N/A).</td></tr>
<tr><td><b>Pain Medicine Conference</b></td><td>Giza · EGP</td><td>Two weeks to go: four workshops with their own fees, speakers and costs; quotations; production and floor plan in progress; 62 registrations.</td></tr>
<tr><td><b>Diabetes Spring Symposium</b></td><td>Riyadh · SAR</td><td>Early stage: speakers pending, sponsors in discussion, two venue options, marketing plan of SAR 3,000 / 300 leads / 30 registrations.</td></tr>
<tr><td><b>Red Sea Dermatology Forum</b></td><td>Jeddah · SAR</td><td>Just created from the university's Yes: the first stages have opened with their assignments; three non-consecutive days.</td></tr>
<tr><td><b>Giza Orthopedic Day</b></td><td>Giza · EGP</td><td>Postponed: reason recorded and new date set.</td></tr></tbody></table>
<p>The Board also has partners in every situation: a Yes waiting for its conference (Dr. Laila Hassan), follow-ups due, and a No.</p></section>

<section><h2>Modules</h2>
<h3>Board</h3><p>Open a partner to see their details, conferences and activities. <b>Log activity</b> records a call, meeting or email with its outcome; Follow-up needs the next date. When the latest outcome is Yes, <b>Create conference</b> appears: enter the name, country (currency follows), city, specialty, target capacity and pick the conference days on the calendar.</p>
<h3>Conferences</h3><p>The list shows every conference with its status and progress. Inside a conference: the stage rail at the top, the <b>Overview</b> (blockers, open assignments, days, details) and the selected stage's panel. <b>Complete stage</b> only works when the stage's checks pass; the message tells you what is missing. A conference can be <b>cancelled</b> or <b>postponed</b> with a reason.</p>
<h3>Stage panels</h3><ul>
<li><b>Speakers:</b> invite people from People (or add a new one); log activities per speaker — Yes confirms, No declines, Follow-up keeps them in discussion.</li>
<li><b>Program:</b> sessions per day with time, type, hall and speaker; only confirmed speakers can be chosen.</li>
<li><b>Workshops:</b> each with description, day, time, hall, target capacity, its own fee, speakers, cost lines and result.</li>
<li><b>Accreditation / Licence:</b> issuing body, status (Submitted → Paid → Obtained), dates, hours, fee (the fee becomes a budget line).</li>
<li><b>Sponsors:</b> packages sell a booth area; activities per sponsor until Confirmed (amount required) or Declined; totals by week.</li>
<li><b>Registration:</b> price list per attendee category and per workshop, group offer.</li>
<li><b>Venue:</b> options with price, hall and exhibition dimensions, contact person and activities; <b>Agree</b> one.</li>
<li><b>Production:</b> production cost lines (backdrop, banners, badges, bags…) with vendor, quantity and status; a line counts as done from Contracted onwards.</li>
<li><b>Logistics:</b> floor plan and guests (speakers and organising team) with flights, hotel and nights.</li>
<li><b>Marketing & Studio:</b> campaign targets and actuals to date, with pacing; the Studio deliverables monitor.</li>
<li><b>Financial close:</b> unpaid lines, partner share and the closing report.</li></ul>
<h3>Registration & attendance</h3><p>Choose the conference. Add a registration (conference and/or workshops; the amount due is calculated from the price list), upload a CSV, record a payment. Open an attendee for the QR code, badge, survey and certificate. Target capacity is shown but never blocks a registration.</p>
<h3>Scanner</h3><p>Choose the conference, the point (Entry, Lunch, Workshop) and the day, then scan with the camera or type the code and press Enter. Accepted scans show green; duplicates and unknown codes show red. The first entry scan marks the attendee present.</p>
<h3>Budget & costs</h3><p>Choose the conference. Cost lines show target and actual; done lines look different from plan-only lines. Open a line for its quotations (award one to copy the vendor and amount) and payments. Revenue, cost, partner share and net result are shown for the conference and each workshop.</p>
<h3>People, Venues, Schedule, Documents, My Tasks, Planner, Master data</h3><p>Shared modules filtered to conferences: one record per person or venue with a detail page; all sessions by day; document records per conference; your assignments and personal tasks; a calendar view; and the value lists used in the forms.</p></section>

<section><h2>Try it yourself</h2>
<ol class="pg-try">
<li><b>Create a conference.</b> Board → Acquisition → open <i>Dr. Laila Hassan</i> → Create conference → name it, pick two days → Create. You land in the new conference with its stages open.</li>
<li><b>Confirm a speaker.</b> Conferences → Diabetes Spring Symposium → stage 2 Speakers → open <i>Dr. Reem Al-Shammari</i> (In discussion) → Log activity with outcome Yes. Their status becomes Confirmed.</li>
<li><b>Close a sponsor.</b> Same conference → stage 6 Sponsors → open <i>Gulf Pharma Labs</i> → Log activity, outcome Yes: the app asks for the amount first.</li>
<li><b>Register and scan.</b> Registration → Pain Medicine Conference → New registration. Then Scanner → Pain Medicine Conference → Entry → type one of the codes below and press Enter. Scan the same code at Lunch twice: the second is rejected.
<div id="pg-codes" class="pg-codes">Loading sample codes…</div></li>
<li><b>Complete a stage.</b> Pain Medicine Conference → stage 10 Production → set the remaining lines to Contracted → Complete stage.</li>
<li><b>Place the last booth.</b> Pain Medicine Conference → stage 11 → give the unplaced sponsor an X / Y position inside the area without overlapping another booth.</li></ol></section>

<section><h2>Words used</h2><dl class="pg-dl">
<dt>Partner</dt><dd>The doctor, board, society, association or university the conference is made with; receives a share of the result.</dd>
<dt>Activity</dt><dd>A logged call, meeting, email or visit with an outcome (Yes, No, Follow-up).</dd>
<dt>Stage / prerequisite</dt><dd>One of the 13 steps of a conference; a stage opens when the stages it depends on are complete.</dd>
<dt>Assignment</dt><dd>Work the app opens automatically when a stage opens; it closes when the stage is completed.</dd>
<dt>Target capacity</dt><dd>Planned number of attendees, used for catering, badges and production; never a limit.</dd>
<dt>Budget line / done</dt><dd>One cost item with a target amount; done once contracted, ordered, delivered or paid.</dd>
<dt>Net result</dt><dd>Revenue (paid registrations, workshop fees, sponsorship received) − actual cost − partner share.</dd></dl></section>
`;

let guideEl: HTMLElement | null = null;
function closeGuide() { guideEl?.classList.remove("pg-open"); }
export async function openGuide() {
  if (tourIdx >= 0) endTour();
  if (!guideEl) {
    guideEl = h("aside", { class: "pg-panel", "aria-label": "User guide" }, `<header><div><div class="pg-kicker">Andalusia Conferences · Prototype</div><h1>User guide</h1></div>
      <button class="pt-btn pt-ghost" data-g="close" aria-label="Close the guide">✕</button></header><div class="pg-scroll">${GUIDE}</div>`);
    document.body.append(guideEl);
    guideEl.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t.closest("[data-g=close]")) closeGuide();
      const code = t.closest("[data-code]")?.getAttribute("data-code");
      if (code) { void navigator.clipboard?.writeText(code); t.textContent = "Copied"; setTimeout(() => (t.textContent = "Copy code"), 1200); }
    });
  }
  guideEl.classList.add("pg-open");
  // Sample QR codes for the scanner exercise (read from the demo data, so they follow a reset)
  const box = $("#pg-codes", guideEl);
  const id = await programId(PAIN);
  if (box && id) {
    const r = await db.retrieveMultipleRecordsAsync("amp_registrations", { filter: `_amp_programid_value eq ${id}`, top: 4 });
    box.innerHTML = (r.data as any[]).map((x) => `<div><span>${esc(x.amp_name)}</span><code>${esc(x.amp_qrtoken)}</code><button class="pt-btn" data-code="${esc(x.amp_qrtoken)}">Copy code</button></div>`).join("") || "No registrations found (reset the demo).";
  }
}

// ---- Dock and boot -------------------------------------------------------------------------------
export function mountGuide() {
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);
  const dock = h("div", { id: "proto-dock" }, `<span class="pd-tag" title="All data in this prototype is invented">Prototype · demo data</span>
    <button class="pt-btn pt-primary" data-d="tour">Tour</button><button class="pt-btn" data-d="guide">Guide</button><button class="pt-btn pt-ghost" data-d="reset">Reset demo</button>`);
  document.body.append(dock);
  dock.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest("[data-d]")?.getAttribute("data-d");
    if (a === "tour") startTour();
    if (a === "guide") (guideEl?.classList.contains("pg-open") ? closeGuide() : void openGuide());
    if (a === "reset" && confirm("Put all demo data back as it was? Your changes in this browser will be lost.")) { resetDb(); location.hash = "#/"; location.reload(); }
  });
  let seen = false; try { seen = localStorage.getItem("amp.prototype.toured") === "1"; } catch { /* ignore */ }
  if (!seen) setTimeout(() => void waitFor(() => $(".side-nav"), 15000).then((n) => n && startTour()), 600);
}

const CSS = `
#proto-dock{position:fixed;right:16px;bottom:16px;z-index:2147483000;display:flex;gap:8px;align-items:center;background:#fff;border:1px solid #d5e6e0;border-radius:999px;padding:6px 6px 6px 14px;box-shadow:0 8px 24px rgba(2,40,35,.18);font:500 13px Urbanist,Segoe UI,system-ui,sans-serif}
.pd-tag{color:#126e5c;font-weight:600;white-space:nowrap}
.pt-btn{font:600 13px Urbanist,Segoe UI,system-ui,sans-serif;border:1px solid #c9ddd6;background:#fff;color:#12302a;border-radius:999px;padding:7px 14px;cursor:pointer}
.pt-btn:hover{background:#eef7f3}.pt-btn:disabled{opacity:.45;cursor:default}
.pt-primary{background:#126e5c;border-color:#126e5c;color:#fff}.pt-primary:hover{background:#0e5a4b}
.pt-ghost{border-color:transparent;background:transparent}
.pt-layer{position:fixed;inset:0;z-index:2147483100;pointer-events:none}
.pt-layer.pt-dim{background:rgba(2,30,28,.45)}
.pt-spot{position:fixed;border-radius:10px;box-shadow:0 0 0 9999px rgba(2,30,28,.45);outline:3px solid #40ffb8;transition:all .25s ease;pointer-events:none}
.pt-card{position:fixed;width:380px;max-width:calc(100vw - 24px);background:#fff;border-radius:14px;padding:18px 18px 14px;box-shadow:0 18px 48px rgba(2,30,28,.35);pointer-events:auto;font:400 14px/1.5 Urbanist,Segoe UI,system-ui,sans-serif;color:#12302a}
.pt-card.pt-wide{width:520px}
.pt-card h3{margin:2px 0 8px;font-size:18px;color:#023635}.pt-card ul{margin:6px 0 0 18px;padding:0}.pt-card li{margin:3px 0}
.pt-step{font-size:12px;font-weight:600;color:#3f7a6c;text-transform:uppercase;letter-spacing:.04em}
.pt-actions{display:flex;gap:8px;margin-top:14px}.pt-wait{color:#3f7a6c}
.pg-panel{position:fixed;top:0;right:0;height:100vh;width:min(720px,100vw);z-index:2147483050;background:#fbfdfc;box-shadow:-12px 0 40px rgba(2,30,28,.25);transform:translateX(105%);transition:transform .25s ease;display:flex;flex-direction:column;font:400 14px/1.55 Urbanist,Segoe UI,system-ui,sans-serif;color:#12302a}
.pg-panel.pg-open{transform:none}
.pg-panel header{display:flex;justify-content:space-between;align-items:flex-start;padding:18px 22px;border-bottom:1px solid #dcebe5;background:#fff}
.pg-panel h1{margin:2px 0 0;font-size:22px;color:#023635}.pg-kicker{font-size:12px;font-weight:600;color:#3f7a6c;text-transform:uppercase;letter-spacing:.05em}
.pg-scroll{overflow:auto;padding:6px 22px 90px}
.pg-panel section{border-bottom:1px solid #e6f0ec;padding:12px 0 16px}.pg-panel h2{font-size:17px;margin:10px 0 6px;color:#023635}.pg-panel h3{font-size:15px;margin:12px 0 4px}
.pg-panel p,.pg-panel li{margin:4px 0}.pg-panel ul,.pg-panel ol{padding-left:20px;margin:6px 0}
.pg-muted{color:#5b6f69;font-size:13px}
.pg-table{width:100%;border-collapse:collapse;margin:10px 0;font-size:13px}.pg-table th{text-align:left;background:#e4f3ec;padding:6px 8px}.pg-table td{border-top:1px solid #e3eee9;padding:6px 8px;vertical-align:top}
.pg-flow li,.pg-try li{margin:6px 0}
.pg-codes{margin-top:8px;display:grid;gap:6px}.pg-codes div{display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#eef7f3;border-radius:8px;padding:6px 8px}
.pg-codes span{min-width:170px;font-weight:600}.pg-codes code{font-size:12px;background:#fff;border:1px solid #d5e6e0;border-radius:6px;padding:2px 6px;word-break:break-all}
.pg-dl dt{font-weight:700;margin-top:8px}.pg-dl dd{margin:0 0 0 0;color:#2e4a43}
@media (max-width:700px){#proto-dock .pd-tag{display:none}}
`;
