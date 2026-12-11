import { describe, test } from 'node:test'
import { expect } from './expect'
import { needProgress, needRemaining, type Need } from '../src/shared/types'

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
  status: 'ouverte',
  committed: 0,
  received: 0,
  createdAt: 0,
  updatedAt: 0,
}

describe('Règles d’affichage des besoins', () => {
  test('la progression est un pourcentage borné', () => {
    expect(needProgress(baseNeed)).toBe(0)
    expect(needProgress({ ...baseNeed, received: 25 })).toBe(25)
    expect(needProgress({ ...baseNeed, received: 140 })).toBe(100)
    expect(needProgress({ ...baseNeed, quantity: 0, received: 10 })).toBe(0)
    expect(needProgress({ ...baseNeed, received: 33.4 })).toBe(33)
  })

  test('le reste à couvrir ne devient jamais négatif', () => {
    expect(needRemaining(baseNeed)).toBe(100)
    expect(needRemaining({ ...baseNeed, committed: 60 })).toBe(40)
    expect(needRemaining({ ...baseNeed, committed: 130 })).toBe(0)
  })
})
