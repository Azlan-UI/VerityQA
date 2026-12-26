import { RouterProvider } from 'react-router-dom'
import { router } from './router'
import { ServerWaking } from '../components/common/ServerWaking'
import { Study } from '../components/visuals/Study'
import { AuthProvider } from '../context/AuthContext'

export function App() {
  return (
    <AuthProvider>
      <Study />
      <ServerWaking />
      <RouterProvider router={router} />
    </AuthProvider>
  )
}
