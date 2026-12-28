import { useEffect, useState } from 'react'
import { Download, Gift, Plus } from 'lucide-react'
import {
  CATEGORY_LABELS,
  DONATION_STATUS_LABELS,
  formatDate,
  needRemaining,
  type Donation,
  type DonationStatus,
  type Need,
} from '../shared/types'
import { api, canDonate, errorMessage } from './api'
import { AffectationList, DonationActions } from './donation-actions'
import { DonationDialog } from './needs'
import { Button, Empty } from './ui'
import type { ViewProps } from './shell'

const COLUMNS: { key: DonationStatus; hint: string }[] = [
  { key: 'propose', hint: 'Proposition publiée, pas encore d’affectation' },
  { key: 'en_attente_acceptation', hint: 'Affectation proposée, en attente de la structure' },
  { key: 'accepte', hint: 'Affectation acceptée, en attente de collecte' },
  { key: 'en_cours_collecte', hint: 'Collecte enregistrée par le responsable logistique' },
  { key: 'distribue', hint: 'Distribution enregistrée, réception en attente' },
  { key: 'reception_partielle', hint: 'Réception partielle ou quantités encore en attente' },
  { key: 'receptionne', hint: 'Toutes les unités sont réceptionnées, rien en attente' },
  { key: 'refuse', hint: 'Affectation refusée, quantités libres réaffectables' },
  { key: 'retire', hint: 'Quantités toutes retirées par le donateur' },
]

export function DonationsView({ user, tick, refresh, notify }: ViewProps) {
  const [donations, setDonations] = useState<Donation[]>([])
  const [creating, setCreating] = useState(false)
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

  const visibleColumns = COLUMNS.filter((column) => {
    if (user.role === 'donateur') return true
    return true
  })

  return (
    <div className="stack-lg">
      {canDonate(user) && (
        <div className="filterbar filterbar--end">
          <Button onClick={() => setCreating(true)}>
            <Plus size={16} /> Proposer un don
          </Button>
        </div>
      )}

      {loading && donations.length === 0 ? (
        <p className="muted">Chargement des dons…</p>
      ) : donations.length === 0 ? (
        <Empty
          icon={<Gift size={22} />}
          title="Aucun don enregistré"
          description="Les donateurs peuvent proposer du matériel depuis cet écran."
        />
      ) : (
        <div className="board">
          {visibleColumns.map((column) => {
            const rows = donations.filter((donation) => donation.status === column.key)
            return (
              <section className="board-col" key={column.key}>
                <header className="board-head">
                  <div>
                    <h2>{DONATION_STATUS_LABELS[column.key]}</h2>
                    <p className="muted small">{column.hint}</p>
                  </div>
                  <span className="board-count">{rows.length}</span>
                </header>
                <div className="board-body">
                  {rows.length === 0 ? (
                    <p className="board-empty">Rien à cette étape.</p>
                  ) : (
                    rows.map((donation) => (
                      <article className="donation-card" key={donation.id}>
                        <header className="donation-top">
                          <h3>{donation.item}</h3>
                          <span className="qty">{donation.quantity}</span>
                        </header>
                        <p className="muted small">
                          {CATEGORY_LABELS[donation.categoryId] ?? donation.categoryId} ·{' '}
                          {donation.donorName}
                        </p>
                        <p className="muted small">
                          Réservée : {donation.reservedQuantity} · engagée : {donation.acceptedQuantity} ·
                          disponible : {donation.availableQuantity} · reçue : {donation.receivedQuantity}
                        </p>
                        {donation.needTitle ? (
                          <p className="donation-need">
                            <span className="muted small">Demande souhaitée</span>
                            <strong>{donation.needTitle}</strong>
                            {donation.needOwnerName && (
                              <span className="muted small">{donation.needOwnerName}</span>
                            )}
                          </p>
                        ) : (
                          <p className="donation-need">
                            <span className="muted small">Aucune demande souhaitée</span>
                          </p>
                        )}
                        {donation.note && <p className="donation-note">{donation.note}</p>}
                        <div className="donation-meta">
                          {donation.receivedAt !== null ? (
                            <span className="chip chip--ok">Réception confirmée</span>
                          ) : (
                            <span className="muted small">{formatDate(donation.createdAt)}</span>
                          )}
                          {donation.receivedAt !== null &&
                            (user.role === 'admin' || donation.donorId === user.id) && (
                              <a
                                className="btn btn--ghost btn--sm"
                                href={`/api/donations/${donation.id}/receipt`}
                              >
                                <Download size={14} /> Reçu
                              </a>
                            )}
                        </div>
                        <AffectationList
                          affectations={donation.affectations}
                          user={user}
                          notify={notify}
                          onDone={refresh}
                        />
                        <DonationActions
                          donation={donation}
                          user={user}
                          notify={notify}
                          onDone={refresh}
                        />
                      </article>
                    ))
                  )}
                </div>
              </section>
            )
          })}
        </div>
      )}

      <DonationDialog
        open={creating}
        user={user}
        need={null}
        onClose={() => setCreating(false)}
        onSaved={() => {
          setCreating(false)
          refresh()
        }}
        notify={notify}
      />
    </div>
  )
}

export function needQuantityLabel(need: Need): string {
  return `${need.quantity} unité(s) · ${needRemaining(need)} restante(s)`
}

export function useOpenNeeds(enabled: boolean) {
  const [needs, setNeeds] = useState<Need[]>([])
  useEffect(() => {
    if (!enabled) return
    let live = true
    void (async () => {
      try {
        const data = await api<{ needs: Need[] }>('/api/needs?status=ouverte')
        if (live) setNeeds(data.needs.filter((need) => needRemaining(need) > 0))
      } catch {
        /* ignore */
      }
    })()
    return () => {
      live = false
    }
  }, [enabled])
  return needs
}
