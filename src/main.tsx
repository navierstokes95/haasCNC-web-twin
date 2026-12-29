import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import './responsive.css'
import { AuthProvider } from './auth/AuthContext'
import { AccessGate } from './auth/AccessGate'

const SimulatorApp = lazy(() => import('./SimulatorApp'))

function Root() {
  return (
    <AuthProvider>
      <AccessGate>
        <Suspense
          fallback={
            <div className="auth-shell">
              <div className="auth-card auth-loading">
                <div className="auth-spinner" />
                <p>Loading CNC Simulator…</p>
              </div>
            </div>
          }
        >
          <SimulatorApp />
        </Suspense>
      </AccessGate>
    </AuthProvider>
  )
}

createRoot(document.getElementById('root')!).render(<Root />)
