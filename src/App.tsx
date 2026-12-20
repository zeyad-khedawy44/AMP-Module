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
import { PeoplePage } from "./pages/People";
import { VenuesPage } from "./pages/Venues";
import { PersonDetailPage, VenueDetailPage } from "./pages/Details";
import { SetupScreen } from "./pages/Onboarding";
import { OperationsPage } from "./pages/Operations";
import { PlanPage } from "./pages/Plan";
import { PlannerPage } from "./pages/Planner";
import { ProfilePage } from "./pages/Profile";
import { ProgramsPage } from "./pages/Programs";
import { LocationsPage, MasterProgramsPage } from "./pages/MasterPrograms";
import { ProgramWorkspacePage } from "./pages/ProgramWorkspace";
import { ReportsPage } from "./pages/Reports";
import { SchedulePage } from "./pages/Schedule";
import { SearchPage } from "./pages/Search";
import { TasksPage } from "./pages/Tasks";
import { TrainingPage } from "./pages/Training";
import { BoardPage } from "./pages/conference/Board";
import { FollowUpsPage } from "./pages/conference/FollowUps";
import { BudgetPage } from "./pages/conference/Budget";
import { ConferencesPage, ConferenceWorkspacePage } from "./pages/conference/Conferences";
import { ConfReportsPage } from "./pages/conference/ConfReports";
import { RegistrationPage } from "./pages/conference/Registration";
import { ScannerPage } from "./pages/conference/Scanner";

const DEFAULT_ROUTE: Record<string, string> = {
  "Manager Dashboard": "/dashboard", "My Work": "/tasks", Tasks: "/tasks", Plan: "/plan", Planner: "/planner",
  Programs: "/programs", Operations: "/operations", Finance: "/finance", Schedule: "/schedule", Documents: "/documents", Reports: "/reports",
  History: "/history", Training: "/training", Administration: "/admin", Profile: "/profile",
};
const CONF_ROUTE: Record<string, string> = { Board: "/conf/board", Conferences: "/conferences", "Registration & Attendance": "/conf/registration", Scanner: "/conf/scanner", "Budget & Costs": "/conf/budget" };
export const homeOf = (s: Session, entity: "Academy" | "Conference") => entity === "Conference"
  ? (s.defaultView && CONF_ROUTE[s.defaultView]) || "/conferences"
  : (s.defaultView && DEFAULT_ROUTE[s.defaultView]) || "/dashboard";

function Home() {
  const s = useSession();
  const { entity } = useEntity();
  return <Navigate to={homeOf(s, entity)} replace />;
}
function Routed({ session }: { session: Session }) {
  return (
    <SessionProvider session={session}>
      <EntityProvider>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="tasks" element={<TasksPage />} />
            <Route path="plan" element={<PlanPage />} />
            <Route path="visits" element={<Navigate to="/" replace />} />
            <Route path="planner" element={<PlannerPage />} />
            <Route path="programs" element={<ProgramsPage />} />
            <Route path="programs/:id" element={<ProgramWorkspacePage />} />
            <Route path="masterprograms" element={<MasterProgramsPage />} />
            <Route path="locations" element={<LocationsPage />} />
            <Route path="people" element={<PeoplePage />} />
            <Route path="people/:id" element={<PersonDetailPage />} />
            <Route path="venues" element={<VenuesPage />} />
            <Route path="venues/:id" element={<VenueDetailPage />} />
            <Route path="instructors" element={<Navigate to="/people" replace />} />
            <Route path="operations" element={<OperationsPage />} />
            <Route path="finance" element={<FinancePage />} />
            <Route path="schedule" element={<SchedulePage />} />
            <Route path="documents" element={<DocumentsPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="training" element={<TrainingPage />} />
            <Route path="admin" element={<AdminPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="conferences" element={<ConferencesPage />} />
            <Route path="conferences/:id" element={<ConferenceWorkspacePage />} />
            <Route path="conf/board" element={<BoardPage />} />
            <Route path="conf/followups" element={<FollowUpsPage />} />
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
  const theme = appTheme();
  return (
    <FluentProvider theme={theme} style={{ height: "100vh", background: "transparent" }}>
      <Toaster toasterId={TOASTER_ID} position="top-end" />
      {isLoading && <Loading label="Signing you in…" />}
      {error && <div style={{ padding: 24 }}><ErrorNote error={error} /></div>}
      {data?.status === "setup" && <SetupScreen fullName={data.fullName} />}
      {data?.status === "ready" && <Routed session={data.session} />}
    </FluentProvider>
  );
}
