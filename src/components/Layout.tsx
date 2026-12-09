import {
  Avatar, Badge, Button, CounterBadge, Input, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Popover, PopoverSurface, PopoverTrigger,
  Text, Tooltip, makeStyles, mergeClasses, tokens,
} from "@fluentui/react-components";
import {
  Add24Regular, AppsList24Regular, Board24Regular, BookOpen24Regular, Building24Regular, CalendarLtr24Regular, ChartMultiple24Regular,
  DataPie24Regular, DocumentMultiple24Regular, History24Regular, LearningApp24Regular, Map24Regular, MoreHorizontal24Regular,
  Navigation24Regular, PeopleTeam24Regular, Person24Regular, PersonCircle24Regular, Search24Regular, Settings24Regular,
  TaskListLtr24Regular, Alert24Regular, Money24Regular, CalendarToday24Regular,
} from "@fluentui/react-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactElement } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { update, useTable } from "../lib/dv";
import { useSession, type Session } from "../lib/session";
import { fmtDateTime } from "./ui";

export interface NavItem { path: string; label: string; icon: ReactElement; visible: (s: Session) => boolean }

const has = (s: Session, ...m: string[]) => s.isManager || m.some((x) => s.modules.has(x));
export const NAV: NavItem[] = [
  { path: "/dashboard", label: "Manager Dashboard", icon: <Board24Regular />, visible: (s) => s.isManager },
  { path: "/tasks", label: "My Tasks", icon: <TaskListLtr24Regular />, visible: () => true },
  { path: "/plan", label: "Plan", icon: <Map24Regular />, visible: (s) => s.isOperations || has(s, "Commercial", "Plan") },
  { path: "/visits", label: "Visits", icon: <Building24Regular />, visible: (s) => s.isOperations || has(s, "Commercial", "Visits") },
  { path: "/planner", label: "Planner", icon: <CalendarLtr24Regular />, visible: (s) => has(s, "Planner", "My Work") },
  { path: "/programs", label: "Programs", icon: <AppsList24Regular />, visible: () => true },
  { path: "/instructors", label: "Instructors", icon: <PeopleTeam24Regular />, visible: () => true },
  { path: "/operations", label: "Operations", icon: <DataPie24Regular />, visible: (s) => s.isOperations || has(s, "Operations") },
  { path: "/finance", label: "Finance", icon: <Money24Regular />, visible: (s) => has(s, "Finance") },
  { path: "/schedule", label: "Schedule", icon: <CalendarToday24Regular />, visible: (s) => has(s, "Schedule", "Delivery") },
  { path: "/documents", label: "Documents", icon: <DocumentMultiple24Regular />, visible: () => true },
  { path: "/reports", label: "Reports", icon: <ChartMultiple24Regular />, visible: (s) => has(s, "Reports") },
  { path: "/history", label: "History", icon: <History24Regular />, visible: () => true },
  { path: "/training", label: "Training", icon: <LearningApp24Regular />, visible: () => true },
  { path: "/admin", label: "Administration", icon: <Settings24Regular />, visible: (s) => s.isManager },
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
                if (n._amp_programid_value) nav(`/programs/${n._amp_programid_value}`); else nav("/tasks");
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
  const items = NAV.filter((n) => n.visible(s));
  const bottom = ["/dashboard", "/tasks", "/programs", "/profile"].map((p) => items.find((i) => i.path === p)).filter(Boolean) as NavItem[];

  return (
    <div className={st.shell}>
      <aside className={mergeClasses(st.side, hidden && st.sideHidden)}>
        <div className={st.brand}>
          <Text weight="bold" size={500} style={{ color: "white" }}>Andalusia Academy</Text>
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
          <Tooltip content="Today's tasks" relationship="label">
            <Button appearance="subtle" icon={<CalendarToday24Regular />} onClick={() => nav("/tasks?due=today")} />
          </Tooltip>
          <Menu>
            <MenuTrigger><Button appearance="primary" icon={<Add24Regular />} aria-label="Quick add" /></MenuTrigger>
            <MenuPopover>
              <MenuList>
                <MenuItem onClick={() => nav("/tasks?new=1")}>New task</MenuItem>
                {s.canCreateProgram && <MenuItem onClick={() => nav("/programs?new=1")}>New program</MenuItem>}
                <MenuItem onClick={() => nav("/visits?new=1")}>New visit</MenuItem>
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
        <main className={st.content}><Outlet /></main>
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
