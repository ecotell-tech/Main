import { useAuth } from '@context/AuthContext';
import { ROLES }   from '@constants/roles';
import AgronomistDashboard from './AgronomistDashboard';
import SupervisorDashboard from '@features/supervisor/SupervisorDashboardPage/SupervisorDashboardPage';
import AdminDashboard      from '@features/admin/AdminDashboardPage/AdminDashboardPage';
import ManagerDashboard    from '@features/manager/ManagerDashboardPage/ManagerDashboardPage';
import DEODashboard        from '@features/deo/DEODashboardPage/DEODashboardPage';

// Statically imported (not lazy()) on purpose: App.jsx already lazy-loads this whole
// DashboardPage behind one Suspense boundary at the route level, and every logged-in
// user needs exactly one of these five immediately on landing. Lazy-loading them again
// here just adds a second, sequential chunk round-trip on top of the first — on a slow
// connection that shows as a near-blank page (just App.jsx's tiny "Loading…" fallback)
// for several extra seconds right after login, before any real content appears.

export default function DashboardPage() {
  const { currentUser } = useAuth();
  const role = currentUser?.role;

  let Dashboard;
  if (role === ROLES.TEAM_LEAD) {
    Dashboard = SupervisorDashboard;
  } else if (role === ROLES.ADMIN) {
    Dashboard = AdminDashboard;
  } else if (role === ROLES.MANAGER) {
    Dashboard = ManagerDashboard;
  } else if (role === ROLES.DATA_ENTRY_OPERATOR) {
    Dashboard = DEODashboard;
  } else {
    Dashboard = AgronomistDashboard;
  }

  return <Dashboard />;
}
