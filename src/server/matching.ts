import type { Donation, Need } from '../shared/types'
import {
  PRIORITY_POINTS,
  REGION_COORDS,
  needAvailable,
  needRemaining,
} from '../shared/types'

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
  return needRemaining(need)
}

export type NeedScore = {
  score: number
  distanceKm: number
  remaining: number
  reasons: string[]
}

/**
 * Donor recommendation score, between 0 and 100:
 *   - remaining part of the need: 50 points (remaining / requested × 50)
 *   - proximity: 30 points (same region = 30, otherwise 30 − distanceKm / 50, minimum 0;
 *     an unknown region is rated at 1500 km so it gets 0)
 *   - age of the request: 20 points (2/3 point per day, capped at 20 after 30 days)
 */
export function scoreNeedForDonor(need: Need, originRegion: string, now = Date.now()): NeedScore {
  const remaining = needRemaining(need)
  const gap = need.quantity > 0 ? remaining / need.quantity : 0
  const distanceKm = originRegion === need.region ? 0 : regionDistance(originRegion, need.region)
  const ageDays = Math.max(0, (now - need.createdAt) / DAY)
  const volume = gap * 50
  const proximity = originRegion === need.region ? 30 : Math.max(0, 30 - distanceKm / 50)
  const age = Math.min(20, ageDays * (20 / 30))
  const score = Math.min(100, Math.max(0, Math.round(volume + proximity + age)))

  const reasons: string[] = [`${remaining} unité(s) restent à couvrir`]
  reasons.push(
    originRegion === need.region
      ? 'Dans votre région'
      : `À environ ${Math.round(distanceKm / 10) * 10} km de votre zone`,
  )
  if (need.reserved > 0) reasons.push(`${need.reserved} unité(s) réservée(s) en attente de décision`)
  if (ageDays >= 7) reasons.push(`Demande en attente depuis ${Math.floor(ageDays)} jours`)

  return { score, distanceKm, remaining, reasons }
}

/** Points of the need priority, used by the assignment optimiser (maximum 45). */
export function needPriority(need: Need): number {
  return PRIORITY_POINTS[need.priority] ?? PRIORITY_POINTS.normale
}

export type AssignmentScore = {
  score: number
  distanceKm: number
  reasons: string[]
}

/**
 * Score of one donation → need pairing, between 0 and 100:
 *   - proximity: 35 points (same region = 35, otherwise 35 − distanceKm / 45, minimum 0)
 *   - quantity fit: 20 points (min(1, quantity / need capacity) × 20)
 *   - need priority: 45 points at most (basse 10, normale 20, haute 30, urgente 45)
 * The preferred need of the donor is used as a tie-breaker in the plan, not as points.
 */
export function scoreAssignment(
  donation: Donation,
  need: Need,
  quantity: number,
  _now = Date.now(),
): AssignmentScore {
  const distanceKm =
    donation.donorRegion === need.region ? 0 : regionDistance(donation.donorRegion, need.region)
  const proximity = donation.donorRegion === need.region ? 35 : Math.max(0, 35 - distanceKm / 45)
  const capacity = Math.max(1, needAvailable(need))
  const fit = Math.min(1, quantity / capacity) * 20
  const priority = needPriority(need)
  const reasons: string[] = []
  reasons.push(
    donation.donorRegion === need.region
      ? 'Même région que la structure'
      : `Trajet d’environ ${Math.round(distanceKm / 10) * 10} km`,
  )
  reasons.push(`Couvre ${Math.round(Math.min(1, quantity / capacity) * 100)} % du reste disponible`)
  reasons.push(`Priorité ${need.priority} (${priority} points)`)
  if (donation.needId === need.id) reasons.push('Demande souhaitée par le donateur')
  return {
    score: Math.min(100, Math.max(0, Math.round(proximity + fit + priority))),
    distanceKm,
    reasons,
  }
}

export type AllocationProposal = {
  donationId: number
  donationItem: string
  donorName: string
  quantity: number
  needId: number
  needTitle: string
  needOwnerName: string
  needPriority: Need['priority']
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
 * Greedy allocation of the free quantity of donations: the best (donation, need)
 * pair is served first with the largest possible quantity. A donation can be
 * split between several needs and a need can receive several donations.
 * Reservations waiting for a decision are subtracted from the need capacity.
 * Every proposal stays pending until the owner structure accepts it. Nothing is
 * written until the plan is applied.
 */
export function buildAllocationPlan(
  donations: Donation[],
  needs: Need[],
  now = Date.now(),
): AllocationPlan {
  // Eligibility comes from the real free quantity, not from a global status:
  // a donation whose affectation was refused is assignable again as soon as
  // free units remain.
  const candidates = donations.filter(
    (donation) => donation.availableQuantity > 0 && donation.status !== 'retire',
  )
  const donationLeft = new Map(candidates.map((donation) => [donation.id, donation.availableQuantity]))
  const openNeeds = needs.filter((need) => need.status === 'ouverte' && needAvailable(need) > 0)
  const needLeft = new Map(openNeeds.map((need) => [need.id, needAvailable(need)]))
  const pairs: {
    donation: Donation
    need: Need
    quantity: number
    score: number
    distanceKm: number
    reasons: string[]
  }[] = []

  for (const donation of candidates) {
    const available = donationLeft.get(donation.id) ?? 0
    for (const need of openNeeds) {
      if (need.categoryId !== donation.categoryId) continue
      const capacity = needLeft.get(need.id) ?? 0
      const quantity = Math.min(available, capacity)
      if (quantity <= 0) continue
      const match = scoreAssignment({ ...donation, quantity }, need, quantity, now)
      pairs.push({ donation, need, quantity, ...match })
    }
  }

  pairs.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.donation.needId === b.need.id) - Number(a.donation.needId === a.need.id) ||
      needPriority(b.need) - needPriority(a.need) ||
      a.donation.id - b.donation.id ||
      a.need.id - b.need.id,
  )

  const proposals: AllocationProposal[] = []
  for (const pair of pairs) {
    const available = donationLeft.get(pair.donation.id) ?? 0
    if (available <= 0) continue
    const capacity = needLeft.get(pair.need.id) ?? 0
    if (capacity <= 0) continue
    const quantity = Math.min(available, capacity)
    donationLeft.set(pair.donation.id, available - quantity)
    needLeft.set(pair.need.id, capacity - quantity)
    const match = scoreAssignment({ ...pair.donation, quantity }, pair.need, quantity, now)
    proposals.push({
      donationId: pair.donation.id,
      donationItem: pair.donation.item,
      donorName: pair.donation.donorName,
      quantity,
      needId: pair.need.id,
      needTitle: pair.need.title,
      needOwnerName: pair.need.ownerOrg || pair.need.ownerName,
      needPriority: pair.need.priority,
      score: match.score,
      distanceKm: match.distanceKm,
      reasons: match.reasons,
    })
  }

  const unmatched: UnmatchedDonation[] = []
  for (const donation of candidates) {
    const left = donationLeft.get(donation.id) ?? 0
    if (left <= 0) continue
    const sameCategory = openNeeds.filter((need) => need.categoryId === donation.categoryId)
    const reason =
      sameCategory.length === 0
        ? 'Aucune demande ouverte de la même catégorie.'
        : 'Les demandes compatibles sont déjà couvertes par le plan ou par des réservations.'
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
