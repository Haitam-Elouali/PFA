import { useEffect, useState } from 'react'
import { Compass, MapPin } from 'lucide-react'
import { CATEGORY_LABELS, formatDate, type Need, type Suggestion } from '../shared/types'
import { api, canDonate, errorMessage } from './api'
import { DonationDialog } from './needs'
import { Button, Chip, Empty, ProgressRing } from './ui'
import type { ViewProps } from './shell'

type Payload = { originRegion: string; suggestions: Suggestion[] }

export function RecommendationsView({
  user,
  tick,
  refresh,
  notify,
  navigate,
}: ViewProps) {
  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(true)
  const [target, setTarget] = useState<Need | null>(null)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const payload = await api<Payload>('/api/recommendations')
        if (live) setData(payload)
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

  const suggestions = data?.suggestions ?? []

  return (
    <div className="stack-lg">
      <p className="muted small">
        Demandes classées par volume restant, proximité et ancienneté, depuis{' '}
        <strong>{data?.originRegion ?? user.region}</strong>. Le score est sur 100.
      </p>

      {loading && suggestions.length === 0 ? (
        <p className="muted">Calcul des recommandations…</p>
      ) : suggestions.length === 0 ? (
        <Empty
          icon={<Compass size={22} />}
          title="Aucune demande à recommander"
          description={
            user.role === 'structure'
              ? 'Vos demandes sont soit couvertes, soit clôturées.'
              : 'Toutes les demandes ouvertes sont déjà couvertes.'
          }
        />
      ) : (
        <div className="suggestion-grid">
          {suggestions.map((entry) => (
            <article className="suggestion" key={entry.need.id}>
              <header className="suggestion-head">
                <ProgressRing value={entry.score} size={62} label={`${entry.score}`} />
                <div>
                  <h3>{entry.need.title}</h3>
                  <p className="muted small">
                    {entry.need.ownerOrg || entry.need.ownerName} · {entry.need.city},{' '}
                    {entry.need.region}
                  </p>
                </div>
              </header>
              <div className="suggestion-facts">
                <span className="chip chip--neutral">
                  {CATEGORY_LABELS[entry.need.categoryId] ?? entry.need.categoryId}
                </span>
                <span className="chip chip--ok">{entry.remaining} unité(s) à couvrir</span>
                <span className="chip chip--neutral">
                  <MapPin size={12} />
                  {entry.distanceKm === 0 ? 'Votre région' : `${entry.distanceKm} km`}
                </span>
              </div>
              <ul className="reason-list">
                {entry.reasons.slice(0, 2).map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <footer className="suggestion-foot">
                <span className="muted small">Publiée le {formatDate(entry.need.createdAt)}</span>
                {canDonate(user) ? (
                  <Button size="sm" onClick={() => setTarget(entry.need)}>
                    Proposer ce don
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => navigate('needs')}
                  >
                    Voir les besoins
                  </Button>
                )}
              </footer>
            </article>
          ))}
        </div>
      )}

      <p className="muted small">
        Score = 50 points pour le volume restant + 30 points de proximité + 20 points d’ancienneté
        (2/3 point par jour, plafond atteint à 30 jours). Région inconnue : 1500 km, soit 0 point de
        proximité.
      </p>

      <DonationDialog
        open={target !== null}
        user={user}
        need={target}
        onClose={() => setTarget(null)}
        onSaved={() => {
          setTarget(null)
          refresh()
        }}
        notify={notify}
      />
    </div>
  )
}
