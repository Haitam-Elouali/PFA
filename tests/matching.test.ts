import { describe, test } from 'node:test'
import { expect } from './expect'
import {
  buildAllocationPlan,
  needPriority,
  regionDistance,
  remainingOf,
  scoreNeedForDonor,
} from '../src/server/matching'
import type { Donation, Need } from '../src/shared/types'

const DAY = 86_400_000

function need(overrides: Partial<Need> = {}): Need {
  return {
    id: 1,
    ownerId: 10,
    ownerName: 'École test',
    ownerOrg: 'École test',
    title: 'Cahiers',
    description: '',
    categoryId: 'fournitures',
    quantity: 100,
    region: 'Marrakech-Safi',
    city: 'Chichaoua',
    priority: 'normale',
    status: 'ouverte',
    committed: 0,
    reserved: 0,
    received: 0,
    createdAt: Date.now() - 10 * DAY,
    updatedAt: Date.now() - 10 * DAY,
    ...overrides,
  }
}

function donation(overrides: Partial<Donation> = {}): Donation {
  const quantity = overrides.quantity ?? 40
  const withdrawnQuantity = overrides.withdrawnQuantity ?? 0
  return {
    id: 1,
    donorId: 20,
    donorName: 'Donateur test',
    donorRegion: 'Casablanca-Settat',
    needId: null,
    needTitle: null,
    needOwnerId: null,
    needOwnerName: null,
    needRemaining: null,
    categoryId: 'fournitures',
    item: 'Cahiers 200 pages',
    quantity,
    withdrawnQuantity,
    reservedQuantity: 0,
    acceptedQuantity: 0,
    distributedQuantity: 0,
    receivedQuantity: 0,
    availableQuantity: quantity - withdrawnQuantity,
    status: 'propose',
    note: '',
    receivedAt: null,
    createdAt: Date.now() - 2 * DAY,
    updatedAt: Date.now() - 2 * DAY,
    affectations: [],
    ...overrides,
  }
}

describe('proximité géographique', () => {
  test('la même région est à zéro kilomètre', () => {
    expect(regionDistance('Marrakech-Safi', 'Marrakech-Safi')).toBe(0)
  })

  test('Casablanca est plus proche de Marrakech que de Dakhla', () => {
    const marrakech = regionDistance('Casablanca-Settat', 'Marrakech-Safi')
    const dakhla = regionDistance('Casablanca-Settat', 'Dakhla-Oued Ed-Dahab')
    expect(marrakech).toBeGreaterThan(100)
    expect(marrakech).toBeLessThan(dakhla)
  })

  test('une région inconnue retombe sur une distance pénalisante', () => {
    expect(regionDistance('Région inventée', 'Casablanca-Settat')).toBe(1500)
  })
})

describe('score de recommandation (50 + 30 + 20 = 100)', () => {
  test('une demande de la même région passe devant une demande lointaine', () => {
    const local = scoreNeedForDonor(need({ id: 1, region: 'Casablanca-Settat' }), 'Casablanca-Settat')
    const distant = scoreNeedForDonor(
      need({ id: 2, region: 'Dakhla-Oued Ed-Dahab' }),
      'Casablanca-Settat',
    )
    expect(local.score).toBeGreaterThan(distant.score)
    expect(local.distanceKm).toBe(0)
    expect(local.reasons.join(' ')).toContain('votre région')
  })

  test('les composantes totalisent réellement 100 points', () => {
    const now = Date.now()
    const perfect = scoreNeedForDonor(
      need({ id: 1, region: 'Marrakech-Safi', createdAt: now - 30 * DAY }),
      'Marrakech-Safi',
      now,
    )
    expect(perfect.score).toBe(100)
    const fresh = scoreNeedForDonor(
      need({ id: 2, region: 'Marrakech-Safi', createdAt: now }),
      'Marrakech-Safi',
      now,
    )
    expect(fresh.score).toBe(80)
    const covered = scoreNeedForDonor(
      need({ id: 3, region: 'Marrakech-Safi', committed: 50, createdAt: now }),
      'Marrakech-Safi',
      now,
    )
    expect(covered.score).toBe(55)
  })

  test('un besoin presque couvert est moins prioritaire qu’un besoin intact', () => {
    const nearlyDone = scoreNeedForDonor(need({ committed: 90 }), 'Marrakech-Safi')
    const untouched = scoreNeedForDonor(need({ committed: 0 }), 'Marrakech-Safi')
    expect(untouched.score).toBeGreaterThan(nearlyDone.score)
    expect(remainingOf(need({ committed: 90 }))).toBe(10)
  })

  test('une région inconnue ne donne aucun point de proximité', () => {
    const result = scoreNeedForDonor(
      need({ region: 'Région inventée', createdAt: Date.now() }),
      'Marrakech-Safi',
      Date.now(),
    )
    expect(result.score).toBe(50)
    expect(result.distanceKm).toBe(1500)
  })

  test('le score reste borné à 100 et les raisons sont explicites', () => {
    const result = scoreNeedForDonor(
      need({ createdAt: Date.now() - 120 * DAY, quantity: 10 }),
      'Marrakech-Safi',
    )
    expect(result.score).toBeLessThanOrEqual(100)
    expect(result.score).toBeGreaterThanOrEqual(0)
    expect(result.reasons.length).toBeGreaterThanOrEqual(2)
  })
})

