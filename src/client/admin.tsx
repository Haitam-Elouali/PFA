import { useEffect, useState } from 'react'
import { Route, ShieldCheck, UserCog } from 'lucide-react'
import {
  ACCOUNT_STATUS_LABELS,
  ORG_TYPE_LABELS,
  ROLE_LABELS,
  formatDate,
  type AccountStatus,
  type AllocationPlan,
  type User,
} from '../shared/types'
import { api, chipClass, errorMessage } from './api'
import { Button, Card, CardHead, Empty, Field, Modal } from './ui'
import type { ViewProps } from './shell'

export function AdminView({ tick, refresh, notify }: ViewProps) {
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [plan, setPlan] = useState<AllocationPlan | null>(null)
  const [planning, setPlanning] = useState(false)
  const [roleTarget, setRoleTarget] = useState<User | null>(null)
  const [roleForm, setRoleForm] = useState({ role: 'logistique', perimetre: '' })
  const [roleBusy, setRoleBusy] = useState(false)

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
      notify(`${data.applied} affectation(s) proposée(s), en attente de décision des structures.`)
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

  function openRole(target: User) {
    setRoleTarget(target)
    setRoleForm({
      role: target.role === 'admin' ? 'donateur' : target.role === 'structure' ? 'structure' : target.role,
      perimetre: target.perimetre,
    })
  }

  async function submitRole(event: React.FormEvent) {
    event.preventDefault()
    if (!roleTarget) return
    setRoleBusy(true)
    try {
      await api(`/api/admin/users/${roleTarget.id}/role`, 'POST', roleForm)
      notify(`Rôle de ${roleTarget.displayName} mis à jour.`)
      setRoleTarget(null)
      refresh()
    } catch (cause) {
      notify(errorMessage(cause), 'error')
    } finally {
      setRoleBusy(false)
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
          subtitle="Proximité 35 points, adéquation des quantités 20 points, priorité du besoin 45 points. Les propositions restent en attente de décision des structures."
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
            description="Aucun don avec quantité disponible ne correspond au reste à couvrir des demandes ouvertes."
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Don disponible</th>
                    <th>Demande proposée</th>
                    <th>Priorité</th>
                    <th className="num">Unités</th>
                    <th className="num">Score</th>
                    <th>Justification</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.proposals.map((proposal, index) => (
                    <tr key={`${proposal.donationId}-${proposal.needId}-${index}`}>
                      <td>
                        <strong>{proposal.donationItem}</strong>
                        <span className="muted small block">{proposal.donorName}</span>
                      </td>
                      <td>
                        {proposal.needTitle}
                        <span className="muted small block">{proposal.needOwnerName}</span>
                      </td>
                      <td>{proposal.needPriority}</td>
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
                    {entry.role === 'logistique' && (
                      <span className="muted small block">
                        Périmètre :{' '}
                        {entry.perimetre === 'national'
                          ? 'national (toutes les régions)'
                          : entry.perimetre || 'aucun (accès refusé)'}
                      </span>
                    )}
                  </td>
                  <td>
                    {entry.city}
                    <span className="muted small block">{entry.region}</span>
                  </td>
                  <td>
                    <span className={chipClass(entry.status)}>
                      {ACCOUNT_STATUS_LABELS[entry.status as AccountStatus]}
                    </span>
                  </td>
                  <td>{formatDate(entry.createdAt)}</td>
                  <td>
                    <div className="card-actions">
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
                      {entry.role !== 'admin' && (
                        <Button size="sm" variant="ghost" onClick={() => openRole(entry)}>
                          <UserCog size={14} /> Rôle
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <Modal
        open={roleTarget !== null}
        onOpenChange={(next) => !next && setRoleTarget(null)}
        title="Attribuer un rôle métier"
        description="Le rôle administrateur ne peut pas être attribué ici. Un compte promu structure doit être validé."
      >
        <form className="stack" onSubmit={submitRole}>
          {roleTarget && (
            <p className="modal-context">
              <span>
                <strong>{roleTarget.displayName}</strong> · {roleTarget.email}
              </span>
            </p>
          )}
          <Field label="Rôle">
            <select
              className="input"
              value={roleForm.role}
              onChange={(event) => setRoleForm({ ...roleForm, role: event.target.value })}
            >
              <option value="donateur">Donateur</option>
              <option value="structure">Structure bénéficiaire</option>
              <option value="logistique">Responsable logistique</option>
            </select>
          </Field>
          {roleForm.role === 'logistique' && (
            <Field
              label="Périmètre logistique"
              hint="Une ou plusieurs régions séparées par des virgules, ou « national » pour tout le territoire. Vide = aucun accès."
            >
              <input
                className="input"
                placeholder="Marrakech-Safi, Souss-Massa ou national"
                value={roleForm.perimetre}
                onChange={(event) => setRoleForm({ ...roleForm, perimetre: event.target.value })}
              />
            </Field>
          )}
          <div className="modal-foot">
            <Button type="button" variant="ghost" onClick={() => setRoleTarget(null)}>
              Annuler
            </Button>
            <Button type="submit" disabled={roleBusy}>
              {roleBusy ? 'Enregistrement…' : 'Attribuer le rôle'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
