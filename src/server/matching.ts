import type { Donation, Need } from '../shared/types'
import { REGION_COORDS } from '../shared/types'

const EARTH_RADIUS_KM = 6371
const DAY = 86_400_000

/** Great-circle distance between two region centroids, in kilometres. */
export function regionDistance(from: string, to: string): number {
  const start = REGION_COORDS[from]
  const end = REGION_COORDS[to]
  if (!start || !end) return 1500
  const toRadians = (value: number) => (value * Math.PI) / 180
  const dLat = toRadians(end.lat - start.lat)
  const dLng = toRadians(end.lng - start.lng)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(start.lat)) * Math.cos(toRadians(end.lat)) * Math.sin(dLng / 2) ** 2
  return Math.round(2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a)))
}

export function remainingOf(need: Need): number {
  return Math.max(0, need.quantity - need.committed)
}

export type NeedScore = {
  score: number
  distanceKm: number
  remaining: number
  reasons: string[]
}

/**
 * Ranks a request for a given donor: how much is still missing, how far it is
 * from the donor's region, and how long the request has been waiting.
 */
export function scoreNeedForDonor(need: Need, originRegion: string, now = Date.now()): NeedScore {
  const remaining = remainingOf(need)
  const gap = need.quantity > 0 ? remaining / need.quantity : 0
  const distanceKm = originRegion === need.region ? 0 : regionDistance(originRegion, need.region)
  const ageDays = Math.max(0, (now - need.createdAt) / DAY)
  const proximity = originRegion === need.region ? 30 : Math.max(0, 30 - distanceKm / 50)
  const score = Math.min(100, Math.round(gap * 45 + proximity + Math.min(20, ageDays * 0.7)))

  const reasons: string[] = [`${remaining} unité(s) restent à couvrir`]
  reasons.push(
    originRegion === need.region
      ? 'Dans votre région'
      : `À environ ${Math.round(distanceKm / 10) * 10} km de votre zone`,
  )
  if (need.committed === 0) reasons.push('Aucune promesse de don enregistrée')
  if (ageDays >= 7) reasons.push(`Demande en attente depuis ${Math.floor(ageDays)} jours`)

  return { score, distanceKm, remaining, reasons }
}

/** Absolute urgency of a request, used by the assignment optimiser. */
export function needPriority(need: Need, now = Date.now()): number {
  const remaining = remainingOf(need)
  const gap = need.quantity > 0 ? remaining / need.quantity : 0
  const ageDays = Math.max(0, (now - need.createdAt) / DAY)
  return Math.min(1, gap * 0.75 + Math.min(1, ageDays / 45) * 0.25)
}

export type AssignmentScore = {
  score: number
  distanceKm: number
  reasons: string[]
}

/** Scores one donation → request pairing (proximity, urgency, quantity fit). */
export function scoreAssignment(
  donation: Donation,
  need: Need,
  remaining: number,
  now = Date.now(),
): AssignmentScore {
  const distanceKm =
    donation.donorRegion === need.region ? 0 : regionDistance(donation.donorRegion, need.region)
  const proximity = donation.donorRegion === need.region ? 35 : Math.max(0, 35 - distanceKm / 45)
  const fit = remaining > 0 ? Math.min(1, donation.quantity / remaining) * 20 : 0
  const urgency = needPriority(need, now) * 45
  const reasons: string[] = []
  reasons.push(
    donation.donorRegion === need.region
      ? 'Même région que la structure'
      : `Trajet d’environ ${Math.round(distanceKm / 10) * 10} km`,
  )
  reasons.push(`Couvre ${Math.round((donation.quantity / Math.max(1, remaining)) * 100)} % du reste`)
  if (need.committed === 0) reasons.push('Demande encore sans aucun don')
  return { score: Math.min(100, Math.round(proximity + fit + urgency)), distanceKm, reasons }
}

