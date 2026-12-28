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

type CallResult = { status: number; body: any; cookie: string | null }

async function call(path: string, options: CallOptions = {}): Promise<CallResult> {
  const headers: Record<string, string> = {}
  if (options.body !== undefined)
    headers['Content-Type'] = options.contentType ?? 'application/json'
  if (options.cookie) headers.Cookie = options.cookie
  if (options.origin !== undefined) {
    if (options.origin !== null) headers.Origin = options.origin
  } else {
    headers.Origin = 'http://localhost'
  }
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
    /* non-JSON response */
  }
  const setCookie = response.headers.get('set-cookie')
  const match = setCookie ? /ms_session=[^;]*/.exec(setCookie) : null
  return { status: response.status, body, cookie: match ? match[0] : null }
}

async function download(path: string, cookie: string) {
  return api.request(`http://localhost${path}`, { headers: { Cookie: cookie } })
}

let counter = 0
const uniqueEmail = (prefix: string) => `${prefix}${++counter}@test.ma`

const PASSWORD = 'Password123'

async function insertUser(options: {
  role: 'donateur' | 'structure' | 'admin' | 'logistique'
  status?: 'actif' | 'en_attente'
  orgType?: 'etablissement' | 'association' | null
  email?: string
  name?: string
  city?: string
  region?: string
  perimetre?: string
}) {
  const email = options.email ?? uniqueEmail(options.role)
  const hash = await hashPassword(PASSWORD)
  const id = await insertId(
    `INSERT INTO users (role, org_type, display_name, organisation, email, password_hash, phone, region, city, perimetre, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?)`,
    [
      options.role,
      options.orgType ?? (options.role === 'structure' ? 'etablissement' : null),
      options.name ?? `Compte ${counter}`,
      options.name ?? 'Organisation test',
      email,
      hash,
      options.region ?? 'Casablanca-Settat',
      options.city ?? 'Casablanca',
      options.perimetre ?? '',
      options.status ?? 'actif',
      Date.now(),
    ],
  )
  return { id, email }
}

async function login(email: string, password = PASSWORD): Promise<string> {
  const response = await call('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  })
  expect(response.status).toBe(200)
  expect(response.cookie).toBeTruthy()
  return response.cookie!
}

async function makeStructure(
  options: { status?: 'actif' | 'en_attente'; region?: string; city?: string } = {},
) {
  const user = await insertUser({
    role: 'structure',
    orgType: 'etablissement',
    status: options.status ?? 'actif',
    region: options.region,
    city: options.city,
    name: `École ${counter}`,
  })
  return { ...user, cookie: await login(user.email) }
}

async function makeDonor(region = 'Casablanca-Settat') {
  const user = await insertUser({ role: 'donateur', region })
  return { ...user, cookie: await login(user.email) }
}

async function makeLogistics(perimetre = 'national') {
  const user = await insertUser({
    role: 'logistique',
    name: `Logistique ${counter}`,
    perimetre,
  })
  return { ...user, cookie: await login(user.email) }
}

let adminCookie = ''
let adminId = 0
let logisticsCookie = ''

before(async () => {
  const admin = await insertUser({
    role: 'admin',
    email: 'admin@test.ma',
    name: 'Administration test',
  })
  adminId = admin.id
  adminCookie = await login('admin@test.ma')
  const logistics = await insertUser({
    role: 'logistique',
    email: 'logistique@test.ma',
    name: 'Logistique test',
    perimetre: 'national',
  })
  logisticsCookie = await login(logistics.email)
})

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
      title: overrides.title ?? 'Cahiers pour la classe',
      description: 'Demande de test',
      categoryId: overrides.categoryId ?? 'fournitures',
      quantity: overrides.quantity ?? 100,
      region: overrides.region ?? 'Marrakech-Safi',
      city: overrides.city ?? 'Chichaoua',
      ...(overrides.priority === undefined ? {} : { priority: overrides.priority }),
    },
  })
  expect(response.status).toBe(201)
  return response.body.need as { id: number; quantity: number; status: string }
}

async function proposeDonation(
  cookie: string,
  body: Partial<{ item: string; quantity: number; categoryId: string; needId: number | null; note: string }> = {},
) {
  return call('/api/donations', {
    method: 'POST',
    cookie,
    body: {
      item: body.item ?? 'Cahiers 200 pages',
      quantity: body.quantity ?? 10,
      categoryId: body.categoryId ?? 'fournitures',
      needId: body.needId ?? null,
      note: body.note ?? '',
    },
  })
}

const assign = (cookie: string, donationId: number, needId: number, quantity: number, note = '') =>
  call(`/api/donations/${donationId}/affectations`, {
    method: 'POST',
    cookie,
    body: { needId, quantity, note },
  })

const decide = (
  cookie: string,
  affectationId: number,
  decision: 'accepter' | 'refuser',
  extra: { quantityAccepted?: number; note?: string } = {},
) =>
  call(`/api/affectations/${affectationId}/decision`, {
    method: 'POST',
    cookie,
    body: { decision, ...extra },
  })

const cancel = (cookie: string, affectationId: number, note = '') =>
  call(`/api/affectations/${affectationId}/cancel`, {
    method: 'POST',
    cookie,
    body: { note },
  })

const collect = (cookie: string, affectationId: number, location = 'Casablanca', note = '') =>
  call(`/api/affectations/${affectationId}/collect`, {
    method: 'POST',
    cookie,
    body: { location, note },
  })

const distribute = (cookie: string, affectationId: number, location = 'Chichaoua', note = '') =>
  call(`/api/affectations/${affectationId}/distribute`, {
    method: 'POST',
    cookie,
    body: { location, note },
  })

const receive = (cookie: string, affectationId: number, quantityReceived: number, note = '') =>
  call(`/api/affectations/${affectationId}/receive`, {
    method: 'POST',
    cookie,
    body: { quantityReceived, note },
  })

const withdraw = (cookie: string, donationId: number, quantity: number, note = '') =>
  call(`/api/donations/${donationId}/withdraw`, {
    method: 'POST',
    cookie,
    body: { quantity, note },
  })

const needById = async (id: number) => (await call(`/api/needs/${id}`)).body.need
const donationById = async (cookie: string, id: number) => {
  const response = await call('/api/donations', { cookie })
  return response.body.donations.find((entry: any) => entry.id === id)
}

/** Creates a donation and an affectation, then accepts it: ready for logistics. */
async function acceptedFlow(
  structureCookie: string,
  donorCookie: string,
  quantity = 10,
  place: { region?: string; city?: string } = {},
) {
  const need = await createNeed(structureCookie, { quantity, ...place })
  const donation = await proposeDonation(donorCookie, { quantity, needId: need.id })
  const donationId = donation.body.donation.id as number
  const assigned = await assign(adminCookie, donationId, need.id, quantity)
  expect(assigned.status).toBe(201)
  const affectationId = assigned.body.affectation.id as number
  expect((await decide(structureCookie, affectationId, 'accepter')).status).toBe(200)
  return { need, donationId, affectationId }
}

