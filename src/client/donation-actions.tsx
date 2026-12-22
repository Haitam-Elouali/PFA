import { useEffect, useState } from 'react'
import { Check, MapPin, PackageCheck, Route, Truck, Undo2, X } from 'lucide-react'
import {
  CATEGORY_LABELS,
  donationRemaining,
  formatDate,
  needRemaining,
  type ActionName,
  type Affectation,
  type Donation,
  type Need,
} from '../shared/types'
import type { User } from '../shared/types'
import { api, errorMessage, isAdmin, isLogistics } from './api'
import { Button, Field, Modal } from './ui'
import type { Notify } from './shell'

type ActionKey = ActionName | 'affecter'

type Step = {
  key: ActionKey
  label: string
  title: string
  description: string
  icon: typeof Check
}

const STEPS: Record<ActionKey, Omit<Step, 'key' | 'label'>> = {
  accepter: {
    title: 'Accepter cette proposition',
    description:
      'La structure propriétaire du besoin accepte tout ou partie de la quantité proposée.',
    icon: Check,
  },
  refuser: {
    title: 'Refuser cette proposition',
    description:
      'La proposition est refusée avant acceptation. Le motif est facultatif.',
    icon: X,
  },
  retirer: {
    title: 'Retirer cette proposition',
    description:
      'Vous retirez votre proposition avant acceptation. Le motif est facultatif.',
    icon: Undo2,
  },
  affecter: {
    title: 'Affecter à une demande',
    description:
      'L’administrateur affecte une quantité acceptée à une demande, dans la limite des plafonds.',
    icon: Route,
  },
  collecter: {
    title: 'Enregistrer la collecte',
    description:
      'Le responsable logistique coordonne et enregistre la collecte dans la plateforme : lieu et commentaire.',
    icon: MapPin,
  },
  distribuer: {
    title: 'Enregistrer la distribution',
    description:
      'Le responsable logistique enregistre la distribution ; chaque structure destinataire confirmera la réception de son affectation.',
    icon: Truck,
  },
}

