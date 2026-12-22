export type Role = 'admin' | 'logistique' | 'donateur' | 'structure'
export type OrgType = 'etablissement' | 'association'
export type AccountStatus = 'actif' | 'en_attente' | 'refuse'
export type NeedStatus = 'ouverte' | 'satisfaite' | 'cloturee'
export type DonationStatus =
  | 'propose'
  | 'accepte'
  | 'en_collecte'
  | 'distribue'
  | 'refuse'
  | 'retire'
export type OperationType =
  | 'proposition'
  | 'affectation'
  | 'acceptation'
  | 'refus'
  | 'retrait'
  | 'collecte'
  | 'distribution'
  | 'reception'

/**
 * Life-cycle actions available on a donation. Reception is confirmed per
 * affectation, not on the donation itself.
 */
export type ActionName = 'accepter' | 'refuser' | 'retirer' | 'collecter' | 'distribuer'

export const CATEGORIES = [
  { id: 'fournitures', label: 'Fournitures scolaires' },
  { id: 'livres', label: 'Manuels et livres' },
  { id: 'cartables', label: 'Cartables et sacs' },
  { id: 'informatique', label: 'Matériel informatique' },
  { id: 'papeterie', label: 'Papeterie et impression' },
  { id: 'autre', label: 'Autre matériel' },
] as const

export const CATEGORY_IDS = CATEGORIES.map((entry) => entry.id)

export const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  CATEGORIES.map((entry) => [entry.id, entry.label]),
)

export const REGIONS = [
  'Casablanca-Settat',
  'Rabat-Salé-Kénitra',
  'Marrakech-Safi',
  'Fès-Meknès',
  'Tanger-Tétouan-Al Hoceïma',
  'Souss-Massa',
  'Oriental',
  'Béni Mellal-Khénifra',
  'Drâa-Tafilalet',
  'Guelmim-Oued Noun',
  'Laâyoune-Sakia El Hamra',
  'Dakhla-Oued Ed-Dahab',
] as const

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrateur',
  logistique: 'Responsable logistique',
  donateur: 'Donateur',
  structure: 'Structure bénéficiaire',
}

/** Approximate centroids of the 12 Moroccan regions, for proximity scoring. */
export const REGION_COORDS: Record<string, { lat: number; lng: number }> = {
  'Casablanca-Settat': { lat: 33.2, lng: -7.4 },
  'Rabat-Salé-Kénitra': { lat: 34.02, lng: -6.6 },
  'Marrakech-Safi': { lat: 31.63, lng: -8.4 },
  'Fès-Meknès': { lat: 34.03, lng: -5.0 },
  'Tanger-Tétouan-Al Hoceïma': { lat: 35.2, lng: -5.4 },
  'Souss-Massa': { lat: 30.3, lng: -9.0 },
  Oriental: { lat: 34.0, lng: -2.4 },
  'Béni Mellal-Khénifra': { lat: 32.4, lng: -6.5 },
  'Drâa-Tafilalet': { lat: 31.0, lng: -5.5 },
  'Guelmim-Oued Noun': { lat: 29.0, lng: -10.0 },
  'Laâyoune-Sakia El Hamra': { lat: 27.2, lng: -13.0 },
  'Dakhla-Oued Ed-Dahab': { lat: 23.0, lng: -15.0 },
}

export const ORG_TYPE_LABELS: Record<OrgType, string> = {
  etablissement: 'Établissement scolaire',
  association: 'Association',
}

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  actif: 'Compte validé',
  en_attente: 'En attente de validation',
  refuse: 'Compte refusé',
}

export const NEED_STATUS_LABELS: Record<NeedStatus, string> = {
  ouverte: 'Ouverte',
  satisfaite: 'Satisfaite',
  cloturee: 'Clôturée',
}

export const DONATION_STATUS_LABELS: Record<DonationStatus, string> = {
  propose: 'Proposé',
  accepte: 'Accepté',
  en_collecte: 'En collecte',
  distribue: 'Distribué',
  refuse: 'Refusé',
  retire: 'Retiré',
}

export const OPERATION_LABELS: Record<OperationType, string> = {
  proposition: 'Proposition de don',
  affectation: 'Affectation à une demande',
  acceptation: 'Acceptation',
  refus: 'Refus de la proposition',
  retrait: 'Retrait de la proposition',
  collecte: 'Collecte',
  distribution: 'Distribution',
  reception: 'Réception confirmée',
}

