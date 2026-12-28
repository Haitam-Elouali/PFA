import { useEffect, useState } from 'react'
import { MapPin, Plus, Search, Sprout } from 'lucide-react'
import {
  CATEGORIES,
  CATEGORY_LABELS,
  NEED_STATUS_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  REGIONS,
  needAvailable,
  needProgress,
  needRemaining,
  type Need,
} from '../shared/types'
import { api, canDonate, canPublishNeed, chipClass, errorMessage } from './api'
import { Button, Empty, Field, Modal, ProgressRing } from './ui'
import type { ViewProps } from './shell'

type NeedDraft = {
  id: number | null
  title: string
  description: string
  categoryId: string
  quantity: string
  region: string
  city: string
  priority: string
}

export function NeedsView({ user, tick, refresh, notify }: ViewProps) {
  const [needs, setNeeds] = useState<Need[]>([])
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState({
    q: '',
    region: '',
    category: '',
    priority: '',
    status: '',
  })
  const [draft, setDraft] = useState<NeedDraft | null>(null)
  const [donating, setDonating] = useState<Need | null>(null)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const params = new URLSearchParams()
        if (filters.q) params.set('q', filters.q)
        if (filters.region) params.set('region', filters.region)
        if (filters.category) params.set('category', filters.category)
        if (filters.priority) params.set('priority', filters.priority)
        if (filters.status) params.set('status', filters.status)
        const data = await api<{ needs: Need[] }>(`/api/needs?${params.toString()}`)
        if (live) setNeeds(data.needs)
      } catch (cause) {
        if (live) notify(errorMessage(cause), 'error')
      } finally {
        if (live) setLoading(false)
      }
    })()
    return () => {
      live = false
    }
  }, [tick, filters, notify])

  function startCreate() {
    setDraft({
      id: null,
      title: '',
      description: '',
      categoryId: CATEGORIES[0].id,
      quantity: '10',
      region: user.region || REGIONS[0],
      city: user.city,
      priority: 'normale',
    })
  }

  function startEdit(need: Need) {
    setDraft({
      id: need.id,
      title: need.title,
      description: need.description,
      categoryId: need.categoryId,
      quantity: String(need.quantity),
      region: need.region,
      city: need.city,
      priority: need.priority,
    })
  }

  async function changeStatus(need: Need, status: 'ouverte' | 'cloturee') {
    try {
      await api(`/api/needs/${need.id}/status`, 'PATCH', { status })
      notify(
        status === 'cloturee'
          ? 'Demande clôturée : elle ne reçoit plus de nouvelles affectations.'
          : 'Demande réouverte.',
      )
      refresh()
    } catch (cause) {
      notify(errorMessage(cause), 'error')
    }
  }

  return (
    <div className="stack-lg">
      <div className="filterbar">
        <div className="search">
          <Search size={16} />
          <input
            className="input"
            placeholder="Rechercher un besoin, une ville…"
            value={filters.q}
            onChange={(event) => setFilters({ ...filters, q: event.target.value })}
          />
        </div>
        <select
          className="input input--compact"
          value={filters.region}
          onChange={(event) => setFilters({ ...filters, region: event.target.value })}
        >
          <option value="">Toutes les régions</option>
          {REGIONS.map((region) => (
            <option key={region} value={region}>
              {region}
            </option>
          ))}
        </select>
        <select
          className="input input--compact"
          value={filters.category}
          onChange={(event) => setFilters({ ...filters, category: event.target.value })}
        >
          <option value="">Toutes les catégories</option>
          {CATEGORIES.map((category) => (
            <option key={category.id} value={category.id}>
              {category.label}
            </option>
          ))}
        </select>
        <select
          className="input input--compact"
          aria-label="Filtrer par priorité"
          value={filters.priority}
          onChange={(event) => setFilters({ ...filters, priority: event.target.value })}
        >
          <option value="">Toutes les priorités</option>
          {PRIORITIES.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label}
            </option>
          ))}
        </select>
        <select
          className="input input--compact"
          value={filters.status}
          onChange={(event) => setFilters({ ...filters, status: event.target.value })}
        >
          <option value="">Tous les statuts</option>
          <option value="ouverte">Ouverte</option>
          <option value="satisfaite">Satisfaite</option>
          <option value="cloturee">Clôturée</option>
        </select>
        {canPublishNeed(user) && (
          <Button onClick={startCreate}>
            <Plus size={16} /> Nouvelle demande
          </Button>
        )}
      </div>

      {loading && needs.length === 0 ? (
        <p className="muted">Chargement des demandes…</p>
      ) : needs.length === 0 ? (
        <Empty
          icon={<Sprout size={22} />}
          title="Aucune demande ne correspond"
          description="Ajustez les filtres ou publiez une nouvelle demande de matériel."
        />
      ) : (
        <div className="need-grid">
          {needs.map((need) => {
            const remaining = needRemaining(need)
            const available = needAvailable(need)
            const progress = needProgress(need)
            const owner = user.role === 'structure' && need.ownerId === user.id
            return (
              <article className="need-card" key={need.id}>
                <header className="need-top">
                  <span className="tag">{CATEGORY_LABELS[need.categoryId] ?? need.categoryId}</span>
                  <span className="need-badges">
                    <span className={chipClass(need.priority)}>{PRIORITY_LABELS[need.priority]}</span>
                    <span className={chipClass(need.status)}>{NEED_STATUS_LABELS[need.status]}</span>
                  </span>
                </header>
                <h3 className="need-title">{need.title}</h3>
                <p className="muted small need-desc">
                  {need.description || 'Aucune description fournie.'}
                </p>
                <div className="need-meta">
                  <span>{need.ownerName}</span>
                  <span className="need-place">
                    <MapPin size={12} /> {need.city}
                  </span>
                </div>
                <div className="need-progress">
                  <ProgressRing value={progress} label={`${progress}%`} />
                  <div className="need-amount">
                    <strong>
                      {need.received} reçus sur {need.quantity}
                    </strong>
                    <span className="muted small">
                      {remaining > 0
                        ? `${remaining} unité(s) à couvrir · ${need.reserved} réservée(s) · ${available} disponible(s)`
                        : 'Besoin entièrement couvert par les engagements'}
                    </span>
                  </div>
                </div>
                <footer className="need-foot">
                  {canDonate(user) && need.status === 'ouverte' && remaining > 0 && (
                    <Button size="sm" onClick={() => setDonating(need)}>
                      Proposer un don
                    </Button>
                  )}
                  {owner && (
                    <div className="need-owner-actions">
                      <Button size="sm" variant="ghost" onClick={() => startEdit(need)}>
                        Modifier
                      </Button>
                      {need.status === 'cloturee' ? (
                        <Button size="sm" variant="ghost" onClick={() => void changeStatus(need, 'ouverte')}>
                          Réouvrir
                        </Button>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => void changeStatus(need, 'cloturee')}>
                          Clôturer
                        </Button>
                      )}
                    </div>
                  )}
                </footer>
              </article>
            )
          })}
        </div>
      )}

      <NeedDialog
        draft={draft}
        onClose={() => setDraft(null)}
        onSaved={() => {
          setDraft(null)
          refresh()
        }}
        notify={notify}
      />

      <DonationDialog
        open={donating !== null}
        user={user}
        need={donating}
        onClose={() => setDonating(null)}
        onSaved={() => {
          setDonating(null)
          refresh()
        }}
        notify={notify}
      />
    </div>
  )
}