// ---------------------------------------------------------------------------
// Module 1 — utilisateurs, rôles et validation
// ---------------------------------------------------------------------------

describe('Module 1 — gestion des utilisateurs', () => {
  // Scénario 1
  test('un visiteur anonyme lit les données publiques et rien d’autre', async () => {
    const session = await call('/api/session')
    expect(session.status).toBe(200)
    expect(session.body.user).toBeNull()
    for (const path of ['/api/needs', '/api/map', '/api/referentials']) {
      expect((await call(path)).status).toBe(200)
    }
    for (const path of [
      '/api/donations',
      '/api/affectations',
      '/api/stats',
      '/api/history',
      '/api/me',
      '/api/notifications',
      '/api/recommendations',
      '/api/admin/users',
      '/api/reports/donations',
      '/api/reports/synthesis',
    ]) {
      const response = await call(path)
      expect(response.status).toBe(401)
      expect(response.body.error).toBeTruthy()
    }
  })

  // Scénario 2
  test('l’inscription donateur est active, la structure reste en attente', async () => {
    const email = uniqueEmail('donateur')
    const donor = await call('/api/auth/register', {
      method: 'POST',
      body: {
        accountType: 'donateur',
        displayName: 'Salma Idrissi',
        organisation: 'Idrissi Textile',
        email,
        phone: '0600000000',
        region: 'Casablanca-Settat',
        city: 'Casablanca',
        password: PASSWORD,
      },
    })
    expect(donor.status).toBe(201)
    expect(donor.body.user.role).toBe('donateur')
    expect(donor.body.user.status).toBe('actif')
    expect(donor.cookie).toBeTruthy()
    expect((await call('/api/me', { cookie: donor.cookie! })).body.user.email).toBe(email)

    const structureEmail = uniqueEmail('structure')
    const structure = await call('/api/auth/register', {
      method: 'POST',
      body: {
        accountType: 'association',
        displayName: 'Hassan Ouarzazi',
        organisation: 'Association Horizon',
        email: structureEmail,
        region: 'Souss-Massa',
        city: 'Taroudant',
        password: PASSWORD,
      },
    })
    expect(structure.status).toBe(201)
    expect(structure.body.user.role).toBe('structure')
    expect(structure.body.user.status).toBe('en_attente')
    const blocked = await call('/api/needs', {
      method: 'POST',
      cookie: structure.cookie!,
      body: {
        title: 'Demande bloquée',
        categoryId: 'livres',
        quantity: 5,
        region: 'Souss-Massa',
        city: 'Taroudant',
      },
    })
    expect(blocked.status).toBe(403)
  })

  // Scénario 3
  test('seul l’administrateur valide une structure, qui peut alors publier', async () => {
    const structure = await makeStructure({ status: 'en_attente', region: 'Souss-Massa', city: 'Taroudant' })
    const other = await makeStructure({ status: 'en_attente' })
    expect(
      (
        await call(`/api/admin/users/${other.id}/status`, {
          method: 'POST',
          cookie: structure.cookie,
          body: { status: 'actif' },
        })
      ).status,
    ).toBe(403)
    const validated = await call(`/api/admin/users/${other.id}/status`, {
      method: 'POST',
      cookie: adminCookie,
      body: { status: 'actif' },
    })
    expect(validated.status).toBe(200)
    expect(validated.body.user.status).toBe('actif')
    const allowed = await call('/api/needs', {
      method: 'POST',
      cookie: other.cookie,
      body: {
        title: 'Demande après validation',
        categoryId: 'livres',
        quantity: 12,
        region: 'Souss-Massa',
        city: 'Taroudant',
      },
    })
    expect(allowed.status).toBe(201)
  })

  // Scénario 4
  test('inscriptions validées, doublon refusé, mauvais mot de passe et déconnexion', async () => {
    const base = {
      accountType: 'donateur',
      displayName: 'Test Invalide',
      region: 'Oriental',
      city: 'Oujda',
      password: PASSWORD,
    }
    expect(
      (await call('/api/auth/register', { method: 'POST', body: { ...base, email: 'pas-un-email' } })).status,
    ).toBe(400)
    expect(
      (
        await call('/api/auth/register', {
          method: 'POST',
          body: { ...base, email: uniqueEmail('court'), password: 'abc' },
        })
      ).status,
    ).toBe(400)
    const email = uniqueEmail('double')
    expect((await call('/api/auth/register', { method: 'POST', body: { ...base, email } })).status).toBe(201)
    expect((await call('/api/auth/register', { method: 'POST', body: { ...base, email } })).status).toBe(409)
    expect(
      (
        await call('/api/auth/login', {
          method: 'POST',
          body: { email, password: 'MauvaisMotDePasse' },
        })
      ).status,
    ).toBe(401)

    const donor = await makeDonor()
    expect((await call('/api/me', { cookie: donor.cookie })).status).toBe(200)
    const logout = await call('/api/auth/logout', { method: 'POST', cookie: donor.cookie, body: {} })
    expect(logout.status).toBe(200)
    expect((await call('/api/me', { cookie: donor.cookie })).status).toBe(401)
  })

  // Scénario 5
  test('l’administrateur attribue les rôles métier sans jamais créer d’administrateur', async () => {
    const donor = await makeDonor()
    const promotion = await call(`/api/admin/users/${donor.id}/role`, {
      method: 'POST',
      cookie: adminCookie,
      body: { role: 'logistique', perimetre: 'Oriental, Marrakech-Safi' },
    })
    expect(promotion.status).toBe(200)
    expect(promotion.body.user.role).toBe('logistique')
    expect(promotion.body.user.perimetre).toBe('Oriental,Marrakech-Safi')
    expect(promotion.body.user.status).toBe('actif')

    const badPerimetre = await call(`/api/admin/users/${donor.id}/role`, {
      method: 'POST',
      cookie: adminCookie,
      body: { role: 'logistique', perimetre: 'Région inventée' },
    })
    expect(badPerimetre.status).toBe(400)

    const own = await call(`/api/admin/users/${adminId}/role`, {
      method: 'POST',
      cookie: adminCookie,
      body: { role: 'donateur' },
    })
    expect(own.status).toBe(400)

    const secondAdmin = await insertUser({ role: 'admin', name: 'Second administrateur' })
    const targetAdmin = await call(`/api/admin/users/${secondAdmin.id}/role`, {
      method: 'POST',
      cookie: adminCookie,
      body: { role: 'donateur' },
    })
    expect(targetAdmin.status).toBe(403)

    const other = await makeDonor()
    expect(
      (
        await call(`/api/admin/users/${other.id}/role`, {
          method: 'POST',
          cookie: other.cookie,
          body: { role: 'donateur' },
        })
      ).status,
    ).toBe(403)

    const toStructure = await call(`/api/admin/users/${other.id}/role`, {
      method: 'POST',
      cookie: adminCookie,
      body: { role: 'structure' },
    })
    expect(toStructure.status).toBe(200)
    expect(toStructure.body.user.role).toBe('structure')
    expect(toStructure.body.user.status).toBe('en_attente')

    const visitor = await insertUser({ role: 'donateur' })
    const invalidRole = await call(`/api/admin/users/${visitor.id}/role`, {
      method: 'POST',
      cookie: adminCookie,
      body: { role: 'admin' },
    })
    expect(invalidRole.status).toBe(400)
  })
})

