// Printable documents rendered in the app: badges, certificates, closing report (CLAUDE.md rules 14, 15, 22).
// TODO(BIZ): merge the program's Word/HTML badge and certificate templates once their layout is supplied; the built-in layouts are used until then.
import QRCode from "qrcode";
import { choiceLabel, lname, type Rec } from "../model";
import { computeTotals, currencyCode, lastEventDay, type ConfBundle } from "./engine";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const fmtD = (d?: string) => (d ? new Date(d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString(undefined, { day: "2-digit", month: "long", year: "numeric" }) : "");
const n0 = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(n);

export const qrDataUrl = (token: string, size = 220) => QRCode.toDataURL(token, { width: size, margin: 1, errorCorrectionLevel: "M" });

const shell = (title: string, css: string, body: string) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:Segoe UI,Arial,sans-serif;margin:0;color:#222}${css}@media print{.noprint{display:none}}</style></head><body>${body}</body></html>`;

/** Print through a hidden frame (works inside the Power Apps host); returns the HTML so it can also be downloaded. */
export function printHtml(html: string) {
  const f = document.createElement("iframe");
  Object.assign(f.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  document.body.appendChild(f);
  const d = f.contentWindow!.document;
  d.open(); d.write(html); d.close();
  setTimeout(() => { try { f.contentWindow!.focus(); f.contentWindow!.print(); } finally { setTimeout(() => f.remove(), 2000); } }, 400);
}
export function downloadHtml(name: string, html: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function badgesHtml(program: Rec, regs: Rec[]) {
  const cards = await Promise.all(regs.map(async (r) => `
    <div class="badge"><div class="conf">${esc(program.amp_name)}</div>
      <div class="name">${esc(r.amp_name)}</div><div class="cat">${esc(lname(r, "categoryid"))}</div>
      <img src="${await qrDataUrl(r.amp_qrtoken ?? "", 180)}" alt="QR"/></div>`));
  return shell(`Badges — ${program.amp_name}`,
    `.sheet{display:flex;flex-wrap:wrap;gap:6mm;padding:8mm}.badge{width:86mm;height:120mm;border:1px solid #999;border-radius:4mm;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:6mm;box-sizing:border-box;page-break-inside:avoid}
     .conf{font-size:12pt;font-weight:600;text-align:center;color:#8a4b2a}.name{font-size:22pt;font-weight:700;text-align:center}.cat{font-size:12pt;color:#555}img{width:42mm;height:42mm}`,
    `<div class="sheet">${cards.join("")}</div>`);
}

export function certificateHtml(cb: ConfBundle, reg: Rec) {
  const p = cb.program;
  const acc = cb.permits.find((x) => choiceLabel("permittype", x.amp_permittype) === "Accreditation");
  const hours = p.amp_printcmehours && acc?.amp_hours ? `<p class="hours">${esc(acc.amp_hours)} CME hours${acc.amp_reference ? ` · Ref. ${esc(acc.amp_reference)}` : ""}</p>` : "";
  const days = cb.eventdays.map((d) => fmtD(String(d.amp_date).slice(0, 10))).join(", ");
  return shell(`Certificate — ${reg.amp_name}`,
    `.c{width:277mm;height:190mm;margin:10mm auto;border:3mm double #8a4b2a;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;box-sizing:border-box;padding:16mm}
     h1{font-size:30pt;margin:0 0 6mm;color:#8a4b2a}.n{font-size:26pt;font-weight:700;margin:6mm 0}.hours{font-size:13pt}@page{size:A4 landscape;margin:0}`,
    `<div class="c"><h1>Certificate of Attendance</h1><p>This is to certify that</p><div class="n">${esc(reg.amp_name)}</div>
     <p>attended <b>${esc(p.amp_name)}</b>${p.amp_city ? `, ${esc(p.amp_city)}` : ""}${days ? `<br/>${esc(days)}` : ""}</p>${hours}</div>`);
}

export function closingReportHtml(cb: ConfBundle) {
  const p = cb.program;
  const t = computeTotals(cb);
  const cur = currencyCode(p);
  const m = (n: number) => `${cur} ${n0(n)}`;
  const cap = p.amp_targetcapacity || 0;
  const confirmed = cb.sponsorships.filter((x) => choiceLabel("sponsorshipstatus", x.amp_sponsorshipstatus) === "Confirmed");
  const row = (a: string, b: string, c = "") => `<tr><td>${esc(a)}</td><td>${b}</td><td>${c}</td></tr>`;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  return shell(`Closing report — ${p.amp_name}`,
    `.w{max-width:190mm;margin:10mm auto}h1{color:#8a4b2a;margin-bottom:0}table{width:100%;border-collapse:collapse;margin:4mm 0}td,th{border-bottom:1px solid #ddd;padding:2mm;text-align:left}th{background:#f4ede8}`,
    `<div class="w"><h1>Closing report</h1><p><b>${esc(p.amp_programcode ?? "")} · ${esc(p.amp_name)}</b><br/>Partner: ${esc(lname(p, "partnerid"))} · Last day: ${esc(fmtD(lastEventDay(cb)))} · Currency: ${esc(cur)}</p>
     <h3>Attendance</h3><table><tr><th>Measure</th><th>Value</th><th>vs target capacity (${cap || "—"})</th></tr>
       ${row("Registered", String(t.registered), pct(t.registered, cap))}${row("Attended", String(t.present), pct(t.present, cap))}</table>
     <h3>Financial result</h3><table><tr><th>Measure</th><th>Actual</th><th>Target</th></tr>
       ${row("Revenue — registrations", m(t.regRevenue))}${row("Revenue — sponsorship received", m(t.sponsorRevenue))}${row("Revenue — other", m(t.otherIn))}
       ${row("Total revenue", `<b>${m(t.revenue)}</b>`, p.amp_targetrevenue ? m(p.amp_targetrevenue) : "—")}
       ${row("Total actual cost", `<b>${m(t.actual)}</b>`, m(t.budget))}${row("Partner share", m(t.share))}${row("Net result", `<b>${m(t.net)}</b>`)}</table>
     ${t.workshops.length ? `<h3>Workshops</h3><table><tr><th>Workshop</th><th>Registered</th><th>Revenue</th><th>Cost</th><th>Net</th></tr>
       ${t.workshops.map((w) => `<tr><td>${esc(w.w.amp_name)}</td><td>${w.registered}</td><td>${m(w.revenue)}</td><td>${m(w.actual)}</td><td>${m(w.net)}</td></tr>`).join("")}</table>` : ""}
     <h3>Sponsors</h3><table><tr><th>Sponsor</th><th>Amount</th><th>Received</th></tr>
       ${confirmed.map((x) => `<tr><td>${esc(lname(x, "sponsorid"))}</td><td>${m(Number(x.amp_amount ?? 0))}</td><td>${m(Number(x.amp_amountreceived ?? 0))}</td></tr>`).join("") || "<tr><td colspan=3>None</td></tr>"}</table>
     <p style="color:#777;font-size:9pt">Generated ${esc(new Date().toLocaleString())}</p></div>`);
}
