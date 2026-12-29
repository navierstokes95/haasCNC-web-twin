import type { Timestamp } from 'firebase/firestore'

export type AccessRole = 'admin' | 'user'

export interface AccessGrant {
  email: string
  displayName: string
  role: AccessRole
  enabled: boolean
  startsAt: Timestamp | null
  expiresAt: Timestamp | null
  notes: string
  createdAt: Timestamp
  updatedAt: Timestamp
  updatedBy: string
}

export type AccessStatus =
  | 'loading'
  | 'unauthenticated'
  | 'granted'
  | 'denied'
  | 'revoked'
  | 'scheduled'
  | 'expired'

export type GrantVisualStatus = 'active' | 'scheduled' | 'expired' | 'revoked'

export function evaluateGrantStatus(grant: AccessGrant, nowMs: number): GrantVisualStatus {
  if (!grant.enabled) return 'revoked'
  if (grant.startsAt && nowMs < grant.startsAt.toMillis()) return 'scheduled'
  if (grant.expiresAt && nowMs > grant.expiresAt.toMillis()) return 'expired'
  return 'active'
}

export function evaluateAccess(
  grant: AccessGrant | null,
  nowMs: number,
  isSuperAdmin: boolean,
): { status: AccessStatus; isAdmin: boolean; remainingMs: number | null } {
  if (isSuperAdmin) {
    return { status: 'granted', isAdmin: true, remainingMs: null }
  }
  if (!grant) {
    return { status: 'denied', isAdmin: false, remainingMs: null }
  }
  if (!grant.enabled) {
    return { status: 'revoked', isAdmin: false, remainingMs: null }
  }
  if (grant.startsAt && nowMs < grant.startsAt.toMillis()) {
    return { status: 'scheduled', isAdmin: false, remainingMs: null }
  }
  if (grant.expiresAt) {
    const remainingMs = grant.expiresAt.toMillis() - nowMs
    if (remainingMs <= 0) {
      return { status: 'expired', isAdmin: false, remainingMs: 0 }
    }
    return { status: 'granted', isAdmin: grant.role === 'admin', remainingMs }
  }
  return { status: 'granted', isAdmin: grant.role === 'admin', remainingMs: null }
}

export function formatRemaining(ms: number): string {
  if (ms <= 0) return 'Expired'
  const totalSec = Math.floor(ms / 1000)
  const days = Math.floor(totalSec / 86400)
  const hours = Math.floor((totalSec % 86400) / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  if (mins > 0) return `${mins}m ${secs}s`
  return `${secs}s`
}

export function formatDateTime(ts: Timestamp | null): string {
  if (!ts) return '—'
  return ts.toDate().toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function toDateTimeLocalValue(date: Date | null): string {
  if (!date) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}