/** The signed-in account, as returned by the API. */
export type User = {
  id: number
  role: Role
  orgType: OrgType | null
  displayName: string
  organisation: string
  email: string
  phone: string
  region: string
  city: string
  status: AccountStatus
  createdAt: number
}

export type SessionInfo = { user: User | null }

export type Need = {
  id: number
  ownerId: number
  ownerName: string
  ownerOrg: string
  title: string
  description: string
  categoryId: string
  quantity: number
  region: string
  city: string
  status: NeedStatus
  /** Quantity already covered by accepted, collected or distributed donations. */
  committed: number
  /** Quantity confirmed as received by the beneficiary structure. */
  received: number
  createdAt: number
  updatedAt: number
}

/**
 * Quantitative link between one donation and one need, created by an
 * administrator. Reception is confirmed on the affectation by the structure
 * that owns the need.
 */
export type Affectation = {
  id: number
  donationId: number
  needId: number
  needTitle: string
  needOwnerId: number
  needOwnerName: string
  quantity: number
  receivedQuantity: number | null
  note: string
  adminId: number
  adminName: string
  receptionConfirmedAt: number | null
  receptionNote: string
  createdAt: number
}

export type Donation = {
  id: number
  donorId: number
  donorName: string
  donorRegion: string
  /** Preferred need of the donor (F3.2); not the effective affectation. */
  needId: number | null
  needTitle: string | null
  needOwnerId: number | null
  needOwnerName: string | null
  needRemaining: number | null
  categoryId: string
  item: string
  quantity: number
  /** Quantity accepted by the structure (all or part of the proposal). */
  acceptedQuantity: number
  /** Sum of the quantities of the affectations. */
  affectedQuantity: number
  /** Sum of the quantities received, from the affectations. */
  receivedQuantity: number
  status: DonationStatus
  note: string
  /** Last reception confirmation among the affectations. */
  receivedAt: number | null
  createdAt: number
  updatedAt: number
  affectations: Affectation[]
}

export type Operation = {
  id: number
  donationId: number
  item: string
  needId: number | null
  needTitle: string | null
  actorId: number
  actorName: string
  type: OperationType
  location: string
  note: string
  createdAt: number
}

export type NotificationKind = 'compte' | 'besoin' | 'don' | 'collecte' | 'reception'

export type Notification = {
  id: number
  kind: NotificationKind
  title: string
  body: string
  link: string
  readAt: number | null
  createdAt: number
}

export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, string> = {
  compte: 'Compte',
  besoin: 'Besoin',
  don: 'Don',
  collecte: 'Collecte',
  reception: 'Réception',
}

/** One row of the interactive needs map. */
export type MapRegion = {
  region: string
  lat: number
  lng: number
  needs: number
  open: number
  requested: number
  committed: number
  received: number
  byCategory: Record<string, number>
}

export type Suggestion = {
  need: Need
  score: number
  distanceKm: number
  remaining: number
  reasons: string[]
}

export type CategoryStat = { categoryId: string; quantity: number; count: number }

export type RegionStat = {
  region: string
  needs: number
  requested: number
  received: number
}

export type StructureStat = {
  ownerId: number
  name: string
  organisation: string
  needs: number
  requested: number
  received: number
}

export type Stats = {
  needsTotal: number
  needsOpen: number
  needsSatisfied: number
  needsClosed: number
  requestedQuantity: number
  donatedQuantity: number
  distributedQuantity: number
  donationsCount: number
  donationsPending: number
  donorsCount: number
  structuresCount: number
  pendingAccounts: number
  byCategory: CategoryStat[]
  byRegion: RegionStat[]
  byStructure: StructureStat[]
  recent: Operation[]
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

export type AllocationPlan = {
  proposals: AllocationProposal[]
  unmatched: { donationId: number; donationItem: string; quantity: number; reason: string }[]
  coveredUnits: number
}

export function needProgress(need: Need): number {
  if (need.quantity <= 0) return 0
  return Math.min(100, Math.round((need.received / need.quantity) * 100))
}

export function needRemaining(need: Need): number {
  return Math.max(0, need.quantity - need.committed)
}

/** Quantity accepted on a donation that is not yet affected to a need. */
export function donationRemaining(donation: Donation): number {
  return Math.max(0, donation.acceptedQuantity - donation.affectedQuantity)
}

export function formatDate(value: number): string {
  return new Date(value).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function formatDateTime(value: number): string {
  return new Date(value).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
