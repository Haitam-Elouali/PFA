import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Check, ClipboardList, Gift, PackageCheck } from 'lucide-react'
import {
  CATEGORY_LABELS,
  OPERATION_LABELS,
  formatDateTime,
  type Stats,
} from '../shared/types'
import { api, errorMessage, isAdmin } from './api'
import { Card, CardHead, Chip, Empty, Stat } from './ui'
import type { ViewProps } from './shell'

const CHART_COLORS = ['#1f4d41', '#b0442f', '#c08b1c', '#2b5d70', '#6d7568', '#8a3323']

/** Short axis labels so every category fits horizontally, without rotation. */
const SHORT_LABELS: Record<string, string> = {
  fournitures: 'Fournitures',
  livres: 'Livres',
  cartables: 'Cartables',
  informatique: 'Informatique',
  papeterie: 'Papeterie',
  autre: 'Autre',
}

export function DashboardView({ user, tick, notify }: ViewProps) {
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)
  const [groupBy, setGroupBy] = useState<'region' | 'structure'>('region')

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const data = await api<{ stats: Stats }>('/api/stats')
        if (live) setStats(data.stats)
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

  if (loading && !stats) return <p className="muted">Chargement des statistiques…</p>
  if (!stats) return <Empty title="Statistiques indisponibles" />

  const chartData = stats.byCategory.map((entry) => ({
    name:
      SHORT_LABELS[entry.categoryId] ??
      CATEGORY_LABELS[entry.categoryId] ??
      entry.categoryId,
    quantite: entry.quantity,
  }))

  return (
    <div className="stack-lg">
      {isAdmin(user) && stats.pendingAccounts > 0 && (
        <p className="alert alert--warning">
          {stats.pendingAccounts} compte(s) de structure en attente de validation dans
          l’onglet « Validation des comptes ».
        </p>
      )}

      <div className="stat-grid">
        <Stat
          label="Demandes ouvertes"
          value={stats.needsOpen}
          foot={`${stats.needsTotal} demandes au total`}
          icon={<ClipboardList size={18} />}
          tone="pine"
        />
        <Stat
          label="Demandes satisfaites"
          value={stats.needsSatisfied}
          foot={`${stats.needsClosed} clôturée(s)`}
          icon={<Check size={18} />}
          tone="clay"
        />
        <Stat
          label="Unités demandées"
          value={stats.requestedQuantity}
          foot={`${stats.proposedQuantity} proposées · ${stats.reservedQuantity} réservées`}
          icon={<Gift size={18} />}
          tone="sand"
        />
        <Stat
          label="Unités reçues"
          value={stats.receivedQuantity}
          foot={`${stats.acceptedQuantity} acceptées · ${stats.distributedQuantity} distribuées`}
          icon={<PackageCheck size={18} />}
          tone="sky"
        />
      </div>

      <div className="grid-2">
        <Card>
          <CardHead
            title="Dons par catégorie"
            subtitle="Quantités acceptées par les structures"
            aside={<Chip tone="neutral">{stats.byCategory.length} catégories</Chip>}
          />
          {chartData.length === 0 ? (
            <Empty title="Aucun don accepté" description="Les catégories apparaîtront ici." />
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10.5, fill: '#6d7568' }}
                    tickLine={false}
                    axisLine={{ stroke: '#d9cfb8' }}
                    interval={0}
                    height={30}
                    textAnchor="middle"
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#6d7568' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(15, 61, 46, 0.05)' }}
                    contentStyle={{
                      borderRadius: 2,
                      border: '1px solid #d9cfb8',
                      background: '#fbf7ec',
                      fontSize: 12,
                      fontFamily: 'inherit',
                    }}
                  />
                  <Bar dataKey="quantite" name="Unités" radius={[8, 8, 0, 0]} maxBarSize={54}>
                    {chartData.map((entry, index) => (
                      <Cell
                        key={entry.name}
                        fill={CHART_COLORS[index % CHART_COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <CardHead title="Dernières opérations" subtitle="Journal partagé de la plateforme" />
          {stats.recent.length === 0 ? (
            <Empty title="Aucune opération" description="Les actions apparaîtront ici." />
          ) : (
            <ol className="flow">
              {stats.recent.map((operation) => (
                <li key={operation.id} className="flow-item">
                  <span className={`flow-dot flow-dot--${operation.type}`} />
                  <div>
                    <strong>{OPERATION_LABELS[operation.type]}</strong>
                    <span className="muted"> · {operation.item}</span>
                    <div className="muted small">
                      {formatDateTime(operation.createdAt)} · {operation.actorName}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Card>
        <CardHead
          title="Demandes et volumes"
          subtitle={
            groupBy === 'region'
              ? 'Répartition géographique des demandes'
              : 'Répartition par structure bénéficiaire'
          }
          aside={
            <div className="segmented segmented--sm" role="group" aria-label="Grouper par">
              <button
                type="button"
                className={groupBy === 'region' ? 'is-active' : ''}
                onClick={() => setGroupBy('region')}
              >
                Région
              </button>
              <button
                type="button"
                className={groupBy === 'structure' ? 'is-active' : ''}
                onClick={() => setGroupBy('structure')}
              >
                Structure
              </button>
            </div>
          }
        />
        {groupBy === 'region' ? (
          stats.byRegion.length === 0 ? (
            <Empty title="Aucune donnée régionale" />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Région</th>
                    <th className="num">Demandes</th>
                    <th className="num">Demandé</th>
                    <th className="num">Reçu</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.byRegion.map((row) => (
                    <tr key={row.region}>
                      <td>{row.region}</td>
                      <td className="num">{row.needs}</td>
                      <td className="num">{row.requested}</td>
                      <td className="num">
                        <span className={row.received > 0 ? 'strong' : 'muted'}>
                          {row.received}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : stats.byStructure.length === 0 ? (
          <Empty title="Aucune donnée par structure" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Structure</th>
                  <th className="num">Demandes</th>
                  <th className="num">Demandé</th>
                  <th className="num">Reçu</th>
                </tr>
              </thead>
              <tbody>
                {stats.byStructure.map((row) => (
                  <tr key={row.ownerId}>
                    <td>
                      <strong>{row.organisation || row.name}</strong>
                      {row.organisation && row.organisation !== row.name && (
                        <span className="muted small block">{row.name}</span>
                      )}
                    </td>
                    <td className="num">{row.needs}</td>
                    <td className="num">{row.requested}</td>
                    <td className="num">
                      <span className={row.received > 0 ? 'strong' : 'muted'}>
                        {row.received}
                      </span>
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
