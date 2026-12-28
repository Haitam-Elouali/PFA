import { useCallback, useEffect, useState } from 'react'
import {
  ClipboardList,
  Gift,
  History,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Truck,
  UserRound,
} from 'lucide-react'
import {
  ROLE_LABELS,
  ORG_TYPE_LABELS,
  type SessionInfo,
  type User,
} from '../shared/types'
import { api, errorMessage, initials, isAdmin } from './api'
import { AuthScreen } from './auth-screen'
import { AdminView } from './admin'
import { DashboardView } from './dashboard'
import { DistributionView } from './distribution'
import { DonationsView } from './donations'
import { HistoryView } from './history'
import { MapView } from './map'
import { NeedsView } from './needs'
import { NotificationBell } from './notifications'
import { ProfileView } from './profile'
import { PublicPortal } from './public-portal'
import { RecommendationsView } from './recommendations'
import { ReportsView } from './reports'

export type View =
  | 'dashboard'
  | 'needs'
  | 'map'
  | 'donations'
  | 'distribution'
  | 'recommendations'
  | 'history'
  | 'reports'
  | 'admin'
  | 'profile'

export type Notify = (text: string, kind?: 'ok' | 'error') => void

export type ViewProps = {
  user: User
  tick: number
  refresh: () => void
  notify: Notify
  navigate: (view: View) => void
}

type Flash = { text: string; kind: 'ok' | 'error'; id: number }

const NAV: {
  id: View
  label: string
  icon: typeof LayoutDashboard
  adminOnly?: boolean
  roles?: User['role'][]
}[] = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'needs', label: 'Besoins', icon: ClipboardList },
  { id: 'map', label: 'Carte des besoins', icon: MapIcon },
  { id: 'donations', label: 'Dons et affectations', icon: Gift },
  {
    id: 'distribution',
    label: 'Collecte & distribution',
    icon: Truck,
    roles: ['admin', 'logistique', 'structure'],
  },
  { id: 'recommendations', label: 'Recommandations', icon: Sparkles },
  { id: 'history', label: 'Historique', icon: History },
  {
    id: 'reports',
    label: 'Reçus & rapports',
    icon: ReceiptText,
    roles: ['admin', 'donateur'],
  },
  { id: 'admin', label: 'Administration', icon: ShieldCheck, adminOnly: true },
  { id: 'profile', label: 'Mon profil', icon: UserRound },
]

const HEADERS: Record<View, { title: string; kicker: string }> = {
  dashboard: { title: 'Tableau de bord', kicker: 'Pilotage' },
  needs: { title: 'Besoins en matériel', kicker: 'Demandes' },
  map: { title: 'Carte des besoins', kicker: 'Territoires' },
  donations: { title: 'Propositions de dons', kicker: 'Contributions' },
  distribution: { title: 'Collecte & distribution', kicker: 'Logistique' },
  recommendations: { title: 'Recommandations', kicker: 'Mise en relation' },
  history: { title: 'Historique des opérations', kicker: 'Traçabilité' },
  reports: { title: 'Reçus & rapports', kicker: 'Documents' },
  admin: { title: 'Validation des comptes', kicker: 'Administration' },
  profile: { title: 'Mon profil', kicker: 'Compte' },
}

export function App() {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [fatal, setFatal] = useState('')

  useEffect(() => {
    void (async () => {
      try {
        const data = await api<SessionInfo>('/api/session')
        setUser(data.user)
      } catch (cause) {
        setFatal(errorMessage(cause))
      } finally {
        setReady(true)
      }
    })()
  }, [])

  const [publicSpace, setPublicSpace] = useState(true)

  if (!ready) return <div className="boot">Chargement de la plateforme…</div>
  if (fatal) return <div className="boot">{fatal}</div>
  if (!user)
    return publicSpace ? (
      <PublicPortal onLogin={() => setPublicSpace(false)} />
    ) : (
      <AuthScreen onSignedIn={setUser} onPublic={() => setPublicSpace(true)} />
    )
  return <Workspace user={user} onUser={setUser} onSignedOut={() => setUser(null)} />
}