export type AllocationProposal = {
  donationId: number
  donationItem: string
  donorName: string
  quantity: number
  needId: number
  needTitle: string
  needOwnerName: string
  score: number
  distanceKm: number
  reasons: string[]
}

export type UnmatchedDonation = {
  donationId: number
  donationItem: string
  quantity: number
  reason: string
}

export type AllocationPlan = {
  proposals: AllocationProposal[]
  unmatched: UnmatchedDonation[]
  coveredUnits: number
}

/**
 * Greedy allocation of accepted donations: the best (donation, request) pair is
 * served first with the largest possible quantity. A donation can be split
 * between several needs and a need can receive several donations. The
 * donation's target need (F3.2) is served without consuming its remaining
 * capacity, because the accepted quantity already reserves it. Nothing is
 * written until the plan is applied, so the preview is safe to recompute.
 */
export function buildAllocationPlan(
  donations: Donation[],
  needs: Need[],
  now = Date.now(),
): AllocationPlan {
  const candidates = donations.filter(
    (donation) =>
      donation.status === 'accepte' &&
      donation.acceptedQuantity - donation.affectedQuantity > 0,
  )
  const donationLeft = new Map(
    candidates.map((donation) => [donation.id, donation.acceptedQuantity - donation.affectedQuantity]),
  )
  const needLeft = new Map(needs.map((need) => [need.id, remainingOf(need)]))
  const pairs: { donation: Donation; need: Need; quantity: number; score: number; distanceKm: number; reasons: string[] }[] = []

  for (const donation of candidates) {
    const available = donationLeft.get(donation.id) ?? 0
    for (const need of needs) {
      if (need.status === 'cloturee') continue
      if (need.categoryId !== donation.categoryId) continue
      const reserved = need.id === donation.needId
      if (!reserved && need.status !== 'ouverte') continue
      const capacity = reserved ? available : (needLeft.get(need.id) ?? 0)
      const quantity = Math.min(available, capacity)
      if (quantity <= 0) continue
      const match = scoreAssignment({ ...donation, quantity }, need, capacity, now)
      pairs.push({ donation, need, quantity, ...match })
    }
  }

  pairs.sort(
    (a, b) =>
      b.score - a.score ||
      needPriority(b.need, now) - needPriority(a.need, now) ||
      a.donation.id - b.donation.id,
  )

  const proposals: AllocationProposal[] = []
  for (const pair of pairs) {
    const available = donationLeft.get(pair.donation.id) ?? 0
    if (available <= 0) continue
    const reserved = pair.need.id === pair.donation.needId
    const capacity = reserved ? available : (needLeft.get(pair.need.id) ?? 0)
    const quantity = Math.min(available, capacity)
    if (quantity <= 0) continue
    donationLeft.set(pair.donation.id, available - quantity)
    if (!reserved) needLeft.set(pair.need.id, capacity - quantity)
    proposals.push({
      donationId: pair.donation.id,
      donationItem: pair.donation.item,
      donorName: pair.donation.donorName,
      quantity,
      needId: pair.need.id,
      needTitle: pair.need.title,
      needOwnerName: pair.need.ownerOrg || pair.need.ownerName,
      score: pair.score,
      distanceKm: pair.distanceKm,
      reasons: pair.reasons,
    })
  }

  const unmatched: UnmatchedDonation[] = []
  for (const donation of candidates) {
    const left = donationLeft.get(donation.id) ?? 0
    if (left <= 0) continue
    const sameCategory = needs.filter(
      (need) => need.categoryId === donation.categoryId && need.status !== 'cloturee',
    )
    const reason =
      sameCategory.length === 0
        ? 'Aucune demande ouverte de la même catégorie.'
        : 'Les demandes compatibles sont déjà couvertes par le plan.'
    unmatched.push({
      donationId: donation.id,
      donationItem: donation.item,
      quantity: left,
      reason,
    })
  }

  const coveredUnits = proposals.reduce((total, entry) => total + entry.quantity, 0)
  return { proposals, unmatched, coveredUnits }
}
