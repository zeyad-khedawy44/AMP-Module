import {
  Button, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Popover, PopoverSurface, PopoverTrigger, Text, Tooltip, tokens,
} from "@fluentui/react-components";
import {
  Add24Regular, Alert24Regular, AppsList24Regular, Board24Regular, Building24Regular, CalendarLtr24Regular, CalendarToday24Regular, ChartMultiple24Regular,
  ChevronDown16Regular, DataPie24Regular, DocumentMultiple24Regular, History24Regular, LearningApp24Regular, Map24Regular, Money24Regular,
  Navigation24Regular, PeopleAudience24Regular, PeopleTeam24Regular, PersonCircle24Regular, QrCode24Regular, Search24Regular, Settings24Regular,
  TaskListLtr24Regular, TicketDiagonal24Regular, BookOpen24Regular, Location24Regular, ClockAlarm24Regular,
} from "@fluentui/react-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactElement } from "react";
import mark from "../assets/andalusia-mark.png?inline";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { list, update, useTable } from "../lib/dv";
import { useEntity } from "../lib/entity";
import { entityOf, type Entity } from "../lib/model";
import { useSession } from "../lib/session";
import { fmtDateTime } from "./ui";

/** entity: shown only in that entity; undefined = shared module (filtered by the selected entity inside). */
export interface NavItem { path: string; label: string; icon: ReactElement; group: NavGroup; entity?: Entity }

const GROUPS = ["Workspace", "Operations", "Finance & reports", "Records", "Settings"] as const;
type NavGroup = (typeof GROUPS)[number];

// Every module is shown to every user: Dataverse security roles (assigned by DevOps) decide what data they can read or change.
const HIDDEN_NAV = ["/profile", "/history", "/reports", "/conf/reports"];
export const NAV: NavItem[] = [
  { path: "/dashboard", label: "Dashboard", icon: <Board24Regular />, group: "Workspace", entity: "Academy" },
  { path: "/tasks", label: "My Tasks", icon: <TaskListLtr24Regular />, group: "Workspace" },
  { path: "/plan", label: "Plan", icon: <Map24Regular />, group: "Operations", entity: "Academy" },
  { path: "/planner", label: "Planner", icon: <CalendarLtr24Regular />, group: "Workspace" },
  { path: "/programs", label: "Programs", icon: <AppsList24Regular />, group: "Workspace", entity: "Academy" },
  { path: "/masterprograms", label: "Master programs", icon: <BookOpen24Regular />, group: "Workspace", entity: "Academy" },
  { path: "/people", label: "People", icon: <PeopleTeam24Regular />, group: "Operations" },
  { path: "/venues", label: "Venues", icon: <Building24Regular />, group: "Operations", entity: "Conference" },
  { path: "/locations", label: "Locations", icon: <Location24Regular />, group: "Operations", entity: "Academy" },
  { path: "/operations", label: "Operations", icon: <DataPie24Regular />, group: "Operations", entity: "Academy" },
  { path: "/finance", label: "Finance", icon: <Money24Regular />, group: "Finance & reports", entity: "Academy" },
  { path: "/schedule", label: "Schedule", icon: <CalendarToday24Regular />, group: "Operations" },
  { path: "/documents", label: "Documents", icon: <DocumentMultiple24Regular />, group: "Records" },
  { path: "/reports", label: "Reports", icon: <ChartMultiple24Regular />, group: "Finance & reports", entity: "Academy" },
  { path: "/history", label: "History", icon: <History24Regular />, group: "Records" },
  { path: "/training", label: "Training", icon: <LearningApp24Regular />, group: "Records" },
  { path: "/conferences", label: "Conferences", icon: <AppsList24Regular />, group: "Workspace", entity: "Conference" },
  { path: "/conf/board", label: "Board", icon: <PeopleAudience24Regular />, group: "Workspace", entity: "Conference" },
  { path: "/conf/followups", label: "Follow-ups", icon: <ClockAlarm24Regular />, group: "Workspace", entity: "Conference" },
  { path: "/conf/registration", label: "Registration", icon: <TicketDiagonal24Regular />, group: "Operations", entity: "Conference" },
  { path: "/conf/scanner", label: "Scanner", icon: <QrCode24Regular />, group: "Operations", entity: "Conference" },
  { path: "/conf/budget", label: "Budget & costs", icon: <Money24Regular />, group: "Finance & reports", entity: "Conference" },
  { path: "/conf/reports", label: "Conference reports", icon: <ChartMultiple24Regular />, group: "Finance & reports", entity: "Conference" },
  { path: "/admin", label: "Master data", icon: <Settings24Regular />, group: "Settings" },
  { path: "/profile", label: "Profile", icon: <PersonCircle24Regular />, group: "Settings" },
];