export function donationSteps(donation: Donation, user: User): Step[] {
  const admin = isAdmin(user)
  const logistics = isLogistics(user)
  const steps: Step[] = []
  if (donation.status === 'propose') {
    if (donation.needId !== null && donation.needOwnerId === user.id)
      steps.push(
        { key: 'accepter', label: 'Accepter', ...STEPS.accepter },
        { key: 'refuser', label: 'Refuser', ...STEPS.refuser },
      )
    if (donation.donorId === user.id)
      steps.push({ key: 'retirer', label: 'Retirer', ...STEPS.retirer })
  }
  if (donation.status === 'accepte' && admin && donationRemaining(donation) > 0)
    steps.push({ key: 'affecter', label: 'Affecter', ...STEPS.affecter })
  if (donation.status === 'accepte' && logistics && donation.affectedQuantity > 0)
    steps.push({ key: 'collecter', label: 'Collecte', ...STEPS.collecter })
  if (donation.status === 'en_collecte' && logistics)
    steps.push({ key: 'distribuer', label: 'Distribution', ...STEPS.distribuer })
  return steps
}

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
  const steps = donationSteps(donation, user)
  const [active, setActive] = useState<ActionKey | null>(null)
  const [location, setLocation] = useState(user.city)
  const [note, setNote] = useState('')
  const [acceptedQuantity, setAcceptedQuantity] = useState('')
  const [openNeeds, setOpenNeeds] = useState<Need[]>([])
  const [needId, setNeedId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [busy, setBusy] = useState(false)

  const remainingAccepted = donationRemaining(donation)
  const maxAccepted = Math.min(donation.quantity, donation.needRemaining ?? donation.quantity)

  useEffect(() => {
    if (active !== 'affecter') return
    let live = true
    void (async () => {
      try {
        const data = await api<{ needs: Need[] }>(
          `/api/needs?category=${encodeURIComponent(donation.categoryId)}`,
        )
        if (!live) return
        const compatible = data.needs.filter(
          (need) =>
            need.id === donation.needId ||
            (need.status === 'ouverte' && needRemaining(need) > 0),
        )
        setOpenNeeds(compatible)
        const preferred =
          compatible.find((need) => need.id === donation.needId) ?? compatible[0]
        setNeedId(preferred ? String(preferred.id) : '')
        setQuantity(String(remainingAccepted))
      } catch (cause) {
        if (live) notify(errorMessage(cause), 'error')
      }
    })()
    return () => {
      live = false
    }
  }, [active, donation.categoryId, donation.needId, notify, remainingAccepted])

  if (steps.length === 0) return null
  const step = active ? STEPS[active] : null
  const Icon = step?.icon

  function open(key: ActionKey) {
    setActive(key)
    setNote('')
    setLocation(user.city)
    setAcceptedQuantity(String(maxAccepted))
    setQuantity(String(remainingAccepted))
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
      } else {
        const payload: Record<string, unknown> = {
          action: active,
          location,
          note,
        }
        if (active === 'accepter') payload.acceptedQuantity = Number(acceptedQuantity)
        await api(`/api/donations/${donation.id}/action`, 'POST', payload)
      }
      notify('Opération enregistrée dans l’historique.')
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
        {steps.map((entry) => (
          <Button
            key={entry.key}
            size="sm"
            variant={entry.key === 'accepter' || entry.key === 'affecter' ? 'primary' : 'ghost'}
            onClick={() => open(entry.key)}
          >
            {entry.label}
          </Button>
        ))}
      </div>
      <Modal
        open={active !== null}
        onOpenChange={(open) => !open && setActive(null)}
        title={step?.title ?? ''}
        description={step?.description}
      >
        <form className="stack" onSubmit={submit}>
          <p className="modal-context">
            {Icon && <Icon size={16} />}
            <span>
              <strong>{donation.item}</strong> · {donation.quantity} unité(s) proposée(s)
              {donation.acceptedQuantity > 0 ? ` · ${donation.acceptedQuantity} acceptée(s)` : ''}
              {donation.needTitle ? ` · ${donation.needTitle}` : ''}
            </span>
          </p>
          {active === 'accepter' && (
            <Field label={`Quantité acceptée (maximum ${maxAccepted})`}>
              <input
                className="input"
                type="number"
                min={1}
                max={maxAccepted}
                required
                value={acceptedQuantity}
                onChange={(event) => setAcceptedQuantity(event.target.value)}
              />
            </Field>
          )}
          {active === 'affecter' && (
            <>
              <Field label="Demande cible">
                <select
                  className="input"
                  required
                  value={needId}
                  onChange={(event) => setNeedId(event.target.value)}
                >
                  {openNeeds.length === 0 && <option value="">Aucune demande compatible</option>}
                  {openNeeds.map((need) => (
                    <option key={need.id} value={need.id}>
                      {need.title} · {need.ownerOrg || need.ownerName} ·{' '}
                      {needRemaining(need)} restante(s)
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={`Quantité affectée (maximum ${remainingAccepted})`}>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={remainingAccepted}
                  required
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                />
              </Field>
            </>
          )}
          {(active === 'collecter' || active === 'distribuer') && (
            <Field label={active === 'collecter' ? 'Lieu de collecte' : 'Lieu de distribution'}>
              <input
                className="input"
                value={location}
                maxLength={120}
                placeholder="Ville, dépôt, école…"
                onChange={(event) => setLocation(event.target.value)}
              />
            </Field>
          )}
          <Field
            label={
              active === 'refuser' || active === 'retirer'
                ? 'Motif (facultatif)'
                : 'Commentaire (facultatif)'
            }
          >
            <textarea
              className="input"
              rows={2}
              maxLength={400}
              value={note}
              placeholder={
                active === 'refuser' || active === 'retirer'
                  ? 'Expliquez la décision si vous le souhaitez…'
                  : 'Transport, état du matériel, contact sur place…'
              }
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

/** Lists the affectations of a donation and lets the owning structure confirm reception. */
export function AffectationList({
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
  const [active, setActive] = useState<Affectation | null>(null)
  const [quantityReceived, setQuantityReceived] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  if (donation.affectations.length === 0) return null

  function openReception(affectation: Affectation) {
    setActive(affectation)
    setQuantityReceived(String(affectation.quantity))
    setNote('')
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!active) return
    setBusy(true)
    try {
      await api(`/api/affectations/${active.id}/receive`, 'POST', {
        quantityReceived: Number(quantityReceived),
        note,
      })
      notify('Réception confirmée et journalisée.')
      setActive(null)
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
        {donation.affectations.map((affectation) => {
          const canReceive =
            donation.status === 'distribue' &&
            affectation.receptionConfirmedAt === null &&
            user.role === 'structure' &&
            affectation.needOwnerId === user.id
          return (
            <div className="affectation-row" key={affectation.id}>
              <div>
                <strong>{affectation.needTitle}</strong>
                <span className="muted small block">
                  {affectation.needOwnerName} ·{' '}
                  {CATEGORY_LABELS[donation.categoryId] ?? donation.categoryId} ·{' '}
                  {affectation.quantity} unité(s) affectée(s)
                </span>
                {affectation.receptionConfirmedAt !== null ? (
                  <span className="muted small block">
                    <PackageCheck size={12} /> Reçu : {affectation.receivedQuantity ?? 0} unité(s) le{' '}
                    {formatDate(affectation.receptionConfirmedAt)}
                    {affectation.receptionNote ? ` — ${affectation.receptionNote}` : ''}
                  </span>
                ) : (
                  <span className="muted small block">Réception en attente</span>
                )}
              </div>
              {canReceive && (
                <Button size="sm" variant="primary" onClick={() => openReception(affectation)}>
                  Confirmer la réception
                </Button>
              )}
            </div>
          )
        })}
      </div>
      <Modal
        open={active !== null}
        onOpenChange={(open) => !open && setActive(null)}
        title="Confirmer la réception"
        description="Vous attestez avoir reçu le matériel de cette affectation. Cette étape est unique et horodatée côté serveur."
      >
        <form className="stack" onSubmit={submit}>
          {active && (
            <p className="modal-context">
              <PackageCheck size={16} />
              <span>
                <strong>{active.needTitle}</strong> · {active.quantity} unité(s) affectée(s)
              </span>
            </p>
          )}
          <Field
            label={`Quantité reçue (maximum ${active?.quantity ?? 0})`}
          >
            <input
              className="input"
              type="number"
              min={1}
              max={active?.quantity ?? 1}
              required
              value={quantityReceived}
              onChange={(event) => setQuantityReceived(event.target.value)}
            />
          </Field>
          <Field label="Note de réception (facultatif)">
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
            <Button type="button" variant="ghost" onClick={() => setActive(null)}>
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
