import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore'
import {
  Check,
  Clock,
  Edit3,
  Power,
  Search,
  Shield,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import { db, SUPER_ADMIN_EMAIL } from '../firebase'
import { useAuth } from './AuthContext'
import {
  evaluateGrantStatus,
  formatDateTime,
  formatRemaining,
  toDateTimeLocalValue,
  type AccessGrant,
  type AccessRole,
  type GrantVisualStatus,
} from './types'

type PresetKey = '1h' | '24h' | '7d' | '30d' | 'permanent' | 'custom'

const PRESET_MS: Record<Exclude<PresetKey, 'permanent' | 'custom'>, number> = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
}

function computeWindow(
  preset: PresetKey,
  customStart: string,
  customEnd: string,
): { startsAt: Timestamp | null; expiresAt: Timestamp | null; error?: string } {
  if (preset === 'permanent') {
    return { startsAt: null, expiresAt: null }
  }
  if (preset === 'custom') {
    const startDate = customStart ? new Date(customStart) : null
    const endDate = customEnd ? new Date(customEnd) : null
    if (startDate && Number.isNaN(startDate.getTime())) {
      return { startsAt: null, expiresAt: null, error: 'Invalid start date/time.' }
    }
    if (endDate && Number.isNaN(endDate.getTime())) {
      return { startsAt: null, expiresAt: null, error: 'Invalid end date/time.' }
    }
    if (startDate && endDate && endDate.getTime() < startDate.getTime()) {
      return { startsAt: null, expiresAt: null, error: 'End time must be after start time.' }
    }
    return {
      startsAt: startDate ? Timestamp.fromDate(startDate) : null,
      expiresAt: endDate ? Timestamp.fromDate(endDate) : null,
    }
  }
  const now = Date.now()
  return {
    startsAt: null,
    expiresAt: Timestamp.fromMillis(now + PRESET_MS[preset]),
  }
}

