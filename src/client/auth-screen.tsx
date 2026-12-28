import { useState } from 'react'
import { ArrowRight, Building2, Sparkles } from 'lucide-react'
import { REGIONS, type User } from '../shared/types'
import { api, errorMessage } from './api'
import { Button, Field } from './ui'

type AuthMode = 'login' | 'register'
type AccountType = 'etablissement' | 'association' | 'donateur'

const DEMOS: { email: string; password: string; role: string }[] = [
  { email: 'admin@madrassa.ma', password: 'Admin1234', role: 'Administrateur' },
  { email: 'logistique@madrassa.ma', password: 'Logistique1234', role: 'Responsable logistique' },
  { email: 'ecole@madrassa.ma', password: 'Structure1234', role: 'École Al Amal' },
  { email: 'donateur@madrassa.ma', password: 'Donateur1234', role: 'Donateur' },
]

export function AuthScreen({
  onSignedIn,
  onPublic,
}: {
  onSignedIn: (user: User) => void
  onPublic: () => void
}) {
  const [mode, setMode] = useState<AuthMode>('login')
  const [login, setLogin] = useState({ email: '', password: '' })
  const [register, setRegister] = useState({
    accountType: 'etablissement' as AccountType,
    displayName: '',
    organisation: '',
    email: '',
    phone: '',
    region: REGIONS[0] as string,
    city: '',
    password: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submitLogin(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api<{ user: User }>('/api/auth/login', 'POST', login)
      onSignedIn(data.user)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  async function submitRegister(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api<{ user: User; notice: string }>(
        '/api/auth/register',
        'POST',
        register,
      )
      onSignedIn(data.user)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <section className="auth-stage">
        <div className="auth-brand">
          <span className="monogram">م</span>
          <div>
            <strong>MadrassaSolidarité</strong>
            <span>Plateforme de dons de matériel scolaire</span>
          </div>
        </div>
        <div className="auth-copy">
          <span className="kicker">
            <Sparkles size={14} /> Solidarité organisée
          </span>
          <h1>
            Les besoins d’un côté,
            <br />
            <em>les dons de l’autre.</em>
          </h1>
          <p>
            Une seule plateforme pour publier les demandes des écoles et associations,
            rapprocher les donateurs et suivre chaque cartable jusqu’à sa réception.
          </p>
        </div>
        <span className="auth-pattern" aria-hidden="true" />
      </section>

      <section className="auth-panel">
        <button type="button" className="btn btn--ghost btn--sm" onClick={onPublic}>
          ← Consulter les besoins publics
        </button>
        <div className="auth-tabs" role="tablist" aria-label="Accès au compte">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'is-active' : ''}
            onClick={() => {
              setMode('login')
              setError('')
            }}
          >
            Connexion
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={mode === 'register' ? 'is-active' : ''}
            onClick={() => {
              setMode('register')
              setError('')
            }}
          >
            Créer un compte
          </button>
        </div>

        {error && (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        )}

        {mode === 'login' ? (
          <form className="stack" onSubmit={submitLogin}>
            <Field label="Adresse e-mail">
              <input
                className="input"
                type="email"
                required
                autoComplete="email"
                placeholder="vous@structure.ma"
                value={login.email}
                onChange={(event) => setLogin({ ...login, email: event.target.value })}
              />
            </Field>
            <Field label="Mot de passe">
              <input
                className="input"
                type="password"
                required
                autoComplete="current-password"
                value={login.password}
                onChange={(event) => setLogin({ ...login, password: event.target.value })}
              />
            </Field>
            <Button type="submit" disabled={busy} className="btn--block">
              {busy ? 'Connexion…' : 'Se connecter'}
              <ArrowRight size={16} />
            </Button>
          </form>
        ) : (
          <form className="stack" onSubmit={submitRegister}>
            <Field label="Type de compte">
              <select
                className="input"
                value={register.accountType}
                onChange={(event) =>
                  setRegister({ ...register, accountType: event.target.value as AccountType })
                }
              >
                <option value="etablissement">Établissement scolaire</option>
                <option value="association">Association</option>
                <option value="donateur">Donateur</option>
              </select>
            </Field>
            <Field
              label={
                register.accountType === 'donateur'
                  ? 'Nom complet'
                  : 'Nom du responsable de la structure'
              }
            >
              <input
                className="input"
                required
                value={register.displayName}
                onChange={(event) =>
                  setRegister({ ...register, displayName: event.target.value })
                }
              />
            </Field>
            <Field
              label={
                register.accountType === 'donateur'
                  ? 'Entreprise ou organisation (facultatif)'
                  : 'Nom de l’établissement ou de l’association'
              }
            >
              <input
                className="input"
                required={register.accountType !== 'donateur'}
                value={register.organisation}
                onChange={(event) =>
                  setRegister({ ...register, organisation: event.target.value })
                }
              />
            </Field>
            <div className="field-row">
              <Field label="Adresse e-mail">
                <input
                  className="input"
                  type="email"
                  required
                  value={register.email}
                  onChange={(event) => setRegister({ ...register, email: event.target.value })}
                />
              </Field>
              <Field label="Téléphone">
                <input
                  className="input"
                  value={register.phone}
                  onChange={(event) => setRegister({ ...register, phone: event.target.value })}
                />
              </Field>
            </div>
            <div className="field-row">
              <Field label="Région">
                <select
                  className="input"
                  value={register.region}
                  onChange={(event) => setRegister({ ...register, region: event.target.value })}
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
                  value={register.city}
                  onChange={(event) => setRegister({ ...register, city: event.target.value })}
                />
              </Field>
            </div>
            <Field label="Mot de passe" hint="8 caractères minimum.">
              <input
                className="input"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={register.password}
                onChange={(event) => setRegister({ ...register, password: event.target.value })}
              />
            </Field>
            {register.accountType !== 'donateur' && (
              <p className="note">
                <Building2 size={15} />
                Les comptes de structures sont vérifiés par un administrateur avant de pouvoir
                publier des demandes.
              </p>
            )}
            <Button type="submit" disabled={busy} className="btn--block">
              {busy ? 'Création…' : 'Créer mon compte'}
            </Button>
          </form>
        )}

        <div className="demo-block">
          <span className="demo-title">Comptes de démonstration</span>
          <div className="demo-rows">
            {DEMOS.map((demo) => (
              <button
                key={demo.email}
                type="button"
                className="demo-row"
                onClick={() => {
                  setMode('login')
                  setLogin({ email: demo.email, password: demo.password })
                }}
              >
                <span>{demo.role}</span>
                <code>{demo.email}</code>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
