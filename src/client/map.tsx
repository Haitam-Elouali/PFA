import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { MapPin } from 'lucide-react'
import {
  CATEGORIES,
  CATEGORY_LABELS,
  type MapRegion,
} from '../shared/types'
import { api, errorMessage } from './api'
import { Card, CardHead, Chip, Empty } from './ui'
import type { ViewProps } from './shell'

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function coverage(entry: MapRegion): number {
  return entry.requested === 0 ? 0 : Math.round((entry.received / entry.requested) * 100)
}

function tone(entry: MapRegion): { className: string; color: string; label: string } {
  const rate = coverage(entry)
  if (rate >= 60) return { className: 'legend--ok', color: '#1f4d41', label: 'Couverture solide' }
  if (rate >= 25) return { className: 'legend--wait', color: '#c08b1c', label: 'Couverture partielle' }
  return { className: 'legend--low', color: '#b0442f', label: 'Couverture faible' }
}

export function MapView({ tick, notify }: Pick<ViewProps, 'tick' | 'notify'>) {
  const [regions, setRegions] = useState<MapRegion[]>([])
  const [category, setCategory] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [ready, setReady] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const query = category ? `?category=${encodeURIComponent(category)}` : ''
        const data = await api<{ regions: MapRegion[] }>(`/api/map${query}`)
        if (live) {
          setRegions(data.regions)
          setSelected((current) => current ?? data.regions[0]?.region ?? null)
        }
      } catch (cause) {
        if (live) notify(errorMessage(cause), 'error')
      } finally {
        if (live) setLoading(false)
      }
    })()
    return () => {
      live = false
    }
  }, [tick, category, notify])

  // The canvas is rendered once data has arrived, so the effect re-runs when
  // the loading flag flips and the container finally exists in the DOM.
  useEffect(() => {
    if (!container.current || map.current) return
    const instance = L.map(container.current, {
      center: [31.8, -7.2],
      zoom: 5,
      minZoom: 4,
      maxZoom: 10,
      scrollWheelZoom: true,
      attributionControl: true,
    })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
      maxZoom: 18,
    }).addTo(instance)
    layer.current = L.layerGroup().addTo(instance)
    map.current = instance
    setReady(true)
    // Leaflet measures its container on creation; a resize keeps it accurate.
    const timer = setTimeout(() => instance.invalidateSize(), 120)
    return () => {
      clearTimeout(timer)
      instance.remove()
      map.current = null
      layer.current = null
      setReady(false)
    }
  }, [loading])

  useEffect(() => {
    const instance = map.current
    const group = layer.current
    if (!ready || !instance || !group) return
    group.clearLayers()
    for (const entry of regions) {
      const marker = L.circleMarker([entry.lat, entry.lng], {
        radius: Math.min(38, Math.max(10, Math.sqrt(entry.requested) * 0.9)),
        color: '#fffdf7',
        weight: 1.5,
        fillColor: tone(entry).color,
        fillOpacity: 0.82,
      })
      const categories = Object.entries(entry.byCategory)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id, quantity]) => `${escapeHtml(CATEGORY_LABELS[id] ?? id)} : ${quantity}`)
        .join('<br/>')
      marker.bindPopup(
        `<strong>${escapeHtml(entry.region)}</strong><br/>` +
          `${entry.open} demande(s) ouverte(s) sur ${entry.needs}<br/>` +
          `Demandé : ${entry.requested} · Reçu : ${entry.received} (${coverage(entry)} %)<br/>` +
          `<em>${categories || 'Aucune quantité enregistrée'}</em>`,
      )
      marker.on('click', () => setSelected(entry.region))
      marker.addTo(group)
    }
  }, [ready, regions])

  useEffect(() => {
    if (!ready || !selected) return
    const entry = regions.find((row) => row.region === selected)
    if (entry && map.current) map.current.flyTo([entry.lat, entry.lng], 6, { duration: 0.6 })
  }, [ready, selected, regions])

  const totals = regions.reduce(
    (accumulator, entry) => ({
      requested: accumulator.requested + entry.requested,
      received: accumulator.received + entry.received,
      open: accumulator.open + entry.open,
    }),
    { requested: 0, received: 0, open: 0 },
  )

  return (
    <div className="stack-lg">
      <Card>
        <CardHead
          title="Carte interactive des besoins"
          subtitle="Cercles proportionnels au volume demandé, couleur selon la couverture réelle."
          aside={
            <label className="inline-select">
              <span className="muted small">Catégorie</span>
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">Toutes</option>
                {CATEGORIES.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </label>
          }
        />

        <div className="map-shell">
          <div className="map-canvas" ref={container} aria-label="Carte des besoins par région" />
          {loading && regions.length === 0 && (
            <p className="muted small">Chargement des besoins géolocalisés…</p>
          )}
          {!loading && regions.length === 0 && (
            <Empty
              icon={<MapPin size={22} />}
              title="Aucun besoin géolocalisé"
              description="Publiez une demande pour la voir apparaître sur la carte."
            />
          )}
          <div className="map-legend">
              <span className="legend legend--ok">Couverture ≥ 60 %</span>
              <span className="legend legend--wait">25 – 59 %</span>
              <span className="legend legend--low">Moins de 25 %</span>
              <span className="muted small">
                {totals.open} demandes ouvertes · {totals.requested} unités demandées ·{' '}
                {totals.received} reçues
              </span>
            </div>
          <p className="muted small">
            Fond de carte © OpenStreetMap. Les positions sont les chefs-lieux régionaux, pas
            l’adresse exacte des structures.
          </p>
        </div>
      </Card>

      <div className="grid-2">
        <Card>
          <CardHead title="Régions classées par volume" subtitle="Cliquez pour centrer la carte." />
          <ul className="region-list">
            {regions.map((entry) => (
              <li key={entry.region}>
                <button
                  className={`region-row ${selected === entry.region ? 'is-selected' : ''}`}
                  onClick={() => setSelected(entry.region)}
                >
                  <span className="region-name">
                    <span className={`dot ${tone(entry).className}`} />
                    {entry.region}
                  </span>
                  <span className="num small muted">
                    {entry.requested} demandées · {entry.received} reçues
                  </span>
                  <span className="region-bar">
                    <span style={{ width: `${Math.min(100, coverage(entry))}%` }} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHead
            title={selected ?? 'Détail régional'}
            subtitle="Répartition par catégorie de matériel"
            aside={<Chip tone="neutral">{regions.find((row) => row.region === selected)?.needs ?? 0} demandes</Chip>}
          />
          {(() => {
            const entry = regions.find((row) => row.region === selected)
            if (!entry) return <Empty title="Sélectionnez une région" />
            const rows = Object.entries(entry.byCategory).sort((a, b) => b[1] - a[1])
            return rows.length === 0 ? (
              <Empty title="Aucune quantité enregistrée" />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Catégorie</th>
                      <th className="num">Unités demandées</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(([id, quantity]) => (
                      <tr key={id}>
                        <td>{CATEGORY_LABELS[id] ?? id}</td>
                        <td className="num">{quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          })()}
        </Card>
      </div>
    </div>
  )
}
