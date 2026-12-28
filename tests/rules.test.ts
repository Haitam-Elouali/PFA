import { describe, test } from 'node:test'
import { expect } from './expect'
import {
  computeDonationStatus,
  needAvailable,
  needProgress,
  needRemaining,
  needToReceive,
  type Affectation,
  type Need,
} from '../src/shared/types'

const baseNeed: Need = {
  id: 1,
  ownerId: 1,
  ownerName: 'École',
  ownerOrg: 'École test',
  title: 'Demande',
  description: '',
  categoryId: 'fournitures',
  quantity: 100,
  region: 'Oriental',
  city: 'Oujda',
  priority: 'normale',
  status: 'ouverte',
  committed: 0,
  reserved: 0,
  received: 0,
  createdAt: 0,
  updatedAt: 0,
}

function affectation(overrides: Partial<Affectation> = {}): Affectation {
  return {
    id: 1,
    donationId: 1,
    donationItem: 'Cahiers',
    donationCategoryId: 'fournitures',
    donorId: 2,
    donorName: 'Donateur',
    needId: 1,
    needTitle: 'Demande',
    needOwnerId: 1,
    needOwnerName: 'École',
    needRegion: 'Oriental',
    quantityProposed: 10,
    quantityAccepted: null,
    quantityReceived: null,
    status: 'en_attente_acceptation',
    note: '',
    adminId: 3,
    adminName: 'Admin',
    dateAcceptation: null,
    dateCollecte: null,
    dateDistribution: null,
    dateReception: null,
    noteReception: '',
    createdAt: 0,
    ...overrides,
  }
}

describe('Règles d’affichage des besoins', () => {
  test('la progression est un pourcentage borné', () => {
    expect(needProgress(baseNeed)).toBe(0)
    expect(needProgress({ ...baseNeed, received: 25 })).toBe(25)
    expect(needProgress({ ...baseNeed, received: 140 })).toBe(100)
    expect(needProgress({ ...baseNeed, quantity: 0, received: 10 })).toBe(0)
    expect(needProgress({ ...baseNeed, received: 33.4 })).toBe(33)
  })

  test('le reste à couvrir et la quantité disponible ne deviennent jamais négatifs', () => {
    expect(needRemaining(baseNeed)).toBe(100)
    expect(needRemaining({ ...baseNeed, committed: 60 })).toBe(40)
    expect(needRemaining({ ...baseNeed, committed: 130 })).toBe(0)
    expect(needAvailable({ ...baseNeed, committed: 50, reserved: 30 })).toBe(20)
    expect(needAvailable({ ...baseNeed, committed: 80, reserved: 40 })).toBe(0)
    expect(needToReceive({ ...baseNeed, received: 70 })).toBe(30)
  })
})

describe('Statut global d’un don calculé depuis ses affectations', () => {
  test('sans affectation, le don est proposé ou retiré', () => {
    expect(computeDonationStatus({ affectations: [], quantity: 10, withdrawnQuantity: 0 })).toBe('propose')
    expect(computeDonationStatus({ affectations: [], quantity: 10, withdrawnQuantity: 10 })).toBe('retire')
  })

  test('une affectation en attente laisse le don en attente d’acceptation', () => {
    const status = computeDonationStatus({
      affectations: [affectation()],
      quantity: 10,
      withdrawnQuantity: 0,
    })
    expect(status).toBe('en_attente_acceptation')
  })

  test('chaque étape se reflète sans masquer les affectations partielles', () => {
    const accepted = affectation({
      status: 'acceptee',
      quantityAccepted: 10,
      dateAcceptation: 1,
    })
    expect(computeDonationStatus({ affectations: [accepted], quantity: 10, withdrawnQuantity: 0 })).toBe(
      'accepte',
    )
    const collected = { ...accepted, status: 'en_cours_collecte' as const, dateCollecte: 2 }
    expect(computeDonationStatus({ affectations: [collected], quantity: 10, withdrawnQuantity: 0 })).toBe(
      'en_cours_collecte',
    )
    const distributed = { ...accepted, status: 'distribuee' as const, dateDistribution: 3 }
    expect(computeDonationStatus({ affectations: [distributed], quantity: 10, withdrawnQuantity: 0 })).toBe(
      'distribue',
    )
    const partial = {
      ...accepted,
      status: 'reception_partielle' as const,
      quantityReceived: 4,
      dateReception: 4,
    }
    expect(computeDonationStatus({ affectations: [partial], quantity: 10, withdrawnQuantity: 0 })).toBe(
      'reception_partielle',
    )
    const full = {
      ...accepted,
      status: 'reception_confirmee' as const,
      quantityReceived: 10,
      dateReception: 4,
    }
    expect(computeDonationStatus({ affectations: [full], quantity: 10, withdrawnQuantity: 0 })).toBe(
      'receptionne',
    )
  })

  test('un don réparti reste partiel tant que toutes les affectations ne sont pas reçues', () => {
    const received = affectation({
      id: 1,
      status: 'reception_confirmee',
      quantityAccepted: 5,
      quantityReceived: 5,
      dateReception: 4,
    })
    const refused = affectation({ id: 2, status: 'refusee', quantityProposed: 5 })
    // 5 unités reçues sur 10 : le reste (5) est libre, le don n'est pas complet.
    expect(
      computeDonationStatus({ affectations: [received, refused], quantity: 10, withdrawnQuantity: 0 }),
    ).toBe('reception_partielle')
    const withdrawn = affectation({ id: 5, status: 'refusee', quantityProposed: 5 })
    expect(
      computeDonationStatus({ affectations: [received, withdrawn], quantity: 10, withdrawnQuantity: 5 }),
    ).toBe('receptionne')
    const pending = affectation({ id: 3, status: 'en_cours_collecte', quantityAccepted: 5 })
    expect(
      computeDonationStatus({ affectations: [received, pending], quantity: 10, withdrawnQuantity: 0 }),
    ).toBe('reception_partielle')
    expect(
      computeDonationStatus({ affectations: [refused], quantity: 10, withdrawnQuantity: 0 }),
    ).toBe('refuse')
  })

  test('un refus ne rend pas le don indisponible et un statut global ne masque pas le disponible', () => {
    const refused = affectation({ id: 1, status: 'refusee', quantityProposed: 6 })
    expect(
      computeDonationStatus({ affectations: [refused], quantity: 10, withdrawnQuantity: 0 }),
    ).toBe('refuse')

    const accepted = affectation({
      id: 2,
      status: 'acceptee',
      quantityProposed: 4,
      quantityAccepted: 4,
      dateAcceptation: 1,
    })
    expect(
      computeDonationStatus({ affectations: [refused, accepted], quantity: 10, withdrawnQuantity: 0 }),
    ).toBe('accepte')

    const full = affectation({
      id: 3,
      status: 'reception_confirmee',
      quantityProposed: 4,
      quantityAccepted: 4,
      quantityReceived: 4,
      dateReception: 3,
    })
    // 4 unités reçues sur 10 proposées : 6 restent disponibles, le don n'est pas complet.
    expect(
      computeDonationStatus({ affectations: [refused, full], quantity: 10, withdrawnQuantity: 0 }),
    ).toBe('reception_partielle')

    const complete = affectation({
      id: 4,
      status: 'reception_confirmee',
      quantityProposed: 10,
      quantityAccepted: 10,
      quantityReceived: 10,
      dateReception: 3,
    })
    expect(
      computeDonationStatus({ affectations: [complete], quantity: 10, withdrawnQuantity: 0 }),
    ).toBe('receptionne')
  })
})
