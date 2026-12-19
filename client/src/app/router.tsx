import { createBrowserRouter } from 'react-router-dom'
import { AppLayout } from '../components/layout/AppLayout'
import { AdminLayout } from '../features/admin/AdminLayout'
import { AdminOverviewPage } from '../features/admin/AdminOverviewPage'
import { AdminProjectsPage } from '../features/admin/AdminProjectsPage'
import { AdminUsersPage } from '../features/admin/AdminUsersPage'
import { AuditLogPage } from '../features/admin/AuditLogPage'
import { DashboardPage } from '../features/dashboard/DashboardPage'
import { PerformanceRunPage } from '../features/performance/PerformanceRunPage'
import { PerformanceRunsPage } from '../features/performance/PerformanceRunsPage'
import { ProjectsPage } from '../features/projects/ProjectsPage'
import { ProjectDetailsPage } from '../features/projects/ProjectDetailsPage'
import { ConnectionsPage } from '../features/connections/ConnectionsPage'
import { ApiEndpointsPage } from '../features/api-imports/ApiEndpointsPage'
import { DiscoveryPage } from '../features/discovery/DiscoveryPage'
import { ReportPage } from '../features/reports/ReportPage'
import { RequirementPage } from '../features/requirements/RequirementPage'
import { RequirementsPage } from '../features/requirements/RequirementsPage'
import { TestCasePage } from '../features/test-cases/TestCasePage'
import { TestCasesPage } from '../features/test-cases/TestCasesPage'
import { TestRunPage } from '../features/test-runs/TestRunPage'
import { TestRunsPage } from '../features/test-runs/TestRunsPage'
import { NotFoundPage } from './NotFoundPage'
import { LoginPage } from '../features/auth/LoginPage'
import { RegisterPage } from '../features/auth/RegisterPage'
import { ProtectedRoute } from '../features/auth/ProtectedRoute'

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  {
    path: '/',
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'projects', element: <ProjectsPage /> },
          { path: 'projects/:id', element: <ProjectDetailsPage /> },
          { path: 'projects/:id/connections', element: <ConnectionsPage /> },
          { path: 'projects/:id/api-endpoints', element: <ApiEndpointsPage /> },
          { path: 'projects/:id/discovery', element: <DiscoveryPage /> },
          { path: 'projects/:id/requirements', element: <RequirementsPage /> },
          { path: 'projects/:id/requirements/:requirementId', element: <RequirementPage /> },
          { path: 'projects/:id/test-cases', element: <TestCasesPage /> },
          { path: 'projects/:id/test-cases/:testCaseId', element: <TestCasePage /> },
          { path: 'projects/:id/test-runs', element: <TestRunsPage /> },
          { path: 'projects/:id/test-runs/:runId', element: <TestRunPage /> },
          { path: 'projects/:id/performance-runs', element: <PerformanceRunsPage /> },
          { path: 'projects/:id/performance-runs/:runId', element: <PerformanceRunPage /> },
          { path: 'projects/:id/report', element: <ReportPage /> },
          {
            path: 'admin',
            element: <AdminLayout />,
            children: [
              { index: true, element: <AdminOverviewPage /> },
              { path: 'users', element: <AdminUsersPage /> },
              { path: 'projects', element: <AdminProjectsPage /> },
              { path: 'audit-log', element: <AuditLogPage /> },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])
