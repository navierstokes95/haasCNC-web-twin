import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { auth, db, googleProvider, isStandaloneMode, SUPER_ADMIN_EMAIL } from '../firebase'
import { evaluateAccess, type AccessGrant, type AccessStatus } from './types'

interface AuthContextValue {
  user: User | null
  email: string | null
  grant: AccessGrant | null
  accessStatus: AccessStatus
  isSuperAdmin: boolean
  isAdmin: boolean
  remainingMs: number | null
  grantError: string | null
  adminPanelOpen: boolean
  setAdminPanelOpen: (open: boolean) => void
  signInWithGoogle: () => Promise<void>
  signInWithEmail: (email: string, password: string) => Promise<void>
  signUpWithEmail: (email: string, password: string) => Promise<void>
  signOutUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(isStandaloneMode)
  const [grant, setGrant] = useState<AccessGrant | null>(null)
  const [grantReady, setGrantReady] = useState(isStandaloneMode)
  const [grantError, setGrantError] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [adminPanelOpen, setAdminPanelOpen] = useState(false)

  useEffect(() => {
    if (isStandaloneMode || !auth) return
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser)
      setAuthReady(true)
      if (!nextUser) {
        setGrant(null)
        setGrantReady(true)
        setGrantError(null)
        setAdminPanelOpen(false)
      }
    })
  }, [])

  const email = user?.email?.toLowerCase() ?? null
  const isSuperAdmin =
    !isStandaloneMode && !!user && email === SUPER_ADMIN_EMAIL && user.emailVerified

  useEffect(() => {
    if (isStandaloneMode || !db || !email) return
    setGrantReady(false)
    setGrantError(null)
    const ref = doc(db, 'access_grants', email)
    return onSnapshot(
      ref,
      (snap) => {
        setGrant(snap.exists() ? (snap.data() as AccessGrant) : null)
        setGrantReady(true)
        setGrantError(null)
      },
      (err) => {
        setGrant(null)
        setGrantReady(true)
        setGrantError(err.message)
      },
    )
  }, [email])

  const evaluation = useMemo(() => {
    if (isStandaloneMode) {
      return { status: 'granted' as AccessStatus, isAdmin: false, remainingMs: null }
    }
    if (!authReady) {
      return { status: 'loading' as AccessStatus, isAdmin: false, remainingMs: null }
    }
    if (!user) {
      return { status: 'unauthenticated' as AccessStatus, isAdmin: false, remainingMs: null }
    }
    if (isSuperAdmin) {
      return { status: 'granted' as AccessStatus, isAdmin: true, remainingMs: null }
    }
    if (!grantReady) {
      return { status: 'loading' as AccessStatus, isAdmin: false, remainingMs: null }
    }
    return evaluateAccess(grant, nowMs, false)
  }, [authReady, user, isSuperAdmin, grantReady, grant, nowMs])

  useEffect(() => {
    if (isStandaloneMode || !user || isSuperAdmin) return
    if (!grant?.startsAt && !grant?.expiresAt) return
    const tickMs =
      evaluation.remainingMs !== null && evaluation.remainingMs <= 120_000 ? 1000 : 10_000
    const id = window.setInterval(() => setNowMs(Date.now()), tickMs)
    return () => window.clearInterval(id)
  }, [user, isSuperAdmin, grant?.startsAt, grant?.expiresAt, evaluation.remainingMs])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      email,
      grant,
      accessStatus: evaluation.status,
      isSuperAdmin,
      isAdmin: evaluation.isAdmin && !!user?.emailVerified,
      remainingMs: evaluation.remainingMs,
      grantError,
      adminPanelOpen,
      setAdminPanelOpen,
      signInWithGoogle: async () => {
        if (!auth) return
        await signInWithPopup(auth, googleProvider)
      },
      signInWithEmail: async (e: string, p: string) => {
        if (!auth) return
        await signInWithEmailAndPassword(auth, e.trim().toLowerCase(), p)
      },
      signUpWithEmail: async (e: string, p: string) => {
        if (!auth) return
        await createUserWithEmailAndPassword(auth, e.trim().toLowerCase(), p)
      },
      signOutUser: async () => {
        if (!auth) return
        setAdminPanelOpen(false)
        await signOut(auth)
      },
    }),
    [user, email, grant, evaluation, isSuperAdmin, grantError, adminPanelOpen],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
