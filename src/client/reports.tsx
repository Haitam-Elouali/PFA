import { useEffect, useState } from 'react'
import { Download, FileText, ReceiptText } from 'lucide-react'
import { CATEGORY_LABELS, formatDate, type Donation } from '../shared/types'
import { api, errorMessage } from './api'
import { Card, CardHead, Empty } from './ui'
import type { ViewProps } from './shell'

export function ReportsView({ tick, notify }: ViewProps) {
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

  const received = donations.filter((donation) => donation.receivedAt !== null)

  return (
    <div className="stack-lg">
      <Card>
        <CardHead
          title="Exports de données"
          subtitle="Fichiers limités à votre périmètre."
        />
        <div className="export-list">
          <a className="export-row" href="/api/reports/donations" download>
            <span className="export-icon">
              <Download size={18} />
            </span>
            <span>
              <strong>Liste des dons</strong>
              <span className="muted small block">CSV : donateur, matériel, statut, réception.</span>
            </span>
          </a>
          <a className="export-row" href="/api/reports/synthesis?format=csv" download>
            <span className="export-icon">
              <FileText size={18} />
            </span>
            <span>
              <strong>Synthèse (CSV)</strong>
              <span className="muted small block">Totaux, catégories, régions.</span>
            </span>
          </a>
          <a className="export-row" href="/api/reports/synthesis?format=pdf" download>
            <span className="export-icon">
              <FileText size={18} />
            </span>
            <span>
              <strong>Rapport de synthèse (PDF)</strong>
              <span className="muted small block">Document prêt à imprimer.</span>
            </span>
          </a>
        </div>
      </Card>

      <Card>
        <CardHead
          title="Reçus de dons"
          subtitle="Un reçu est généré après confirmation de la réception."
          aside={<span className="board-count">{received.length}</span>}
        />
        {loading && donations.length === 0 ? (
          <p className="muted">Chargement des reçus…</p>
        ) : received.length === 0 ? (
          <Empty
            icon={<ReceiptText size={22} />}
            title="Aucun reçu disponible"
            description="Un reçu apparaît dès qu’une structure confirme la réception du matériel."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Don</th>
                  <th>Structure</th>
                  <th className="num">Reçue</th>
                  <th>Réception</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {received.map((donation) => (
                  <tr key={donation.id}>
                    <td>
                      <strong>{donation.item}</strong>
                      <span className="muted small block">
                        {CATEGORY_LABELS[donation.categoryId] ?? donation.categoryId}
                      </span>
                    </td>
                    <td>{donation.needOwnerName ?? '—'}</td>
                    <td className="num">{donation.receivedQuantity}</td>
                    <td>{donation.receivedAt ? formatDate(donation.receivedAt) : '—'}</td>
                    <td className="num">
                      <a
                        className="btn btn--ghost btn--sm"
                        href={`/api/donations/${donation.id}/receipt`}
                      >
                        <Download size={14} /> PDF
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
