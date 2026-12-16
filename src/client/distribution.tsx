import { useEffect, useState } from 'react'
import { MapPin, PackageCheck, Truck } from 'lucide-react'
import type { Donation } from '../shared/types'
import { api, errorMessage } from './api'
import { AffectationList, DonationActions } from './donation-actions'
import { Card, Empty } from './ui'
import type { ViewProps } from './shell'

const STAGES = [
  { key: 'accepte', title: 'À affecter et collecter', icon: MapPin },
  { key: 'en_collecte', title: 'En collecte', icon: Truck },
  { key: 'distribue', title: 'À réceptionner par affectation', icon: PackageCheck },
] as const

export function DistributionView({ user, tick, refresh, notify }: ViewProps) {
  const [donations, setDonations] = useState<Donation[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const data = await api<{ donations: Donation[] }>('/api/donations')
        if (live) setDonations(data.donations)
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

  if (loading && donations.length === 0) return <p className="muted">Chargement des opérations…</p>

  const pending = donations.filter(
    (donation) =>
      STAGES.some((stage) => stage.key === donation.status) &&
      !(donation.status === 'distribue' && donation.receivedAt !== null),
  )

  if (pending.length === 0)
    return (
      <Empty
        title="Aucune opération en cours"
        description="Les dons acceptés apparaîtront ici pour l’affectation, la collecte et la distribution."
      />
    )

  return (
    <div className="stack-lg">
      <div className="stage-grid">
        {STAGES.map((stage) => {
          const rows = donations.filter(
            (donation) =>
              donation.status === stage.key &&
              !(stage.key === 'distribue' && donation.receivedAt !== null),
          )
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
                <p className="board-empty">Aucun don à cette étape.</p>
              ) : (
                <ul className="stage-list">
                  {rows.map((donation) => (
                    <li key={donation.id}>
                      <div className="stage-item">
                        <div>
                          <strong>{donation.item}</strong>
                          <span className="muted small block">
                            {donation.quantity} unités · {donation.donorName}
                          </span>
                          <span className="muted small block">
                            {donation.needTitle ?? 'Non affecté'}
                          </span>
                        </div>
                        <DonationActions
                          donation={donation}
                          user={user}
                          notify={notify}
                          onDone={refresh}
                        />
                      </div>
                      <AffectationList
                        donation={donation}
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
