import { FluentProvider, Toaster } from "@fluentui/react-components";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { ErrorNote, Loading, TOASTER_ID } from "./components/ui";
import { SessionProvider, useSessionQuery, type Session } from "./lib/session";
import { appTheme } from "./lib/theme";
import { AdminPage } from "./pages/Admin";
import { DashboardPage } from "./pages/Dashboard";
import { DocumentsPage } from "./pages/Documents";
import { FinancePage } from "./pages/Finance";
import { HistoryPage } from "./pages/History";
import { InstructorsPage } from "./pages/Instructors";
import { RegisterScreen, SetupScreen } from "./pages/Onboarding";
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

const DEFAULT_ROUTE: Record<string, string> = {
  "Manager Dashboard": "/dashboard", "My Work": "/tasks", Tasks: "/tasks", Plan: "/plan", Visits: "/visits", Planner: "/planner",
  Programs: "/programs", Operations: "/operations", Finance: "/finance", Schedule: "/schedule", Documents: "/documents", Reports: "/reports",
  History: "/history", Training: "/training", Administration: "/admin", Profile: "/profile",
};
const home = (s: Session) => (s.defaultView && DEFAULT_ROUTE[s.defaultView]) || (s.isManager ? "/dashboard" : "/tasks");

function Guard({ allow, children }: { allow: boolean; children: React.ReactElement }) {
  return allow ? children : <Navigate to="/tasks" replace />;
}

function Routed({ session }: { session: Session }) {
  return (
    <SessionProvider session={session}>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Navigate to={home(session)} replace />} />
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
            <Route path="admin" element={<Guard allow={session.isManager}><AdminPage /></Guard>} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="*" element={<Navigate to={home(session)} replace />} />
          </Route>
        </Routes>
      </HashRouter>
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
      {data?.status === "register" && <RegisterScreen userId={data.userId} fullName={data.fullName} upn={data.upn} hasManager={data.hasManager} />}
      {data?.status === "ready" && <Routed session={data.session} />}
    </FluentProvider>
  );
}
