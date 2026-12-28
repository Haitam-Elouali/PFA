import { useEffect, useState } from 'react'
import { MapPin, PackageCheck, Truck } from 'lucide-react'
import type { Affectation } from '../shared/types'
import { api, errorMessage } from './api'
import { AffectationList } from './donation-actions'
import { Card, Empty } from './ui'
import type { ViewProps } from './shell'

const STAGES: { key: Affectation['status']; title: string; icon: typeof MapPin }[] = [
  { key: 'acceptee', title: 'Collecte à enregistrer', icon: MapPin },
  { key: 'en_cours_collecte', title: 'Distribution à enregistrer', icon: Truck },
  { key: 'distribuee', title: 'Réception à confirmer', icon: PackageCheck },
]

export function DistributionView({ user, tick, refresh, notify }: ViewProps) {
  const [affectations, setAffectations] = useState<Affectation[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const data = await api<{ affectations: Affectation[] }>('/api/affectations')
        if (live) setAffectations(data.affectations)
      } catch (cause) {
        if (live) notify(errorMessage(cause), 'error')
      } finally {
        if (live) setLoading(false)
      }
    })()
    return () => {
      live = false
    }
  }, [tick, notify])

  if (loading && affectations.length === 0) return <p className="muted">Chargement des opérations…</p>

  const pending = affectations.filter((entry) =>
    STAGES.some((stage) => stage.key === entry.status),
  )

  if (pending.length === 0)
    return (
      <Empty
        title="Aucune opération en cours"
        description="Les affectations acceptées apparaîtront ici pour la collecte, la distribution et la réception."
      />
    )

  return (
    <div className="stack-lg">
      <div className="stage-grid">
        {STAGES.map((stage) => {
          const rows = affectations.filter((entry) => entry.status === stage.key)
          const Icon = stage.icon
          return (
            <Card key={stage.key} className="stage-card">
              <header className="stage-head">
                <span className="stage-icon">
                  <Icon size={17} />
                </span>
                <div>
                  <h2 className="card-title">{stage.title}</h2>
                </div>
                <span className="board-count">{rows.length}</span>
              </header>
              {rows.length === 0 ? (
                <p className="board-empty">Aucune affectation à cette étape.</p>
              ) : (
                <ul className="stage-list">
                  {rows.map((entry) => (
                    <li key={entry.id}>
                      <div className="stage-item">
                        <div>
                          <strong>{entry.donationItem}</strong>
                          <span className="muted small block">
                            {entry.quantityAccepted ?? entry.quantityProposed} unité(s) · {entry.donorName}
                          </span>
                          <span className="muted small block">
                            {entry.needTitle} · {entry.needOwnerName}
                          </span>
                        </div>
                      </div>
                      <AffectationList
                        affectations={[entry]}
                        user={user}
                        notify={notify}
                        onDone={refresh}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )
        })}
      </div>
    </div>
  )
}
