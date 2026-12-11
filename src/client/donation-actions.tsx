import { useState } from 'react'
import { Check, MapPin, PackageCheck, Truck } from 'lucide-react'
import type { ActionName, Donation } from '../shared/types'
import type { User } from '../shared/types'
import { api, errorMessage, isAdmin } from './api'
import { Button, Field, Modal } from './ui'
import type { Notify } from './shell'

type Step = {
  key: ActionName
  label: string
  title: string
  description: string
  icon: typeof Check
}

const STEPS: Record<ActionName, Omit<Step, 'key' | 'label'>> = {
  accepter: {
    title: 'Accepter ce don',
    description: 'Le don sera réservé à cette demande et le restant à couvrir sera recalculé.',
    icon: Check,
  },
  collecter: {
    title: 'Organiser la collecte',
    description: 'Indiquez où le matériel est regroupé ou enlevé.',
    icon: MapPin,
  },
  distribuer: {
    title: 'Enregistrer la distribution',
    description: 'Le matériel est remis à la structure bénéficiaire ; elle devra confirmer la réception.',
    icon: Truck,
  },
  recevoir: {
    title: 'Confirmer la réception',
    description: 'Vous attestez avoir reçu le matériel. Cette étape clôture la traçabilité du don.',
    icon: PackageCheck,
  },
}

export function donationSteps(donation: Donation, user: User): Step[] {
  const admin = isAdmin(user)
  const steps: Step[] = []
  if (
    donation.status === 'propose' &&
    donation.needId !== null &&
    (admin || donation.needOwnerId === user.id)
  )
    steps.push({ key: 'accepter', label: 'Accepter', ...STEPS.accepter })
  if (donation.status === 'accepte' && (admin || donation.donorId === user.id))
    steps.push({ key: 'collecter', label: 'Collecte', ...STEPS.collecter })
  if (donation.status === 'en_collecte' && (admin || donation.donorId === user.id))
    steps.push({ key: 'distribuer', label: 'Distribution', ...STEPS.distribuer })
  if (
    donation.status === 'distribue' &&
    donation.receivedAt === null &&
    (admin || donation.needOwnerId === user.id)
  )
    steps.push({ key: 'recevoir', label: 'Réception', ...STEPS.recevoir })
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
  const [active, setActive] = useState<ActionName | null>(null)
  const [location, setLocation] = useState(user.city)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  if (steps.length === 0) return null
  const step = active ? STEPS[active] : null
  const Icon = step?.icon

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!active) return
    setBusy(true)
    try {
      await api(`/api/donations/${donation.id}/action`, 'POST', {
        action: active,
        location,
        note,
      })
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
            variant={entry.key === 'recevoir' ? 'primary' : 'ghost'}
            onClick={() => setActive(entry.key)}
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
              <strong>{donation.item}</strong> · {donation.quantity} unité(s)
              {donation.needTitle ? ` · ${donation.needTitle}` : ''}
            </span>
          </p>
          <Field label={active === 'recevoir' ? 'Lieu de réception' : 'Lieu de l’opération'}>
            <input
              className="input"
              value={location}
              maxLength={120}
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
              placeholder="Transport, état du matériel, contact sur place…"
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <div className="modal-foot">
            <Button type="button" variant="ghost" onClick={() => setActive(null)}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Enregistrement…' : 'Confirmer'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  )
}
