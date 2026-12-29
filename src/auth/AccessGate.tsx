import { useState, type FormEvent, type ReactNode } from 'react'
import { Clock, Lock, LogOut, ShieldAlert, ShieldCheck } from 'lucide-react'
import { SUPER_ADMIN_EMAIL } from '../firebase'
import { useAuth } from './AuthContext'
import { formatDateTime } from './types'
import './auth.css'

function friendlyAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? ''
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.'
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.'
    case 'auth/weak-password':
      return 'Password should be at least 6 characters.'
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing.'
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for sign-in in Firebase.'
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.'
  }
}

export function AccessGate({ children }: { children: ReactNode }) {
  const {
    accessStatus,
    email,
    grant,
    grantError,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    signOutUser,
  } = useAuth()

  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [formEmail, setFormEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (accessStatus === 'granted') {
    return <>{children}</>
  }

  if (accessStatus === 'loading') {
    return (
      <div className="auth-shell">
        <div className="auth-card auth-loading">
          <div className="auth-spinner" />
          <p>Verifying access…</p>
        </div>
      </div>
    )
  }

  if (accessStatus === 'unauthenticated') {
    const handleGoogle = async () => {
      setError(null)
      setBusy(true)
      try {
        await signInWithGoogle()
      } catch (err) {
        setError(friendlyAuthError(err))
      } finally {
        setBusy(false)
      }
    }

    const handleEmailSubmit = async (e: FormEvent) => {
      e.preventDefault()
      setError(null)
      setBusy(true)
      try {
        if (mode === 'signin') await signInWithEmail(formEmail, password)
        else await signUpWithEmail(formEmail, password)
      } catch (err) {
        setError(friendlyAuthError(err))
      } finally {
        setBusy(false)
      }
    }

    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="auth-brand">
            <div className="auth-brand-icon">
              <ShieldCheck size={24} />
            </div>
            <div>
              <h1>BITAC CNC Simulator</h1>
              <p>Sign in to access the 3D machining center simulator</p>
            </div>
          </div>

          {error && <div className="auth-alert auth-alert-error">{error}</div>}

          <button
            type="button"
            className="auth-btn auth-btn-google"
            disabled={busy}
            onClick={handleGoogle}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          <div className="auth-divider">
            <span>or use email &amp; password</span>
          </div>

          <form className="auth-form" onSubmit={handleEmailSubmit}>
            <label>
              <span>Email</span>
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="name@example.com"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
              />
            </label>
            <label>
              <span>Password</span>
              <input
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <button type="submit" className="auth-btn auth-btn-primary" disabled={busy}>
              {busy ? 'Please wait…' : mode === 'signin' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div className="auth-footer-toggle">
            {mode === 'signin' ? (
              <>
                First time with email/password?{' '}
                <button type="button" onClick={() => setMode('signup')}>
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button type="button" onClick={() => setMode('signin')}>
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    )
  }

  // Denied, Revoked, Scheduled, or Expired
  const statusMeta = {
    denied: {
      icon: <Lock size={26} />,
      title: 'Access Restricted',
      message:
        email === SUPER_ADMIN_EMAIL
          ? 'Please sign in with Google using your verified Super Admin account.'
          : 'Your account has not been granted access to this simulator yet. Please contact the administrator to request access.',
    },
    revoked: {
      icon: <ShieldAlert size={26} />,
      title: 'Access Suspended',
      message: 'Your access to this simulator has been disabled by the administrator.',
    },
    scheduled: {
      icon: <Clock size={26} />,
      title: 'Access Not Yet Active',
      message: `Your access window is scheduled to begin on ${formatDateTime(grant?.startsAt ?? null)}.`,
    },
    expired: {
      icon: <Clock size={26} />,
      title: 'Access Expired',
      message: `Your access window ended on ${formatDateTime(grant?.expiresAt ?? null)}. Please contact the administrator to extend your access.`,
    },
  }[accessStatus]

  return (
    <div className="auth-shell">
      <div className="auth-card auth-status-card">
        <div className={`auth-status-icon auth-status-${accessStatus}`}>{statusMeta.icon}</div>
        <h2>{statusMeta.title}</h2>
        <p className="auth-status-msg">{statusMeta.message}</p>
        {grantError && <div className="auth-alert auth-alert-error">{grantError}</div>}
        <div className="auth-account-pill">
          Signed in as <strong>{email}</strong>
        </div>
        <button type="button" className="auth-btn auth-btn-secondary" onClick={signOutUser}>
          <LogOut size={16} />
          <span>Sign Out / Switch Account</span>
        </button>
      </div>
    </div>
  )
}
