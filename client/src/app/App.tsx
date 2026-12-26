import { RouterProvider } from 'react-router-dom'
import { router } from './router'
import { Study } from '../components/visuals/Study'
import { AuthProvider } from '../context/AuthContext'

export function App() {
  return (
    <AuthProvider>
      <Study />
      <RouterProvider router={router} />
    </AuthProvider>
  )
}