// ---------------------------------------------------------------------------
// Module 2 — besoins
// ---------------------------------------------------------------------------

describe('Module 2 — gestion des besoins', () => {
  // Scénario 6
  test('publication d’un besoin priorisé et filtrage public', async () => {
    const structure = await makeStructure({ region: 'Rabat-Salé-Kénitra', city: 'Kénitra' })
    const first = await createNeed(structure.cookie, {
      title: 'Manuels de physique',
      categoryId: 'livres',
      quantity: 40,
      region: 'Rabat-Salé-Kénitra',
      city: 'Kénitra',
      priority: 'urgente',
    })
    const second = await createNeed(structure.cookie, {
      title: 'Ordinateurs portables',
      categoryId: 'informatique',
      quantity: 6,
      region: 'Oriental',
      city: 'Oujda',
    })

    const byRegion = await call('/api/needs?region=Rabat-Sal%C3%A9-K%C3%A9nitra')
    const regionIds = byRegion.body.needs.map((need: { id: number }) => need.id)
    expect(regionIds).toContain(first.id)
    expect(regionIds).not.toContain(second.id)

    const byCategory = await call('/api/needs?category=informatique')
    expect(byCategory.body.needs.every((need: any) => need.categoryId === 'informatique')).toBe(true)

    const byPriority = await call('/api/needs?priority=urgente')
    expect(byPriority.body.needs.every((need: any) => need.priority === 'urgente')).toBe(true)
    expect(byPriority.body.needs.map((need: any) => need.id)).toContain(first.id)

    const bySearch = await call('/api/needs?q=physique')
    expect(bySearch.body.needs[0].title).toContain('physique')
    expect((await call(`/api/needs/${first.id}`)).body.need.priority).toBe('urgente')

    const invalidPriority = await call('/api/needs', {
      method: 'POST',
      cookie: structure.cookie,
      body: {
        title: 'Priorité invalide',
        categoryId: 'livres',
        quantity: 2,
        region: 'Oriental',
        city: 'Oujda',
        priority: 'extrême',
      },
    })
    expect(invalidPriority.status).toBe(400)

    const donor = await makeDonor()
    const forbidden = await call('/api/needs', {
      method: 'POST',
      cookie: donor.cookie,
      body: {
        title: 'Demande donateur',
        categoryId: 'livres',
        quantity: 3,
        region: 'Oriental',
        city: 'Oujda',
      },
    })
    expect(forbidden.status).toBe(403)
  })

  // Scénario 7
  test('un besoin n’appartient qu’à sa structure', async () => {
    const owner = await makeStructure()
    const intruder = await makeStructure()
    const need = await createNeed(owner.cookie, { quantity: 20 })
    const payload = {
      title: 'Détournement',
      categoryId: 'livres',
      quantity: 1,
      region: 'Oriental',
      city: 'Oujda',
    }
    expect(
      (await call(`/api/needs/${need.id}`, { method: 'PATCH', cookie: intruder.cookie, body: payload })).status,
    ).toBe(403)
    expect(
      (
        await call(`/api/needs/${need.id}/status`, {
          method: 'PATCH',
          cookie: intruder.cookie,
          body: { status: 'cloturee' },
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await call(`/api/needs/${need.id}`, {
          method: 'PATCH',
          cookie: adminCookie,
          body: payload,
        })
      ).status,
    ).toBe(403)

    const owned = await call(`/api/needs/${need.id}`, {
      method: 'PATCH',
      cookie: owner.cookie,
      body: {
        title: 'Demande mise à jour',
        categoryId: 'fournitures',
        quantity: 25,
        region: 'Marrakech-Safi',
        city: 'Chichaoua',
        priority: 'haute',
      },
    })
    expect(owned.status).toBe(200)
    expect(owned.body.need.priority).toBe('haute')
    expect(owned.body.need.quantity).toBe(25)
  })

  // Scénario 8
  test('la quantité ne descend pas sous les engagements et satisfaite n’est pas manuelle', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 30 })
    const donation = await proposeDonation(donor.cookie, { quantity: 10, needId: need.id })
    const assigned = await assign(adminCookie, donation.body.donation.id, need.id, 10)
    expect(assigned.status).toBe(201)

    const tooSmall = await call(`/api/needs/${need.id}`, {
      method: 'PATCH',
      cookie: structure.cookie,
      body: {
        title: 'Demande ajustée',
        categoryId: 'fournitures',
        quantity: 5,
        region: 'Marrakech-Safi',
        city: 'Chichaoua',
      },
    })
    expect(tooSmall.status).toBe(400)

    const manual = await call(`/api/needs/${need.id}/status`, {
      method: 'PATCH',
      cookie: structure.cookie,
      body: { status: 'satisfaite' },
    })
    expect(manual.status).toBe(400)

    const valid = await call(`/api/needs/${need.id}`, {
      method: 'PATCH',
      cookie: structure.cookie,
      body: {
        title: 'Demande ajustée',
        categoryId: 'fournitures',
        quantity: 12,
        region: 'Marrakech-Safi',
        city: 'Chichaoua',
      },
    })
    expect(valid.status).toBe(200)
    expect(valid.body.need.quantity).toBe(12)
  })

  // Scénario 9
  test('satisfaite est calculée par le serveur, la clôture reste un choix de la structure', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 20 })
    const donation = await proposeDonation(donor.cookie, { quantity: 20, needId: need.id })
    const assigned = await assign(adminCookie, donation.body.donation.id, need.id, 20)
    expect((await decide(structure.cookie, assigned.body.affectation.id, 'accepter')).status).toBe(200)

    const satisfied = await needById(need.id)
    expect(satisfied.status).toBe('satisfaite')
    expect(satisfied.committed).toBe(20)
    expect(satisfied.reserved).toBe(0)

    const raised = await call(`/api/needs/${need.id}`, {
      method: 'PATCH',
      cookie: structure.cookie,
      body: {
        title: 'Demande élargie',
        categoryId: 'fournitures',
        quantity: 30,
        region: 'Marrakech-Safi',
        city: 'Chichaoua',
      },
    })
    expect(raised.status).toBe(200)
    expect(raised.body.need.status).toBe('ouverte')

    const closed = await call(`/api/needs/${need.id}/status`, {
      method: 'PATCH',
      cookie: structure.cookie,
      body: { status: 'cloturee' },
    })
    expect(closed.status).toBe(200)
    expect(closed.body.need.status).toBe('cloturee')

    const reopened = await call(`/api/needs/${need.id}/status`, {
      method: 'PATCH',
      cookie: structure.cookie,
      body: { status: 'ouverte' },
    })
    expect(reopened.status).toBe(200)
    expect(reopened.body.need.status).toBe('ouverte')
  })
})

