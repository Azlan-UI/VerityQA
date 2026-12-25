import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { User } from '../types/api'
import {
  ApiError,
  authApi,
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from '../lib/apiClient'

interface AuthContextValue {
  user: User | null
  token: string | null
  loading: boolean
  isAuthenticated: boolean
  login: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [token, setToken] = useState<string | null>(() => getStoredToken())
  const [loading, setLoading] = useState(true)

  const clearAuth = useCallback(() => {
    clearStoredToken()
    setToken(null)
    setUser(null)
  }, [])

  const refreshUser = useCallback(async () => {
    const current = getStoredToken()
    if (!current) {
      clearAuth()
      return
    }
    const me = await authApi.me()
    setUser(me)
    setToken(current)
  }, [clearAuth])

  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const current = getStoredToken()
        if (!current) {
          if (mounted) clearAuth()
          return
        }
        const me = await authApi.me()
        if (!mounted) return
        setToken(current)
        setUser(me)
      } catch (error) {
        // Without an answer from the server, the sign-in may still be valid.
        const refused = error instanceof ApiError && (error.status === 401 || error.status === 403)
        if (mounted && refused) clearAuth()
      } finally {
        if (mounted) setLoading(false)
      }
    })()
    const onUnauthorized = () => clearAuth()
    window.addEventListener('auth:unauthorized', onUnauthorized)
    return () => {
      mounted = false
      window.removeEventListener('auth:unauthorized', onUnauthorized)
    }
  }, [clearAuth])

  const login = useCallback(async (email: string, password: string) => {
    const res = await authApi.login({ email, password })
    setStoredToken(res.accessToken)
    setToken(res.accessToken)
    setUser(res.user)
  }, [])

  const register = useCallback(async (name: string, email: string, password: string) => {
    const res = await authApi.register({ name, email, password })
    setStoredToken(res.accessToken)
    setToken(res.accessToken)
    setUser(res.user)
  }, [])

  const logout = useCallback(async () => {
    try {
      await authApi.logout()
    } catch {
      // stateless logout; always clear local auth
    } finally {
      clearAuth()
    }
  }, [clearAuth])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      loading,
      isAuthenticated: !!user && !!token,
      login,
      register,
      logout,
      refreshUser,
    }),
    [user, token, loading, login, register, logout, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