const notifStyle: React.CSSProperties = { width: 360, maxHeight: 440, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 };
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
const DRAWER = "(max-width: 900px)";
function usePref<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, set] = useState<T>(() => { try { const x = localStorage.getItem(key); return x ? (JSON.parse(x) as T) : init; } catch { return init; } });
  return [v, (n: T) => { set(n); try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* storage blocked */ } }];
}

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
        <button type="button" className="menu-btn" aria-label="Notifications"><Alert24Regular />{unread.length > 0 && <span className="count">{unread.length > 99 ? "99+" : unread.length}</span>}</button>
      </PopoverTrigger>
      <PopoverSurface>
        <div style={notifStyle}>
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
  const s = useSession();
  const nav = useNavigate();
  const loc = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const [collapsed, setCollapsed] = usePref("amp.sidebarCollapsed", false);
  const [closed, setClosed] = usePref<string[]>("amp.closedNavGroups", []);
  const [search, setSearch] = useState("");
  const { entity, entities, setEntity } = useEntity();
  // Hidden from the menu for now (2026-12-16): Profile, History and Reports; their pages still open by link.
  const items = NAV.filter((n) => (!n.entity || n.entity === entity) && !HIDDEN_NAV.includes(n.path));
  // Pages that belong to one entity switch the shell to it (e.g. opening a conference link while Academy is selected).
  useEffect(() => {
    const owner = NAV.find((n) => n.entity && (loc.pathname === n.path || loc.pathname.startsWith(`${n.path}/`)))?.entity
      ?? (loc.pathname.startsWith("/conf/") ? "Conference" : undefined);
    if (owner && owner !== entity) setEntity(owner);
  }, [loc.pathname]);
  const isActive = (p: string) => loc.pathname === p || loc.pathname.startsWith(`${p}/`);
  const toggleNav = () => (window.matchMedia(DRAWER).matches ? setNavOpen((o) => !o) : setCollapsed(!collapsed));
  const toggleGroup = (g: string) => setClosed(closed.includes(g) ? closed.filter((x) => x !== g) : [...closed, g]);

  return (
    <div className={`app-shell${navOpen ? " nav-open" : ""}${collapsed ? " is-collapsed" : ""}`}>
      <aside className="side-nav" aria-label="Main navigation">
        <div className="brand">
          <img src={mark} alt="" className="brand-mark" />
          <div className="brand-text">
            <div className="brand-title">{entity === "Conference" ? "Andalusia Conferences" : "Andalusia Academy"}</div>
            <div className="brand-sub">Work Management System</div>
          </div>
        </div>
        <nav>
          {GROUPS.map((g) => {
            const all = items.filter((i) => i.group === g);
            if (!all.length) return null;
            const isClosed = closed.includes(g);
            // A closed group still shows the screen you are on.
            const shown = collapsed ? all : isClosed ? all.filter((i) => isActive(i.path)) : all;
            return (
              <div key={g} className={`nav-group${isClosed ? " is-closed" : ""}`}>
                <button type="button" className="nav-group-toggle" aria-expanded={!isClosed} onClick={() => toggleGroup(g)}>
                  <span className="nav-group-label">{g}</span>
                  <span className="nav-group-chevron"><ChevronDown16Regular /></span>
                </button>
                <div className="nav-group-items">
                  {shown.map((i) => (
                    <NavLink key={i.path} to={i.path} title={collapsed ? i.label : undefined} aria-label={collapsed ? i.label : undefined}
                      onClick={() => setNavOpen(false)} className={({ isActive: on }) => `nav-item${on ? " active" : ""}`}>
                      {i.icon}<span className="nav-label">{i.label}</span>
                    </NavLink>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>
      </aside>
      <div className="nav-scrim" onClick={() => setNavOpen(false)} aria-hidden="true" />

      <div className="main">
        <header className="top-bar">
          <button type="button" className="menu-btn" onClick={toggleNav} aria-label={collapsed ? "Expand the menu" : "Collapse the menu"}>
            <Navigation24Regular />
          </button>
          <span className="app-title">Andalusia <span className="app-title-dash">–</span> {entity === "Conference" ? "Conferences" : "Academy"}</span>
          <div className="global-search">
            <Search24Regular />
            <input placeholder="Search programs, tasks, people…" value={search} aria-label="Search"
              onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && search.trim()) nav(`/search?q=${encodeURIComponent(search.trim())}`); }} />
          </div>
          <span className="spacer" />
          {entities.length > 1 && (
            <div className="entity-switch" role="group" aria-label="Entity">
              {entities.map((e) => (
                <button key={e} type="button" aria-pressed={entity === e} onClick={() => { setEntity(e); nav("/"); }}>{e}</button>
              ))}
            </div>
          )}
          <Tooltip content="Today's tasks" relationship="label">
            <button type="button" className="menu-btn" onClick={() => nav("/tasks?due=today")}><CalendarToday24Regular /></button>
          </Tooltip>
          <Menu>
            <MenuTrigger disableButtonEnhancement>
              <button type="button" className="menu-btn is-mint" aria-label="Quick add"><Add24Regular /></button>
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                <MenuItem onClick={() => nav("/tasks?new=1")}>New task</MenuItem>
                {entity === "Academy" && <MenuItem onClick={() => nav("/programs?new=1")}>New program</MenuItem>}
                {entity === "Conference" && <MenuItem onClick={() => nav("/conf/board?new=1")}>New partner</MenuItem>}
                {entity === "Conference" && <MenuItem onClick={() => nav("/conf/registration")}>New registration</MenuItem>}
                <MenuItem onClick={() => nav("/documents?new=1")}>New document record</MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>
          <Notifications />
          <button type="button" className="user-chip" onClick={() => nav("/profile")} title={s.fullName}>
            <span className="user-avatar" aria-hidden="true">{initials(s.fullName)}</span>
            <span className="user-text">
              <span className="user-name">{s.fullName}</span>
              <span className="user-role">{s.profile?.amp_jobtitle || "Profile"}</span>
            </span>
          </button>
        </header>
        <main className="content-scroll" id="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