function Workspace({
  user,
  onUser,
  onSignedOut,
}: {
  user: User
  onUser: (user: User) => void
  onSignedOut: () => void
}) {
  const [view, setView] = useState<View>('dashboard')
  const [tick, setTick] = useState(0)
  const [flash, setFlash] = useState<Flash | null>(null)

  const refresh = useCallback(() => setTick((value) => value + 1), [])
  const notify = useCallback<Notify>((text, kind = 'ok') => {
    setFlash({ text, kind, id: Date.now() })
  }, [])

  useEffect(() => {
    if (!flash) return
    const timer = setTimeout(() => setFlash(null), 5000)
    return () => clearTimeout(timer)
  }, [flash])

  async function logout() {
    try {
      await api('/api/auth/logout', 'POST', {})
    } catch {
      /* the client forgets the session either way */
    }
    onSignedOut()
  }

  const nav = NAV.filter(
    (item) => (!item.adminOnly || isAdmin(user)) && (!item.roles || item.roles.includes(user.role)),
  )
  const props: ViewProps = { user, tick, refresh, notify, navigate: setView }
  const header = HEADERS[view]
  const roleLabel =
    user.role === 'structure' && user.orgType
      ? ORG_TYPE_LABELS[user.orgType]
      : ROLE_LABELS[user.role]

  return (
    <div className="app">
      <aside className="rail">
        <div className="rail-brand">
          <span className="monogram monogram--sm">م</span>
          <div className="rail-brand-text">
            <strong>Madrassa</strong>
            <span>Solidarité</span>
          </div>
        </div>
        <nav className="rail-nav" aria-label="Navigation principale">
          {nav.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                className={`rail-link ${view === item.id ? 'is-active' : ''}`}
                onClick={() => setView(item.id)}
                aria-current={view === item.id ? 'page' : undefined}
              >
                <Icon size={17} strokeWidth={1.8} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>
        <div className="rail-foot">
          <div className="rail-user">
            <span className="avatar">{initials(user.displayName)}</span>
            <div className="rail-user-text">
              <strong>{user.displayName}</strong>
              <span>{roleLabel}</span>
            </div>
          </div>
          <button className="rail-logout" onClick={() => void logout()}>
            <LogOut size={15} /> Se déconnecter
          </button>
        </div>
      </aside>

      <div className="page">
        <header className="topbar">
          <div>
            <span className="kicker">{header.kicker}</span>
            <h1 className="page-title">{header.title}</h1>
          </div>
          <div className="topbar-meta">
            <NotificationBell tick={tick} navigate={setView} />
          </div>
        </header>

        {user.status !== 'actif' && (
          <p className="alert alert--warning">
            {user.status === 'en_attente'
              ? 'Compte en attente : un administrateur doit valider votre structure avant la publication de demandes. Vous pouvez compléter votre profil en attendant.'
              : 'Votre compte a été refusé. Contactez l’administration pour plus d’informations.'}
          </p>
        )}

        <main className="content">
          {view === 'dashboard' && <DashboardView {...props} />}
          {view === 'needs' && <NeedsView {...props} />}
          {view === 'map' && <MapView {...props} />}
          {view === 'donations' && <DonationsView {...props} />}
          {view === 'distribution' && <DistributionView {...props} />}
          {view === 'recommendations' && <RecommendationsView {...props} />}
          {view === 'history' && <HistoryView {...props} />}
          {view === 'reports' && <ReportsView {...props} />}
          {view === 'admin' && <AdminView {...props} />}
          {view === 'profile' && <ProfileView {...props} onUser={onUser} />}
        </main>
      </div>

      <div className="toast-stack" aria-live="polite">
        {flash && (
          <div key={flash.id} className={`toast toast--${flash.kind}`}>
            {flash.text}
          </div>
        )}
      </div>
    </div>
  )
}
