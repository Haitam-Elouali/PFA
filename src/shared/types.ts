export type Role = 'admin' | 'logistique' | 'donateur' | 'structure'
export type OrgType = 'etablissement' | 'association'
export type AccountStatus = 'actif' | 'en_attente' | 'refuse'
export type NeedStatus = 'ouverte' | 'satisfaite' | 'cloturee'
export type NeedPriority = 'basse' | 'normale' | 'haute' | 'urgente'

/** Life cycle of one quantitative assignment (one donation → one need). */
export type AffectationStatus =
  | 'en_attente_acceptation'
  | 'acceptee'
  | 'refusee'
  | 'en_cours_collecte'
  | 'distribuee'
  | 'reception_confirmee'
  | 'reception_partielle'
  | 'annulee'

/** Global status of a donation, computed from its affectations and its free quantity. */
export type DonationStatus =
  | 'propose'
  | 'en_attente_acceptation'
  | 'accepte'
  | 'en_cours_collecte'
  | 'distribue'
  | 'reception_partielle'
  | 'receptionne'
  | 'refuse'
  | 'retire'

export type OperationType =
  | 'proposition'
  | 'affectation'
  | 'acceptation'
  | 'refus'
  | 'annulation'
  | 'retrait'
  | 'collecte'
  | 'distribution'
  | 'reception'
  | 'compte'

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

export const PRIORITIES: { id: NeedPriority; label: string; points: number }[] = [
  { id: 'basse', label: 'Basse', points: 10 },
  { id: 'normale', label: 'Normale', points: 20 },
  { id: 'haute', label: 'Haute', points: 30 },
  { id: 'urgente', label: 'Urgente', points: 45 },
]

export const PRIORITY_IDS = PRIORITIES.map((entry) => entry.id)

export const PRIORITY_LABELS: Record<NeedPriority, string> = {
  basse: 'Basse',
  normale: 'Normale',
  haute: 'Haute',
  urgente: 'Urgente',
}

