import { before, describe, test } from 'node:test'
import { api } from '../src/server/api'
import { hashPassword } from '../src/server/auth'
import { insertId, one } from '../src/server/db'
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
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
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
  role: 'donateur' | 'structure' | 'admin'
  status?: 'actif' | 'en_attente'
  region?: string
  city?: string
  name?: string
  email?: string
}) {
  const email = options.email ?? unique(options.role)
  const id = await insertId(
    `INSERT INTO users (role, org_type, display_name, organisation, email, password_hash, phone, region, city, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)`,
    [
      options.role,
      options.role === 'structure' ? 'etablissement' : null,
      options.name ?? `Compte ${counter}`,
      options.name ?? 'Organisation test',
      email,
      await hashPassword(PASSWORD),
      options.region ?? 'Casablanca-Settat',
      options.city ?? 'Casablanca',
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

async function makeUser(role: 'donateur' | 'structure', region = 'Casablanca-Settat') {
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
  overrides: Partial<{ title: string; categoryId: string; quantity: number; region: string; city: string }> = {},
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
    },
  })
  expect(response.status).toBe(201)
  return response.body.need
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
  return response.body.donation
}

async function act(cookie: string, donationId: number, action: string) {
  return call(`/api/donations/${donationId}/action`, {
    method: 'POST',
    cookie,
    body: { action, location: 'Casablanca', note: '' },
  })
}

async function assign(cookie: string, donationId: number, needId: number, quantity: number) {
  return call(`/api/donations/${donationId}/affectations`, {
    method: 'POST',
    cookie,
    body: { needId, quantity, note: '' },
  })
}

async function receive(cookie: string, affectationId: number, quantityReceived: number) {
  return call(`/api/affectations/${affectationId}/receive`, {
    method: 'POST',
    cookie,
    body: { quantityReceived, note: '' },
  })
}

let adminCookie = ''
let adminId = 0
let structure = { id: 0, email: '', cookie: '' }
let donor = { id: 0, email: '', cookie: '' }

before(async () => {
  const admin = await insertUser({
    role: 'admin',
    email: 'supervision@features.ma',
    name: 'Supervision',
  })
  adminId = admin.id
  adminCookie = await login(admin.email)
  structure = await makeUser('structure', 'Marrakech-Safi')
  donor = await makeUser('donateur', 'Marrakech-Safi')
})

describe('carte interactive', () => {
  test('la carte exige une session', async () => {
    const response = await call('/api/map')
    expect(response.status).toBe(401)
  })

  test('les régions sont agrégées avec leurs coordonnées', async () => {
    const need = await createNeed(structure.cookie, {
      categoryId: 'livres',
      quantity: 40,
      region: 'Marrakech-Safi',
      city: 'Chichaoua',
    })
    const response = await call('/api/map', { cookie: donor.cookie })
    expect(response.status).toBe(200)
    const entry = response.body.regions.find(
      (row: { region: string }) => row.region === 'Marrakech-Safi',
    )
    expect(entry).toBeTruthy()
    expect(entry.lat).toBeGreaterThan(30)
    expect(entry.lng).toBeLessThan(0)
    expect(entry.requested).toBeGreaterThanOrEqual(40)
    expect(entry.byCategory.livres).toBeGreaterThanOrEqual(40)
    void need
  })

  test('le filtre par catégorie restreint les volumes', async () => {
    const response = await call('/api/map?category=livres', { cookie: donor.cookie })
    expect(response.status).toBe(200)
    for (const region of response.body.regions) {
      for (const id of Object.keys(region.byCategory)) expect(id).toBe('livres')
    }
  })

  test('une catégorie inconnue est ignorée sans erreur', async () => {
    const response = await call('/api/map?category=inconnue', { cookie: donor.cookie })
    expect(response.status).toBe(200)
    expect(response.body.category).toBeNull()
  })
})

