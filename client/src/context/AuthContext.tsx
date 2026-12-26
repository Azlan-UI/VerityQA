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
  hasSession,
  rememberSession,
} from '../lib/apiClient'

interface AuthContextValue {
  user: User | null
  /** Signed in earlier, and the server has not said otherwise. */
  mayBeSignedIn: boolean
  loading: boolean
  isAuthenticated: boolean
  login: (email: string, password: string) => Promise<void>
  /** Returns the number of the sign-up if the address must be confirmed first. */
  register: (name: string, email: string, password: string) => Promise<string | null>
  confirmRegistration: (registrationId: string, code: string) => Promise<void>
  loginWithGoogle: (credential: string, nonce: string) => Promise<void>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [mayBeSignedIn, setMayBeSignedIn] = useState(hasSession)
  const [loading, setLoading] = useState(true)

  const clearAuth = useCallback(() => {
    rememberSession(false)
    setMayBeSignedIn(false)
    setUser(null)
  }, [])

  const setAuth = useCallback((signedIn: User) => {
    rememberSession(true)
    setMayBeSignedIn(true)
    setUser(signedIn)
  }, [])

  const refreshUser = useCallback(async () => {
    setAuth(await authApi.me())
  }, [setAuth])

  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        if (!hasSession()) {
          if (mounted) clearAuth()
          return
        }
        const me = await authApi.me()
        if (!mounted) return
        setAuth(me)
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
  }, [clearAuth, setAuth])

  const login = useCallback(async (email: string, password: string) => {
    const res = await authApi.login({ email, password })
    setAuth(res.user)
  }, [setAuth])

  const register = useCallback(async (name: string, email: string, password: string) => {
    const res = await authApi.register({ name, email, password })
    if ('registrationId' in res) return res.registrationId
    setAuth(res.user)
    return null
  }, [setAuth])

  const confirmRegistration = useCallback(async (registrationId: string, code: string) => {
    const res = await authApi.confirmRegistration({ registrationId, code })
    setAuth(res.user)
  }, [setAuth])

  const loginWithGoogle = useCallback(async (credential: string, nonce: string) => {
    const res = await authApi.google({ credential, nonce })
    setAuth(res.user)
  }, [setAuth])

  const logout = useCallback(async () => {
    try {
      await authApi.logout()
    } catch {
      // Without the server the cookie stays until it expires.
    } finally {
      clearAuth()
    }
  }, [clearAuth])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      mayBeSignedIn,
      loading,
      isAuthenticated: !!user,
      login,
      register,
      confirmRegistration,
      loginWithGoogle,
      logout,
      refreshUser,
    }),
    [user, mayBeSignedIn, loading, login, register, confirmRegistration, loginWithGoogle, logout, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
