// On-site QR scanner (CLAUDE.md §4.7): works offline with a local pack and queue; uniqueness is enforced centrally on sync.
// TODO(DEV) F1: confirm the final approach (this in-app scanner, a canvas app with an offline profile, or a PWA).
import { Button, Dropdown, Field, Input, MessageBar, MessageBarBody, Option, Text, tokens } from "@fluentui/react-components";
import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";
import { DataTable } from "../../components/DataTable";
import { Loading, PageHeader, Section, Stat, fmtDateTime, useAction, useStyles } from "../../components/ui";
import { newToken, recordScan, scanKey, todayIso, type ScanInput, type ScanResult } from "../../lib/conference/engine";
import { list } from "../../lib/dv";
import { C, lid, type Rec } from "../../lib/model";
import { useSession } from "../../lib/session";
import { ConfPicker, useConf, useSelectedConf } from "./common";

type Point = "Entry" | "Lunch" | "Workshop";
interface Pack { at: string; regs: Record<string, { id: string; name: string; workshops: string[] }>; used: string[] }
interface Queued extends ScanInput { local: string }
interface Log { at: string; name?: string; result: string; message: string; queued?: boolean }

const deviceId = () => {
  let d = localStorage.getItem("amp.deviceId");
  if (!d) { d = `dev-${newToken().slice(0, 10)}`; localStorage.setItem("amp.deviceId", d); }
  return d;
};
const packKey = (p: string) => `amp.scan.pack.${p}`;
const queueKey = (p: string) => `amp.scan.queue.${p}`;
const load = <T,>(k: string, def: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? "") as T; } catch { return def; } };
const save = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));
const isNetwork = (e: unknown) => !navigator.onLine || /fetch|network|failed to|timeout/i.test(e instanceof Error ? e.message : String(e));

function Camera({ onCode }: { onCode: (t: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [err, setErr] = useState("");
  const last = useRef({ t: "", at: 0 });
  useEffect(() => {
    let stream: MediaStream | null = null, raf = 0, stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stop) return;
        video.current!.srcObject = stream;
        await video.current!.play();
        const tick = () => {
          const v = video.current, c = canvas.current;
          if (v && c && v.readyState === v.HAVE_ENOUGH_DATA) {
            c.width = v.videoWidth; c.height = v.videoHeight;
            const ctx = c.getContext("2d", { willReadFrequently: true })!;
            ctx.drawImage(v, 0, 0, c.width, c.height);
            const code = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
            const now = Date.now();
            if (code?.data && (code.data !== last.current.t || now - last.current.at > 4000)) { last.current = { t: code.data, at: now }; onCode(code.data); }
          }
          if (!stop) raf = requestAnimationFrame(tick);
        };
        tick();
      } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    })();
    return () => { stop = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <div>
      {err ? <Text style={{ color: tokens.colorPaletteRedForeground1 }}>Camera not available ({err}). Type or scan the code into the box instead.</Text>
        : <video ref={video} muted playsInline style={{ width: "100%", maxWidth: 420, borderRadius: 8, background: "#000" }} />}
      <canvas ref={canvas} style={{ display: "none" }} />
    </div>
  );
}