describe('recommandations', () => {
  test('un donateur reçoit des demandes notées et expliquées', async () => {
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
  })

  test('la demande de la même région est classée avant une demande lointaine', async () => {
    const local = await createNeed(structure.cookie, {
      title: 'Demande locale explicite',
      categoryId: 'papeterie',
      quantity: 200,
    })
    const remoteStructure = await makeUser('structure', 'Dakhla-Oued Ed-Dahab')
    const remote = await createNeed(remoteStructure.cookie, {
      title: 'Demande lointaine explicite',
      categoryId: 'papeterie',
      quantity: 200,
      region: 'Dakhla-Oued Ed-Dahab',
      city: 'Dakhla',
    })
    const response = await call('/api/recommendations?', { cookie: donor.cookie })
    const ids = response.body.suggestions.map((entry: { need: { id: number } }) => entry.need.id)
    const localIndex = ids.indexOf(local.id)
    const remoteIndex = ids.indexOf(remote.id)
    if (localIndex !== -1 && remoteIndex !== -1) expect(localIndex).toBeLessThan(remoteIndex)
    expect(response.body.suggestions[0].need.region).toBe('Marrakech-Safi')
  })

  test('une structure ne reçoit que ses propres demandes', async () => {
    const response = await call('/api/recommendations', { cookie: structure.cookie })
    expect(response.status).toBe(200)
    for (const suggestion of response.body.suggestions) {
      expect(suggestion.need.ownerId).toBe(structure.id)
    }
  })
})