/** Points given to a need priority in the assignment score (maximum 45). */
export const PRIORITY_POINTS: Record<NeedPriority, number> = {
  basse: 10,
  normale: 20,
  haute: 30,
  urgente: 45,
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

export const AFFECTATION_STATUS_LABELS: Record<AffectationStatus, string> = {
  en_attente_acceptation: 'En attente d’acceptation',
  acceptee: 'Acceptée',
  refusee: 'Refusée',
  en_cours_collecte: 'En cours de collecte',
  distribuee: 'Distribuée',
  reception_confirmee: 'Réception confirmée',
  reception_partielle: 'Réception partielle',
  annulee: 'Annulée',
}

export const DONATION_STATUS_LABELS: Record<DonationStatus, string> = {
  propose: 'Proposé',
  en_attente_acceptation: 'En attente d’acceptation',
  accepte: 'Accepté',
  en_cours_collecte: 'En collecte',
  distribue: 'Distribué',
  reception_partielle: 'Réception partielle',
  receptionne: 'Réceptionné',
  refuse: 'Refusé',
  retire: 'Retiré',
}

export const OPERATION_LABELS: Record<OperationType, string> = {
  proposition: 'Proposition de don',
  affectation: 'Affectation à une demande',
  acceptation: 'Acceptation d’une affectation',
  refus: 'Refus d’une affectation',
  annulation: 'Annulation d’une affectation',
  retrait: 'Retrait de quantités proposées',
  collecte: 'Collecte',
  distribution: 'Distribution',
  reception: 'Réception confirmée',
  compte: 'Gestion de compte',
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
  /**
   * Regions assigned to the logistics manager, comma-separated. An empty value
   * gives no logistics access; the explicit value `national` gives all regions.
   */
  perimetre: string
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
  priority: NeedPriority
  status: NeedStatus
  /** Quantity accepted and still valid (engaged). */
  committed: number
  /** Quantity of affectations waiting for the structure decision. */
  reserved: number
  /** Quantity confirmed as received by the beneficiary structure. */
  received: number
  createdAt: number
  updatedAt: number
}

/**
 * Quantitative link between one donation and one need, created by an
 * administrator. It carries its own status; the structure that owns the need
 * accepts, accepts partially or refuses it. Reception is confirmed once on
 * this affectation.
 */
export type Affectation = {
  id: number
  donationId: number
  donationItem: string
  donationCategoryId: string
  donorId: number
  donorName: string
  needId: number
  needTitle: string
  needOwnerId: number
  needOwnerName: string
  needRegion: string
  quantityProposed: number
  quantityAccepted: number | null
  quantityReceived: number | null
  status: AffectationStatus
  note: string
  adminId: number
  adminName: string
  dateAcceptation: number | null
  dateCollecte: number | null
  dateDistribution: number | null
  dateReception: number | null
  noteReception: string
  createdAt: number
}

export type Donation = {
  id: number
  donorId: number
  donorName: string
  donorRegion: string
  /** Preferred need of the donor; a preference, never a definitive assignment. */
  needId: number | null
  needTitle: string | null
  needOwnerId: number | null
  needOwnerName: string | null
  needRemaining: number | null
  categoryId: string
  item: string
  /** Quantity offered by the donor. */
  quantity: number
  /** Quantity definitively withdrawn by the donor. */
  withdrawnQuantity: number
  /** Quantity reserved by affectations waiting for the structure decision. */
  reservedQuantity: number
  /** Quantity accepted and still valid (engaged). */
  acceptedQuantity: number
  /** Quantity accepted and already distributed. */
  distributedQuantity: number
  /** Quantity confirmed as received, from the affectations. */
  receivedQuantity: number
  /** Quantity that can still be assigned: offered − withdrawn − reserved − accepted. */
  availableQuantity: number
  /** Global status, computed from the affectations and the free quantity. */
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
  donationId: number | null
  item: string
  needId: number | null
  needTitle: string | null
  affectationId: number | null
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
  proposedQuantity: number
  reservedQuantity: number
  acceptedQuantity: number
  distributedQuantity: number
  receivedQuantity: number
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
  needPriority: NeedPriority
  score: number
  distanceKm: number
  reasons: string[]
}

export type AllocationPlan = {
  proposals: AllocationProposal[]
  unmatched: { donationId: number; donationItem: string; quantity: number; reason: string }[]
  coveredUnits: number
}

/** Remaining quantity to receive on a need (requested − received). */
export function needToReceive(need: Need): number {
  return Math.max(0, need.quantity - need.received)
}

/** Remaining quantity to cover (requested − engaged). */
export function needRemaining(need: Need): number {
  return Math.max(0, need.quantity - need.committed)
}

/** Quantity that can still be promised to a new affectation (requested − engaged − reserved). */
export function needAvailable(need: Need): number {
  return Math.max(0, need.quantity - need.committed - need.reserved)
}

export function needProgress(need: Need): number {
  if (need.quantity <= 0) return 0
  return Math.min(100, Math.round((need.received / need.quantity) * 100))
}

/**
 * Global status of a donation, computed from its affectations AND the free
 * quantity that remains on the offer:
 *   - `retire`             : the donor withdrew the whole offered quantity and no active affectation remains.
 *   - `propose`            : no affectation yet, or only cancelled/refused ones with nothing else pending
 *                            (a refusal freed the quantity: it is available again).
 *   - `refuse`             : at least one affectation was refused and no active affectation remains,
 *                            while free quantity stays available for a new assignment.
 *   - `en_attente_acceptation`: quantities are reserved by pending affectations, none accepted yet.
 *   - `accepte` / `en_cours_collecte` / `distribue`: accepted quantities are being processed; the step shown is
 *                            the most advanced one reached.
 *   - `reception_partielle`: at least one reception is confirmed, but the offer is not fully resolved
 *                            (another affectation is pending or free quantity remains).
 *   - `receptionne`        : every accepted unit is confirmed received, with no free nor reserved quantity.
 * A refusal only concerns one affectation: free units stay assignable.
 */
export function computeDonationStatus(
  donation: Pick<Donation, 'affectations' | 'quantity' | 'withdrawnQuantity'>,
): DonationStatus {
  const list = donation.affectations.filter((entry) => entry.status !== 'annulee')
  const active = list.filter((entry) => entry.status !== 'refusee')
  const reserved = active
    .filter((entry) => entry.status === 'en_attente_acceptation')
    .reduce((total, entry) => total + entry.quantityProposed, 0)
  const engaged = active.filter(
    (entry) =>
      entry.status === 'acceptee' ||
      entry.status === 'en_cours_collecte' ||
      entry.status === 'distribuee' ||
      entry.status === 'reception_confirmee' ||
      entry.status === 'reception_partielle',
  )
  const accepted = engaged.reduce((total, entry) => total + (entry.quantityAccepted ?? 0), 0)
  const available = Math.max(0, donation.quantity - donation.withdrawnQuantity - reserved - accepted)

  if (active.length === 0) {
    if (donation.withdrawnQuantity >= donation.quantity) return 'retire'
    if (list.some((entry) => entry.status === 'refusee')) return 'refuse'
    return 'propose'
  }

  const received = active.filter(
    (entry) => entry.status === 'reception_confirmee' || entry.status === 'reception_partielle',
  )
  if (received.length > 0) {
    const allReceived = received.length === active.length
    const anyPartial = received.some(
      (entry) =>
        entry.status === 'reception_partielle' ||
        (entry.quantityReceived ?? 0) < (entry.quantityAccepted ?? entry.quantityProposed),
    )
    if (allReceived && !anyPartial && reserved === 0 && available === 0) return 'receptionne'
    return 'reception_partielle'
  }
  if (accepted > 0) {
    if (active.some((entry) => entry.status === 'distribuee')) return 'distribue'
    if (active.some((entry) => entry.status === 'en_cours_collecte')) return 'en_cours_collecte'
    return 'accepte'
  }
  if (active.some((entry) => entry.status === 'en_attente_acceptation')) return 'en_attente_acceptation'
  return 'propose'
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