describe('priorité du besoin (10 / 20 / 30 / 45 points)', () => {
  test('chaque niveau a son nombre de points', () => {
    expect(needPriority(need({ priority: 'basse' }))).toBe(10)
    expect(needPriority(need({ priority: 'normale' }))).toBe(20)
    expect(needPriority(need({ priority: 'haute' }))).toBe(30)
    expect(needPriority(need({ priority: 'urgente' }))).toBe(45)
  })
})

describe('optimisation de l’affectation (35 + 20 + 45 = 100)', () => {
  test('un don disponible est proposé sur une demande compatible', () => {
    const plan = buildAllocationPlan([donation()], [need({ quantity: 100 })])
    expect(plan.proposals).toHaveLength(1)
    expect(plan.proposals[0]!.needId).toBe(1)
    expect(plan.proposals[0]!.quantity).toBe(40)
    expect(plan.coveredUnits).toBe(40)
    expect(plan.proposals[0]!.score).toBeGreaterThan(0)
    expect(plan.proposals[0]!.score).toBeLessThanOrEqual(100)
    expect(plan.proposals[0]!.reasons.length).toBeGreaterThan(0)
  })

  test('les réservations en attente réduisent la capacité de la demande', () => {
    const plan = buildAllocationPlan(
      [donation({ quantity: 100 })],
      [need({ quantity: 100, reserved: 60 })],
    )
    expect(plan.proposals).toHaveLength(1)
    expect(plan.proposals[0]!.quantity).toBe(40)
  })

  test('un don plus grand que le reste à couvrir est affecté partiellement', () => {
    const plan = buildAllocationPlan(
      [donation({ quantity: 80 })],
      [need({ quantity: 100, committed: 60 })],
    )
    expect(plan.proposals).toHaveLength(1)
    expect(plan.proposals[0]!.quantity).toBe(40)
    expect(plan.coveredUnits).toBe(40)
  })

  test('une demande sans capacité écarte le don avec un motif', () => {
    const plan = buildAllocationPlan(
      [donation()],
      [need({ quantity: 100, committed: 100 })],
    )
    expect(plan.proposals).toHaveLength(0)
    expect(plan.unmatched[0]!.reason).toContain('même catégorie')
  })

  test('les catégories différentes ne sont jamais rapprochées', () => {
    const plan = buildAllocationPlan(
      [donation({ categoryId: 'informatique' })],
      [need({ categoryId: 'livres' })],
    )
    expect(plan.proposals).toHaveLength(0)
    expect(plan.unmatched[0]!.reason).toContain('même catégorie')
  })

  test('un don sans quantité disponible ou clôturé n’entre pas dans le plan', () => {
    const plan = buildAllocationPlan(
      [
        donation({ status: 'retire', availableQuantity: 0 }),
        donation({ id: 2, status: 'refuse', availableQuantity: 0 }),
        donation({ id: 3, availableQuantity: 0 }),
      ],
      [need()],
    )
    expect(plan.proposals).toHaveLength(0)
    expect(plan.unmatched).toHaveLength(0)
  })

  test('un don dont l’affectation a été refusée reste réaffectable', () => {
    const refused = donation({
      id: 9,
      quantity: 100,
      status: 'refuse',
      availableQuantity: 100,
    })
    const plan = buildAllocationPlan([refused], [need({ quantity: 60 })])
    expect(plan.proposals).toHaveLength(1)
    expect(plan.proposals[0]!.donationId).toBe(9)
    expect(plan.proposals[0]!.quantity).toBe(60)
    expect(plan.unmatched[0]!.quantity).toBe(40)
  })

  test('une demande clôturée est ignorée', () => {
    const plan = buildAllocationPlan([donation()], [need({ status: 'cloturee' })])
    expect(plan.proposals).toHaveLength(0)
    expect(plan.unmatched[0]!.reason).toContain('même catégorie')
  })

  test('un don peut être réparti entre plusieurs demandes', () => {
    const plan = buildAllocationPlan(
      [donation({ quantity: 60 })],
      [need({ id: 1, quantity: 30 }), need({ id: 2, quantity: 20 })],
    )
    expect(plan.proposals).toHaveLength(2)
    expect(plan.coveredUnits).toBe(50)
  })

  test('le plan ne dépasse jamais la capacité d’une demande', () => {
    const plan = buildAllocationPlan(
      [donation({ id: 1, quantity: 60 }), donation({ id: 2, quantity: 60 })],
      [need({ quantity: 60 })],
    )
    expect(plan.proposals).toHaveLength(1)
    expect(plan.coveredUnits).toBe(60)
  })

  test('la demande de priorité urgente est servie avant une demande de priorité basse', () => {
    const plan = buildAllocationPlan(
      [donation({ id: 1, quantity: 20 })],
      [
        need({ id: 7, quantity: 100, priority: 'basse', committed: 80 }),
        need({ id: 8, quantity: 100, priority: 'urgente' }),
      ],
    )
    expect(plan.proposals[0]!.needId).toBe(8)
    expect(plan.proposals[0]!.reasons.join(' ')).toContain('urgente')
  })

  test('la demande souhaitée par le donateur départage deux demandes équivalentes', () => {
    const plan = buildAllocationPlan(
      [donation({ id: 1, quantity: 10, needId: 2 })],
      [need({ id: 1, quantity: 10 }), need({ id: 2, quantity: 10 })],
    )
    expect(plan.proposals).toHaveLength(1)
    expect(plan.proposals[0]!.needId).toBe(2)
    expect(plan.proposals[0]!.reasons.join(' ')).toContain('souhaitée')
  })
})
