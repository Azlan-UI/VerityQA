import { createBrowserRouter } from 'react-router-dom'
import { AppLayout } from '../components/layout/AppLayout'
import { DashboardPage } from '../features/dashboard/DashboardPage'
import { ProjectsPage } from '../features/projects/ProjectsPage'
import { ProjectDetailsPage } from '../features/projects/ProjectDetailsPage'
import { ConnectionsPage } from '../features/connections/ConnectionsPage'
import { ApiEndpointsPage } from '../features/api-imports/ApiEndpointsPage'
import { DiscoveryPage } from '../features/discovery/DiscoveryPage'
import { RequirementPage } from '../features/requirements/RequirementPage'
import { RequirementsPage } from '../features/requirements/RequirementsPage'
import { TestCasePage } from '../features/test-cases/TestCasePage'
import { TestCasesPage } from '../features/test-cases/TestCasesPage'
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
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])
