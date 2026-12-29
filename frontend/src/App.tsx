import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { Sidebar } from '@/components/Sidebar';
import { SidebarProvider } from '@/context/SidebarContext';
import { LoadingProvider } from '@/context/LoadingContext';
import { SystemAlertHost } from '@/components/SystemAlertModal';
import { auth } from '@/lib/auth';
import { api } from '@/services/api';
import LoginPage from '@/pages/Login';
import DashboardPage from '@/pages/Dashboard';
import DashboardHSEPage from '@/pages/DashboardHSE';
import DashboardGAPage from '@/pages/DashboardGA';
import CreateRequestPage from '@/pages/CreateRequest';
import MyRequestsPage from '@/pages/MyRequests';
import HistoryPage from '@/pages/History';
import ReviewRequestsPage from '@/pages/ReviewRequests';
import MonitoringHSEPage from '@/pages/MonitoringHSE';
import InspectionPage from '@/pages/InspectionPage';
import GisGeofencePage from '@/pages/GisGeofencePage';
import AuditReportsPage from '@/pages/AuditReportsPage';
import ProfilePage from '@/pages/Profile';
import MasterDataPage from '@/pages/MasterData';
import ActivityLogsPage from '@/pages/ActivityLogsPage';
import PublicQrVerifyPage from '@/pages/PublicQrVerify';
import AparScanPage from '@/pages/AparScanPage';

const SessionSyncContext = createContext<{ initialSyncDone: boolean }>({ initialSyncDone: false });