// ---------------------------------------------------------------------------
// Module 3 — dons et affectations
// ---------------------------------------------------------------------------

describe('Module 3 — dons et affectations', () => {
  // Scénario 10
  test('la proposition de don reste une proposition, le besoin souhaité est une indication', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 15 })
    const response = await proposeDonation(donor.cookie, { quantity: 40, needId: need.id })
    expect(response.status).toBe(201)
    const donation = response.body.donation
    expect(donation.status).toBe('propose')
    expect(donation.needId).toBe(need.id)
    expect(donation.affectations).toHaveLength(0)
    expect(donation.reservedQuantity).toBe(0)
    expect(donation.availableQuantity).toBe(40)
    expect((await needById(need.id)).reserved).toBe(0)

    const unlinked = await proposeDonation(donor.cookie, { quantity: 5, categoryId: 'papeterie' })
    expect(unlinked.status).toBe(201)
    expect(unlinked.body.donation.needId).toBeNull()
  })

  // Scénario 11
  test('contrôles de la proposition : rôle, besoin clôturé, besoin inconnu', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    expect((await proposeDonation(structure.cookie, { quantity: 5 })).status).toBe(403)
    expect((await proposeDonation(adminCookie, { quantity: 5 })).status).toBe(403)

    const closedNeed = await createNeed(structure.cookie, { quantity: 10 })
    await call(`/api/needs/${closedNeed.id}/status`, {
      method: 'PATCH',
      cookie: structure.cookie,
      body: { status: 'cloturee' },
    })
    expect((await proposeDonation(donor.cookie, { quantity: 5, needId: closedNeed.id })).status).toBe(400)
    expect((await proposeDonation(donor.cookie, { quantity: 5, needId: 999999 })).status).toBe(404)
    expect((await proposeDonation(donor.cookie, { quantity: 0 })).status).toBe(400)
    expect((await proposeDonation(donor.cookie, { quantity: 5, categoryId: 'voitures' })).status).toBe(400)
  })

  // Scénario 12
  test('l’admin crée l’affectation, les quantités sont réservées sans être engagées', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 20 })
    const donationId = (await proposeDonation(donor.cookie, { quantity: 20, needId: need.id })).body.donation.id

    expect((await assign(donor.cookie, donationId, need.id, 5)).status).toBe(403)
    expect((await assign(structure.cookie, donationId, need.id, 5)).status).toBe(403)
    expect((await assign(logisticsCookie, donationId, need.id, 5)).status).toBe(403)

    const assigned = await assign(adminCookie, donationId, need.id, 12)
    expect(assigned.status).toBe(201)
    expect(assigned.body.affectation.status).toBe('en_attente_acceptation')
    expect(assigned.body.affectation.quantityProposed).toBe(12)
    expect(assigned.body.affectation.quantityAccepted).toBeNull()
    expect(assigned.body.affectation.adminId).toBe(adminId)
    expect(assigned.body.donation.reservedQuantity).toBe(12)
    expect(assigned.body.donation.acceptedQuantity).toBe(0)
    expect(assigned.body.donation.availableQuantity).toBe(8)
    expect(assigned.body.donation.status).toBe('en_attente_acceptation')

    const needState = await needById(need.id)
    expect(needState.reserved).toBe(12)
    expect(needState.committed).toBe(0)
  })

  // Scénario 13
  test('l’affectation respecte la catégorie, la demande ouverte et les deux plafonds', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const otherCategory = await createNeed(structure.cookie, { categoryId: 'livres', quantity: 30 })
    const closed = await createNeed(structure.cookie, { quantity: 30 })
    await call(`/api/needs/${closed.id}/status`, {
      method: 'PATCH',
      cookie: structure.cookie,
      body: { status: 'cloturee' },
    })
    const big = await createNeed(structure.cookie, { quantity: 30 })
    const small = await createNeed(structure.cookie, { quantity: 5 })
    const donationId = (await proposeDonation(donor.cookie, { quantity: 10 })).body.donation.id

    expect((await assign(adminCookie, donationId, otherCategory.id, 5)).status).toBe(400)
    expect((await assign(adminCookie, donationId, closed.id, 5)).status).toBe(409)
    expect((await assign(adminCookie, donationId, big.id, 11)).status).toBe(400)
    expect((await assign(adminCookie, donationId, small.id, 6)).status).toBe(400)
    expect((await assign(adminCookie, donationId, big.id, 0)).status).toBe(400)
    expect((await assign(adminCookie, donationId, 999999, 1)).status).toBe(404)
    expect((await assign(adminCookie, 999999, big.id, 1)).status).toBe(404)
    expect((await assign(adminCookie, donationId, small.id, 5)).status).toBe(201)
    expect((await needById(small.id)).reserved).toBe(5)
  })

  // Scénario 14
  test('la structure accepte tout ou partie, le reste non accepté est libéré', async () => {
    const structure = await makeStructure()
    const other = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 20 })
    const donationId = (await proposeDonation(donor.cookie, { quantity: 15, needId: need.id })).body.donation.id
    const assigned = await assign(adminCookie, donationId, need.id, 15)
    const affectationId = assigned.body.affectation.id

    expect((await decide(other.cookie, affectationId, 'accepter')).status).toBe(403)
    expect((await decide(donor.cookie, affectationId, 'accepter')).status).toBe(403)
    expect((await decide(adminCookie, affectationId, 'accepter')).status).toBe(403)
    expect((await decide(structure.cookie, affectationId, 'accepter', { quantityAccepted: 16 })).status).toBe(400)

    const accepted = await decide(structure.cookie, affectationId, 'accepter', { quantityAccepted: 10 })
    expect(accepted.status).toBe(200)
    expect(accepted.body.affectation.status).toBe('acceptee')
    expect(accepted.body.affectation.quantityAccepted).toBe(10)
    expect(accepted.body.affectation.dateAcceptation).not.toBeNull()
    expect(accepted.body.donation.reservedQuantity).toBe(0)
    expect(accepted.body.donation.acceptedQuantity).toBe(10)
    expect(accepted.body.donation.availableQuantity).toBe(5)
    expect(accepted.body.donation.status).toBe('accepte')

    const needState = await needById(need.id)
    expect(needState.reserved).toBe(0)
    expect(needState.committed).toBe(10)

    expect((await decide(structure.cookie, affectationId, 'accepter')).status).toBe(409)
  })

  // Scénario 15
  test('refus et annulation libèrent les quantités, une seule décision par affectation', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 10 })
    const donationId = (await proposeDonation(donor.cookie, { quantity: 10, needId: need.id })).body.donation.id

    const first = await assign(adminCookie, donationId, need.id, 10)
    const refused = await decide(structure.cookie, first.body.affectation.id, 'refuser', { note: 'Trop usagé.' })
    expect(refused.status).toBe(200)
    expect(refused.body.affectation.status).toBe('refusee')
    expect(refused.body.affectation.note).toBe('Trop usagé.')
    expect(refused.body.donation.availableQuantity).toBe(10)
    expect(refused.body.donation.reservedQuantity).toBe(0)
    expect(refused.body.donation.status).toBe('refuse')
    expect((await needById(need.id)).reserved).toBe(0)
    expect((await decide(structure.cookie, first.body.affectation.id, 'accepter')).status).toBe(409)

    const second = await assign(adminCookie, donationId, need.id, 10)
    expect((await cancel(structure.cookie, second.body.affectation.id)).status).toBe(403)
    expect((await cancel(donor.cookie, second.body.affectation.id)).status).toBe(403)
    const cancelled = await cancel(adminCookie, second.body.affectation.id, 'Réattribution prévue.')
    expect(cancelled.status).toBe(200)
    expect(cancelled.body.affectation.status).toBe('annulee')
    expect(cancelled.body.donation.availableQuantity).toBe(10)
    expect(cancelled.body.donation.status).toBe('refuse')
    expect((await cancel(adminCookie, second.body.affectation.id)).status).toBe(409)

    const third = await assign(adminCookie, donationId, need.id, 10)
    await decide(structure.cookie, third.body.affectation.id, 'accepter')
    expect((await cancel(adminCookie, third.body.affectation.id)).status).toBe(409)
  })

  // Scénario 16
  test('le donateur retire uniquement ses quantités libres', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 10 })

    const free = await proposeDonation(donor.cookie, { quantity: 10 })
    const freeId = free.body.donation.id
    expect((await withdraw(structure.cookie, freeId, 3)).status).toBe(403)
    expect((await withdraw(adminCookie, freeId, 3)).status).toBe(403)
    const partial = await withdraw(donor.cookie, freeId, 3, 'Stock réduit.')
    expect(partial.status).toBe(200)
    expect(partial.body.donation.withdrawnQuantity).toBe(3)
    expect(partial.body.donation.availableQuantity).toBe(7)
    expect(partial.body.donation.status).toBe('propose')
    expect((await withdraw(donor.cookie, freeId, 8)).status).toBe(400)
    const total = await withdraw(donor.cookie, freeId, 7)
    expect(total.status).toBe(200)
    expect(total.body.donation.availableQuantity).toBe(0)
    expect(total.body.donation.status).toBe('retire')
    expect((await withdraw(donor.cookie, freeId, 1)).status).toBe(400)

    const reserved = await proposeDonation(donor.cookie, { quantity: 10, needId: need.id })
    const reservedId = reserved.body.donation.id
    expect((await assign(adminCookie, reservedId, need.id, 6)).status).toBe(201)
    expect((await withdraw(donor.cookie, reservedId, 5)).status).toBe(400)
    const allowed = await withdraw(donor.cookie, reservedId, 4)
    expect(allowed.status).toBe(200)
    expect(allowed.body.donation.withdrawnQuantity).toBe(4)
    expect(allowed.body.donation.reservedQuantity).toBe(6)
    expect(allowed.body.donation.availableQuantity).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// Module 4 — collecte, distribution et réception