export function ScannerPage() {
  const st = useStyles();
  const s = useSession();
  const sel = useSelectedConf();
  const { data: cb, isLoading } = useConf(sel.id);
  const pid = sel.id ?? "";
  const [point, setPoint] = useState<Point>("Entry");
  const [dayId, setDayId] = useState("");
  const [workshopId, setWorkshopId] = useState("");
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const [pack, setPack] = useState<Pack | null>(null);
  const [queue, setQueue] = useState<Queued[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [online, setOnline] = useState(navigator.onLine);
  const { busy, run } = useAction();

  useEffect(() => { if (pid) { setPack(load<Pack | null>(packKey(pid), null)); setQueue(load<Queued[]>(queueKey(pid), [])); } }, [pid]);
  useEffect(() => {
    if (!cb || dayId) return;
    const today = cb.eventdays.find((d) => String(d.amp_date).slice(0, 10) === todayIso());
    setDayId((today ?? cb.eventdays[0])?.amp_eventdayid ?? "");
  }, [cb, dayId]);
  useEffect(() => {
    const on = () => { setOnline(true); void sync(); }, off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  });

  const addLog = (l: Log) => setLogs((o) => [l, ...o].slice(0, 100));
  const markUsed = (key: string) => setPack((p) => { if (!p) return p; const n = { ...p, used: [...p.used, key] }; save(packKey(pid), n); return n; });

  const download = () => run(async () => {
    const regs = await list("registration", { filter: `_amp_programid_value eq ${pid}`, select: ["amp_registrationid", "amp_name", "amp_qrtoken"] });
    const items = await list("registrationitem", { filter: `amp_registrationid/_amp_programid_value eq ${pid} and _amp_workshopid_value ne null`, select: ["_amp_registrationid_value", "_amp_workshopid_value"] });
    const scans = await list("attendancescan", { filter: `_amp_programid_value eq ${pid} and amp_result eq ${C("scanresult", "Accepted")}`, select: ["amp_uniquekey"] });
    const p: Pack = {
      at: new Date().toISOString(), used: scans.map((x) => x.amp_uniquekey).filter(Boolean),
      regs: Object.fromEntries(regs.filter((r) => r.amp_qrtoken).map((r) => [r.amp_qrtoken, {
        id: r.amp_registrationid, name: r.amp_name, workshops: items.filter((i) => lid(i, "registrationid") === r.amp_registrationid).map((i) => lid(i, "workshopid")!),
      }])),
    };
    save(packKey(pid), p); setPack(p);
  }, "Ready for offline scanning");

  const localCheck = (x: ScanInput): ScanResult => {
    const r = pack?.regs[x.token];
    if (!r) return { result: "Rejected – invalid", message: pack ? "Not in the downloaded list (will be checked on sync)" : "No offline list on this device" };
    if (x.point === "Workshop" && cb?.program.amp_workshopscancontrol && !r.workshops.includes(x.workshopId ?? "")) return { result: "Rejected – not booked", name: r.name, message: `${r.name} did not book this workshop` };
    const key = scanKey(r.id, x.point, x.eventDayId, x.point === "Workshop" ? x.workshopId : undefined);
    if (pack!.used.includes(key)) return { result: "Rejected – already used", name: r.name, message: `${r.name} was already scanned at ${x.point} today` };
    markUsed(key);
    return { result: "Accepted", name: r.name, message: `${r.name} — ${x.point} accepted (offline)` };
  };

  const scan = async (token: string) => {
    if (!cb || !token.trim()) return;
    if (!dayId) { addLog({ at: new Date().toISOString(), result: "Rejected – invalid", message: "Set the conference days first (stage 8)" }); return; }
    if (point === "Workshop" && !workshopId) { addLog({ at: new Date().toISOString(), result: "Rejected – invalid", message: "Choose the workshop" }); return; }
    const x: ScanInput = { token: token.trim(), point, eventDayId: dayId, workshopId: point === "Workshop" ? workshopId : undefined, deviceId: deviceId(), scannedOn: new Date().toISOString() };
    try {
      if (!navigator.onLine) throw new Error("offline");
      const r = await recordScan(s, cb.program, x);
      const reg = pack?.regs[x.token];
      if (r.result === "Accepted" && reg) markUsed(scanKey(reg.id, x.point, x.eventDayId, x.point === "Workshop" ? x.workshopId : undefined));
      addLog({ at: x.scannedOn, ...r });
    } catch (e) {
      if (!isNetwork(e)) { addLog({ at: x.scannedOn, result: "Error", message: e instanceof Error ? e.message : String(e) }); return; }
      const r = localCheck(x);
      const q = [...queue, { ...x, local: r.result }];
      setQueue(q); save(queueKey(pid), q);
      addLog({ at: x.scannedOn, ...r, queued: true });
    }
  };

  async function sync() {
    if (!cb || !queue.length || !navigator.onLine) return;
    const left: Queued[] = [];
    for (const x of queue) {
      try {
        const r = await recordScan(s, cb.program, x);
        if (r.result !== x.local) addLog({ at: x.scannedOn, ...r, message: `On sync: ${r.message} (this device showed ${x.local})` });
      } catch (e) { if (isNetwork(e)) left.push(x); else addLog({ at: x.scannedOn, result: "Error", message: String(e) }); }
    }
    setQueue(left); save(queueKey(pid), left);
  }

  if (sel.isLoading) return <Loading />;
  const accepted = logs.filter((l) => l.result === "Accepted").length;
  const lastLog = logs[0];
  return (
    <div className={st.page}>
      <PageHeader title="Scanner" subtitle="Scan entry, lunch and workshop QR codes. Works offline; scans sync when the connection returns." actions={<ConfPicker {...sel} />} />
      {!online && <MessageBar intent="warning"><MessageBarBody>Offline — scans are checked against the downloaded list and queued.</MessageBarBody></MessageBar>}
      {isLoading && <Loading />}
      {cb && (
        <>
          <Section title="Scan point" actions={<>
            <Button disabled={busy || !online} onClick={download}>Download for offline</Button>
            <Button disabled={busy || !online || !queue.length} onClick={() => run(sync, "Synced")}>Sync {queue.length || ""}</Button>
          </>}>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
              <Field label="Point">
                <Dropdown value={point} selectedOptions={[point]} onOptionSelect={(_, d) => setPoint(d.optionValue as Point)}>
                  <Option value="Entry">Entry</Option><Option value="Lunch">Lunch</Option>{cb.workshops.length > 0 && <Option value="Workshop">Workshop</Option>}
                </Dropdown>
              </Field>
              <Field label="Day">
                <Dropdown value={cb.eventdays.find((d) => d.amp_eventdayid === dayId)?.amp_name ?? ""} selectedOptions={dayId ? [dayId] : []} onOptionSelect={(_, d) => setDayId(d.optionValue ?? "")}>
                  {cb.eventdays.map((d) => <Option key={d.amp_eventdayid} value={d.amp_eventdayid} text={d.amp_name}>{`${d.amp_label ?? ""} ${String(d.amp_date).slice(0, 10)}`}</Option>)}
                </Dropdown>
              </Field>
              {point === "Workshop" && (
                <Field label="Workshop">
                  <Dropdown value={cb.workshops.find((w) => w.amp_workshopid === workshopId)?.amp_name ?? ""} selectedOptions={workshopId ? [workshopId] : []} onOptionSelect={(_, d) => setWorkshopId(d.optionValue ?? "")}>
                    {cb.workshops.map((w: Rec) => <Option key={w.amp_workshopid} value={w.amp_workshopid} text={w.amp_name}>{w.amp_name}</Option>)}
                  </Dropdown>
                </Field>
              )}
              <Text size={200}>{pack ? `Offline list: ${Object.keys(pack.regs).length} codes, downloaded ${fmtDateTime(pack.at)}` : "No offline list on this device yet."}</Text>
            </div>
          </Section>
          <div className={st.grid2}>
            <Section title="Scan">
              <Field label="Code (camera, handheld scanner or typed)">
                <Input autoFocus value={code} onChange={(_, d) => setCode(d.value)} onKeyDown={(e) => { if (e.key === "Enter") { void scan(code); setCode(""); } }} />
              </Field>
              <Button onClick={() => setCamera((c) => !c)}>{camera ? "Stop camera" : "Use camera"}</Button>
              {camera && <Camera onCode={(t) => void scan(t)} />}
              {lastLog && (
                <div style={{ padding: 16, borderRadius: 8, background: lastLog.result === "Accepted" ? tokens.colorPaletteGreenBackground2 : tokens.colorPaletteRedBackground2 }}>
                  <Text size={600} weight="semibold" block>{lastLog.result === "Accepted" ? "✔ Accepted" : `✖ ${lastLog.result}`}</Text>
                  <Text>{lastLog.message}{lastLog.queued ? " · queued" : ""}</Text>
                </div>
              )}
            </Section>
            <Section title="This session">
              <div className={st.grid}>
                <Stat label="Accepted" value={accepted} tone="success" />
                <Stat label="Rejected" value={logs.length - accepted} tone="danger" />
                <Stat label="Waiting to sync" value={queue.length} tone={queue.length ? "warning" : undefined} />
              </div>
              <DataTable rows={logs} rowKey={(r) => r.at + r.message} max={30} empty="No scans yet."
                columns={[
                  { key: "t", label: "Time", render: (r) => fmtDateTime(r.at) },
                  { key: "r", label: "Result", render: (r) => r.result },
                  { key: "m", label: "Detail", render: (r) => r.message },
                ]} />
            </Section>
          </div>
        </>
      )}
    </div>
  );
}