export function AdminPanel() {
  const { adminPanelOpen, setAdminPanelOpen, isAdmin, isSuperAdmin, email: myEmail } = useAuth()
  const [grants, setGrants] = useState<AccessGrant[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  // Add-user form state
  const [newEmail, setNewEmail] = useState('')
  const [newName, setNewName] = useState('')
  const [newRole, setNewRole] = useState<AccessRole>('user')
  const [newPreset, setNewPreset] = useState<PresetKey>('7d')
  const [newStart, setNewStart] = useState('')
  const [newEnd, setNewEnd] = useState('')
  const [newNotes, setNewNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Filter & search
  const [queryText, setQueryText] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | GrantVisualStatus>('all')

  // Inline edit state
  const [editingEmail, setEditingEmail] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editRole, setEditRole] = useState<AccessRole>('user')
  const [editPreset, setEditPreset] = useState<PresetKey>('custom')
  const [editStart, setEditStart] = useState('')
  const [editEnd, setEditEnd] = useState('')
  const [editNotes, setEditNotes] = useState('')

  useEffect(() => {
    if (!adminPanelOpen || !isAdmin || !db) return
    setLoading(true)
    const unsub = onSnapshot(
      collection(db, 'access_grants'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as AccessGrant)
        list.sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0))
        setGrants(list)
        setLoading(false)
        setError(null)
      },
      (err) => {
        setError(err.message)
        setLoading(false)
      },
    )
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000)
    return () => {
      unsub()
      window.clearInterval(timer)
    }
  }, [adminPanelOpen, isAdmin])

  const counts = useMemo(() => {
    const c = { all: grants.length, active: 0, scheduled: 0, expired: 0, revoked: 0 }
    for (const g of grants) {
      c[evaluateGrantStatus(g, nowMs)]++
    }
    return c
  }, [grants, nowMs])

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase()
    return grants.filter((g) => {
      const st = evaluateGrantStatus(g, nowMs)
      if (statusFilter !== 'all' && st !== statusFilter) return false
      if (!q) return true
      return (
        g.email.includes(q) ||
        g.displayName.toLowerCase().includes(q) ||
        g.notes.toLowerCase().includes(q)
      )
    })
  }, [grants, queryText, statusFilter, nowMs])

  if (!adminPanelOpen || !isAdmin) return null

  const handleAddUser = async (e: FormEvent) => {
    e.preventDefault()
    if (!db || !myEmail) return
    const normalized = newEmail.trim().toLowerCase()
    if (!normalized || !normalized.includes('@')) {
      setError('Please enter a valid email address.')
      return
    }
    if (!isSuperAdmin && normalized === SUPER_ADMIN_EMAIL) {
      setError('Only the Super Admin can modify the Super Admin record.')
      return
    }
    const win = computeWindow(newPreset, newStart, newEnd)
    if (win.error) {
      setError(win.error)
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const existing = grants.find((g) => g.email === normalized)
      const now = Timestamp.now()
      const payload: AccessGrant = {
        email: normalized,
        displayName: newName.trim().slice(0, 120),
        role: newRole,
        enabled: true,
        startsAt: win.startsAt,
        expiresAt: win.expiresAt,
        notes: newNotes.trim().slice(0, 2000),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        updatedBy: myEmail,
      }
      await setDoc(doc(db, 'access_grants', normalized), payload)
      setNewEmail('')
      setNewName('')
      setNewNotes('')
      setNewStart('')
      setNewEnd('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save user access.')
    } finally {
      setSubmitting(false)
    }
  }

  const startEdit = (g: AccessGrant) => {
    setEditingEmail(g.email)
    setEditName(g.displayName)
    setEditRole(g.role)
    setEditNotes(g.notes)
    setEditStart(toDateTimeLocalValue(g.startsAt?.toDate() ?? null))
    setEditEnd(toDateTimeLocalValue(g.expiresAt?.toDate() ?? null))
    setEditPreset(g.startsAt || g.expiresAt ? 'custom' : 'permanent')
  }

  const saveEdit = async (g: AccessGrant) => {
    if (!db || !myEmail) return
    const win = computeWindow(editPreset, editStart, editEnd)
    if (win.error) {
      setError(win.error)
      return
    }
    setError(null)
    try {
      await updateDoc(doc(db, 'access_grants', g.email), {
        displayName: editName.trim().slice(0, 120),
        role: editRole,
        startsAt: win.startsAt,
        expiresAt: win.expiresAt,
        notes: editNotes.trim().slice(0, 2000),
        updatedAt: Timestamp.now(),
        updatedBy: myEmail,
      })
      setEditingEmail(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update access.')
    }
  }

  const toggleEnabled = async (g: AccessGrant) => {
    if (!db || !myEmail) return
    setError(null)
    try {
      await updateDoc(doc(db, 'access_grants', g.email), {
        enabled: !g.enabled,
        updatedAt: Timestamp.now(),
        updatedBy: myEmail,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle access.')
    }
  }

  const removeGrant = async (g: AccessGrant) => {
    if (!db) return
    if (!window.confirm(`Permanently remove access for ${g.email}?`)) return
    setError(null)
    try {
      await deleteDoc(doc(db, 'access_grants', g.email))
      if (editingEmail === g.email) setEditingEmail(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove user.')
    }
  }

  return (
    <div className="admin-backdrop" role="dialog" aria-modal="true" aria-label="User Access Management">
      <div className="admin-modal">
        <header className="admin-header">
          <div className="admin-title">
            <Shield size={20} />
            <div>
              <h2>User Access Control</h2>
              <span>
                Super Admin: <strong>{SUPER_ADMIN_EMAIL}</strong>
              </span>
            </div>
          </div>
          <button
            type="button"
            className="admin-close"
            aria-label="Close"
            onClick={() => setAdminPanelOpen(false)}
          >
            <X size={18} />
          </button>
        </header>

        <div className="admin-body">
          {error && <div className="auth-alert auth-alert-error">{error}</div>}

          <form className="admin-add-form" onSubmit={handleAddUser}>
            <div className="admin-section-label">
              <UserPlus size={15} />
              <span>Grant Access to User</span>
            </div>
            <div className="admin-form-grid">
              <input
                type="email"
                required
                placeholder="User email (e.g. trainee@gmail.com)"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
              <input
                type="text"
                placeholder="Name (optional)"
                maxLength={120}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <select value={newRole} onChange={(e) => setNewRole(e.target.value as AccessRole)}>
                <option value="user">Role: User</option>
                <option value="admin">Role: Admin</option>
              </select>
              <input
                type="text"
                placeholder="Notes / Batch (optional)"
                maxLength={200}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
              />
            </div>

            <div className="admin-duration-row">
              <span className="admin-duration-label">
                <Clock size={14} /> Access Time:
              </span>
              <div className="admin-presets">
                {(
                  [
                    ['1h', '1 Hour'],
                    ['24h', '24 Hours'],
                    ['7d', '7 Days'],
                    ['30d', '30 Days'],
                    ['permanent', 'Permanent'],
                    ['custom', 'Custom Window'],
                  ] as [PresetKey, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={'admin-preset-btn' + (newPreset === key ? ' active' : '')}
                    onClick={() => setNewPreset(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {newPreset === 'custom' && (
              <div className="admin-custom-dates">
                <label>
                  <span>Starts At (optional)</span>
                  <input
                    type="datetime-local"
                    value={newStart}
                    onChange={(e) => setNewStart(e.target.value)}
                  />
                </label>
                <label>
                  <span>Expires At (optional)</span>
                  <input
                    type="datetime-local"
                    value={newEnd}
                    onChange={(e) => setNewEnd(e.target.value)}
                  />
                </label>
              </div>
            )}

            <div className="admin-form-actions">
              <button type="submit" className="auth-btn auth-btn-primary" disabled={submitting}>
                <UserPlus size={15} />
                <span>{submitting ? 'Saving…' : 'Grant Access'}</span>
              </button>
            </div>
          </form>

          <div className="admin-toolbar">
            <div className="admin-tabs">
              {(
                [
                  ['all', `All (${counts.all})`],
                  ['active', `Active (${counts.active})`],
                  ['scheduled', `Scheduled (${counts.scheduled})`],
                  ['expired', `Expired (${counts.expired})`],
                  ['revoked', `Revoked (${counts.revoked})`],
                ] as ['all' | GrantVisualStatus, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={'admin-tab' + (statusFilter === key ? ' active' : '')}
                  onClick={() => setStatusFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="admin-search">
              <Search size={14} />
              <input
                type="search"
                placeholder="Search email, name, notes…"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
              />
            </label>
          </div>

          <div className="admin-list">
            {loading ? (
              <div className="admin-empty">Loading users…</div>
            ) : filtered.length === 0 ? (
              <div className="admin-empty">
                No users match this filter. Add a user email above to grant access.
              </div>
            ) : (
              filtered.map((g) => {
                const st = evaluateGrantStatus(g, nowMs)
                const isEditing = editingEmail === g.email
                const remaining =
                  st === 'active' && g.expiresAt ? g.expiresAt.toMillis() - nowMs : null
                const protectedRow = !isSuperAdmin && g.email === SUPER_ADMIN_EMAIL

                return (
                  <div key={g.email} className={'admin-row admin-row-' + st}>
                    <div className="admin-row-main">
                      <div className="admin-row-identity">
                        <strong>{g.email}</strong>
                        {g.displayName && <span className="admin-row-name">{g.displayName}</span>}
                        <span className={'admin-badge admin-badge-role-' + g.role}>
                          {g.email === SUPER_ADMIN_EMAIL ? 'Super Admin' : g.role}
                        </span>
                        <span className={'admin-badge admin-badge-' + st}>{st}</span>
                      </div>
                      <div className="admin-row-meta">
                        <span>
                          {g.startsAt ? `From ${formatDateTime(g.startsAt)} · ` : ''}
                          {g.expiresAt
                            ? `Until ${formatDateTime(g.expiresAt)}${remaining !== null ? ` (${formatRemaining(remaining)} left)` : ''}`
                            : 'Permanent access'}
                        </span>
                        {g.notes && <span className="admin-row-notes">· {g.notes}</span>}
                      </div>
                    </div>

                    {!protectedRow && (
                      <div className="admin-row-actions">
                        <button
                          type="button"
                          title="Edit access time & details"
                          onClick={() => (isEditing ? setEditingEmail(null) : startEdit(g))}
                        >
                          <Edit3 size={14} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          title={g.enabled ? 'Suspend access immediately' : 'Re-enable access'}
                          className={g.enabled ? 'btn-warn' : 'btn-ok'}
                          onClick={() => toggleEnabled(g)}
                        >
                          <Power size={14} />
                          <span>{g.enabled ? 'Revoke' : 'Enable'}</span>
                        </button>
                        <button
                          type="button"
                          title="Permanently remove user"
                          className="btn-danger"
                          onClick={() => removeGrant(g)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}

                    {isEditing && (
                      <div className="admin-edit-drawer">
                        <div className="admin-form-grid">
                          <input
                            type="text"
                            placeholder="Name"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                          />
                          <select
                            value={editRole}
                            onChange={(e) => setEditRole(e.target.value as AccessRole)}
                          >
                            <option value="user">Role: User</option>
                            <option value="admin">Role: Admin</option>
                          </select>
                          <input
                            type="text"
                            placeholder="Notes"
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                          />
                        </div>
                        <div className="admin-presets">
                          {(
                            [
                              ['1h', 'Set 1h from now'],
                              ['24h', 'Set 24h from now'],
                              ['7d', 'Set 7d from now'],
                              ['30d', 'Set 30d from now'],
                              ['permanent', 'Permanent'],
                              ['custom', 'Custom Window'],
                            ] as [PresetKey, string][]
                          ).map(([key, label]) => (
                            <button
                              key={key}
                              type="button"
                              className={'admin-preset-btn' + (editPreset === key ? ' active' : '')}
                              onClick={() => setEditPreset(key)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        {editPreset === 'custom' && (
                          <div className="admin-custom-dates">
                            <label>
                              <span>Starts At</span>
                              <input
                                type="datetime-local"
                                value={editStart}
                                onChange={(e) => setEditStart(e.target.value)}
                              />
                            </label>
                            <label>
                              <span>Expires At</span>
                              <input
                                type="datetime-local"
                                value={editEnd}
                                onChange={(e) => setEditEnd(e.target.value)}
                              />
                            </label>
                          </div>
                        )}
                        <div className="admin-edit-actions">
                          <button
                            type="button"
                            className="auth-btn auth-btn-primary"
                            onClick={() => saveEdit(g)}
                          >
                            <Check size={14} />
                            <span>Save Changes</span>
                          </button>
                          <button
                            type="button"
                            className="auth-btn auth-btn-secondary"
                            onClick={() => setEditingEmail(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
