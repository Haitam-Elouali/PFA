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
    status: 'ouverte',
    committed: 0,
    received: 0,
    createdAt: Date.now() - 10 * DAY,
    updatedAt: Date.now() - 10 * DAY,
    ...overrides,
  }
}

function donation(overrides: Partial<Donation> = {}): Donation {
  const quantity = overrides.quantity ?? 40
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
    acceptedQuantity: quantity,
    affectedQuantity: 0,
    receivedQuantity: 0,
    status: 'accepte',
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

describe('score de recommandation', () => {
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

  test('un besoin presque couvert est moins prioritaire qu’un besoin intact', () => {
    const nearlyDone = scoreNeedForDonor(need({ committed: 90 }), 'Marrakech-Safi')
    const untouched = scoreNeedForDonor(need({ committed: 0 }), 'Marrakech-Safi')
    expect(untouched.score).toBeGreaterThan(nearlyDone.score)
    expect(remainingOf(need({ committed: 90 }))).toBe(10)
  })

  test('le score reste borné à 100 et les raisons sont explicites', () => {
    const result = scoreNeedForDonor(
      need({ createdAt: Date.now() - 120 * DAY, quantity: 10 }),
      'Marrakech-Safi',
    )
    expect(result.score).toBeLessThanOrEqual(100)
    expect(result.reasons.length).toBeGreaterThanOrEqual(2)
  })

  test('la priorité augmente avec l’ancienneté de la demande', () => {
    const recent = needPriority(need({ createdAt: Date.now() - DAY }))
    const old = needPriority(need({ createdAt: Date.now() - 60 * DAY }))
    expect(old).toBeGreaterThan(recent)
    expect(old).toBeLessThanOrEqual(1)
  })
})

describe('optimisation de l’affectation', () => {
  test('un don accepté est proposé sur une demande compatible', () => {
    const plan = buildAllocationPlan([donation()], [need({ quantity: 100 })])
    expect(plan.proposals).toHaveLength(1)
    expect(plan.proposals[0]!.needId).toBe(1)
    expect(plan.proposals[0]!.quantity).toBe(40)
    expect(plan.coveredUnits).toBe(40)
    expect(plan.proposals[0]!.reasons.length).toBeGreaterThan(0)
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

  test('une demande sans reste à couvrir écarte le don avec un motif', () => {
    const plan = buildAllocationPlan(
      [donation()],
      [need({ quantity: 100, committed: 100 })],
    )
    expect(plan.proposals).toHaveLength(0)
    expect(plan.unmatched[0]!.reason).toContain('couvertes')
  })

  test('les catégories différentes ne sont jamais rapprochées', () => {
    const plan = buildAllocationPlan(
      [donation({ categoryId: 'informatique' })],
      [need({ categoryId: 'livres' })],
    )
    expect(plan.proposals).toHaveLength(0)
    expect(plan.unmatched[0]!.reason).toContain('même catégorie')
  })

  test('un don non accepté, refusé ou déjà affecté n’entre pas dans le plan', () => {
    const plan = buildAllocationPlan(
      [
        donation({ status: 'propose' }),
        donation({ id: 2, status: 'refuse' }),
        donation({ id: 3, affectedQuantity: 40 }),
      ],
      [need()],
    )
    expect(plan.proposals).toHaveLength(0)
    expect(plan.unmatched).toHaveLength(0)
  })

  test('un don accepté peut être réparti entre plusieurs demandes', () => {
    const plan = buildAllocationPlan(
      [donation({ quantity: 60 })],
      [
        need({ id: 1, quantity: 30 }),
        need({ id: 2, quantity: 20, categoryId: 'fournitures' }),
      ],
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

  test('la demande la plus urgente est servie en premier', () => {
    const plan = buildAllocationPlan(
      [donation({ id: 1, quantity: 20 })],
      [
        need({ id: 7, quantity: 100, committed: 92, createdAt: Date.now() - DAY }),
        need({ id: 8, quantity: 100, committed: 0, createdAt: Date.now() - 40 * DAY }),
      ],
    )
    expect(plan.proposals[0]!.needId).toBe(8)
  })
})
