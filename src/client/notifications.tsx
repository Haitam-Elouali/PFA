import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, CheckCheck } from 'lucide-react'
import {
  NOTIFICATION_KIND_LABELS,
  formatDateTime,
  type Notification as AppNotification,
} from '../shared/types'
import { api } from './api'
import type { View } from './shell'

const VIEWS: View[] = [
  'dashboard',
  'needs',
  'map',
  'donations',
  'distribution',
  'recommendations',
  'history',
  'reports',
  'admin',
  'profile',
]

export function NotificationBell({
  tick,
  navigate,
}: {
  tick: number
  navigate: (view: View) => void
}) {
  const [items, setItems] = useState<AppNotification[]>([])
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    try {
      const data = await api<{ notifications: AppNotification[]; unread: number }>(
        '/api/notifications',
      )
      setItems(data.notifications)
      setUnread(data.unread)
    } catch {
      /* the bell stays silent when the network is unavailable */
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, tick])

  // Marks everything read as soon as the panel is opened.
  useEffect(() => {
    if (!open || unread === 0) return
    void (async () => {
      try {
        await api('/api/notifications/read', 'POST', {})
        const now = Date.now()
        setUnread(0)
        setItems((rows) => rows.map((row) => ({ ...row, readAt: row.readAt ?? now })))
      } catch {
        /* leave the badge untouched */
      }
    })()
  }, [open, unread])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function openItem(item: AppNotification) {
    setOpen(false)
    const target = VIEWS.find((view) => view === item.link)
    if (target) navigate(target)
  }

  return (
    <div className="bell" ref={wrapper}>
      <button
        className="bell-button"
        aria-label={`Notifications${unread > 0 ? ` (${unread} non lues)` : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell size={18} />
        {unread > 0 && <span className="bell-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <header className="bell-head">
            <strong>Notifications</strong>
            <span className="muted small">
              <CheckCheck size={13} /> à jour
            </span>
          </header>
          {items.length === 0 ? (
            <p className="bell-empty muted small">
              Aucune notification pour l’instant. Les validations, propositions et réceptions
              apparaîtront ici.
            </p>
          ) : (
            <ul className="bell-list">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    className={`bell-item ${item.readAt ? '' : 'is-unread'}`}
                    onClick={() => openItem(item)}
                  >
                    <span className={`bell-kind bell-kind--${item.kind}`}>
                      {NOTIFICATION_KIND_LABELS[item.kind]}
                    </span>
                    <strong>{item.title}</strong>
                    <span className="muted small">{item.body}</span>
                    <span className="muted small">{formatDateTime(item.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
