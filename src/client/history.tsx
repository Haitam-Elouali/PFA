import { useEffect, useState } from 'react'
import {
  Ban,
  Check,
  Gift,
  Link2,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Truck,
  Undo2,
  X,
  History as HistoryIcon,
} from 'lucide-react'
import {
  OPERATION_LABELS,
  formatDateTime,
  type Operation,
  type OperationType,
} from '../shared/types'
import { api, errorMessage } from './api'
import { Card, Empty } from './ui'
import type { ViewProps } from './shell'

const ICONS: Record<OperationType, typeof Check> = {
  proposition: Gift,
  affectation: Link2,
  acceptation: Check,
  refus: X,
  annulation: Ban,
  retrait: Undo2,
  collecte: MapPin,
  distribution: Truck,
  reception: PackageCheck,
  compte: ShieldCheck,
}

const FILTERS: { id: string; label: string; types: OperationType[] | null }[] = [
  { id: 'all', label: 'Toutes', types: null },
  {
    id: 'dons',
    label: 'Dons',
    types: ['proposition', 'affectation', 'acceptation', 'refus', 'annulation', 'retrait'],
  },
  {
    id: 'livraisons',
    label: 'Livraisons',
    types: ['collecte', 'distribution', 'reception'],
  },
  {
    id: 'comptes',
    label: 'Comptes',
    types: ['compte'],
  },
]

export function HistoryView({ tick, notify }: ViewProps) {
  const [operations, setOperations] = useState<Operation[]>([])
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const data = await api<{ operations: Operation[] }>('/api/history')
        if (live) setOperations(data.operations)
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

  const active = FILTERS.find((entry) => entry.id === filter)
  const rows = active?.types
    ? operations.filter((entry) => active.types!.includes(entry.type))
    : operations

  return (
    <div className="stack-lg">
      <div className="segmented" role="tablist" aria-label="Filtrer par opération">
        {FILTERS.map((entry) => (
          <button
            key={entry.id}
            role="tab"
            aria-selected={filter === entry.id}
            className={filter === entry.id ? 'is-active' : ''}
            onClick={() => setFilter(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {loading && operations.length === 0 ? (
        <p className="muted">Chargement de l’historique…</p>
      ) : rows.length === 0 ? (
        <Empty
          icon={<HistoryIcon size={22} />}
          title="Aucune opération"
          description="Les actions de collecte et de distribution seront consignées ici."
        />
      ) : (
        <Card>
          <ol className="flow flow--roomy">
            {rows.map((operation) => {
              const Icon = ICONS[operation.type]
              return (
                <li key={operation.id} className="flow-item">
                  <span className={`flow-icon flow-icon--${operation.type}`}>
                    <Icon size={15} />
                  </span>
                  <div className="flow-content">
                    <div className="flow-title">
                      <strong>{OPERATION_LABELS[operation.type]}</strong>
                      <span className="muted"> · {operation.item}</span>
                    </div>
                    {operation.needTitle && (
                      <span className="muted small block">Demande : {operation.needTitle}</span>
                    )}
                    <span className="muted small block">
                      {formatDateTime(operation.createdAt)} · {operation.actorName}
                      {operation.location ? ` · ${operation.location}` : ''}
                    </span>
                    {operation.note && <p className="flow-note">{operation.note}</p>}
                  </div>
                </li>
              )
            })}
          </ol>
        </Card>
      )}
    </div>
  )
}
