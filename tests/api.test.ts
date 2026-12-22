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
}) {
  const email = options.email ?? uniqueEmail(options.role)
  const hash = await hashPassword(PASSWORD)
  const id = await insertId(
    `INSERT INTO users (role, org_type, display_name, organisation, email, password_hash, phone, region, city, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)`,
    [
      options.role,
      options.orgType ?? null,
      options.name ?? `Compte ${counter}`,
      options.name ?? 'Organisation test',
      email,
      hash,
      options.region ?? 'Casablanca-Settat',
      options.city ?? 'Casablanca',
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

async function makeDonor() {
  const user = await insertUser({ role: 'donateur' })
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
    },
  })
  expect(response.status).toBe(201)
  return response.body.need as { id: number; quantity: number; status: string }
}

async function proposeDonation(
  cookie: string,
  body: Partial<{ item: string; quantity: number; categoryId: string; needId: number | null; note: string }>,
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

const act = (
  cookie: string,
  donationId: number,
  action: 'accepter' | 'refuser' | 'retirer' | 'collecter' | 'distribuer',
  extra: { location?: string; note?: string; acceptedQuantity?: number } = {},
) =>
  call(`/api/donations/${donationId}/action`, {
    method: 'POST',
    cookie,
    body: {
      action,
      location: extra.location ?? '',
      note: extra.note ?? '',
      ...(extra.acceptedQuantity === undefined ? {} : { acceptedQuantity: extra.acceptedQuantity }),
    },
  })

const assign = (cookie: string, donationId: number, needId: number, quantity: number) =>
  call(`/api/donations/${donationId}/affectations`, {
    method: 'POST',
    cookie,
    body: { needId, quantity, note: '' },
  })

const receive = (cookie: string, affectationId: number, quantityReceived: number, note = '') =>
  call(`/api/affectations/${affectationId}/receive`, {
    method: 'POST',
    cookie,
    body: { quantityReceived, note },
  })

// ---------------------------------------------------------------------------
// Module 1 — utilisateurs, rôles et validation
// ---------------------------------------------------------------------------

describe('Module 1 — gestion des utilisateurs', () => {
  test('une session anonyme n’accède à aucune donnée', async () => {
    const session = await call('/api/session')
    expect(session.status).toBe(200)
    expect(session.body.user).toBeNull()
    for (const path of ['/api/needs', '/api/donations', '/api/stats', '/api/history', '/api/me']) {
      const response = await call(path)
      expect(response.status).toBe(401)
      expect(response.body.error).toBeTruthy()
    }
  })

  test('l’inscription donateur crée un compte actif et ouvre la session', async () => {
    const email = uniqueEmail('donateur')
    const response = await call('/api/auth/register', {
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
    expect(response.status).toBe(201)
    expect(response.body.user.role).toBe('donateur')
    expect(response.body.user.status).toBe('actif')
    expect(response.cookie).toBeTruthy()

    const me = await call('/api/me', { cookie: response.cookie! })
    expect(me.status).toBe(200)
    expect(me.body.user.email).toBe(email)
  })

  test('un compte structure reste en attente et ne peut pas publier', async () => {
    const email = uniqueEmail('structure')
    const registered = await call('/api/auth/register', {
      method: 'POST',
      body: {
        accountType: 'association',
        displayName: 'Hassan Ouarzazi',
        organisation: 'Association Horizon',
        email,
        region: 'Souss-Massa',
        city: 'Taroudant',
        password: PASSWORD,
      },
    })
    expect(registered.status).toBe(201)
    expect(registered.body.user.role).toBe('structure')
    expect(registered.body.user.orgType).toBe('association')
    expect(registered.body.user.status).toBe('en_attente')

    const blocked = await call('/api/needs', {
      method: 'POST',
      cookie: registered.cookie!,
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

  test('l’administrateur valide une structure qui peut alors publier', async () => {
    const structure = await makeStructure({ status: 'en_attente' })

    const blocked = await call('/api/needs', {
      method: 'POST',
      cookie: structure.cookie,
      body: {
        title: 'Demande pendant validation',
        categoryId: 'livres',
        quantity: 5,
        region: 'Souss-Massa',
        city: 'Taroudant',
      },
    })
    expect(blocked.status).toBe(403)

    const other = await makeStructure({ status: 'en_attente' })
    const forbidden = await call(`/api/admin/users/${other.id}/status`, {
      method: 'POST',
      cookie: structure.cookie,
      body: { status: 'actif' },
    })
    expect(forbidden.status).toBe(403)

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

  test('validation des inscriptions : e-mail, mot de passe et doublon', async () => {
    const base = {
      accountType: 'donateur',
      displayName: 'Test Invalide',
      region: 'Oriental',
      city: 'Oujda',
      password: PASSWORD,
    }
    const invalidEmail = await call('/api/auth/register', {
      method: 'POST',
      body: { ...base, email: 'pas-un-email' },
    })
    expect(invalidEmail.status).toBe(400)

    const shortPassword = await call('/api/auth/register', {
      method: 'POST',
      body: { ...base, email: uniqueEmail('court'), password: 'abc' },
    })
    expect(shortPassword.status).toBe(400)

    const email = uniqueEmail('double')
    const first = await call('/api/auth/register', {
      method: 'POST',
      body: { ...base, email },
    })
    expect(first.status).toBe(201)
    const second = await call('/api/auth/register', {
      method: 'POST',
      body: { ...base, email },
    })
    expect(second.status).toBe(409)

    const badLogin = await call('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'MauvaisMotDePasse' },
    })
    expect(badLogin.status).toBe(401)
  })

  test('un donateur ne peut ni administrer les comptes ni changer son rôle', async () => {
    const donor = await makeDonor()
    expect((await call('/api/admin/users', { cookie: donor.cookie })).status).toBe(403)
    expect(
      (
        await call(`/api/admin/users/${adminId}/status`, {
          method: 'POST',
          cookie: donor.cookie,
          body: { status: 'refuse' },
        })
      ).status,
    ).toBe(403)

    const escalation = await call('/api/me', {
      method: 'POST',
      cookie: donor.cookie,
      body: {
        displayName: 'Donateur',
        organisation: '',
        phone: '',
        region: 'Oriental',
        city: 'Oujda',
        role: 'admin',
        status: 'actif',
      },
    })
    expect(escalation.status).toBe(400)
  })

  test('la déconnexion invalide le cookie de session', async () => {
    const donor = await makeDonor()
    expect((await call('/api/me', { cookie: donor.cookie })).status).toBe(200)
    const logout = await call('/api/auth/logout', { method: 'POST', cookie: donor.cookie, body: {} })
    expect(logout.status).toBe(200)
    expect((await call('/api/me', { cookie: donor.cookie })).status).toBe(401)
  })
})

// ---------------------------------------------------------------------------
// Module 2 — besoins
// ---------------------------------------------------------------------------

describe('Module 2 — gestion des besoins', () => {
  test('publication, localisation, catégorie et filtrage', async () => {
    const structure = await makeStructure({ region: 'Rabat-Salé-Kénitra', city: 'Kénitra' })
    const first = await createNeed(structure.cookie, {
      title: 'Manuels de physique',
      categoryId: 'livres',
      quantity: 40,
      region: 'Rabat-Salé-Kénitra',
      city: 'Kénitra',
    })
    const second = await createNeed(structure.cookie, {
      title: 'Ordinateurs portables',
      categoryId: 'informatique',
      quantity: 6,
      region: 'Oriental',
      city: 'Oujda',
    })

    const byRegion = await call('/api/needs?region=Rabat-Sal%C3%A9-K%C3%A9nitra', {
      cookie: structure.cookie,
    })
    const regionIds = byRegion.body.needs.map((need: { id: number }) => need.id)
    expect(regionIds).toContain(first.id)
    expect(regionIds).not.toContain(second.id)

    const byCategory = await call('/api/needs?category=informatique', { cookie: structure.cookie })
    expect(byCategory.body.needs.every((need: any) => need.categoryId === 'informatique')).toBe(true)

    const bySearch = await call('/api/needs?q=physique', { cookie: structure.cookie })
    expect(bySearch.body.needs.length).toBeGreaterThan(0)
    expect(bySearch.body.needs[0].title).toContain('physique')
  })

  test('une structure ne peut pas modifier la demande d’une autre', async () => {
    const owner = await makeStructure()
    const intruder = await makeStructure()
    const need = await createNeed(owner.cookie)

    const edit = await call(`/api/needs/${need.id}`, {
      method: 'PATCH',
      cookie: intruder.cookie,
      body: {
        title: 'Détournement',
        categoryId: 'livres',
        quantity: 1,
        region: 'Oriental',
        city: 'Oujda',
      },
    })
    expect(edit.status).toBe(403)

    const status = await call(`/api/needs/${need.id}/status`, {
      method: 'PATCH',
      cookie: intruder.cookie,
      body: { status: 'cloturee' },
    })
    expect(status.status).toBe(403)
  })

  test('le statut satisfaite exige une couverture réelle, puis se met à jour', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 20 })

    const premature = await call(`/api/needs/${need.id}/status`, {
      method: 'PATCH',
      cookie: structure.cookie,
      body: { status: 'satisfaite' },
    })
    expect(premature.status).toBe(400)

    const donation = await proposeDonation(donor.cookie, { needId: need.id, quantity: 20 })
    expect(donation.status).toBe(201)
    expect((await act(structure.cookie, donation.body.donation.id, 'accepter')).status).toBe(200)

    const needs = await call('/api/needs?status=satisfaite', { cookie: structure.cookie })
    const updated = needs.body.needs.find((entry: any) => entry.id === need.id)
    expect(updated).toBeTruthy()
    expect(updated.status).toBe('satisfaite')
    expect(updated.committed).toBe(20)
  })

  test('la quantité ne peut pas descendre sous les engagements', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 30 })
    const donation = await proposeDonation(donor.cookie, { needId: need.id, quantity: 10 })
    await act(structure.cookie, donation.body.donation.id, 'accepter')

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

  test('un donateur ne peut pas publier de demande', async () => {
    const donor = await makeDonor()
    const response = await call('/api/needs', {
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
    expect(response.status).toBe(403)
  })
})

// ---------------------------------------------------------------------------
// Module 3 — dons
// ---------------------------------------------------------------------------

describe('Module 3 — gestion des dons', () => {
  test('association à une demande et contrôle du reste à couvrir', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 15 })

    const tooMuch = await proposeDonation(donor.cookie, { needId: need.id, quantity: 40 })
    expect(tooMuch.status).toBe(400)

    const ok = await proposeDonation(donor.cookie, { needId: need.id, quantity: 10 })
    expect(ok.status).toBe(201)
    expect(ok.body.donation.status).toBe('propose')
    expect(ok.body.donation.needId).toBe(need.id)

    const unlinked = await proposeDonation(donor.cookie, { quantity: 5, categoryId: 'papeterie' })
    expect(unlinked.status).toBe(201)
    expect(unlinked.body.donation.needId).toBeNull()
  })

  test('seul le bénéficiaire accepte, le donateur ne s’auto-accepte pas', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 10 })
    const donation = await proposeDonation(donor.cookie, { needId: need.id, quantity: 10 })

    expect((await act(donor.cookie, donation.body.donation.id, 'accepter')).status).toBe(403)

    const anotherStructure = await makeStructure()
    expect(
      (await act(anotherStructure.cookie, donation.body.donation.id, 'accepter')).status,
    ).toBe(403)

    const accepted = await act(structure.cookie, donation.body.donation.id, 'accepter', {
      location: 'Chichaoua',
    })
    expect(accepted.status).toBe(200)
    expect(accepted.body.donation.status).toBe('accepte')
  })

  test('un don non affecté ne peut pas être accepté', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const donation = await proposeDonation(donor.cookie, { quantity: 4 })
    const id = donation.body.donation.id

    // Aucune demande n’est destinataire : la structure n’a pas autorité sur ce don.
    expect((await act(structure.cookie, id, 'accepter')).status).toBe(403)
    // L’acceptation est réservée à la structure propriétaire du besoin.
    expect((await act(adminCookie, id, 'accepter')).status).toBe(403)
  })

  test('les étapes ne peuvent pas être sautées', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 10 })
    const donation = await proposeDonation(donor.cookie, { needId: need.id, quantity: 10 })
    const id = donation.body.donation.id

    expect((await act(adminCookie, id, 'collecter')).status).toBe(403)
    expect((await act(logisticsCookie, id, 'collecter')).status).toBe(409)
    await act(structure.cookie, id, 'accepter')
    expect((await act(donor.cookie, id, 'collecter')).status).toBe(403)
    expect((await act(logisticsCookie, id, 'collecter')).status).toBe(409)
    expect((await act(logisticsCookie, id, 'distribuer')).status).toBe(409)
    expect((await assign(adminCookie, id, need.id, 10)).status).toBe(200)
    expect((await act(logisticsCookie, id, 'collecter')).status).toBe(200)
    expect((await act(logisticsCookie, id, 'distribuer')).status).toBe(200)
  })

  test('acceptation partielle et refus ou retrait avant acceptation', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 20 })

    const partial = await proposeDonation(donor.cookie, { needId: need.id, quantity: 15 })
    const accepted = await act(structure.cookie, partial.body.donation.id, 'accepter', {
      acceptedQuantity: 10,
    })
    expect(accepted.status).toBe(200)
    expect(accepted.body.donation.status).toBe('accepte')
    expect(accepted.body.donation.acceptedQuantity).toBe(10)

    const refused = await proposeDonation(donor.cookie, { needId: need.id, quantity: 5 })
    expect((await act(structure.cookie, refused.body.donation.id, 'refuser', { note: 'Trop usagé.' })).status).toBe(200)
    const refusedState = await call('/api/donations', { cookie: donor.cookie })
    const refusedRow = refusedState.body.donations.find((entry: any) => entry.id === refused.body.donation.id)
    expect(refusedRow.status).toBe('refuse')

    const withdrawn = await proposeDonation(donor.cookie, { needId: need.id, quantity: 5 })
    expect((await act(donor.cookie, withdrawn.body.donation.id, 'retirer')).status).toBe(200)
    expect((await act(structure.cookie, withdrawn.body.donation.id, 'retirer')).status).toBe(403)

    // Une proposition refusée ou retirée ne peut plus être acceptée.
    expect((await act(structure.cookie, refused.body.donation.id, 'accepter')).status).toBe(409)
    expect((await act(structure.cookie, withdrawn.body.donation.id, 'accepter')).status).toBe(409)
  })
})

