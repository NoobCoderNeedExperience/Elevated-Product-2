import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { RequireAuth } from './components/RequireAuth';
import { ApiProvider, TankProvider } from './lib/context';
import type { Api } from './lib/api';
import { LoginPage } from './pages/Login';
import { DashboardPage } from './pages/Dashboard';
import { AlertsPage } from './pages/Alerts';
import { SettingsPage } from './pages/Settings';

// The charts library is large, so the analytics page loads on first visit.
const AnalyticsPage = lazy(() => import('./pages/Analytics').then((m) => ({ default: m.AnalyticsPage })));

export function AppRoutes({ api }: { api?: Api }) {
  return (
    <ApiProvider api={api}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <RequireAuth>
              <TankProvider>
                <Layout />
              </TankProvider>
            </RequireAuth>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route
            path="analytics"
            element={
              <Suspense fallback={<p className="muted" role="status">Đang tải trang phân tích…</p>}>
                <AnalyticsPage />
              </Suspense>
            }
          />
          <Route path="alerts" element={<AlertsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ApiProvider>
  );
}
