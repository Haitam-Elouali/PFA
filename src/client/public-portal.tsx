import { useEffect, useState } from 'react'
import { ArrowRight, ClipboardList, Map as MapIcon, MapPin, Search } from 'lucide-react'
import {
  CATEGORIES,
  CATEGORY_LABELS,
  NEED_STATUS_LABELS,
  PRIORITY_LABELS,
  REGIONS,
  needAvailable,
  needProgress,
  needRemaining,
  type Need,
} from '../shared/types'
import { api, chipClass, errorMessage } from './api'
import { MapView } from './map'
import { Button, Empty, Modal, ProgressRing } from './ui'

/** Public space for the visitor: read-only list of needs and public map. */
export function PublicPortal({ onLogin }: { onLogin: () => void }) {
  const [tab, setTab] = useState<'needs' | 'map'>('needs')
  const [needs, setNeeds] = useState<Need[]>([])
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')
  const [filters, setFilters] = useState({ q: '', region: '', category: '' })
  const [detail, setDetail] = useState<Need | null>(null)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const params = new URLSearchParams()
        if (filters.q) params.set('q', filters.q)
        if (filters.region) params.set('region', filters.region)
        if (filters.category) params.set('category', filters.category)
        const data = await api<{ needs: Need[] }>(`/api/needs?${params.toString()}`)
        if (live) setNeeds(data.needs)
      } catch (cause) {
        if (live) setNotice(errorMessage(cause))
      } finally {
        if (live) setLoading(false)
      }
    })()
    return () => {
      live = false
    }
  }, [filters])

  return (
    <div className="public-page">
      <header className="public-head">
        <div className="auth-brand">
          <span className="monogram">م</span>
          <div>
            <strong>MadrassaSolidarité</strong>
            <span>Espace public — consultation des besoins</span>
          </div>
        </div>
        <div className="card-actions">
          <div className="segmented segmented--sm" role="tablist" aria-label="Espace public">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'needs'}
              className={tab === 'needs' ? 'is-active' : ''}
              onClick={() => setTab('needs')}
            >
              <ClipboardList size={14} /> Besoins
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'map'}
              className={tab === 'map' ? 'is-active' : ''}
              onClick={() => setTab('map')}
            >
              <MapIcon size={14} /> Carte
            </button>
          </div>
          <Button onClick={onLogin}>
            Se connecter / créer un compte <ArrowRight size={16} />
          </Button>
        </div>
      </header>

      <main className="public-content">
        {notice && <p className="alert alert--error">{notice}</p>}
        {tab === 'map' ? (
          <MapView tick={0} notify={() => undefined} />
        ) : (
          <div className="stack-lg">
            <p className="muted small">
              Consultez les demandes publiées par les établissements et associations en lecture
              seule. Pour proposer un don, créez un compte donateur.
            </p>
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
            </div>

            {loading && needs.length === 0 ? (
              <p className="muted">Chargement des demandes…</p>
            ) : needs.length === 0 ? (
              <Empty
                icon={<ClipboardList size={22} />}
                title="Aucune demande ne correspond"
                description="Ajustez les filtres pour voir d’autres demandes."
              />
            ) : (
              <div className="need-grid">
                {needs.map((need) => {
                  const progress = needProgress(need)
                  return (
                    <article className="need-card" key={need.id}>
                      <header className="need-top">
                        <span className="tag">
                          {CATEGORY_LABELS[need.categoryId] ?? need.categoryId}
                        </span>
                        <span className="need-badges">
                          <span className={chipClass(need.priority)}>
                            {PRIORITY_LABELS[need.priority]}
                          </span>
                          <span className={chipClass(need.status)}>
                            {NEED_STATUS_LABELS[need.status]}
                          </span>
                        </span>
                      </header>
                      <h3 className="need-title">{need.title}</h3>
                      <p className="muted small need-desc">
                        {need.description || 'Aucune description fournie.'}
                      </p>
                      <div className="need-meta">
                        <span>{need.ownerOrg || need.ownerName}</span>
                        <span className="need-place">
                          <MapPin size={12} /> {need.city}, {need.region}
                        </span>
                      </div>
                      <div className="need-progress">
                        <ProgressRing value={progress} label={`${progress}%`} />
                        <div className="need-amount">
                          <strong>
                            {need.received} reçus sur {need.quantity}
                          </strong>
                          <span className="muted small">
                            {needRemaining(need)} unité(s) à couvrir · {needAvailable(need)} disponible(s)
                          </span>
                        </div>
                      </div>
                      <footer className="need-foot">
                        <Button size="sm" variant="ghost" onClick={() => setDetail(need)}>
                          Voir le détail
                        </Button>
                      </footer>
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </main>

      <Modal
        open={detail !== null}
        onOpenChange={(open) => !open && setDetail(null)}
        title={detail?.title ?? ''}
        description={detail ? `${detail.ownerOrg || detail.ownerName} · ${detail.city}, ${detail.region}` : ''}
      >
        {detail && (
          <div className="stack">
            <p>{detail.description || 'Aucune description fournie.'}</p>
            <dl className="facts">
              <div>
                <dt>Catégorie</dt>
                <dd>{CATEGORY_LABELS[detail.categoryId] ?? detail.categoryId}</dd>
              </div>
              <div>
                <dt>Priorité</dt>
                <dd>{PRIORITY_LABELS[detail.priority]}</dd>
              </div>
              <div>
                <dt>Statut</dt>
                <dd>{NEED_STATUS_LABELS[detail.status]}</dd>
              </div>
              <div>
                <dt>Quantité demandée</dt>
                <dd>{detail.quantity} unité(s)</dd>
              </div>
              <div>
                <dt>Engagée</dt>
                <dd>{detail.committed} unité(s)</dd>
              </div>
              <div>
                <dt>Réservée</dt>
                <dd>{detail.reserved} unité(s)</dd>
              </div>
              <div>
                <dt>Reçue</dt>
                <dd>{detail.received} unité(s)</dd>
              </div>
              <div>
                <dt>Reste à couvrir</dt>
                <dd>{needRemaining(detail)} unité(s)</dd>
              </div>
            </dl>
            <div className="modal-foot">
              <Button variant="ghost" onClick={() => setDetail(null)}>
                Fermer
              </Button>
              <Button onClick={onLogin}>
                Se connecter pour agir
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