// ---------------------------------------------------------------------------
// Module 4 — collecte et distribution
// ---------------------------------------------------------------------------

describe('Module 4 — collecte, distribution et réception', () => {
  test('cycle complet et traçabilité des six opérations', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 25 })
    const donation = await proposeDonation(donor.cookie, { needId: need.id, quantity: 25 })
    const id = donation.body.donation.id

    await act(structure.cookie, id, 'accepter', { location: 'Chichaoua', note: 'Don accepté.' })
    const assigned = await assign(adminCookie, id, need.id, 25)
    expect(assigned.status).toBe(200)
    const affectationId = assigned.body.donation.affectations[0].id
    expect((await act(logisticsCookie, id, 'collecter', { location: 'Casablanca' })).status).toBe(200)
    expect((await act(logisticsCookie, id, 'distribuer', { location: 'Chichaoua' })).status).toBe(200)
    const received = await receive(structure.cookie, affectationId, 25, '25 unités vérifiées.')

    expect(received.status).toBe(200)
    expect(received.body.donation.status).toBe('distribue')
    expect(received.body.donation.receivedAt).not.toBeNull()
    expect(received.body.donation.receivedQuantity).toBe(25)

    const history = await call(`/api/donations/${id}/history`, { cookie: structure.cookie })
    expect(history.status).toBe(200)
    expect(history.body.operations.map((operation: any) => operation.type)).toEqual([
      'proposition',
      'acceptation',
      'affectation',
      'collecte',
      'distribution',
      'reception',
    ])
    expect(history.body.operations.at(-1).location).toBe('')

    const needs = await call('/api/needs', { cookie: structure.cookie })
    const updated = needs.body.needs.find((entry: any) => entry.id === need.id)
    expect(updated.received).toBe(25)
    expect(updated.committed).toBe(25)
  })

  test('la réception ne peut être confirmée deux fois', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 5 })
    const donation = await proposeDonation(donor.cookie, { needId: need.id, quantity: 5 })
    const id = donation.body.donation.id
    await act(structure.cookie, id, 'accepter')
    const assigned = await assign(adminCookie, id, need.id, 5)
    const affectationId = assigned.body.donation.affectations[0].id
    await act(logisticsCookie, id, 'collecter')
    await act(logisticsCookie, id, 'distribuer')
    expect((await receive(structure.cookie, affectationId, 5)).status).toBe(200)
    expect((await receive(structure.cookie, affectationId, 5)).status).toBe(409)
  })

  test('seule la structure destinataire confirme la réception', async () => {
    const structure = await makeStructure()
    const other = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 3 })
    const donation = await proposeDonation(donor.cookie, { needId: need.id, quantity: 3 })
    const id = donation.body.donation.id
    await act(structure.cookie, id, 'accepter')
    const assigned = await assign(adminCookie, id, need.id, 3)
    const affectationId = assigned.body.donation.affectations[0].id
    // La réception est impossible avant la distribution.
    expect((await receive(structure.cookie, affectationId, 3)).status).toBe(409)
    await act(logisticsCookie, id, 'collecter')
    await act(logisticsCookie, id, 'distribuer')

    expect((await receive(other.cookie, affectationId, 3)).status).toBe(403)
    expect((await receive(donor.cookie, affectationId, 3)).status).toBe(403)
    expect((await receive(structure.cookie, affectationId, 4)).status).toBe(400)
    expect((await receive(structure.cookie, affectationId, 3)).status).toBe(200)
  })

  test('affectation quantitative : plafonds du don et de la demande, répartition multiple', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const needA = await createNeed(structure.cookie, { quantity: 30 })
    const needB = await createNeed(structure.cookie, { quantity: 20 })
    const donation = await proposeDonation(donor.cookie, { needId: needA.id, quantity: 30 })
    const id = donation.body.donation.id
    await act(structure.cookie, id, 'accepter')

    // Un donateur ne peut pas affecter.
    expect((await assign(donor.cookie, id, needA.id, 10)).status).toBe(403)
    // Dépassement de la quantité acceptée.
    expect((await assign(adminCookie, id, needA.id, 31)).status).toBe(400)
    // Première affectation sur la demande cible.
    expect((await assign(adminCookie, id, needA.id, 20)).status).toBe(200)
    // Répartition sur une seconde demande de même catégorie.
    expect((await assign(adminCookie, id, needB.id, 10)).status).toBe(200)
    // Le plafond du don est atteint.
    expect((await assign(adminCookie, id, needB.id, 1)).status).toBe(409)

    const listed = await call('/api/donations', { cookie: structure.cookie })
    const row = listed.body.donations.find((entry: any) => entry.id === id)
    expect(row.affectedQuantity).toBe(30)
    expect(row.affectations).toHaveLength(2)
    expect((await act(logisticsCookie, id, 'collecter')).status).toBe(200)
  })

  test('l’historique est cloisonné par périmètre', async () => {
    const structure = await makeStructure()
    const other = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 2 })
    const donation = await proposeDonation(donor.cookie, { needId: need.id, quantity: 2 })
    const id = donation.body.donation.id

    const history = await call(`/api/donations/${id}/history`, { cookie: other.cookie })
    expect(history.status).toBe(403)

    const otherFeed = await call('/api/history', { cookie: other.cookie })
    expect(otherFeed.status).toBe(200)
    expect(otherFeed.body.operations.every((operation: any) => operation.needId !== need.id)).toBe(
      true,
    )

    const donorFeed = await call('/api/history', { cookie: donor.cookie })
    expect(donorFeed.body.operations.length).toBeGreaterThan(0)
  })
})