function ProtectedRoute() {
  const [initialSyncDone, setInitialSyncDone] = useState(false);
  const lastSyncRef = useRef<number>(0);

  useEffect(() => {
    if (!auth.isAuthenticated()) {
      setInitialSyncDone(true);
      return;
    }

    let active = true;

    const syncSession = (force = false) => {
      const now = Date.now();
      if (!force && now - lastSyncRef.current < 8000) return;
      lastSyncRef.current = now;

      api.getCurrentUser()
        .then((res) => {
          if (active && res?.success && res.data) {
            auth.setUser(res.data);
          }
        })
        .catch(() => {
          // Keep active session on transient network error
        })
        .finally(() => {
          if (active) setInitialSyncDone(true);
        });
    };

    syncSession(true);

    const handleFocus = () => syncSession(false);
    window.addEventListener('focus', handleFocus);

    return () => {
      active = false;
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  if (!auth.isAuthenticated()) {
    return <Navigate to="/login" replace />;
  }

  return (
    <SessionSyncContext.Provider value={{ initialSyncDone }}>
      <SidebarProvider>
        <div className="h-screen flex bg-background text-gray-900 overflow-hidden font-sans antialiased relative">
          <Sidebar />
          <div className="flex-1 flex flex-col h-screen overflow-hidden min-w-0 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]">
            <Outlet />
          </div>
        </div>
      </SidebarProvider>
    </SessionSyncContext.Provider>
  );
}

function PermissionRoute({
  permissions,
  children,
}: {
  permissions: string[];
  children: ReactNode;
}) {
  const { initialSyncDone } = useContext(SessionSyncContext);
  const [, setSyncTick] = useState(0);

  useEffect(() => {
    const onUpdate = () => setSyncTick((t) => t + 1);
    window.addEventListener('auth:user-updated', onUpdate);
    return () => window.removeEventListener('auth:user-updated', onUpdate);
  }, []);

  const hasAccess = auth.hasAnyPermission(permissions);

  // Wait for initial /auth/me sync before redirecting, so newly granted permissions don't bounce
  if (!hasAccess && !initialSyncDone) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background">
        <div className="w-7 h-7 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!hasAccess) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

function RootDashboard() {
  const [, setSyncTick] = useState(0);

  useEffect(() => {
    const onUpdate = () => setSyncTick((t) => t + 1);
    window.addEventListener('auth:user-updated', onUpdate);
    return () => window.removeEventListener('auth:user-updated', onUpdate);
  }, []);

  const role = auth.getRole();
  if (role === 'hse' || role === 'pic_k3' || role === 'inspektor' || role === 'hse_section_head') return <DashboardHSEPage />;
  if (role === 'ga_dept_head' || role === 'ga_div_head') return <DashboardGAPage />;
  if (auth.hasAnyPermission(['review.ga_dept.view', 'review.ga_div.view'])) return <DashboardGAPage />;
  return <DashboardPage />;
}

export default function App() {
  return (
    <LoadingProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/verify-permit/:token" element={<PublicQrVerifyPage />} />
          <Route path="/scan/apar/:code" element={<AparScanPage />} />

          <Route path="/" element={<ProtectedRoute />}>
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<RootDashboard />} />
            <Route
              path="create-request"
              element={
                <PermissionRoute permissions={['permits.request.view', 'permits.request.create', 'permits.request.edit']}>
                  <CreateRequestPage />
                </PermissionRoute>
              }
            />
            <Route
              path="my-requests"
              element={
                <PermissionRoute permissions={['permits.own.view', 'permits.own.manage']}>
                  <MyRequestsPage />
                </PermissionRoute>
              }
            />
            <Route
              path="history"
              element={
                <PermissionRoute permissions={['permits.history.view', 'permits.history.manage', 'permits.own.view']}>
                  <HistoryPage />
                </PermissionRoute>
              }
            />
            <Route
              path="review"
              element={
                <PermissionRoute
                  permissions={[
                    'review.pic.view', 'review.pic.approve',
                    'review.hse.view', 'review.hse.approve',
                    'review.ga_dept.view', 'review.ga_dept.approve',
                    'review.ga_div.view', 'review.ga_div.approve',
                    'review.close.manage',
                  ]}
                >
                  <ReviewRequestsPage />
                </PermissionRoute>
              }
            />
            <Route
              path="monitoring"
              element={
                <PermissionRoute
                  permissions={[
                    'monitoring.facilities.view', 'monitoring.facilities.create',
                    'monitoring.facilities.edit', 'monitoring.facilities.delete',
                    'monitoring.facilities.manage', 'monitoring.capa.view',
                    'monitoring.capa.create', 'monitoring.capa.approve',
                    'monitoring.capa.manage',
                    'monitoring.reports.view', 'monitoring.reports.create',
                    'monitoring.reports.approve_safety_officer', 'monitoring.reports.approve_section_head',
                  ]}
                >
                  <MonitoringHSEPage />
                </PermissionRoute>
              }
            />
            <Route
              path="inspeksi"
              element={
                <PermissionRoute
                  permissions={[
                    'monitoring.inspections.view', 'monitoring.inspections.create',
                    'monitoring.inspections.approve', 'monitoring.inspections.manage',
                    'monitoring.reports.view', 'monitoring.reports.create',
                    'monitoring.reports.approve_safety_officer', 'monitoring.reports.approve_section_head',
                  ]}
                >
                  <InspectionPage />
                </PermissionRoute>
              }
            />
            <Route
              path="monitoring/inspeksi"
              element={
                <PermissionRoute
                  permissions={[
                    'monitoring.inspections.view', 'monitoring.inspections.create',
                    'monitoring.inspections.approve', 'monitoring.inspections.manage',
                    'monitoring.reports.view', 'monitoring.reports.create',
                    'monitoring.reports.approve_safety_officer', 'monitoring.reports.approve_section_head',
                  ]}
                >
                  <InspectionPage />
                </PermissionRoute>
              }
            />
            <Route
              path="gis-map"
              element={
                <PermissionRoute permissions={['monitoring.gis.view', 'monitoring.gis.edit', 'monitoring.gis.manage']}>
                  <GisGeofencePage />
                </PermissionRoute>
              }
            />
            <Route
              path="laporan-audit"
              element={
                <PermissionRoute
                  permissions={[
                    'monitoring.reports.view',
                    'monitoring.reports.create',
                    'monitoring.reports.approve_safety_officer',
                    'monitoring.reports.approve_section_head',
                  ]}
                >
                  <AuditReportsPage />
                </PermissionRoute>
              }
            />
            <Route
              path="master-data"
              element={
                <PermissionRoute
                  permissions={[
                    'rbac.users.view', 'rbac.roles.view',
                    'master.permit_types.view', 'master.ppe.view',
                    'master.loc_vendor.view', 'master.settings.view',
                    'master.checklists.view',
                  ]}
                >
                  <MasterDataPage />
                </PermissionRoute>
              }
            />
            <Route
              path="activity-logs"
              element={
                <PermissionRoute permissions={['rbac.roles.view']}>
                  <ActivityLogsPage />
                </PermissionRoute>
              }
            />
            <Route path="profile" element={<ProfilePage />} />
          </Route>
        </Routes>
      </Router>
      <SystemAlertHost />
    </LoadingProvider>
  );
}
