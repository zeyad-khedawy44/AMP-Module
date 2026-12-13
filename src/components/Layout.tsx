import {
  Avatar, Badge, Button, CounterBadge, Input, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, MessageBar, MessageBarBody, Popover, PopoverSurface, PopoverTrigger,
  Tab, TabList, Text, Tooltip, makeStyles, mergeClasses, tokens,
} from "@fluentui/react-components";
import {
  Add24Regular, AppsList24Regular, Board24Regular, BookOpen24Regular, Building24Regular, CalendarLtr24Regular, ChartMultiple24Regular,
  DataPie24Regular, DocumentMultiple24Regular, History24Regular, LearningApp24Regular, Map24Regular, MoreHorizontal24Regular,
  Navigation24Regular, PeopleTeam24Regular, Person24Regular, PersonCircle24Regular, Search24Regular, Settings24Regular,
  TaskListLtr24Regular, Alert24Regular, Money24Regular, CalendarToday24Regular, PeopleAudience24Regular, QrCode24Regular, TicketDiagonal24Regular,
} from "@fluentui/react-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactElement } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { list, update, useTable } from "../lib/dv";
import { CPOS } from "../lib/conference/config";
import { useEntity } from "../lib/entity";
import { entityOf, type Entity } from "../lib/model";
import { useSession, type Session } from "../lib/session";
import { fmtDateTime } from "./ui";

/** entity: shown only in that entity; undefined = shared module (filtered by the selected entity inside). */
export interface NavItem { path: string; label: string; icon: ReactElement; visible: (s: Session) => boolean; entity?: Entity }

const has = (s: Session, ...m: string[]) => s.isManager || m.some((x) => s.modules.has(x));
const confHas = (s: Session, positions: string[], ...m: string[]) => s.confHas(...positions) || m.some((x) => s.modules.has(x));
const FIN = ["Finance — PMB", "Finance — Treasury", CPOS.PROD];
export const NAV: NavItem[] = [
  { path: "/dashboard", label: "Manager Dashboard", icon: <Board24Regular />, visible: (s) => s.isManager, entity: "Academy" },
  { path: "/tasks", label: "My Tasks", icon: <TaskListLtr24Regular />, visible: () => true },
  { path: "/plan", label: "Plan", icon: <Map24Regular />, visible: (s) => s.isOperations || has(s, "Commercial", "Plan"), entity: "Academy" },
  { path: "/visits", label: "Visits", icon: <Building24Regular />, visible: (s) => s.isOperations || has(s, "Commercial", "Visits"), entity: "Academy" },
  { path: "/planner", label: "Planner", icon: <CalendarLtr24Regular />, visible: (s) => has(s, "Planner", "My Work") },
  { path: "/programs", label: "Programs", icon: <AppsList24Regular />, visible: () => true, entity: "Academy" },
  { path: "/instructors", label: "Instructors / Speakers", icon: <PeopleTeam24Regular />, visible: () => true },
  { path: "/operations", label: "Operations", icon: <DataPie24Regular />, visible: (s) => s.isOperations || has(s, "Operations"), entity: "Academy" },
  { path: "/finance", label: "Finance", icon: <Money24Regular />, visible: (s) => has(s, "Finance"), entity: "Academy" },
  { path: "/schedule", label: "Schedule", icon: <CalendarToday24Regular />, visible: (s) => has(s, "Schedule", "Delivery") },
  { path: "/documents", label: "Documents", icon: <DocumentMultiple24Regular />, visible: () => true },
  { path: "/reports", label: "Reports", icon: <ChartMultiple24Regular />, visible: (s) => has(s, "Reports"), entity: "Academy" },
  { path: "/history", label: "History", icon: <History24Regular />, visible: () => true },
  { path: "/training", label: "Training", icon: <LearningApp24Regular />, visible: () => true },
  { path: "/conferences", label: "Conferences", icon: <AppsList24Regular />, visible: () => true, entity: "Conference" },
  { path: "/conf/board", label: "Board", icon: <PeopleAudience24Regular />, visible: (s) => confHas(s, [CPOS.PART], "Board"), entity: "Conference" },
  { path: "/conf/registration", label: "Registration", icon: <TicketDiagonal24Regular />, visible: (s) => confHas(s, [CPOS.REG], "Registration & Attendance"), entity: "Conference" },
  { path: "/conf/scanner", label: "Scanner", icon: <QrCode24Regular />, visible: (s) => confHas(s, [CPOS.REG, CPOS.SCAN], "Scanner"), entity: "Conference" },
  { path: "/conf/budget", label: "Budget & costs", icon: <Money24Regular />, visible: (s) => confHas(s, FIN, "Budget & Costs"), entity: "Conference" },
  { path: "/conf/reports", label: "Conference reports", icon: <ChartMultiple24Regular />, visible: (s) => confHas(s, [], "Reports"), entity: "Conference" },
  { path: "/admin", label: "Administration", icon: <Settings24Regular />, visible: (s) => s.isManager || s.isConfManager },
  { path: "/profile", label: "Profile", icon: <PersonCircle24Regular />, visible: () => true },
];

