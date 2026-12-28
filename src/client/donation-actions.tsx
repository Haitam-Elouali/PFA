import { useEffect, useState } from 'react'
import { Check, MapPin, PackageCheck, Route, Truck, Undo2, X } from 'lucide-react'
import {
  AFFECTATION_STATUS_LABELS,
  CATEGORY_LABELS,
  formatDate,
  needAvailable,
  needRemaining,
  type Affectation,
  type Donation,
  type Need,
} from '../shared/types'
import type { User } from '../shared/types'
import { api, chipClass, errorMessage, isAdmin, isLogistics } from './api'
import { Button, Field, Modal } from './ui'
import type { Notify } from './shell'

type DonationAction = 'affecter' | 'retirer'

/** Donation-level actions: the administrator assigns quantities, the donor withdraws free quantities. */
export function DonationActions({
  donation,
  user,
  notify,
  onDone,
}: {
  donation: Donation
  user: User
  notify: Notify
  onDone: () => void
}) {
  const admin = isAdmin(user)
  const donor = user.role === 'donateur' && donation.donorId === user.id && user.status === 'actif'
  const actions: DonationAction[] = []
  if (admin && donation.availableQuantity > 0) actions.push('affecter')
  if (donor && donation.availableQuantity > 0) actions.push('retirer')

  const [active, setActive] = useState<DonationAction | null>(null)
  const [openNeeds, setOpenNeeds] = useState<Need[]>([])
  const [needId, setNeedId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (active !== 'affecter') return
    let live = true
    void (async () => {
      try {
        const data = await api<{ needs: Need[] }>('/api/needs?status=ouverte')
        if (!live) return
        const compatible = data.needs.filter(
          (need) => need.categoryId === donation.categoryId && needAvailable(need) > 0,
        )
        setOpenNeeds(compatible)
        const preferred = compatible.find((need) => need.id === donation.needId) ?? compatible[0]
        setNeedId(preferred ? String(preferred.id) : '')
        const capacity = preferred ? Math.min(donation.availableQuantity, needAvailable(preferred)) : donation.availableQuantity
        setQuantity(String(Math.max(1, capacity)))
      } catch (cause) {
        if (live) notify(errorMessage(cause), 'error')
      }
    })()
    return () => {
      live = false
    }
  }, [active, donation.categoryId, donation.needId, donation.availableQuantity, notify])

  if (actions.length === 0) return null

  function open(key: DonationAction) {
    setActive(key)
    setNote('')
    setQuantity(String(donation.availableQuantity))
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!active) return
    setBusy(true)
    try {
      if (active === 'affecter') {
        await api(`/api/donations/${donation.id}/affectations`, 'POST', {
          needId: Number(needId),
          quantity: Number(quantity),
          note,
        })
        notify('Affectation proposée : la structure doit l’accepter ou la refuser.')
      } else {
        await api(`/api/donations/${donation.id}/withdraw`, 'POST', {
          quantity: Number(quantity),
          note,
        })
        notify('Retrait enregistré et journalisé.')
      }
      setActive(null)
      setNote('')
      onDone()
    } catch (cause) {
      notify(errorMessage(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="card-actions">
        {actions.map((entry) => (
          <Button
            key={entry}
            size="sm"
            variant={entry === 'affecter' ? 'primary' : 'ghost'}
            onClick={() => open(entry)}
          >
            {entry === 'affecter' ? 'Affecter à une demande' : 'Retirer des quantités'}
          </Button>
        ))}
      </div>
      <Modal
        open={active !== null}
        onOpenChange={(next) => !next && setActive(null)}
        title={active === 'affecter' ? 'Proposer une affectation' : 'Retirer des quantités'}
        description={
          active === 'affecter'
            ? 'L’administrateur propose une quantité à une demande. La structure propriétaire accepte tout ou partie, ou refuse.'
            : 'Vous pouvez retirer uniquement les quantités qui ne sont ni réservées ni acceptées.'
        }
      >
        <form className="stack" onSubmit={submit}>
          <p className="modal-context">
            <Route size={16} />
            <span>
              <strong>{donation.item}</strong> · {donation.quantity} proposée(s) ·{' '}
              {donation.availableQuantity} disponible(s)
            </span>
          </p>
          {active === 'affecter' && (
            <>
              <Field label="Demande cible (propriétaire destinataire)">
                <select
                  className="input"
                  required
                  value={needId}
                  onChange={(event) => {
                    const next = openNeeds.find((need) => String(need.id) === event.target.value)
                    setNeedId(event.target.value)
                    if (next)
                      setQuantity(
                        String(Math.max(1, Math.min(donation.availableQuantity, needAvailable(next)))),
                      )
                  }}
                >
                  {openNeeds.length === 0 && <option value="">Aucune demande compatible</option>}
                  {openNeeds.map((need) => (
                    <option key={need.id} value={need.id}>
                      {need.title} · {need.ownerOrg || need.ownerName} · {needAvailable(need)} disponible(s)
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={`Quantité proposée (maximum ${donation.availableQuantity})`}>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={donation.availableQuantity}
                  required
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                />
              </Field>
            </>
          )}
          {active === 'retirer' && (
            <Field label={`Quantité à retirer (maximum ${donation.availableQuantity})`}>
              <input
                className="input"
                type="number"
                min={1}
                max={donation.availableQuantity}
                required
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </Field>
          )}
          <Field label={active === 'retirer' ? 'Motif (facultatif)' : 'Commentaire (facultatif)'}>
            <textarea
              className="input"
              rows={2}
              maxLength={400}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <div className="modal-foot">
            <Button type="button" variant="ghost" onClick={() => setActive(null)}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy || (active === 'affecter' && !needId)}>
              {busy ? 'Enregistrement…' : 'Confirmer'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  )
}

/**
 * Lists affectations with their own status. Each actor sees only the decisions
 * and operations allowed by the matrix.
 */
export function AffectationList({
  affectations,
  user,
  notify,
  onDone,
}: {
  affectations: Affectation[]
  user: User
  notify: Notify
  onDone: () => void
}) {
  const [decision, setDecision] = useState<{ affectation: Affectation; kind: 'accepter' | 'refuser' | 'annuler' } | null>(null)
  const [logistics, setLogistics] = useState<{ affectation: Affectation; kind: 'collecter' | 'distribuer' } | null>(null)
  const [reception, setReception] = useState<Affectation | null>(null)
  const [quantity, setQuantity] = useState('')
  const [note, setNote] = useState('')
  const [location, setLocation] = useState('')
  const [busy, setBusy] = useState(false)

  if (affectations.length === 0) return null

  function openDecision(affectation: Affectation, kind: 'accepter' | 'refuser' | 'annuler') {
    setDecision({ affectation, kind })
    setQuantity(String(affectation.quantityProposed))
    setNote('')
  }

  function openLogistics(affectation: Affectation, kind: 'collecter' | 'distribuer') {
    setLogistics({ affectation, kind })
    setLocation(kind === 'distribuer' ? affectation.needRegion : user.city)
    setNote('')
  }

  function openReception(affectation: Affectation) {
    setReception(affectation)
    setQuantity(String(affectation.quantityAccepted ?? affectation.quantityProposed))
    setNote('')
  }

  async function submitDecision(event: React.FormEvent) {
    event.preventDefault()
    if (!decision) return
    setBusy(true)
    try {
      if (decision.kind === 'annuler') {
        await api(`/api/affectations/${decision.affectation.id}/cancel`, 'POST', { note })
        notify('Affectation annulée et quantités libérées.')
      } else {
        await api(`/api/affectations/${decision.affectation.id}/decision`, 'POST', {
          decision: decision.kind,
          ...(decision.kind === 'accepter' ? { quantityAccepted: Number(quantity) } : {}),
          note,
        })
        notify(decision.kind === 'accepter' ? 'Affectation acceptée.' : 'Affectation refusée : quantités libérées.')
      }
      setDecision(null)
      onDone()
    } catch (cause) {
      notify(errorMessage(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function submitLogistics(event: React.FormEvent) {
    event.preventDefault()
    if (!logistics) return
    setBusy(true)
    try {
      const path = logistics.kind === 'collecter' ? 'collect' : 'distribute'
      await api(`/api/affectations/${logistics.affectation.id}/${path}`, 'POST', { location, note })
      notify(logistics.kind === 'collecter' ? 'Collecte enregistrée.' : 'Distribution enregistrée.')
      setLogistics(null)
      onDone()
    } catch (cause) {
      notify(errorMessage(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function submitReception(event: React.FormEvent) {
    event.preventDefault()
    if (!reception) return
    setBusy(true)
    try {
      await api(`/api/affectations/${reception.id}/receive`, 'POST', {
        quantityReceived: Number(quantity),
        note,
      })
      notify('Réception confirmée et journalisée.')
      setReception(null)
      onDone()
    } catch (cause) {
      notify(errorMessage(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="affectation-list">
        {affectations.map((affectation) => {
          const owner = user.role === 'structure' && affectation.needOwnerId === user.id
          const accepted = affectation.quantityAccepted ?? affectation.quantityProposed
          const canDecide = owner && affectation.status === 'en_attente_acceptation' && user.status === 'actif'
          const canCancel = isAdmin(user) && affectation.status === 'en_attente_acceptation'
          const canCollect = isLogistics(user) && affectation.status === 'acceptee'
          const canDistribute = isLogistics(user) && affectation.status === 'en_cours_collecte'
          const canReceive =
            owner && affectation.status === 'distribuee' && affectation.dateReception === null && user.status === 'actif'
          return (
            <div className="affectation-row" key={affectation.id}>
              <div>
                <strong>{affectation.needTitle}</strong>{' '}
                <span className={chipClass(affectation.status)}>
                  {AFFECTATION_STATUS_LABELS[affectation.status]}
                </span>
                <span className="muted small block">
                  {affectation.needOwnerName} ·{' '}
                  {CATEGORY_LABELS[affectation.donationCategoryId] ?? affectation.donationCategoryId} ·{' '}
                  {affectation.quantityProposed} proposée(s)
                  {affectation.quantityAccepted !== null ? ` · ${affectation.quantityAccepted} acceptée(s)` : ''}
                  {affectation.quantityReceived !== null ? ` · ${affectation.quantityReceived} reçue(s)` : ''}
                </span>
                <span className="muted small block">
                  Proposée le {formatDate(affectation.createdAt)}
                  {affectation.dateAcceptation ? ` · décision le ${formatDate(affectation.dateAcceptation)}` : ''}
                  {affectation.dateCollecte ? ` · collecte le ${formatDate(affectation.dateCollecte)}` : ''}
                  {affectation.dateDistribution ? ` · distribution le ${formatDate(affectation.dateDistribution)}` : ''}
                  {affectation.dateReception ? ` · réception le ${formatDate(affectation.dateReception)}` : ''}
                </span>
                {affectation.noteReception && (
                  <span className="muted small block">
                    <PackageCheck size={12} /> Note de réception : {affectation.noteReception}
                  </span>
                )}
              </div>
              <div className="card-actions">
                {canDecide && (
                  <>
                    <Button size="sm" variant="primary" onClick={() => openDecision(affectation, 'accepter')}>
                      Accepter
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => openDecision(affectation, 'refuser')}>
                      Refuser
                    </Button>
                  </>
                )}
                {canCancel && (
                  <Button size="sm" variant="ghost" onClick={() => openDecision(affectation, 'annuler')}>
                    Annuler
                  </Button>
                )}
                {canCollect && (
                  <Button size="sm" variant="primary" onClick={() => openLogistics(affectation, 'collecter')}>
                    <MapPin size={14} /> Collecte
                  </Button>
                )}
                {canDistribute && (
                  <Button size="sm" variant="primary" onClick={() => openLogistics(affectation, 'distribuer')}>
                    <Truck size={14} /> Distribution
                  </Button>
                )}
                {canReceive && (
                  <Button size="sm" variant="primary" onClick={() => openReception(affectation)}>
                    Confirmer la réception
                  </Button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <Modal
        open={decision !== null}
        onOpenChange={(next) => !next && setDecision(null)}
        title={
          decision?.kind === 'accepter'
            ? 'Accepter l’affectation'
            : decision?.kind === 'refuser'
              ? 'Refuser l’affectation'
              : 'Annuler l’affectation'
        }
        description={
          decision?.kind === 'accepter'
            ? 'Vous pouvez accepter toute la quantité proposée ou une partie ; le reste redevient disponible.'
            : decision?.kind === 'refuser'
              ? 'Toute la quantité refusée redevient disponible pour une autre affectation.'
              : 'Seule une affectation en attente de décision peut être annulée.'
        }
      >
        <form className="stack" onSubmit={submitDecision}>
          {decision && (
            <p className="modal-context">
              {decision.kind === 'accepter' ? <Check size={16} /> : <X size={16} />}
              <span>
                <strong>{decision.affectation.needTitle}</strong> ·{' '}
                {decision.affectation.quantityProposed} unité(s) proposée(s)
              </span>
            </p>
          )}
          {decision?.kind === 'accepter' && (
            <Field label={`Quantité acceptée (maximum ${decision.affectation.quantityProposed})`}>
              <input
                className="input"
                type="number"
                min={1}
                max={decision.affectation.quantityProposed}
                required
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </Field>
          )}
          <Field
            label={
              decision?.kind === 'accepter' ? 'Commentaire (facultatif)' : 'Motif (facultatif)'
            }
          >
            <textarea
              className="input"
              rows={2}
              maxLength={400}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <div className="modal-foot">
            <Button type="button" variant="ghost" onClick={() => setDecision(null)}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Enregistrement…' : 'Confirmer'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={logistics !== null}
        onOpenChange={(next) => !next && setLogistics(null)}
        title={logistics?.kind === 'collecter' ? 'Enregistrer la collecte' : 'Enregistrer la distribution'}
        description={
          logistics?.kind === 'collecter'
            ? 'Coordination numérique : indiquez le lieu et un commentaire éventuel.'
            : 'La structure destinataire confirmera ensuite la réception de son affectation.'
        }
      >
        <form className="stack" onSubmit={submitLogistics}>
          {logistics && (
            <p className="modal-context">
              <Truck size={16} />
              <span>
                <strong>{logistics.affectation.needTitle}</strong> ·{' '}
                {logistics.affectation.quantityAccepted ?? logistics.affectation.quantityProposed} unité(s) acceptée(s)
                · {logistics.affectation.needOwnerName}
              </span>
            </p>
          )}
          <Field
            label={logistics?.kind === 'collecter' ? 'Lieu de collecte' : 'Lieu de distribution (facultatif)'}
          >
            <input
              className="input"
              required={logistics?.kind === 'collecter'}
              maxLength={120}
              value={location}
              placeholder="Ville, dépôt, école…"
              onChange={(event) => setLocation(event.target.value)}
            />
          </Field>
          <Field label="Commentaire (facultatif)">
            <textarea
              className="input"
              rows={2}
              maxLength={400}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <div className="modal-foot">
            <Button type="button" variant="ghost" onClick={() => setLogistics(null)}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Enregistrement…' : 'Confirmer'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={reception !== null}
        onOpenChange={(next) => !next && setReception(null)}
        title="Confirmer la réception"
        description="Vous attestez la quantité réellement reçue pour cette affectation. Cette confirmation est unique et horodatée côté serveur."
      >
        <form className="stack" onSubmit={submitReception}>
          {reception && (
            <p className="modal-context">
              <PackageCheck size={16} />
              <span>
                <strong>{reception.needTitle}</strong> ·{' '}
                {reception.quantityAccepted ?? reception.quantityProposed} unité(s) acceptée(s)
              </span>
            </p>
          )}
          <Field
            label={`Quantité reçue (entre 0 et ${reception?.quantityAccepted ?? reception?.quantityProposed ?? 0})`}
          >
            <input
              className="input"
              type="number"
              min={0}
              max={reception?.quantityAccepted ?? reception?.quantityProposed ?? 0}
              required
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </Field>
          <Field label="Commentaire (obligatoire si la réception est partielle)">
            <textarea
              className="input"
              rows={2}
              maxLength={400}
              value={note}
              placeholder="État du matériel, écart constaté…"
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <div className="modal-foot">
            <Button type="button" variant="ghost" onClick={() => setReception(null)}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Enregistrement…' : 'Confirmer la réception'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  )
}

export { needRemaining, Undo2 }
