import { before, describe, test } from 'node:test'
import { api } from '../src/server/api'
import { hashPassword } from '../src/server/auth'
import { insertId } from '../src/server/db'
import { expect } from './expect'

type CallOptions = {
  method?: 'GET' | 'POST' | 'PATCH'
  body?: unknown
  cookie?: string | null
  origin?: string | null
  contentType?: string
}

const call = async (path: string, options: CallOptions = {}) => {
  const headers: Record<string, string> = {}
  if (options.body !== undefined)
    headers['Content-Type'] = options.contentType ?? 'application/json'
  if (options.cookie) headers.Cookie = options.cookie
  headers.Origin = options.origin === null ? '' : (options.origin ?? 'http://localhost')
  if (!headers.Origin) delete headers.Origin
  const response = await api.request(`http://localhost${path}`, {
    method: options.method ?? 'GET',
    headers,
    body:
      options.body === undefined
        ? undefined
        : typeof options.body === 'string'
          ? options.body
          : JSON.stringify(options.body),
  })
  const text = await response.text()
  let body: any = text
  try {
    body = JSON.parse(text)
  } catch {
    /* binary or CSV answer */
  }
  const setCookie = response.headers.get('set-cookie')
  const match = setCookie ? /ms_session=[^;]*/.exec(setCookie) : null
  return {
    status: response.status,
    body,
    text,
    headers: response.headers,
    cookie: match ? match[0] : null,
  }
}

const raw = (path: string, cookie: string) =>
  api.request(`http://localhost${path}`, { headers: { Cookie: cookie } })

let counter = 0
const unique = (prefix: string) => `${prefix}${++counter}@features.ma`
const PASSWORD = 'Password123'

async function insertUser(options: {
  role: 'donateur' | 'structure' | 'admin' | 'logistique'
  status?: 'actif' | 'en_attente'
  region?: string
  city?: string
  name?: string
  email?: string
  perimetre?: string
}) {
  const email = options.email ?? unique(options.role)
  const id = await insertId(
    `INSERT INTO users (role, org_type, display_name, organisation, email, password_hash, phone, region, city, perimetre, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?)`,
    [
      options.role,
      options.role === 'structure' ? 'etablissement' : null,
      options.name ?? `Compte ${counter}`,
      options.name ?? 'Organisation test',
      email,
      await hashPassword(PASSWORD),
      options.region ?? 'Casablanca-Settat',
      options.city ?? 'Casablanca',
      options.perimetre ?? '',
      options.status ?? 'actif',
      Date.now(),
    ],
  )
  return { id, email }
}

async function login(email: string): Promise<string> {
  const response = await call('/api/auth/login', {
    method: 'POST',
    body: { email, password: PASSWORD },
  })
  expect(response.status).toBe(200)
  return response.cookie!
}

async function makeUser(
  role: 'donateur' | 'structure' | 'logistique',
  region = 'Casablanca-Settat',
) {
  const user = await insertUser({
    role,
    region,
    city: region === 'Casablanca-Settat' ? 'Casablanca' : 'Chichaoua',
    name: `Profil ${counter}`,
  })
  return { ...user, cookie: await login(user.email) }
}

async function createNeed(
  cookie: string,
  overrides: Partial<{
    title: string
    categoryId: string
    quantity: number
    region: string
    city: string
    priority: string
  }> = {},
) {
  const response = await call('/api/needs', {
    method: 'POST',
    cookie,
    body: {
      title: overrides.title ?? `Besoin ${counter}`,
      description: 'Demande de test.',
      categoryId: overrides.categoryId ?? 'fournitures',
      quantity: overrides.quantity ?? 100,
      region: overrides.region ?? 'Casablanca-Settat',
      city: overrides.city ?? 'Casablanca',
      ...(overrides.priority === undefined ? {} : { priority: overrides.priority }),
    },
  })
  expect(response.status).toBe(201)
  return response.body.need as { id: number; title: string; quantity: number; ownerId: number }
}