// ---------------------------------------------------------------------------
// Module 5 — tableau de bord et statistiques
// ---------------------------------------------------------------------------

describe('Module 5 — tableau de bord et statistiques', () => {
  test('les statistiques respectent le périmètre du rôle', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 8 })
    const donation = await proposeDonation(donor.cookie, { needId: need.id, quantity: 8 })
    const id = donation.body.donation.id
    await act(structure.cookie, id, 'accepter')
    const assigned = await assign(adminCookie, id, need.id, 8)
    const affectationId = assigned.body.donation.affectations[0].id
    await act(logisticsCookie, id, 'collecter')
    await act(logisticsCookie, id, 'distribuer')
    await receive(structure.cookie, affectationId, 8)

    const structureStats = await call('/api/stats', { cookie: structure.cookie })
    expect(structureStats.status).toBe(200)
    expect(structureStats.body.stats.distributedQuantity).toBeGreaterThanOrEqual(8)
    expect(structureStats.body.stats.byStructure.length).toBe(1)
    expect(structureStats.body.stats.byStructure[0].ownerId).toBe(structure.id)

    const donorStats = await call('/api/stats', { cookie: donor.cookie })
    expect(donorStats.body.stats.donorsCount).toBe(1)
    expect(donorStats.body.stats.distributedQuantity).toBeGreaterThanOrEqual(8)

    const adminStats = await call('/api/stats', { cookie: adminCookie })
    expect(adminStats.body.stats.donorsCount).toBeGreaterThanOrEqual(donorStats.body.stats.donorsCount)
    expect(Array.isArray(adminStats.body.stats.byCategory)).toBe(true)
    expect(Array.isArray(adminStats.body.stats.byRegion)).toBe(true)
    expect(adminStats.body.stats.recent.length).toBeGreaterThan(0)
  })

  test('les graphiques par catégorie excluent les dons non acceptés', async () => {
    const structure = await makeStructure()
    const donor = await makeDonor()
    const need = await createNeed(structure.cookie, { quantity: 10 })
    await proposeDonation(donor.cookie, { needId: need.id, quantity: 10, categoryId: 'livres' })

    const stats = await call('/api/stats', { cookie: donor.cookie })
    expect(stats.body.stats.donationsPending).toBeGreaterThanOrEqual(1)
    expect(stats.body.stats.byCategory.every((entry: any) => entry.quantity > 0)).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Sécurité transverse
// ---------------------------------------------------------------------------

describe('Sécurité', () => {
  test('les mutations cross-origin et non JSON sont refusées', async () => {
    const structure = await makeStructure()
    const crossOrigin = await call('/api/needs', {
      method: 'POST',
      cookie: structure.cookie,
      origin: 'https://attaquant.test',
      body: {
        title: 'Requête forgée',
        categoryId: 'livres',
        quantity: 1,
        region: 'Oriental',
        city: 'Oujda',
      },
    })
    expect(crossOrigin.status).toBe(403)

    const missingOrigin = await call('/api/needs', {
      method: 'POST',
      cookie: structure.cookie,
      origin: null,
      body: {
        title: 'Requête sans origine',
        categoryId: 'livres',
        quantity: 1,
        region: 'Oriental',
        city: 'Oujda',
      },
    })
    expect(missingOrigin.status).toBe(403)

    const formPost = await call('/api/needs', {
      method: 'POST',
      cookie: structure.cookie,
      contentType: 'text/plain',
      body: JSON.stringify({ title: 'x' }),
    })
    expect(formPost.status).toBe(415)
  })

  test('les champs inconnus et les valeurs hors bornes sont rejetés', async () => {
    const structure = await makeStructure()
    const unknownField = await call('/api/needs', {
      method: 'POST',
      cookie: structure.cookie,
      body: {
        title: 'Avec champ caché',
        categoryId: 'livres',
        quantity: 2,
        region: 'Oriental',
        city: 'Oujda',
        ownerId: 1,
      },
    })
    expect(unknownField.status).toBe(400)

    const badCategory = await call('/api/needs', {
      method: 'POST',
      cookie: structure.cookie,
      body: {
        title: 'Catégorie inconnue',
        categoryId: 'voitures',
        quantity: 2,
        region: 'Oriental',
        city: 'Oujda',
      },
    })
    expect(badCategory.status).toBe(400)

    const negative = await call('/api/needs', {
      method: 'POST',
      cookie: structure.cookie,
      body: {
        title: 'Quantité négative',
        categoryId: 'livres',
        quantity: -3,
        region: 'Oriental',
        city: 'Oujda',
      },
    })
    expect(negative.status).toBe(400)

    const malformed = await call('/api/needs', {
      method: 'POST',
      cookie: structure.cookie,
      body: 'pas du json',
    })
    expect(malformed.status).toBe(400)
  })

  test('les entrées SQL sont stockées littéralement, jamais exécutées', async () => {
    const structure = await makeStructure()
    const payload = "'; DROP TABLE users; --"
    const created = await call('/api/needs', {
      method: 'POST',
      cookie: structure.cookie,
      body: {
        title: payload,
        categoryId: 'livres',
        quantity: 1,
        region: 'Oriental',
        city: 'Oujda',
      },
    })
    expect(created.status).toBe(201)
    expect(created.body.need.title).toBe(payload)

    const users = await call('/api/admin/users', { cookie: adminCookie })
    expect(users.status).toBe(200)
    expect(users.body.users.length).toBeGreaterThan(0)
  })
})