// ---------------------------------------------------------------------------

describe('Module 4 — collecte, distribution et réception', () => {
  // Scénario 17
  test('cycle complet : acceptation, collecte, distribution, réception et historique', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 25 })
    const donationId = (await proposeDonation(donor.cookie, { quantity: 25, needId: need.id })).body.donation.id
    const assigned = await assign(adminCookie, donationId, need.id, 25)
    const affectationId = assigned.body.affectation.id
    expect((await decide(structure.cookie, affectationId, 'accepter', { note: 'Don accepté.' })).status).toBe(200)

    const collected = await collect(logisticsCookie, affectationId, 'Casablanca')
    expect(collected.status).toBe(200)
    expect(collected.body.affectation.status).toBe('en_cours_collecte')
    expect(collected.body.affectation.dateCollecte).not.toBeNull()

    const distributed = await distribute(logisticsCookie, affectationId, 'Chichaoua')
    expect(distributed.status).toBe(200)
    expect(distributed.body.affectation.status).toBe('distribuee')
    expect(distributed.body.affectation.dateDistribution).not.toBeNull()

    const received = await receive(structure.cookie, affectationId, 25, '25 unités vérifiées.')
    expect(received.status).toBe(200)
    expect(received.body.affectation.status).toBe('reception_confirmee')
    expect(received.body.affectation.quantityReceived).toBe(25)
    expect(received.body.affectation.dateReception).not.toBeNull()
    expect(received.body.donation.status).toBe('receptionne')
    expect(received.body.donation.receivedQuantity).toBe(25)
    expect(received.body.donation.receivedAt).not.toBeNull()

    const needState = await needById(need.id)
    expect(needState.received).toBe(25)
    expect(needState.committed).toBe(25)
    expect(needState.status).toBe('satisfaite')

    const history = await call(`/api/donations/${donationId}/history`, { cookie: donor.cookie })
    expect(history.status).toBe(200)
    expect(history.body.operations.map((operation: any) => operation.type)).toEqual([
      'proposition',
      'affectation',
      'acceptation',
      'collecte',
      'distribution',
      'reception',
    ])
  })

  // Scénario 18
  test('les étapes ne se sautent pas et chaque rôle reste à sa place', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 10 })
    const donationId = (await proposeDonation(donor.cookie, { quantity: 10, needId: need.id })).body.donation.id
    const affectationId = (await assign(adminCookie, donationId, need.id, 10)).body.affectation.id

    expect((await collect(logisticsCookie, affectationId)).status).toBe(409)
    expect((await collect(adminCookie, affectationId)).status).toBe(403)
    expect((await collect(structure.cookie, affectationId)).status).toBe(403)
    expect((await receive(structure.cookie, affectationId, 10)).status).toBe(409)
    expect((await distribute(logisticsCookie, affectationId)).status).toBe(409)

    expect((await decide(structure.cookie, affectationId, 'accepter')).status).toBe(200)
    expect((await collect(donor.cookie, affectationId)).status).toBe(403)
    expect((await distribute(logisticsCookie, affectationId)).status).toBe(409)
    expect((await receive(structure.cookie, affectationId, 10)).status).toBe(409)
    expect((await collect(logisticsCookie, affectationId)).status).toBe(200)
    expect((await collect(logisticsCookie, affectationId)).status).toBe(409)
    expect((await receive(structure.cookie, affectationId, 10)).status).toBe(409)
    expect((await distribute(logisticsCookie, affectationId)).status).toBe(200)
    expect((await distribute(logisticsCookie, affectationId)).status).toBe(409)

    const collectedAgain = await collect(logisticsCookie, affectationId)
    expect(collectedAgain.status).toBe(409)
  })

  // Scénario 19
  test('réception unique, bornée, partielle motivée et réservée à la structure propriétaire', async () => {
    const structure = await makeStructure()
    const other = await makeStructure()
    const donor = await makeDonor()
    const { affectationId } = await acceptedFlow(structure.cookie, donor.cookie, 10)
    await collect(logisticsCookie, affectationId)
    await distribute(logisticsCookie, affectationId)

    expect((await receive(other.cookie, affectationId, 10)).status).toBe(403)
    expect((await receive(donor.cookie, affectationId, 10)).status).toBe(403)
    expect((await receive(logisticsCookie, affectationId, 10)).status).toBe(403)
    expect((await receive(adminCookie, affectationId, 10)).status).toBe(403)
    expect((await receive(structure.cookie, affectationId, 11)).status).toBe(400)
    expect((await receive(structure.cookie, affectationId, -1)).status).toBe(400)
    expect((await receive(structure.cookie, affectationId, 4)).status).toBe(400)

    const partial = await receive(structure.cookie, affectationId, 4, 'Il manque 6 unités.')
    expect(partial.status).toBe(200)
    expect(partial.body.affectation.status).toBe('reception_partielle')
    expect(partial.body.affectation.quantityReceived).toBe(4)
    expect(partial.body.affectation.noteReception).toBe('Il manque 6 unités.')
    expect(partial.body.donation.status).toBe('reception_partielle')
    expect(partial.body.donation.receivedQuantity).toBe(4)
    expect(partial.body.donation.receivedAt).not.toBeNull()
    expect((await receive(structure.cookie, affectationId, 10)).status).toBe(409)

    const full = await acceptedFlow(structure.cookie, donor.cookie, 10)
    await collect(logisticsCookie, full.affectationId)
    await distribute(logisticsCookie, full.affectationId)
    const confirmed = await receive(structure.cookie, full.affectationId, 10)
    expect(confirmed.status).toBe(200)
    expect(confirmed.body.affectation.status).toBe('reception_confirmee')
    expect(confirmed.body.donation.status).toBe('receptionne')
  })

  // Scénario 20
  test('le responsable logistique ne sort pas de son périmètre régional', async () => {
    const structure = await makeStructure({ region: 'Marrakech-Safi', city: 'Chichaoua' })
    const donor = await makeDonor()
    const { affectationId } = await acceptedFlow(structure.cookie, donor.cookie, 8)

    const outside = await makeLogistics('Oriental')
    const inside = await makeLogistics('Marrakech-Safi')
    expect((await collect(outside.cookie, affectationId)).status).toBe(403)
    expect((await distribute(outside.cookie, affectationId)).status).toBe(403)
    expect((await collect(inside.cookie, affectationId)).status).toBe(200)
    expect((await collect(outside.cookie, affectationId)).status).toBe(403)
    expect((await distribute(inside.cookie, affectationId)).status).toBe(200)
    expect((await receive(structure.cookie, affectationId, 8)).status).toBe(200)

    const orientalStructure = await makeStructure({ region: 'Oriental', city: 'Oujda' })
    const second = await acceptedFlow(orientalStructure.cookie, donor.cookie, 4, {
      region: 'Oriental',
      city: 'Oujda',
    })
    expect((await collect(outside.cookie, second.affectationId, 'Oujda')).status).toBe(200)
    expect((await collect(logisticsCookie, second.affectationId, 'Oujda')).status).toBe(409)
  })
})