describe('notifications', () => {
  test('l’inscription d’une structure alerte les administrateurs', async () => {
    const before = await call('/api/notifications', { cookie: adminCookie })
    const response = await call('/api/auth/register', {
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
    expect(response.status).toBe(201)
    const after = await call('/api/notifications', { cookie: adminCookie })
    expect(after.body.unread).toBeGreaterThan(before.body.unread)
    expect(after.body.notifications[0].kind).toBe('compte')
    expect(after.body.notifications[0].title).toContain('valider')
  })

  test('un donateur ne voit pas les notifications de l’administration', async () => {
    const response = await call('/api/notifications', { cookie: donor.cookie })
    expect(response.status).toBe(200)
    for (const item of response.body.notifications) expect(item.kind).not.toBe('compte')
  })

  test('la validation d’une structure la notifie', async () => {
    const pending = await insertUser({
      role: 'structure',
      status: 'en_attente',
      name: 'Collège en attente',
    })
    const pendingCookie = await login(pending.email)
    const before = await call('/api/notifications', { cookie: pendingCookie })
    const response = await call(`/api/admin/users/${pending.id}/status`, {
      method: 'POST',
      cookie: adminCookie,
      body: { status: 'actif' },
    })
    expect(response.status).toBe(200)
    const after = await call('/api/notifications', { cookie: pendingCookie })
    expect(after.body.unread).toBe(before.body.unread + 1)
    expect(after.body.notifications[0].title).toContain('validé')
    expect(after.body.notifications[0].readAt).toBeNull()
  })

  test('la proposition d’un don notifie la structure destinataire', async () => {
    const need = await createNeed(structure.cookie, { title: 'Besoin notifié' })
    const before = await call('/api/notifications', { cookie: structure.cookie })
    await createDonation(donor.cookie, { needId: need.id, quantity: 5 })
    const after = await call('/api/notifications', { cookie: structure.cookie })
    expect(after.body.unread).toBe(before.body.unread + 1)
    expect(after.body.notifications[0].title).toContain('proposition de don')
  })

  test('chaque étape notifie la partie suivante', async () => {
    const need = await createNeed(structure.cookie, { title: 'Cycle notifié', quantity: 10 })
    const donation = await createDonation(donor.cookie, { needId: need.id, quantity: 10 })

    const unreadDonor = async () =>
      (await call('/api/notifications', { cookie: donor.cookie })).body.unread as number

    let before = await unreadDonor()
    expect((await act(structure.cookie, donation.id, 'accepter')).status).toBe(200)
    let after = await unreadDonor()
    expect(after).toBe(before + 1)
    const accepted = await call('/api/notifications', { cookie: donor.cookie })
    expect(accepted.body.notifications[0].kind).toBe('don')

    before = await unreadDonor()
    const assigned = await assign(adminCookie, donation.id, need.id, 10)
    expect(assigned.status).toBe(200)
    const affectationId = assigned.body.donation.affectations[0].id
    after = await unreadDonor()
    expect(after).toBe(before + 1)

    before = await unreadDonor()
    expect((await act(adminCookie, donation.id, 'collecter')).status).toBe(200)
    after = await unreadDonor()
    expect(after).toBe(before + 1)

    before = await unreadDonor()
    expect((await act(adminCookie, donation.id, 'distribuer')).status).toBe(200)
    after = await unreadDonor()
    expect(after).toBe(before + 1)

    before = await unreadDonor()
    expect((await receive(structure.cookie, affectationId, 10)).status).toBe(200)
    after = await unreadDonor()
    expect(after).toBe(before + 1)
    const receipt = await call('/api/notifications', { cookie: donor.cookie })
    expect(receipt.body.notifications[0].kind).toBe('reception')
  })

  test('les notifications se marquent comme lues, pour soi uniquement', async () => {
    await createNeed(structure.cookie, { title: 'Marquage lecture' })
    const donorBefore = await call('/api/notifications', { cookie: donor.cookie })
    const structureBefore = await call('/api/notifications', { cookie: structure.cookie })

    const response = await call('/api/notifications/read', {
      method: 'POST',
      cookie: donor.cookie,
      body: {},
    })
    expect(response.status).toBe(200)
    expect(response.body.unread).toBe(0)
    expect(response.body.updated).toBeGreaterThanOrEqual(donorBefore.body.unread)

    const structureAfter = await call('/api/notifications', { cookie: structure.cookie })
    expect(structureAfter.body.unread).toBe(structureBefore.body.unread)
  })
})

describe('reçus et rapports', () => {
  test('un reçu est refusé avant la confirmation de réception', async () => {
    const need = await createNeed(structure.cookie, { title: 'Reçu prématuré', quantity: 5 })
    const donation = await createDonation(donor.cookie, { needId: need.id, quantity: 5 })
    const response = await call(`/api/donations/${donation.id}/receipt`, { cookie: donor.cookie })
    expect(response.status).toBe(409)
  })

  test('le reçu PDF est produit après réception, et reste privé', async () => {
    const need = await createNeed(structure.cookie, { title: 'Reçu complet', quantity: 4 })
    const donation = await createDonation(donor.cookie, { needId: need.id, quantity: 4 })
    expect((await act(structure.cookie, donation.id, 'accepter')).status).toBe(200)
    const assigned = await assign(adminCookie, donation.id, need.id, 4)
    expect(assigned.status).toBe(200)
    const affectationId = assigned.body.donation.affectations[0].id
    expect((await act(adminCookie, donation.id, 'collecter')).status).toBe(200)
    expect((await act(adminCookie, donation.id, 'distribuer')).status).toBe(200)
    expect((await receive(structure.cookie, affectationId, 4)).status).toBe(200)

    const response = await raw(`/api/donations/${donation.id}/receipt`, donor.cookie)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/pdf')
    expect(response.headers.get('content-disposition')).toContain('recu-MS-')
    const bytes = new Uint8Array(await response.arrayBuffer())
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    expect(bytes.byteLength).toBeGreaterThan(1000)

    const stranger = await makeUser('donateur')
    const denied = await call(`/api/donations/${donation.id}/receipt`, { cookie: stranger.cookie })
    expect(denied.status).toBe(403)

    const admin = await call(`/api/donations/${donation.id}/receipt`, { cookie: adminCookie })
    expect(admin.status).toBe(200)
  })

  test('l’export CSV des dons est filtré par périmètre', async () => {
    const response = await raw('/api/reports/donations', donor.cookie)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/csv')
    const bytes = new Uint8Array(await response.arrayBuffer())
    // The UTF-8 BOM is what makes Excel read accents correctly; `text()` would strip it.
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf])
    const text = new TextDecoder().decode(bytes)
    expect(text).toContain('N° de don')
    const lines = text.trim().split(/\r?\n/)
    expect(lines.length).toBeGreaterThan(1)
    // A donor export never contains a row of another donor: the name is unique.
    expect(lines.filter((line) => line.includes('Donateur test'))).toHaveLength(0)
  })

  test('la structure ne voit que les dons liés à ses demandes', async () => {
    const response = await raw('/api/reports/donations', structure.cookie)
    const text = await response.text()
    expect(response.status).toBe(200)
    expect(text).toContain('Structure bénéficiaire')
    expect(text).not.toContain('Non affecté;Non affecté')
  })

  test('la synthèse est disponible en CSV et en PDF', async () => {
    const csv = await raw('/api/reports/synthesis?format=csv', adminCookie)
    expect(csv.status).toBe(200)
    const text = await csv.text()
    expect(text).toContain('Synthèse')
    expect(text).toContain('Région')

    const pdf = await raw('/api/reports/synthesis?format=pdf', adminCookie)
    expect(pdf.status).toBe(200)
    expect(pdf.headers.get('content-type')).toBe('application/pdf')
    const bytes = new Uint8Array(await pdf.arrayBuffer())
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')

    const invalid = await call('/api/reports/synthesis?format=xls', { cookie: adminCookie })
    expect(invalid.status).toBe(400)
  })

  test('les exports exigent une session', async () => {
    const donations = await call('/api/reports/donations')
    const synthesis = await call('/api/reports/synthesis')
    expect(donations.status).toBe(401)
    expect(synthesis.status).toBe(401)
  })
})

