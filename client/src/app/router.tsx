import { createBrowserRouter, Outlet, ScrollRestoration } from 'react-router-dom'
import { AppLayout } from '../components/layout/AppLayout'
import { LoadErrorPage } from './LoadErrorPage'
import { NotFoundPage } from './NotFoundPage'
import { ProjectPages } from '../features/projects/ProjectPages'
import { ProtectedRoute } from '../features/auth/ProtectedRoute'

/** Each page is downloaded when it is first opened. */
export const router = createBrowserRouter([
  {
    element: <><ScrollRestoration /><Outlet /></>,
    errorElement: <LoadErrorPage />,
    hydrateFallbackElement: <p className="page-loading" role="status">Loading…</p>,
    children: [
      { path: '/login', lazy: async () => ({ Component: (await import('../features/auth/LoginPage')).LoginPage }) },
      { path: '/register', lazy: async () => ({ Component: (await import('../features/auth/RegisterPage')).RegisterPage }) },
      { path: '/sample-report', lazy: async () => ({ Component: (await import('../features/public/SampleReportPage')).SampleReportPage }) },
      {
        path: '/',
        element: <ProtectedRoute />,
        children: [
          {
            element: <AppLayout />,
            children: [
              { index: true, lazy: async () => ({ Component: (await import('../features/dashboard/DashboardPage')).DashboardPage }) },
              { path: 'projects', lazy: async () => ({ Component: (await import('../features/projects/ProjectsPage')).ProjectsPage }) },
              {
                element: <ProjectPages />,
                children: [
                  { path: 'projects/:id', lazy: async () => ({ Component: (await import('../features/projects/ProjectDetailsPage')).ProjectDetailsPage }) },
                  { path: 'projects/:id/connections', lazy: async () => ({ Component: (await import('../features/connections/ConnectionsPage')).ConnectionsPage }) },
                  { path: 'projects/:id/api-endpoints', lazy: async () => ({ Component: (await import('../features/api-imports/ApiEndpointsPage')).ApiEndpointsPage }) },
                  { path: 'projects/:id/discovery', lazy: async () => ({ Component: (await import('../features/discovery/DiscoveryPage')).DiscoveryPage }) },
                  { path: 'projects/:id/requirements', lazy: async () => ({ Component: (await import('../features/requirements/RequirementsPage')).RequirementsPage }) },
                  { path: 'projects/:id/requirements/:requirementId', lazy: async () => ({ Component: (await import('../features/requirements/RequirementPage')).RequirementPage }) },
                  { path: 'projects/:id/test-cases', lazy: async () => ({ Component: (await import('../features/test-cases/TestCasesPage')).TestCasesPage }) },
                  { path: 'projects/:id/test-cases/:testCaseId', lazy: async () => ({ Component: (await import('../features/test-cases/TestCasePage')).TestCasePage }) },
                  { path: 'projects/:id/test-runs', lazy: async () => ({ Component: (await import('../features/test-runs/TestRunsPage')).TestRunsPage }) },
                  { path: 'projects/:id/test-runs/:runId', lazy: async () => ({ Component: (await import('../features/test-runs/TestRunPage')).TestRunPage }) },
                  { path: 'projects/:id/performance-runs', lazy: async () => ({ Component: (await import('../features/performance/PerformanceRunsPage')).PerformanceRunsPage }) },
                  { path: 'projects/:id/performance-runs/:runId', lazy: async () => ({ Component: (await import('../features/performance/PerformanceRunPage')).PerformanceRunPage }) },
                  { path: 'projects/:id/report', lazy: async () => ({ Component: (await import('../features/reports/ReportPage')).ReportPage }) },
                ],
              },
              {
                path: 'admin',
                lazy: async () => ({ Component: (await import('../features/admin/AdminLayout')).AdminLayout }),
                children: [
                  { index: true, lazy: async () => ({ Component: (await import('../features/admin/AdminOverviewPage')).AdminOverviewPage }) },
                  { path: 'users', lazy: async () => ({ Component: (await import('../features/admin/AdminUsersPage')).AdminUsersPage }) },
                  { path: 'projects', lazy: async () => ({ Component: (await import('../features/admin/AdminProjectsPage')).AdminProjectsPage }) },
                  { path: 'audit-log', lazy: async () => ({ Component: (await import('../features/admin/AuditLogPage')).AuditLogPage }) },
                ],
              },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
])