async function createDonation(
  cookie: string,
  overrides: { needId?: number | null; categoryId?: string; quantity?: number } = {},
) {
  const response = await call('/api/donations', {
    method: 'POST',
    cookie,
    body: {
      item: `Matériel ${counter}`,
      quantity: overrides.quantity ?? 10,
      categoryId: overrides.categoryId ?? 'fournitures',
      needId: overrides.needId ?? null,
      note: '',
    },
  })
  expect(response.status).toBe(201)
  return response.body.donation as { id: number }
}

async function assign(cookie: string, donationId: number, needId: number, quantity: number) {
  return call(`/api/donations/${donationId}/affectations`, {
    method: 'POST',
    cookie,
    body: { needId, quantity, note: '' },
  })
}

let adminCookie = ''
let logisticsCookie = ''
let structure = { id: 0, email: '', cookie: '' }
let donor = { id: 0, email: '', cookie: '' }

before(async () => {
  const admin = await insertUser({
    role: 'admin',
    email: 'supervision@features.ma',
    name: 'Supervision',
  })
  adminCookie = await login(admin.email)
  const logistics = await insertUser({
    role: 'logistique',
    email: 'logistique@features.ma',
    name: 'Logistique',
  })
  logisticsCookie = await login(logistics.email)
  structure = await makeUser('structure', 'Marrakech-Safi')
  donor = await makeUser('donateur', 'Marrakech-Safi')
})

// ---------------------------------------------------------------------------
// 24–25 — espace public : carte et référentiels
// ---------------------------------------------------------------------------

