import { useState } from 'react'
import {
  ACCOUNT_STATUS_LABELS,
  REGIONS,
  ROLE_LABELS,
  type User,
} from '../shared/types'
import { api, chipClass, errorMessage } from './api'
import { Button, Card, CardHead, Field } from './ui'
import type { ViewProps } from './shell'

export function ProfileView({
  user,
  notify,
  onUser,
}: ViewProps & { onUser: (user: User) => void }) {
  const [form, setForm] = useState({
    displayName: user.displayName,
    organisation: user.organisation,
    phone: user.phone,
    region: user.region || REGIONS[0],
    city: user.city,
  })
  const [busy, setBusy] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      const data = await api<{ user: User }>('/api/me', 'POST', form)
      onUser(data.user)
      notify('Profil mis à jour.')
    } catch (cause) {
      notify(errorMessage(cause), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid-2">
      <Card>
        <CardHead title="Informations du compte" subtitle="Identité et statut de validation" />
        <dl className="facts">
          <div>
            <dt>Rôle</dt>
            <dd>{ROLE_LABELS[user.role]}</dd>
          </div>
          <div>
            <dt>Adresse e-mail</dt>
            <dd>{user.email}</dd>
          </div>
          <div>
            <dt>Statut</dt>
            <dd>
              <span className={chipClass(user.status)}>
                {ACCOUNT_STATUS_LABELS[user.status]}
              </span>
            </dd>
          </div>
          {user.role === 'logistique' && (
            <div>
              <dt>Périmètre logistique</dt>
              <dd>
                {user.perimetre === 'national'
                  ? 'National (toutes les régions)'
                  : user.perimetre || 'Aucun périmètre attribué'}
              </dd>
            </div>
          )}
        </dl>
      </Card>

      <Card>
        <CardHead
          title="Modifier mes coordonnées"
          subtitle="Ces informations apparaissent sur vos demandes et vos dons."
        />
        <form className="stack" onSubmit={submit}>
          <Field label="Nom affiché">
            <input
              className="input"
              required
              minLength={2}
              value={form.displayName}
              onChange={(event) => setForm({ ...form, displayName: event.target.value })}
            />
          </Field>
          <Field
            label={user.role === 'structure' ? 'Nom de la structure' : 'Organisation (facultatif)'}
          >
            <input
              className="input"
              required={user.role === 'structure'}
              value={form.organisation}
              onChange={(event) => setForm({ ...form, organisation: event.target.value })}
            />
          </Field>
          <Field label="Téléphone">
            <input
              className="input"
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
          </Field>
          <div className="field-row">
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
            <Field label="Ville">
              <input
                className="input"
                required
                value={form.city}
                onChange={(event) => setForm({ ...form, city: event.target.value })}
              />
            </Field>
          </div>
          <div className="modal-foot">
            <Button type="submit" disabled={busy}>
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