describe('optimisation de l’affectation', () => {
  test('le calcul est réservé à l’administration', async () => {
    const response = await call('/api/admin/allocations', { cookie: donor.cookie })
    expect(response.status).toBe(403)
    const apply = await call('/api/admin/allocations/apply', {
      method: 'POST',
      cookie: structure.cookie,
      body: {},
    })
    expect(apply.status).toBe(403)
  })

  test('le plan propose puis applique une affectation tracée', async () => {
    const need = await createNeed(structure.cookie, {
      title: 'Besoin optimisé',
      categoryId: 'cartables',
      quantity: 12,
    })
    const donation = await createDonation(donor.cookie, {
      categoryId: 'cartables',
      quantity: 12,
      needId: need.id,
    })
    expect((await act(structure.cookie, donation.id, 'accepter')).status).toBe(200)

    const preview = await call('/api/admin/allocations', { cookie: adminCookie })
    expect(preview.status).toBe(200)
    const proposal = preview.body.plan.proposals.find(
      (entry: { donationId: number }) => entry.donationId === donation.id,
    )
    expect(proposal).toBeTruthy()
    expect(proposal.needId).toBe(need.id)
    expect(proposal.quantity).toBe(12)
    expect(proposal.reasons.length).toBeGreaterThan(0)

    const applied = await call('/api/admin/allocations/apply', {
      method: 'POST',
      cookie: adminCookie,
      body: {},
    })
    expect(applied.status).toBe(200)
    expect(applied.body.applied).toBeGreaterThanOrEqual(1)

    const row = (await one<{ total: number }>(
      'SELECT COALESCE(SUM(quantity), 0) AS total FROM affectations WHERE donation_id = ? AND need_id = ?',
      [donation.id, need.id],
    ))!
    expect(Number(row.total)).toBe(12)

    const after = await call('/api/admin/allocations', { cookie: adminCookie })
    const stillThere = after.body.plan.proposals.some(
      (entry: { donationId: number }) => entry.donationId === donation.id,
    )
    expect(stillThere).toBe(false)

    const history = await call(`/api/donations/${donation.id}/history`, { cookie: donor.cookie })
    const types = history.body.operations.map((operation: { type: string }) => operation.type)
    expect(types).toContain('affectation')
  })
})

describe('application mobile (PWA)', () => {
  test('le manifeste est servi avec ses icônes', async () => {
    const response = await call('/manifest.webmanifest')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/manifest+json')
    expect(response.body.name).toBe('MadrassaSolidarité')
    expect(response.body.display).toBe('standalone')
    expect(response.body.icons.length).toBeGreaterThanOrEqual(3)
  })

  test('le service worker est servi en JavaScript', async () => {
    const response = await call('/sw.js')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('javascript')
    expect(response.text).toContain("self.addEventListener('fetch'")
  })

  test('les icônes PNG sont valides', async () => {
    for (const path of ['/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-512.png']) {
      const response = await raw(path, donor.cookie)
      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('image/png')
      const bytes = new Uint8Array(await response.arrayBuffer())
      expect([...bytes.slice(0, 4)]).toEqual([137, 80, 78, 71])
    }
  })

  test('la page d’accueil déclare le manifeste et le thème', async () => {
    const response = await raw('/', donor.cookie)
    const html = await response.text()
    expect(html).toContain('rel="manifest"')
    expect(html).toContain('name="theme-color"')
    expect(html).toContain('apple-touch-icon')
    expect(html).toContain('viewport-fit=cover')
  })
})

void adminId