describe('carte interactive publique', () => {
  // Scénario 24
  test('la carte est publique et agrège les besoins par région', async () => {
    const referentials = await call('/api/referentials')
    expect(referentials.status).toBe(200)
    expect(referentials.body.categories).toHaveLength(6)
    expect(referentials.body.regions).toHaveLength(12)
    expect(referentials.body.priorities.map((entry: any) => entry.id)).toEqual([
      'basse',
      'normale',
      'haute',
      'urgente',
    ])
    expect(referentials.body.actions).toContain('recevoir')

    await createNeed(structure.cookie, {
      categoryId: 'livres',
      quantity: 40,
      region: 'Marrakech-Safi',
      city: 'Chichaoua',
    })
    const response = await call('/api/map')
    expect(response.status).toBe(200)
    const entry = response.body.regions.find(
      (row: { region: string }) => row.region === 'Marrakech-Safi',
    )
    expect(entry).toBeTruthy()
    expect(entry.lat).toBeGreaterThan(30)
    expect(entry.lng).toBeLessThan(0)
    expect(entry.requested).toBeGreaterThanOrEqual(40)
    expect(entry.byCategory.livres).toBeGreaterThanOrEqual(40)
    expect(entry.open).toBeGreaterThanOrEqual(1)
  })

  // Scénario 25
  test('le filtre par catégorie restreint la carte, une catégorie inconnue est ignorée', async () => {
    const response = await call('/api/map?category=livres')
    expect(response.status).toBe(200)
    expect(response.body.category).toBe('livres')
    for (const region of response.body.regions) {
      for (const id of Object.keys(region.byCategory)) expect(id).toBe('livres')
    }
    const unknown = await call('/api/map?category=inconnue')
    expect(unknown.status).toBe(200)
    expect(unknown.body.category).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// 26 — recommandations
// ---------------------------------------------------------------------------

describe('recommandations', () => {
  // Scénario 26
  test('un donateur reçoit des demandes notées, la structure ne voit que les siennes', async () => {
    const local = await createNeed(structure.cookie, {
      title: 'Demande locale explicite',
      categoryId: 'papeterie',
      quantity: 200,
      region: 'Marrakech-Safi',
      city: 'Chichaoua',
    })
    const remoteStructure = await makeUser('structure', 'Dakhla-Oued Ed-Dahab')
    const remote = await createNeed(remoteStructure.cookie, {
      title: 'Demande lointaine explicite',
      categoryId: 'papeterie',
      quantity: 200,
      region: 'Dakhla-Oued Ed-Dahab',
      city: 'Dakhla',
    })

    const response = await call('/api/recommendations', { cookie: donor.cookie })
    expect(response.status).toBe(200)
    expect(response.body.originRegion).toBe('Marrakech-Safi')
    expect(Array.isArray(response.body.suggestions)).toBe(true)
    expect(response.body.suggestions.length).toBeLessThanOrEqual(6)
    for (const suggestion of response.body.suggestions) {
      expect(suggestion.score).toBeGreaterThanOrEqual(0)
      expect(suggestion.score).toBeLessThanOrEqual(100)
      expect(suggestion.remaining).toBeGreaterThan(0)
      expect(suggestion.reasons.length).toBeGreaterThan(0)
    }
    const ids = response.body.suggestions.map((entry: { need: { id: number } }) => entry.need.id)
    const localIndex = ids.indexOf(local.id)
    const remoteIndex = ids.indexOf(remote.id)
    if (localIndex !== -1 && remoteIndex !== -1) expect(localIndex).toBeLessThan(remoteIndex)
    expect(response.body.suggestions[0].need.region).toBe('Marrakech-Safi')

    const own = await createNeed(structure.cookie, { categoryId: 'papeterie', quantity: 30 })
    const ownResponse = await call('/api/recommendations', { cookie: structure.cookie })
    expect(ownResponse.status).toBe(200)
    expect(ownResponse.body.suggestions.length).toBeGreaterThan(0)
    for (const suggestion of ownResponse.body.suggestions) {
      expect(suggestion.need.ownerId).toBe(structure.id)
    }
    expect(ownResponse.body.suggestions.map((entry: any) => entry.need.id)).toContain(own.id)
  })
})

// ---------------------------------------------------------------------------
// 27 — notifications
// ---------------------------------------------------------------------------

describe('notifications', () => {
  // Scénario 27
  test('compte, validation, affectation : chaque partie est notifiée, la lecture reste privée', async () => {
    const adminBefore = await call('/api/notifications', { cookie: adminCookie })
    const registered = await call('/api/auth/register', {
      method: 'POST',
      body: {
        accountType: 'association',
        displayName: 'Association nouvelle',
        organisation: 'Association des montagnes',
        email: unique('nouvelle-structure'),
        region: 'Souss-Massa',
        city: 'Taroudant',
        password: PASSWORD,
      },
    })
    expect(registered.status).toBe(201)
    const adminAfter = await call('/api/notifications', { cookie: adminCookie })
    expect(adminAfter.body.unread).toBeGreaterThan(adminBefore.body.unread)
    expect(adminAfter.body.notifications[0].kind).toBe('compte')
    expect(adminAfter.body.notifications[0].title).toContain('valider')

    const donorFeed = await call('/api/notifications', { cookie: donor.cookie })
    expect(donorFeed.status).toBe(200)
    for (const item of donorFeed.body.notifications) {
      expect(item.title).not.toContain('Nouvelle structure')
    }

    const pendingId = (await call('/api/admin/users?status=en_attente', { cookie: adminCookie })).body.users.find(
      (user: any) => user.email === registered.body.user.email,
    ).id
    const pendingCookie = registered.cookie!
    const pendingBefore = await call('/api/notifications', { cookie: pendingCookie })
    const validated = await call(`/api/admin/users/${pendingId}/status`, {
      method: 'POST',
      cookie: adminCookie,
      body: { status: 'actif' },
    })
    expect(validated.status).toBe(200)
    const pendingAfter = await call('/api/notifications', { cookie: pendingCookie })
    expect(pendingAfter.body.unread).toBe(pendingBefore.body.unread + 1)
    expect(pendingAfter.body.notifications[0].title).toContain('validé')
    expect(pendingAfter.body.notifications[0].readAt).toBeNull()

    const need = await createNeed(structure.cookie, { title: 'Cycle notifié', quantity: 10 })
    const donation = await createDonation(donor.cookie, { needId: need.id, quantity: 10 })
    const structureBefore = await call('/api/notifications', { cookie: structure.cookie })
    expect(structureBefore.body.notifications[0].title).toContain('proposition de don')
    const donorBefore = await call('/api/notifications', { cookie: donor.cookie })

    const assigned = await assign(adminCookie, donation.id, need.id, 10)
    expect(assigned.status).toBe(201)
    const structureAfter = await call('/api/notifications', { cookie: structure.cookie })
    expect(structureAfter.body.unread).toBe(structureBefore.body.unread + 1)
    expect(structureAfter.body.notifications[0].title).toContain('affectation')
    const donorAfter = await call('/api/notifications', { cookie: donor.cookie })
    expect(donorAfter.body.unread).toBe(donorBefore.body.unread + 1)

    const donorNotificationId = donorAfter.body.notifications[0].id as number
    const foreign = await call(`/api/notifications/${donorNotificationId}/read`, {
      method: 'POST',
      cookie: structure.cookie,
      body: {},
    })
    expect(foreign.status).toBe(200)
    expect((await call('/api/notifications', { cookie: donor.cookie })).body.unread).toBe(
      donorAfter.body.unread,
    )

    const readOne = await call(`/api/notifications/${donorNotificationId}/read`, {
      method: 'POST',
      cookie: donor.cookie,
      body: {},
    })
    expect(readOne.status).toBe(200)
    expect(readOne.body.unread).toBe(donorAfter.body.unread - 1)

    const structureUnread = (await call('/api/notifications', { cookie: structure.cookie })).body.unread
    const readAll = await call('/api/notifications/read', {
      method: 'POST',
      cookie: donor.cookie,
      body: {},
    })
    expect(readAll.status).toBe(200)
    expect(readAll.body.unread).toBe(0)
    expect((await call('/api/notifications', { cookie: structure.cookie })).body.unread).toBe(
      structureUnread,
    )
  })
})

// ---------------------------------------------------------------------------
// 28 — optimisation de l'affectation
// ---------------------------------------------------------------------------

describe('optimisation de l’affectation', () => {
  // Scénario 28
  test('le plan est réservé à l’admin, l’application crée des affectations en attente', async () => {
    expect((await call('/api/admin/allocations', { cookie: donor.cookie })).status).toBe(403)
    expect(
      (
        await call('/api/admin/allocations/apply', {
          method: 'POST',
          cookie: structure.cookie,
          body: {},
        })
      ).status,
    ).toBe(403)

    const need = await createNeed(structure.cookie, {
      title: 'Besoin optimisé',
      categoryId: 'cartables',
      quantity: 12,
      region: 'Marrakech-Safi',
      city: 'Chichaoua',
    })
    const donation = await createDonation(donor.cookie, {
      categoryId: 'cartables',
      quantity: 12,
      needId: need.id,
    })

    const preview = await call('/api/admin/allocations', { cookie: adminCookie })
    expect(preview.status).toBe(200)
    const proposal = preview.body.plan.proposals.find(
      (entry: { donationId: number }) => entry.donationId === donation.id,
    )
    expect(proposal).toBeTruthy()
    expect(proposal.needId).toBe(need.id)
    expect(proposal.quantity).toBe(12)
    expect(proposal.needPriority).toBe('normale')
    expect(proposal.reasons.length).toBeGreaterThan(0)

    const applied = await call('/api/admin/allocations/apply', {
      method: 'POST',
      cookie: adminCookie,
      body: {},
    })
    expect(applied.status).toBe(200)
    expect(applied.body.applied).toBeGreaterThanOrEqual(1)

    const affectations = await call('/api/affectations', { cookie: adminCookie })
    const created = affectations.body.affectations.find(
      (entry: any) =>
        entry.donationId === donation.id &&
        entry.needId === need.id &&
        entry.status === 'en_attente_acceptation',
    )
    expect(created).toBeTruthy()
    expect(created.quantityProposed).toBe(12)
    expect(created.note).toContain('optimisée')

    const after = await call('/api/admin/allocations', { cookie: adminCookie })
    const stillThere = after.body.plan.proposals.some(
      (entry: { donationId: number; needId: number }) =>
        entry.donationId === donation.id && entry.needId === need.id,
    )
    expect(stillThere).toBe(false)

    const history = await call(`/api/donations/${donation.id}/history`, { cookie: donor.cookie })
    const operation = history.body.operations.find((entry: any) => entry.type === 'affectation')
    expect(operation).toBeTruthy()
    expect(operation.note).toContain('optimisée')
    expect(operation.affectationId).toBe(created.id)
  })
})

// ---------------------------------------------------------------------------
// 29 — sécurité transverse
// ---------------------------------------------------------------------------

describe('sécurité', () => {
  // Scénario 29
  test('origine, format, champs inconnus, valeurs hors bornes et injection SQL', async () => {
    const actor = await makeUser('structure')
    const body = {
      title: 'Requête de test',
      categoryId: 'livres',
      quantity: 2,
      region: 'Oriental',
      city: 'Oujda',
    }
    expect(
      (
        await call('/api/needs', {
          method: 'POST',
          cookie: actor.cookie,
          origin: 'https://attaquant.test',
          body,
        })
      ).status,
    ).toBe(403)
    expect(
      (await call('/api/needs', { method: 'POST', cookie: actor.cookie, origin: null, body })).status,
    ).toBe(403)
    expect(
      (
        await call('/api/needs', {
          method: 'POST',
          cookie: actor.cookie,
          contentType: 'text/plain',
          body: JSON.stringify(body),
        })
      ).status,
    ).toBe(415)
    expect(
      (
        await call('/api/needs', {
          method: 'POST',
          cookie: actor.cookie,
          body: { ...body, ownerId: 1 },
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await call('/api/needs', {
          method: 'POST',
          cookie: actor.cookie,
          body: { ...body, categoryId: 'voitures' },
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await call('/api/needs', {
          method: 'POST',
          cookie: actor.cookie,
          body: { ...body, quantity: -3 },
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await call('/api/needs', {
          method: 'POST',
          cookie: actor.cookie,
          body: 'pas du json',
        })
      ).status,
    ).toBe(400)

    const payload = "'; DROP TABLE users; --"
    const created = await call('/api/needs', {
      method: 'POST',
      cookie: actor.cookie,
      body: { ...body, title: payload },
    })
    expect(created.status).toBe(201)
    expect(created.body.need.title).toBe(payload)
    const users = await call('/api/admin/users', { cookie: adminCookie })
    expect(users.status).toBe(200)
    expect(users.body.users.length).toBeGreaterThan(0)
    void logisticsCookie
  })
})

// ---------------------------------------------------------------------------
// 30 — concurrence
// ---------------------------------------------------------------------------

describe('concurrence', () => {
  // Scénario 30
  test('deux affectations simultanées ne dépassent jamais la quantité disponible', async () => {
    const need = await createNeed(structure.cookie, {
      title: 'Besoin concurrent',
      quantity: 10,
      region: 'Marrakech-Safi',
      city: 'Chichaoua',
    })
    const donation = await createDonation(donor.cookie, { quantity: 10, needId: need.id })
    const [first, second] = await Promise.all([
      assign(adminCookie, donation.id, need.id, 10),
      assign(adminCookie, donation.id, need.id, 10),
    ])
    const statuses = [first.status, second.status].sort((a, b) => a - b)
    expect(statuses).toEqual([201, 400])

    const listed = await call('/api/donations?mine=1', { cookie: donor.cookie })
    const row = listed.body.donations.find((entry: any) => entry.id === donation.id)
    expect(row.reservedQuantity).toBe(10)
    expect(row.availableQuantity).toBe(0)
    const needState = await call(`/api/needs/${need.id}`)
    expect(needState.body.need.reserved).toBe(10)
  })
})

void raw