function NeedDialog({
  draft,
  onClose,
  onSaved,
  notify,
}: {
  draft: NeedDraft | null
  onClose: () => void
  onSaved: () => void
  notify: ViewProps['notify']
}) {
  const [form, setForm] = useState<NeedDraft | null>(draft)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setForm(draft)
  }, [draft])

  if (!form) return null

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!form) return
    setBusy(true)
    try {
      const payload = {
        title: form.title,
        description: form.description,
        categoryId: form.categoryId,
        quantity: Number(form.quantity),
        region: form.region,
        city: form.city,
        priority: form.priority,
      }
      if (form.id === null) {
        await api('/api/needs', 'POST', payload)
        notify('Demande publiée.')
      } else {
        await api(`/api/needs/${form.id}`, 'PATCH', payload)
        notify('Demande mise à jour.')
      }
      onSaved()
    } catch (cause) {
      notify(errorMessage(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={form.id === null ? 'Nouvelle demande de matériel' : 'Modifier la demande'}
      description="Précisez le matériel, la quantité, la priorité et la localisation pour permettre aux donateurs de cibler leur contribution."
      wide
    >
      <form className="stack" onSubmit={submit}>
        <Field label="Intitulé de la demande">
          <input
            className="input"
            required
            minLength={3}
            maxLength={160}
            placeholder="Cahiers et stylos pour 60 élèves"
            value={form.title}
            onChange={(event) => setForm({ ...form, title: event.target.value })}
          />
        </Field>
        <Field label="Description">
          <textarea
            className="input"
            rows={3}
            maxLength={600}
            placeholder="Niveaux concernés, contexte, état attendu du matériel…"
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
          />
        </Field>
        <div className="field-row">
          <Field label="Catégorie">
            <select
              className="input"
              value={form.categoryId}
              onChange={(event) => setForm({ ...form, categoryId: event.target.value })}
            >
              {CATEGORIES.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Quantité nécessaire">
            <input
              className="input"
              type="number"
              min={1}
              max={100000}
              required
              value={form.quantity}
              onChange={(event) => setForm({ ...form, quantity: event.target.value })}
            />
          </Field>
        </div>
        <div className="field-row">
          <Field label="Priorité">
            <select
              className="input"
              value={form.priority}
              onChange={(event) => setForm({ ...form, priority: event.target.value })}
            >
              {PRIORITIES.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ville">
            <input
              className="input"
              required
              value={form.city}
              onChange={(event) => setForm({ ...form, city: event.target.value })}
            />
          </Field>
        </div>
        <Field label="Région">
          <select
            className="input"
            value={form.region}
            onChange={(event) => setForm({ ...form, region: event.target.value })}
          >
            {REGIONS.map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </select>
        </Field>
        <div className="modal-foot">
          <Button type="button" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Enregistrement…' : form.id === null ? 'Publier la demande' : 'Enregistrer'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function DonationDialog({
  open,
  user,
  need,
  onClose,
  onSaved,
  notify,
}: {
  open: boolean
  user: ViewProps['user']
  need: Need | null
  onClose: () => void
  onSaved: () => void
  notify: ViewProps['notify']
}) {
  const [openNeeds, setOpenNeeds] = useState<Need[]>([])
  const [form, setForm] = useState<{
    item: string
    quantity: string
    categoryId: string
    needId: string
    note: string
  }>({
    item: '',
    quantity: '10',
    categoryId: CATEGORIES[0].id,
    needId: '',
    note: '',
  })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!need) return
    setForm({
      item: CATEGORY_LABELS[need.categoryId] ?? '',
      quantity: String(Math.max(1, needRemaining(need))),
      categoryId: need.categoryId,
      needId: String(need.id),
      note: '',
    })
  }, [need])

  useEffect(() => {
    if (need || !open) return
    setForm({
      item: '',
      quantity: '10',
      categoryId: CATEGORIES[0].id,
      needId: '',
      note: '',
    })
    void (async () => {
      try {
        const data = await api<{ needs: Need[] }>('/api/needs?status=ouverte')
        setOpenNeeds(data.needs.filter((entry) => needRemaining(entry) > 0))
      } catch {
        /* a donation can still be recorded without a demand */
      }
    })()
  }, [need, open])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await api('/api/donations', 'POST', {
        item: form.item,
        quantity: Number(form.quantity),
        categoryId: form.categoryId,
        needId: form.needId ? Number(form.needId) : null,
        note: form.note,
      })
      notify('Proposition de don enregistrée. L’administration pourra l’affecter à une demande.')
      onSaved()
    } catch (cause) {
      notify(errorMessage(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  const selected = need ?? openNeeds.find((entry) => String(entry.id) === form.needId) ?? null

  return (
    <Modal
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title="Proposer un don"
      description={
        need
          ? `Demande souhaitée : ${need.title} — ${need.ownerName}, ${need.city}.`
          : 'Votre proposition pourra indiquer une demande souhaitée. L’affectation reste décidée par l’administration.'
      }
    >
      <form className="stack" onSubmit={submit}>
        <Field label="Matériel proposé">
          <input
            className="input"
            required
            minLength={3}
            maxLength={160}
            placeholder="Cahiers 200 pages, ordinateurs portables…"
            value={form.item}
            onChange={(event) => setForm({ ...form, item: event.target.value })}
          />
        </Field>
        <div className="field-row">
          <Field label="Quantité proposée">
            <input
              className="input"
              type="number"
              min={1}
              max={100000}
              required
              value={form.quantity}
              onChange={(event) => setForm({ ...form, quantity: event.target.value })}
            />
          </Field>
          <Field label="Catégorie">
            <select
              className="input"
              value={form.categoryId}
              onChange={(event) => setForm({ ...form, categoryId: event.target.value })}
            >
              {CATEGORIES.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {!need && (
          <Field label="Demande souhaitée (facultatif)">
            <select
              className="input"
              value={form.needId}
              onChange={(event) => {
                const found = openNeeds.find((entry) => String(entry.id) === event.target.value)
                setForm({
                  ...form,
                  needId: event.target.value,
                  categoryId: found ? found.categoryId : form.categoryId,
                })
              }}
            >
              <option value="">Aucune demande souhaitée</option>
              {openNeeds.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.title} — {entry.city} ({needRemaining(entry)} restants)
                </option>
              ))}
            </select>
          </Field>
        )}
        {selected && (
          <p className="note">
            Reste à couvrir sur cette demande : <strong>{needRemaining(selected)}</strong> unité(s)
            sur {selected.quantity}. Cette indication reste une préférence.
          </p>
        )}
        <Field label="Précisions (facultatif)">
          <textarea
            className="input"
            rows={2}
            maxLength={400}
            placeholder="État du matériel, disponibilité, remarques…"
            value={form.note}
            onChange={(event) => setForm({ ...form, note: event.target.value })}
          />
        </Field>
        <div className="modal-foot">
          <Button type="button" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Envoi…' : 'Enregistrer la proposition'}
          </Button>
        </div>
        <span className="muted small">Proposé par {user.displayName}</span>
      </form>
    </Modal>
  )
}