// ---------------------------------------------------------------------------
// Module 5 — tableau de bord, reçus, exports
// ---------------------------------------------------------------------------

describe('Module 5 — tableau de bord, reçus et exports', () => {
  // Scénario 21
  test('les statistiques suivent le périmètre de chaque rôle', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const { need, affectationId } = await acceptedFlow(structure.cookie, donor.cookie, 8)
    await collect(logisticsCookie, affectationId)
    await distribute(logisticsCookie, affectationId)
    await receive(structure.cookie, affectationId, 8)
    await makeStructure({ status: 'en_attente' })

    const structureStats = await call('/api/stats', { cookie: structure.cookie })
    expect(structureStats.status).toBe(200)
    expect(structureStats.body.stats.receivedQuantity).toBeGreaterThanOrEqual(8)
    expect(structureStats.body.stats.byStructure).toHaveLength(1)
    expect(structureStats.body.stats.byStructure[0].ownerId).toBe(structure.id)
    expect(structureStats.body.stats.pendingAccounts).toBe(0)

    const donorStats = await call('/api/stats', { cookie: donor.cookie })
    expect(donorStats.body.stats.donorsCount).toBe(1)
    expect(donorStats.body.stats.receivedQuantity).toBeGreaterThanOrEqual(8)
    expect(donorStats.body.stats.pendingAccounts).toBe(0)
    expect(
      donorStats.body.stats.byCategory.every((entry: any) => entry.quantity > 0),
    ).toBe(true)

    const adminStats = await call('/api/stats', { cookie: adminCookie })
    expect(adminStats.body.stats.donorsCount).toBeGreaterThanOrEqual(donorStats.body.stats.donorsCount)
    expect(adminStats.body.stats.pendingAccounts).toBeGreaterThanOrEqual(1)
    expect(adminStats.body.stats.receivedQuantity).toBeGreaterThanOrEqual(8)
    expect(Array.isArray(adminStats.body.stats.byRegion)).toBe(true)
    expect(adminStats.body.stats.recent.length).toBeGreaterThan(0)
    void need
  })

  // Scénario 22
  test('le reçu PDF reste privé et n’existe qu’après la réception', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 5 })
    const donationId = (await proposeDonation(donor.cookie, { quantity: 5, needId: need.id })).body.donation.id
    const affectationId = (await assign(adminCookie, donationId, need.id, 5)).body.affectation.id
    await decide(structure.cookie, affectationId, 'accepter')

    expect((await call(`/api/donations/${donationId}/receipt`, { cookie: donor.cookie })).status).toBe(409)

    await collect(logisticsCookie, affectationId)
    await distribute(logisticsCookie, affectationId)
    expect((await receive(structure.cookie, affectationId, 5)).status).toBe(200)

    const receipt = await download(`/api/donations/${donationId}/receipt`, donor.cookie)
    expect(receipt.status).toBe(200)
    expect(receipt.headers.get('content-type')).toBe('application/pdf')
    expect(receipt.headers.get('content-disposition')).toContain('recu-')
    const bytes = new Uint8Array(await receipt.arrayBuffer())
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    expect(bytes.byteLength).toBeGreaterThan(1000)

    expect((await call(`/api/donations/${donationId}/receipt`, { cookie: adminCookie })).status).toBe(200)
    expect((await call(`/api/donations/${donationId}/receipt`, { cookie: structure.cookie })).status).toBe(403)
    const stranger = await makeDonor()
    expect((await call(`/api/donations/${donationId}/receipt`, { cookie: stranger.cookie })).status).toBe(403)
    expect((await call(`/api/donations/${donationId}/receipt`)).status).toBe(401)
  })

  // Scénario 23
  test('les exports globaux sont réservés à l’administrateur', async () => {
    const donor = await makeDonor()
    const structure = await makeStructure()
    for (const cookie of [donor.cookie, structure.cookie, logisticsCookie]) {
      expect((await call('/api/reports/donations', { cookie })).status).toBe(403)
      expect((await call('/api/reports/synthesis', { cookie })).status).toBe(403)
    }
    expect((await call('/api/reports/donations')).status).toBe(401)
    expect((await call('/api/reports/synthesis')).status).toBe(401)

    const csv = await download('/api/reports/donations', adminCookie)
    expect(csv.status).toBe(200)
    expect(csv.headers.get('content-type')).toContain('text/csv')
    const bytes = new Uint8Array(await csv.arrayBuffer())
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf])
    const text = new TextDecoder().decode(bytes)
    expect(text).toContain('N° de don')
    expect(text.trim().split(/\r?\n/).length).toBeGreaterThan(1)

    const synthesisCsv = await download('/api/reports/synthesis?format=csv', adminCookie)
    expect(synthesisCsv.status).toBe(200)
    const synthesisText = await synthesisCsv.text()
    expect(synthesisText).toContain('Synthèse')
    expect(synthesisText).toContain('Région')

    const synthesisPdf = await download('/api/reports/synthesis?format=pdf', adminCookie)
    expect(synthesisPdf.status).toBe(200)
    expect(synthesisPdf.headers.get('content-type')).toBe('application/pdf')
    const pdfBytes = new Uint8Array(await synthesisPdf.arrayBuffer())
    expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe('%PDF-')

    expect((await call('/api/reports/synthesis?format=xls', { cookie: adminCookie })).status).toBe(400)
  })
})

