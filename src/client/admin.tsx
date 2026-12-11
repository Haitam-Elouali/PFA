import { useEffect, useState } from 'react'
import { Route, ShieldCheck } from 'lucide-react'
import {
  ACCOUNT_STATUS_LABELS,
  ORG_TYPE_LABELS,
  ROLE_LABELS,
  formatDate,
  type AllocationPlan,
  type User,
} from '../shared/types'
import { api, chipClass, errorMessage } from './api'
import { Button, Card, CardHead, Empty } from './ui'
import type { ViewProps } from './shell'

export function AdminView({ tick, refresh, notify }: ViewProps) {
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [plan, setPlan] = useState<AllocationPlan | null>(null)
  const [planning, setPlanning] = useState(false)

  async function loadPlan() {
    setPlanning(true)
    try {
      const data = await api<{ plan: AllocationPlan }>('/api/admin/allocations')
      setPlan(data.plan)
    } catch (cause) {
      notify(errorMessage(cause), 'error')
    } finally {
      setPlanning(false)
    }
  }

  async function applyPlan() {
    setPlanning(true)
    try {
      const data = await api<{ applied: number; plan: AllocationPlan }>(
        '/api/admin/allocations/apply',
        'POST',
        {},
      )
      notify(`${data.applied} affectation(s) appliquée(s).`)
      setPlan(data.plan)
      refresh()
    } catch (cause) {
      notify(errorMessage(cause), 'error')
    } finally {
      setPlanning(false)
    }
  }

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const data = await api<{ users: User[] }>('/api/admin/users')
        if (live) setUsers(data.users)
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

  async function decide(target: User, status: 'actif' | 'refuse') {
    try {
      await api(`/api/admin/users/${target.id}/status`, 'POST', { status })
      notify(
        status === 'actif'
          ? `Compte de ${target.displayName} validé.`
          : `Compte de ${target.displayName} refusé.`,
      )
      refresh()
    } catch (cause) {
      notify(errorMessage(cause), 'error')
    }
  }

  const pending = users.filter((entry) => entry.status === 'en_attente')

  return (
    <div className="stack-lg">
      <Card>
        <CardHead
          title="Comptes en attente de validation"
          subtitle="Vérifiez la structure avant d’autoriser la publication de demandes."
          aside={<span className="board-count">{pending.length}</span>}
        />
        {loading && users.length === 0 ? (
          <p className="muted">Chargement…</p>
        ) : pending.length === 0 ? (
          <Empty
            icon={<ShieldCheck size={22} />}
            title="Aucun compte en attente"
            description="Toutes les structures enregistrées sont traitées."
          />
        ) : (
          <div className="pending-grid">
            {pending.map((entry) => (
              <article className="pending-card" key={entry.id}>
                <header>
                  <h3>{entry.organisation || entry.displayName}</h3>
                  <span className={chipClass(entry.status)}>
                    {ACCOUNT_STATUS_LABELS[entry.status]}
                  </span>
                </header>
                <p className="muted small">
                  {entry.orgType ? ORG_TYPE_LABELS[entry.orgType] : ROLE_LABELS[entry.role]}
                </p>
                <dl className="pending-facts">
                  <div>
                    <dt>Responsable</dt>
                    <dd>{entry.displayName}</dd>
                  </div>
                  <div>
                    <dt>E-mail</dt>
                    <dd>{entry.email}</dd>
                  </div>
                  <div>
                    <dt>Téléphone</dt>
                    <dd>{entry.phone || '—'}</dd>
                  </div>
                  <div>
                    <dt>Localisation</dt>
                    <dd>
                      {entry.city}, {entry.region}
                    </dd>
                  </div>
                  <div>
                    <dt>Inscription</dt>
                    <dd>{formatDate(entry.createdAt)}</dd>
                  </div>
                </dl>
                <div className="card-actions">
                  <Button size="sm" onClick={() => void decide(entry, 'actif')}>
                    Valider
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => void decide(entry, 'refuse')}
                  >
                    Refuser
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHead
          title="Optimisation de l’affectation"
          subtitle="Associez les dons non affectés aux demandes compatibles : proximité, urgence et quantité."
          aside={
            <Button size="sm" variant="ghost" onClick={() => void loadPlan()} disabled={planning}>
              <Route size={14} /> {planning ? 'Calcul…' : 'Calculer le plan'}
            </Button>
          }
        />
        {!plan ? (
          <p className="muted small">
            Lancez le calcul : l’algorithme propose une affectation sans modifier la base. Vous
            validez ensuite le plan d’un seul geste.
          </p>
        ) : plan.proposals.length === 0 ? (
          <Empty
            icon={<Route size={22} />}
            title="Aucune affectation pertinente"
            description="Aucun don non affecté ne correspond au reste à couvrir des demandes ouvertes."
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Don non affecté</th>
                    <th>Demande proposée</th>
                    <th className="num">Unités</th>
                    <th className="num">Score</th>
                    <th>Justification</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.proposals.map((proposal) => (
                    <tr key={proposal.donationId}>
                      <td>
                        <strong>{proposal.donationItem}</strong>
                        <span className="muted small block">{proposal.donorName}</span>
                      </td>
                      <td>
                        {proposal.needTitle}
                        <span className="muted small block">{proposal.needOwnerName}</span>
                      </td>
                      <td className="num">{proposal.quantity}</td>
                      <td className="num">{proposal.score}</td>
                      <td className="muted small">{proposal.reasons.join(' · ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="plan-foot">
              <span className="muted small">
                {plan.coveredUnits} unité(s) couvertes par le plan ·{' '}
                {plan.unmatched.length} don(s) sans affectation
              </span>
              <Button onClick={() => void applyPlan()} disabled={planning}>
                Appliquer le plan
              </Button>
            </div>
            {plan.unmatched.length > 0 && (
              <ul className="reason-list reason-list--muted">
                {plan.unmatched.map((entry) => (
                  <li key={entry.donationId}>
                    {entry.donationItem} ({entry.quantity}) : {entry.reason}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Card>

      <details className="disclosure">
        <summary>Tous les comptes ({users.length})</summary>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Compte</th>
                <th>Rôle</th>
                <th>Localisation</th>
                <th>Statut</th>
                <th>Inscription</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <strong>{entry.displayName}</strong>
                    <span className="muted small block">{entry.email}</span>
                  </td>
                  <td>
                    {ROLE_LABELS[entry.role]}
                    {entry.orgType && (
                      <span className="muted small block">{ORG_TYPE_LABELS[entry.orgType]}</span>
                    )}
                  </td>
                  <td>
                    {entry.city}
                    <span className="muted small block">{entry.region}</span>
                  </td>
                  <td>
                    <span className={chipClass(entry.status)}>
                      {ACCOUNT_STATUS_LABELS[entry.status]}
                    </span>
                  </td>
                  <td>{formatDate(entry.createdAt)}</td>
                  <td>
                    {entry.role !== 'admin' && entry.status !== 'actif' && (
                      <Button size="sm" variant="ghost" onClick={() => void decide(entry, 'actif')}>
                        Valider
                      </Button>
                    )}
                    {entry.role !== 'admin' && entry.status === 'actif' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void decide(entry, 'refuse')}
                      >
                        Refuser
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