const useStyles = makeStyles({
  shell: { display: "flex", height: "100vh", background: tokens.colorNeutralBackground2 },
  side: { width: "236px", flexShrink: 0, background: tokens.colorBrandBackgroundStatic ?? tokens.colorBrandBackground, color: "white", display: "flex", flexDirection: "column", overflowY: "auto", "@media (max-width: 760px)": { display: "none" } },
  sideHidden: { display: "none" },
  brand: { padding: "18px 18px 14px", display: "flex", flexDirection: "column", gap: "2px", borderBottom: "1px solid rgba(255,255,255,0.15)" },
  nav: { display: "flex", flexDirection: "column", padding: "8px", gap: "2px" },
  link: { display: "flex", alignItems: "center", gap: "10px", padding: "9px 12px", borderRadius: "6px", color: "rgba(255,255,255,0.88)", textDecoration: "none", fontSize: "14px", ":hover": { background: "rgba(255,255,255,0.12)" } },
  active: { background: "rgba(255,255,255,0.22)", color: "white", fontWeight: 600 },
  main: { flex: 1, display: "flex", flexDirection: "column", minWidth: 0 },
  top: { height: "56px", display: "flex", alignItems: "center", gap: "8px", padding: "0 16px", background: tokens.colorNeutralBackground1, borderBottom: `1px solid ${tokens.colorNeutralStroke2}`, flexShrink: 0 },
  content: { flex: 1, overflowY: "auto", "@media (max-width: 760px)": { paddingBottom: "64px" } },
  bottom: { display: "none", "@media (max-width: 760px)": { display: "flex", position: "fixed", bottom: 0, left: 0, right: 0, height: "60px", background: tokens.colorNeutralBackground1, borderTop: `1px solid ${tokens.colorNeutralStroke2}`, justifyContent: "space-around", alignItems: "center", zIndex: 10 } },
  bottomLink: { display: "flex", flexDirection: "column", alignItems: "center", fontSize: "11px", color: tokens.colorNeutralForeground2, textDecoration: "none", gap: "2px", background: "none", border: "none" },
  notif: { width: "360px", maxHeight: "440px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "6px" },
});

function Notifications() {
  const s = useSession();
  const qc = useQueryClient();
  const nav = useNavigate();
  const { data = [] } = useTable("notification", { filter: `_amp_recipientid_value eq ${s.userId}`, orderBy: ["createdon desc"], top: 50 });
  const unread = data.filter((n) => !n.amp_isread);
  const markAll = async () => {
    await Promise.all(unread.map((n) => update("notification", n.amp_notificationid, { amp_isread: true })));
    qc.invalidateQueries({ queryKey: ["dv", "notification"] });
  };
  return (
    <Popover positioning="below-end">
      <PopoverTrigger>
        <Button appearance="subtle" icon={<span style={{ position: "relative" }}><Alert24Regular />{unread.length > 0 && <CounterBadge count={unread.length} size="small" style={{ position: "absolute", top: -6, right: -8 }} />}</span>} aria-label="Notifications" />
      </PopoverTrigger>
      <PopoverSurface>
        <div className={useStyles().notif}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Text weight="semibold">Notifications</Text>
            {unread.length > 0 && <Button size="small" appearance="transparent" onClick={markAll}>Mark all read</Button>}
          </div>
          {data.length === 0 && <Text size={200}>You're all caught up.</Text>}
          {data.slice(0, 30).map((n) => (
            <div key={n.amp_notificationid} style={{ padding: 8, borderRadius: 6, background: n.amp_isread ? "transparent" : tokens.colorBrandBackground2, cursor: "pointer" }}
              onClick={async () => {
                if (!n.amp_isread) { await update("notification", n.amp_notificationid, { amp_isread: true }); qc.invalidateQueries({ queryKey: ["dv", "notification"] }); }
                if (n._amp_programid_value) {
                  const p = (await list("program", { filter: `amp_programid eq ${n._amp_programid_value}`, select: ["amp_programid", "amp_entity"] }))[0];
                  nav(entityOf(p) === "Conference" ? `/conferences/${n._amp_programid_value}` : `/programs/${n._amp_programid_value}`);
                } else nav("/tasks");
              }}>
              <Text size={300} weight={n.amp_isread ? "regular" : "semibold"} block>{n.amp_name}</Text>
              <Text size={200} block>{n.amp_message}</Text>
              <Text size={100} style={{ color: tokens.colorNeutralForeground3 }}>{fmtDateTime(n.createdon)}</Text>
            </div>
          ))}
        </div>
      </PopoverSurface>
    </Popover>
  );
}

export function Layout() {
  const st = useStyles();
  const s = useSession();
  const nav = useNavigate();
  const loc = useLocation();
  const [hidden, setHidden] = useState(false);
  const [search, setSearch] = useState("");
  const { entity, entities, setEntity } = useEntity();
  const scannerOnly = entity === "Conference" && s.positionNames.length > 0 && s.positionNames.every((n) => n === CPOS.SCAN);
  const items = NAV.filter((n) => (!n.entity || n.entity === entity) && n.visible(s))
    .filter((n) => n.path !== "/admin" || (entity === "Conference" ? s.isConfManager : s.isManager))
    .filter((n) => !scannerOnly || ["/conf/scanner", "/profile"].includes(n.path));
  const bottom = (entity === "Conference" ? ["/conferences", "/tasks", "/conf/scanner", "/profile"] : ["/dashboard", "/tasks", "/programs", "/profile"]).map((p) => items.find((i) => i.path === p)).filter(Boolean) as NavItem[];

  return (
    <div className={st.shell}>
      <aside className={mergeClasses(st.side, hidden && st.sideHidden)}>
        <div className={st.brand}>
          <Text weight="bold" size={500} style={{ color: "white" }}>{entity === "Conference" ? "Andalusia Conferences" : "Andalusia Academy"}</Text>
          <Text size={200} style={{ color: "rgba(255,255,255,0.75)" }}>Work Management System</Text>
        </div>
        <nav className={st.nav}>
          {items.map((i) => (
            <NavLink key={i.path} to={i.path} className={({ isActive }) => mergeClasses(st.link, isActive && st.active)}>
              {i.icon}{i.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className={st.main}>
        <header className={st.top}>
          <Tooltip content={hidden ? "Show menu" : "Hide menu"} relationship="label">
            <Button appearance="subtle" icon={<Navigation24Regular />} onClick={() => setHidden((h) => !h)} />
          </Tooltip>
          <Input contentBefore={<Search24Regular />} placeholder="Search programs, tasks, instructors…" value={search} style={{ maxWidth: 380, flex: 1 }}
            onChange={(_, d) => setSearch(d.value)} onKeyDown={(e) => { if (e.key === "Enter" && search.trim()) nav(`/search?q=${encodeURIComponent(search.trim())}`); }} />
          <div style={{ flex: 1 }} />
          {entities.length > 1 && (
            <TabList size="small" selectedValue={entity} onTabSelect={(_, d) => { setEntity(d.value as Entity); nav("/"); }}>
              {entities.map((e) => <Tab key={e} value={e}>{e}</Tab>)}
            </TabList>
          )}
          <Tooltip content="Today's tasks" relationship="label">
            <Button appearance="subtle" icon={<CalendarToday24Regular />} onClick={() => nav("/tasks?due=today")} />
          </Tooltip>
          <Menu>
            <MenuTrigger><Button appearance="primary" icon={<Add24Regular />} aria-label="Quick add" /></MenuTrigger>
            <MenuPopover>
              <MenuList>
                <MenuItem onClick={() => nav("/tasks?new=1")}>New task</MenuItem>
                {entity === "Academy" && s.canCreateProgram && <MenuItem onClick={() => nav("/programs?new=1")}>New program</MenuItem>}
                {entity === "Academy" && <MenuItem onClick={() => nav("/visits?new=1")}>New visit</MenuItem>}
                {entity === "Conference" && s.confHas(CPOS.PART) && <MenuItem onClick={() => nav("/conf/board?new=1")}>New partner</MenuItem>}
                {entity === "Conference" && s.confHas(CPOS.REG) && <MenuItem onClick={() => nav("/conf/registration")}>New registration</MenuItem>}
                <MenuItem onClick={() => nav("/documents?new=1")}>New document record</MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>
          <Notifications />
          <Tooltip content={`${s.fullName} — ${s.primaryPositionName ?? ""}`} relationship="label">
            <Avatar name={s.fullName} color="brand" size={32} style={{ cursor: "pointer" }} onClick={() => nav("/profile")} />
          </Tooltip>
          {s.primaryPositionName && <Badge appearance="outline" style={{ maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.primaryPositionName}</Badge>}
        </header>
        <main className={st.content}>
          {s.positions.length === 0 && (
            <MessageBar intent="info" style={{ marginBottom: 12 }}>
              <MessageBarBody>
                Welcome, {s.fullName}. You have no Position yet, so you can see the general areas only. The Academy Manager (or Conference Manager) will assign
                your Position in Administration → Employee Registry; it applies the next time you open the app.
              </MessageBarBody>
            </MessageBar>
          )}
          <Outlet />
        </main>
      </div>
      <nav className={st.bottom}>
        {bottom.map((i) => (
          <NavLink key={i.path} to={i.path} className={st.bottomLink} style={{ color: loc.pathname.startsWith(i.path) ? tokens.colorBrandForeground1 : undefined }}>
            {i.icon}<span>{i.label.replace("Manager ", "")}</span>
          </NavLink>
        ))}
        <Menu>
          <MenuTrigger><button className={st.bottomLink}><MoreHorizontal24Regular /><span>More</span></button></MenuTrigger>
          <MenuPopover>
            <MenuList>
              {items.filter((i) => !bottom.includes(i)).map((i) => <MenuItem key={i.path} icon={i.icon} onClick={() => nav(i.path)}>{i.label}</MenuItem>)}
            </MenuList>
          </MenuPopover>
        </Menu>
      </nav>
    </div>
  );
}

export { BookOpen24Regular, Person24Regular };