// ---------------------------------------------------------------------------
// Module 6 — réaffectation, statut global, périmètre vide et journal
// ---------------------------------------------------------------------------

describe('Module 6 — réaffectation, statut global et intégrité du journal', () => {
  // Scénario 31
  test('refus total puis réaffectation totale des mêmes unités', async () => {
    const first = await makeStructure()
    const second = await makeStructure()
    const donor = await makeDonor()
    const needA = await createNeed(first.cookie, { quantity: 60 })
    const needB = await createNeed(second.cookie, { quantity: 100 })
    const donationId = (await proposeDonation(donor.cookie, { quantity: 100, needId: needA.id })).body
      .donation.id

    const assigned = await assign(adminCookie, donationId, needA.id, 60)
    expect(assigned.status).toBe(201)
    const refused = await decide(first.cookie, assigned.body.affectation.id, 'refuser', {
      note: 'Quantité trop importante.',
    })
    expect(refused.status).toBe(200)
    expect(refused.body.donation.status).toBe('refuse')
    expect(refused.body.donation.reservedQuantity).toBe(0)
    expect(refused.body.donation.acceptedQuantity).toBe(0)
    expect(refused.body.donation.availableQuantity).toBe(100)

    const plan = await call('/api/admin/allocations', { cookie: adminCookie })
    expect(
      plan.body.plan.proposals.some(
        (entry: { donationId: number }) => entry.donationId === donationId,
      ),
    ).toBe(true)

    const reassigned = await assign(adminCookie, donationId, needB.id, 100)
    expect(reassigned.status).toBe(201)
    expect(reassigned.body.donation.availableQuantity).toBe(0)
    expect(reassigned.body.donation.reservedQuantity).toBe(100)
    expect(reassigned.body.donation.status).toBe('en_attente_acceptation')
  })

  // Scénario 32
  test('acceptation partielle : le reliquat est libéré et réaffectable', async () => {
    const first = await makeStructure()
    const second = await makeStructure()
    const donor = await makeDonor()
    const needA = await createNeed(first.cookie, { quantity: 80 })
    const needB = await createNeed(second.cookie, { quantity: 50 })
    const donationId = (await proposeDonation(donor.cookie, { quantity: 100 })).body.donation.id
    const assigned = await assign(adminCookie, donationId, needA.id, 80)
    const accepted = await decide(first.cookie, assigned.body.affectation.id, 'accepter', {
      quantityAccepted: 50,
    })
    expect(accepted.status).toBe(200)
    expect(accepted.body.affectation.quantityAccepted).toBe(50)
    expect(accepted.body.donation.reservedQuantity).toBe(0)
    expect(accepted.body.donation.acceptedQuantity).toBe(50)
    expect(accepted.body.donation.availableQuantity).toBe(50)
    expect(accepted.body.donation.status).toBe('accepte')

    const reassigned = await assign(adminCookie, donationId, needB.id, 50)
    expect(reassigned.status).toBe(201)
    expect(reassigned.body.donation.availableQuantity).toBe(0)
    expect(reassigned.body.donation.reservedQuantity).toBe(50)
  })

  // Scénario 33
  test('plusieurs affectations successives sur le même don', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const needA = await createNeed(structure.cookie, { quantity: 60 })
    const needB = await createNeed(structure.cookie, { quantity: 60 })
    const donationId = (await proposeDonation(donor.cookie, { quantity: 100 })).body.donation.id

    const first = await assign(adminCookie, donationId, needA.id, 40)
    const second = await assign(adminCookie, donationId, needB.id, 30)
    expect(second.status).toBe(201)
    expect(second.body.donation.reservedQuantity).toBe(70)
    expect(second.body.donation.availableQuantity).toBe(30)
    expect((await assign(adminCookie, donationId, needB.id, 31)).status).toBe(400)

    const cancelled = await cancel(adminCookie, first.body.affectation.id)
    expect(cancelled.status).toBe(200)
    expect(cancelled.body.donation.reservedQuantity).toBe(30)
    expect(cancelled.body.donation.availableQuantity).toBe(70)

    const third = await assign(adminCookie, donationId, needA.id, 25)
    expect(third.status).toBe(201)
    expect(third.body.donation.reservedQuantity).toBe(55)
    expect(third.body.donation.availableQuantity).toBe(45)
  })

  // Scénario 34
  test('don partiellement réceptionné avec du disponible : statut partiel puis complet', async () => {
    const structure = await makeStructure()
    const other = await makeStructure()
    const donor = await makeDonor()
    const needA = await createNeed(structure.cookie, { quantity: 60 })
    const needB = await createNeed(other.cookie, { quantity: 40 })
    const donationId = (await proposeDonation(donor.cookie, { quantity: 100 })).body.donation.id

    const first = await assign(adminCookie, donationId, needA.id, 60)
    await decide(structure.cookie, first.body.affectation.id, 'accepter')
    await collect(logisticsCookie, first.body.affectation.id)
    await distribute(logisticsCookie, first.body.affectation.id)
    const received = await receive(structure.cookie, first.body.affectation.id, 60)
    expect(received.status).toBe(200)
    expect(received.body.donation.receivedQuantity).toBe(60)
    expect(received.body.donation.availableQuantity).toBe(40)
    expect(received.body.donation.status).toBe('reception_partielle')

    const second = await assign(adminCookie, donationId, needB.id, 40)
    expect(second.status).toBe(201)
    expect(second.body.donation.status).toBe('reception_partielle')
    await decide(other.cookie, second.body.affectation.id, 'accepter')
    await collect(logisticsCookie, second.body.affectation.id)
    await distribute(logisticsCookie, second.body.affectation.id)
    const final = await receive(other.cookie, second.body.affectation.id, 40)
    expect(final.status).toBe(200)
    expect(final.body.donation.availableQuantity).toBe(0)
    expect(final.body.donation.reservedQuantity).toBe(0)
    expect(final.body.donation.receivedQuantity).toBe(100)
    expect(final.body.donation.status).toBe('receptionne')
  })

  // Scénario 35
  test('don avec affectations refusée et acceptée simultanément', async () => {
    const structure = await makeStructure()
    const other = await makeStructure()
    const donor = await makeDonor()
    const needA = await createNeed(structure.cookie, { quantity: 60 })
    const needB = await createNeed(other.cookie, { quantity: 40 })
    const donationId = (await proposeDonation(donor.cookie, { quantity: 100 })).body.donation.id
    const refusedAssignment = await assign(adminCookie, donationId, needA.id, 60)
    const acceptedAssignment = await assign(adminCookie, donationId, needB.id, 40)
    expect(acceptedAssignment.status).toBe(201)
    await decide(structure.cookie, refusedAssignment.body.affectation.id, 'refuser')
    const accepted = await decide(other.cookie, acceptedAssignment.body.affectation.id, 'accepter')
    expect(accepted.status).toBe(200)
    expect(accepted.body.donation.acceptedQuantity).toBe(40)
    expect(accepted.body.donation.reservedQuantity).toBe(0)
    expect(accepted.body.donation.availableQuantity).toBe(60)
    expect(accepted.body.donation.status).toBe('accepte')
  })

  // Scénario 36
  test('périmètre logistique vide : aucun accès implicite, accès direct refusé', async () => {
    const structure = await makeStructure({ region: 'Marrakech-Safi', city: 'Chichaoua' })
    const donor = await makeDonor()
    const { affectationId } = await acceptedFlow(structure.cookie, donor.cookie, 8)
    const empty = await makeLogistics('')

    expect((await call('/api/affectations', { cookie: empty.cookie })).body.affectations).toHaveLength(0)
    expect((await call('/api/needs', { cookie: empty.cookie })).body.needs).toHaveLength(0)
    expect((await call('/api/donations', { cookie: empty.cookie })).body.donations).toHaveLength(0)
    expect((await call('/api/history', { cookie: empty.cookie })).body.operations).toHaveLength(0)
    expect((await call(`/api/donations/${(await call('/api/affectations', { cookie: adminCookie })).body.affectations.find((entry: any) => entry.id === affectationId).donationId}/history`, { cookie: empty.cookie })).status).toBe(403)
    const stats = await call('/api/stats', { cookie: empty.cookie })
    expect(stats.body.stats.needsTotal).toBe(0)
    expect(stats.body.stats.donationsCount).toBe(0)
    expect((await collect(empty.cookie, affectationId)).status).toBe(403)
    expect((await distribute(empty.cookie, affectationId)).status).toBe(403)

    const regional = await makeLogistics('Oriental')
    const regionalAffectations = await call('/api/affectations', { cookie: regional.cookie })
    expect(regionalAffectations.body.affectations.every((entry: any) => entry.needRegion === 'Oriental')).toBe(true)
    expect(regionalAffectations.body.affectations.some((entry: any) => entry.id === affectationId)).toBe(false)
    expect((await collect(regional.cookie, affectationId)).status).toBe(403)
    const regionalStats = await call('/api/stats', { cookie: regional.cookie })
    expect(regionalStats.body.stats.byRegion.every((entry: any) => entry.region === 'Oriental')).toBe(true)

    const national = await makeLogistics('national')
    expect((await collect(national.cookie, affectationId)).status).toBe(200)
  })

  // Scénario 37
  test('le journal est append-only et garde ses références', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const { donationId, affectationId } = await acceptedFlow(structure.cookie, donor.cookie, 6)
    const history = await call(`/api/donations/${donationId}/history`, { cookie: donor.cookie })
    expect(history.body.operations.length).toBeGreaterThan(0)

    const { execute } = await import('../src/server/db')
    let updateFailed = false
    try {
      await execute("UPDATE operations SET note = 'modifié' WHERE donation_id = ?", [donationId])
    } catch {
      updateFailed = true
    }
    expect(updateFailed).toBe(true)

    let deleteFailed = false
    try {
      await execute('DELETE FROM operations WHERE donation_id = ?', [donationId])
    } catch {
      deleteFailed = true
    }
    expect(deleteFailed).toBe(true)

    let donationDeleteFailed = false
    try {
      await execute('DELETE FROM donations WHERE id = ?', [donationId])
    } catch {
      donationDeleteFailed = true
    }
    expect(donationDeleteFailed).toBe(true)

    let actorDeleteFailed = false
    try {
      await execute('DELETE FROM users WHERE id = ?', [adminId])
    } catch {
      actorDeleteFailed = true
    }
    expect(actorDeleteFailed).toBe(true)

    const after = await call(`/api/donations/${donationId}/history`, { cookie: donor.cookie })
    expect(after.body.operations.length).toBe(history.body.operations.length)
    expect(after.body.operations[0].note).toBe(history.body.operations[0].note)
    expect(after.body.operations.every((entry: any) => entry.actorName)).toBe(true)
    void affectationId
  })
})
