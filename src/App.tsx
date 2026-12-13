import { FluentProvider, Toaster } from "@fluentui/react-components";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { ErrorNote, Loading, TOASTER_ID } from "./components/ui";
import { EntityProvider, useEntity } from "./lib/entity";
import { SessionProvider, useSessionQuery, useSession, type Session } from "./lib/session";
import { appTheme } from "./lib/theme";
import { AdminPage } from "./pages/Admin";
import { DashboardPage } from "./pages/Dashboard";
import { DocumentsPage } from "./pages/Documents";
import { FinancePage } from "./pages/Finance";
import { HistoryPage } from "./pages/History";
import { InstructorsPage } from "./pages/Instructors";
import { SetupScreen } from "./pages/Onboarding";
import { OperationsPage } from "./pages/Operations";
import { PlanPage } from "./pages/Plan";
import { PlannerPage } from "./pages/Planner";
import { ProfilePage } from "./pages/Profile";
import { ProgramsPage } from "./pages/Programs";
import { ProgramWorkspacePage } from "./pages/ProgramWorkspace";
import { ReportsPage } from "./pages/Reports";
import { SchedulePage } from "./pages/Schedule";
import { SearchPage } from "./pages/Search";
import { TasksPage } from "./pages/Tasks";
import { TrainingPage } from "./pages/Training";
import { VisitsPage } from "./pages/Visits";
import { BoardPage } from "./pages/conference/Board";
import { BudgetPage } from "./pages/conference/Budget";
import { ConferencesPage, ConferenceWorkspacePage } from "./pages/conference/Conferences";
import { ConfReportsPage } from "./pages/conference/ConfReports";
import { RegistrationPage } from "./pages/conference/Registration";
import { ScannerPage } from "./pages/conference/Scanner";

const DEFAULT_ROUTE: Record<string, string> = {
  "Manager Dashboard": "/dashboard", "My Work": "/tasks", Tasks: "/tasks", Plan: "/plan", Visits: "/visits", Planner: "/planner",
  Programs: "/programs", Operations: "/operations", Finance: "/finance", Schedule: "/schedule", Documents: "/documents", Reports: "/reports",
  History: "/history", Training: "/training", Administration: "/admin", Profile: "/profile",
};
const CONF_ROUTE: Record<string, string> = { Board: "/conf/board", Conferences: "/conferences", "Registration & Attendance": "/conf/registration", Scanner: "/conf/scanner", "Budget & Costs": "/conf/budget" };
export const homeOf = (s: Session, entity: "Academy" | "Conference") => entity === "Conference"
  ? (s.defaultView && CONF_ROUTE[s.defaultView]) || (s.positionNames.length === 1 && s.positionNames[0] === "On-site Scanner" ? "/conf/scanner" : "/conferences")
  : (s.defaultView && DEFAULT_ROUTE[s.defaultView]) || (s.isManager ? "/dashboard" : "/tasks");

function Home() {
  const s = useSession();
  const { entity } = useEntity();
  return <Navigate to={homeOf(s, entity)} replace />;
}
function AdminGuard({ children }: { children: React.ReactElement }) {
  const s = useSession();
  const { entity } = useEntity();
  return (entity === "Conference" ? s.isConfManager : s.isManager) ? children : <Navigate to="/tasks" replace />;
}

function Guard({ allow, children }: { allow: boolean; children: React.ReactElement }) {
  return allow ? children : <Navigate to="/tasks" replace />;
}

function Routed({ session }: { session: Session }) {
  return (
    <SessionProvider session={session}>
      <EntityProvider>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="dashboard" element={<Guard allow={session.isManager}><DashboardPage /></Guard>} />
            <Route path="tasks" element={<TasksPage />} />
            <Route path="plan" element={<PlanPage />} />
            <Route path="visits" element={<VisitsPage />} />
            <Route path="planner" element={<PlannerPage />} />
            <Route path="programs" element={<ProgramsPage />} />
            <Route path="programs/:id" element={<ProgramWorkspacePage />} />
            <Route path="instructors" element={<InstructorsPage />} />
            <Route path="operations" element={<OperationsPage />} />
            <Route path="finance" element={<FinancePage />} />
            <Route path="schedule" element={<SchedulePage />} />
            <Route path="documents" element={<DocumentsPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="training" element={<TrainingPage />} />
            <Route path="admin" element={<AdminGuard><AdminPage /></AdminGuard>} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="conferences" element={<ConferencesPage />} />
            <Route path="conferences/:id" element={<ConferenceWorkspacePage />} />
            <Route path="conf/board" element={<BoardPage />} />
            <Route path="conf/registration" element={<RegistrationPage />} />
            <Route path="conf/scanner" element={<ScannerPage />} />
            <Route path="conf/budget" element={<BudgetPage />} />
            <Route path="conf/reports" element={<ConfReportsPage />} />
            <Route path="*" element={<Home />} />
          </Route>
        </Routes>
      </HashRouter>
      </EntityProvider>
    </SessionProvider>
  );
}

export default function App() {
  const { data, error, isLoading } = useSessionQuery();
  const theme = appTheme(data?.status === "ready" ? data.session.theme : "Terracotta");
  return (
    <FluentProvider theme={theme} style={{ minHeight: "100vh" }}>
      <Toaster toasterId={TOASTER_ID} position="top-end" />
      {isLoading && <Loading label="Signing you in…" />}
      {error && <div style={{ padding: 24 }}><ErrorNote error={error} /></div>}
      {data?.status === "setup" && <SetupScreen fullName={data.fullName} />}
      {data?.status === "ready" && <Routed session={data.session} />}
    </FluentProvider>
  );
}
