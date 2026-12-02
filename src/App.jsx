import { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from '@context/AuthContext';
import { FarmerAuthProvider } from '@context/FarmerAuthContext';
import { ToastProvider } from '@context/ToastContext';
import { PermissionsProvider } from '@context/PermissionsContext';
import { ModuleAccessProvider } from '@context/ModuleAccessContext';
import { FormConfigProvider }   from '@context/FormConfigContext';
import { ROUTES } from '@constants/routes';
import { ROUTE_REGISTRY } from '@constants/routeRegistry';
import AppLayout from '@layout/AppLayout/AppLayout';
import LoginPage from '@features/auth/LoginPage/LoginPage';
import PublicReportPage from '@features/soilTest/PublicReportPage/PublicReportPage';
import ProtectedRoute from '@components/common/ProtectedRoute/ProtectedRoute';
import FarmerProtectedRoute from '@components/common/FarmerProtectedRoute/FarmerProtectedRoute';
import FarmerLayout from '@layout/FarmerLayout/FarmerLayout';
import FarmerDashboardPage from '@features/farmerPortal/FarmerDashboardPage/FarmerDashboardPage';
import FarmerNewTestPage from '@features/farmerPortal/FarmerNewTestPage/FarmerNewTestPage';
import ToastContainer from '@common/Toast/ToastContainer';

/**
 * App — Root router.
 *
 * All protected screens are registered in `src/constants/routeRegistry.js`.
 * To add a screen: add one entry there — no changes needed here.
 */
export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <FarmerAuthProvider>
        <PermissionsProvider>
          <ModuleAccessProvider>
          <FormConfigProvider>
          <ToastProvider>
          <Routes>
            {/* Public — no login required */}
            <Route path={ROUTES.LOGIN} element={<LoginPage />} />
            <Route path={ROUTES.PUBLIC_SOIL_REPORT} element={<PublicReportPage />} />

            {/* Farmer self-service portal — separate session from staff (see FarmerAuthContext),
                but logs in through the same LoginPage (Farmer Login tab) and reuses the same
                sidebar-shell visual language via FarmerLayout. */}
            <Route
              path="/farmer"
              element={
                <FarmerProtectedRoute>
                  <FarmerLayout />
                </FarmerProtectedRoute>
              }
            >
              <Route index element={<FarmerDashboardPage />} />
              <Route path="new-test" element={<FarmerNewTestPage />} />
            </Route>

            {/* Protected shell — all registered routes rendered inside */}
            <Route
              path={ROUTES.DASHBOARD_ROOT}
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to={ROUTES.DASHBOARD} replace />} />

              {/* Auto-generated from ROUTE_REGISTRY — roles & permissions enforced per route */}
              {ROUTE_REGISTRY.map(({ path, component: Page, roles, permissions }) => (
                <Route
                  key={path}
                  path={path}
                  element={
                    <ProtectedRoute routePath={path} allowedRoles={roles} requiredPermissions={permissions}>
                      <Suspense fallback={
                        <div className="flex flex-col items-center justify-center gap-2 min-h-[60vh] text-muted-foreground text-sm">
                          <i className="fas fa-spinner fa-spin text-lg" />
                          Loading…
                        </div>
                      }>
                        <Page />
                      </Suspense>
                    </ProtectedRoute>
                  }
                />
              ))}
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to={ROUTES.LOGIN} replace />} />
          </Routes>
          <ToastContainer />
          </ToastProvider>
          </FormConfigProvider>
          </ModuleAccessProvider>
        </PermissionsProvider>
        </FarmerAuthProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
