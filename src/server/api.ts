import { Hono, type Context } from 'hono'
import { readFile } from 'node:fs/promises'
import { join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  AFFECTATION_STATUS_LABELS,
  CATEGORIES,
  CATEGORY_IDS,
  CATEGORY_LABELS,
  DONATION_STATUS_LABELS,
  PRIORITIES,
  PRIORITY_IDS,
  REGION_COORDS,
  REGIONS,
  needAvailable,
  needRemaining,
  type Affectation,
  type AllocationPlan,
  type Donation,
  type MapRegion,
  type Need,
  type Operation,
  type OperationType,
  type Stats,
  type Suggestion,
  type User,
} from '../shared/types'
import {
  applyDonationTotals,
  execute,
  insertId,
  one,
  query,
  toAffectation,
  toDonation,
  toNeed,
  toOperation,
  toUser,
  withTransaction,
  type AffectationRow,
  type DonationRow,
  type NeedRow,
  type OperationRow,
  type UserRow,
} from './db'
import {
  clearSessionCookie,
  createSession,
  currentUser,
  hashPassword,
  readCookie,
  revokeSession,
  SESSION_COOKIE,
  verifyPassword,
} from './auth'
import { buildAllocationPlan, scoreNeedForDonor } from './matching'
import {
  listNotifications,
  markAllRead,
  markRead,
  notify,
  notifyAdmins,
  notifyRegionDonors,
  unreadCount,
} from './notifications'
import {
  buildReceiptPdf,
  buildSynthesisPdf,
  donationsCsv,
  receiptNumber,
  synthesisCsv,
} from './documents'

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

type Vars = { user: User | null }
const api = new Hono<{ Variables: Vars }>()

/** Session cookie is read on every request; records are scoped by user id. */
api.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  c.set('user', await currentUser(c.req.header('Cookie')))
  await next()
})

/** Mutations must be same-origin JSON, which blocks cross-site form posts. */
api.use('/api/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const origin = c.req.header('Origin')
    if (!origin)
      return c.json({ error: 'Origine de la requête manquante.' }, 403)
    let originHost: string | null = null
    try {
      originHost = new URL(origin).host
    } catch {
      originHost = null
    }
    // The request URL is the authority the browser addressed; comparing against
    // it avoids trusting a Host header that a proxy could rewrite.
    if (originHost !== new URL(c.req.url).host)
      return c.json({ error: 'Requête cross-origin refusée.' }, 403)
    const type = c.req.header('Content-Type') ?? ''
    if (!type.toLowerCase().includes('application/json'))
      return c.json({ error: 'Format de requête non pris en charge.' }, 415)
  }
  await next()
})

function requireUser(c: Context<{ Variables: Vars }>): User {
  const user = c.get('user')
  if (!user) throw new HttpError(401, 'Authentification requise.')
  return user
}

function requireActive(c: Context<{ Variables: Vars }>): User {
  const user = requireUser(c)
  if (user.status !== 'actif')
    throw new HttpError(403, 'Votre compte doit être validé par un administrateur.')
  return user
}

function requireAdmin(c: Context<{ Variables: Vars }>): User {
  const user = requireUser(c)
  if (user.role !== 'admin')
    throw new HttpError(403, 'Cette action est réservée aux administrateurs.')
  return user
}

function requireLogistics(c: Context<{ Variables: Vars }>): User {
  const user = requireUser(c)
  if (user.role !== 'logistique')
    throw new HttpError(403, 'Cette action est réservée au responsable logistique.')
  if (user.status !== 'actif')
    throw new HttpError(403, 'Votre compte doit être validé par un administrateur.')
  return user
}

async function readBody(c: Context): Promise<Record<string, unknown>> {
  const body = await c.req.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new HttpError(400, 'Requête invalide.')
  return body as Record<string, unknown>
}

function only(body: Record<string, unknown>, keys: string[]): void {
  for (const key of Object.keys(body))
    if (!keys.includes(key)) throw new HttpError(400, 'Champ non autorisé.')
}

function text(
  body: Record<string, unknown>,
  key: string,
  label: string,
  options: { min?: number; max?: number; optional?: boolean } = {},
): string {
  const { min = 1, max = 200, optional = false } = options
  const raw = body[key]
  if (raw === undefined || raw === null || raw === '') {
    if (optional) return ''
    throw new HttpError(400, `Le champ « ${label} » est obligatoire.`)
  }
  if (typeof raw !== 'string')
    throw new HttpError(400, `Le champ « ${label} » est invalide.`)
  const value = raw.trim().replace(/\s+/g, ' ')
  if (value.length < min) throw new HttpError(400, `Le champ « ${label} » est trop court.`)
  if (value.length > max) throw new HttpError(400, `Le champ « ${label} » est trop long.`)
  return value
}

function whole(
  body: Record<string, unknown>,
  key: string,
  label: string,
  max = 100_000,
): number {
  const raw = body[key]
  const value = typeof raw === 'string' ? Number(raw) : raw
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max)
    throw new HttpError(400, `Le champ « ${label} » doit être un nombre entier positif.`)
  return value
}

function nonNegative(
  body: Record<string, unknown>,
  key: string,
  label: string,
  max = 100_000,
): number {
  const raw = body[key]
  const value = typeof raw === 'string' ? Number(raw) : raw
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max)
    throw new HttpError(400, `Le champ « ${label} » doit être un nombre entier positif ou nul.`)
  return value
}

function optionalId(body: Record<string, unknown>, key: string): number | null {
  const raw = body[key]
  if (raw === undefined || raw === null || raw === '') return null
  const value = typeof raw === 'string' ? Number(raw) : raw
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1)
    throw new HttpError(400, 'Référence invalide.')
  return value
}

function choice<T extends string>(
  body: Record<string, unknown>,
  key: string,
  label: string,
  allowed: readonly T[],
): T {
  const raw = body[key]
  if (typeof raw !== 'string' || !allowed.includes(raw as T))
    throw new HttpError(400, `Le champ « ${label} » est invalide.`)
  return raw as T
}

function email(body: Record<string, unknown>): string {
  const value = text(body, 'email', 'E-mail', { max: 160 }).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value))
    throw new HttpError(400, 'Adresse e-mail invalide.')
  return value
}

function password(body: Record<string, unknown>): string {
  const raw = body.password
  if (typeof raw !== 'string' || raw.length < 8)
    throw new HttpError(400, 'Le mot de passe doit contenir au moins 8 caractères.')
  if (raw.length > 200) throw new HttpError(400, 'Mot de passe trop long.')
  return raw
}

// ---------------------------------------------------------------------------
// SQL fragments
// ---------------------------------------------------------------------------

const ENGAGED_SQL = "('acceptee', 'en_cours_collecte', 'distribuee', 'reception_confirmee', 'reception_partielle')"

const NEED_SELECT = `
  SELECT n.id, n.owner_id, u.display_name AS "owner_name", u.organisation AS "owner_org",
         n.title, n.description, n.category_id, n.quantity, n.region, n.city, n.priority, n.status,
         n.created_at, n.updated_at,
         (SELECT COALESCE(SUM(a.quantity_accepted), 0) FROM affectations a
           WHERE a.need_id = n.id AND a.status IN ${ENGAGED_SQL}) AS "committed",
         (SELECT COALESCE(SUM(a.quantity_proposed), 0) FROM affectations a
           WHERE a.need_id = n.id AND a.status = 'en_attente_acceptation') AS "reserved",
         (SELECT COALESCE(SUM(a.quantity_received), 0) FROM affectations a
           WHERE a.need_id = n.id AND a.status IN ('reception_confirmee', 'reception_partielle')) AS "received"
  FROM needs n JOIN users u ON u.id = n.owner_id`

const DONATION_SELECT = `
  SELECT d.id, d.donor_id, u.display_name AS "donor_name", u.region AS "donor_region", d.need_id,
         n.title AS "need_title", n.owner_id AS "need_owner_id", bo.display_name AS "need_owner_name",
         (SELECT GREATEST(0, n0.quantity - COALESCE((SELECT SUM(d2.quantity_accepted) FROM affectations d2
             WHERE d2.need_id = n0.id AND d2.status IN ${ENGAGED_SQL}), 0))
           FROM needs n0 WHERE n0.id = d.need_id) AS "need_remaining",
         d.category_id, d.item, d.quantity, d.withdrawn_quantity, d.note, d.created_at, d.updated_at
  FROM donations d
  JOIN users u ON u.id = d.donor_id
  LEFT JOIN needs n ON n.id = d.need_id
  LEFT JOIN users bo ON bo.id = n.owner_id`

const AFFECTATION_SELECT = `
  SELECT a.id, a.donation_id, d.item AS "donation_item", d.category_id AS "donation_category_id",
         d.donor_id, dn.display_name AS "donor_name",
         a.need_id, n.title AS "need_title", n.owner_id AS "need_owner_id",
         o.display_name AS "need_owner_name", n.region AS "need_region",
         a.quantity_proposed, a.quantity_accepted, a.quantity_received, a.status, a.note,
         a.admin_id, ad.display_name AS "admin_name",
         a.date_acceptation, a.date_collecte, a.date_distribution, a.date_reception,
         a.note_reception, a.created_at
  FROM affectations a
  JOIN donations d ON d.id = a.donation_id
  JOIN users dn ON dn.id = d.donor_id
  JOIN needs n ON n.id = a.need_id
  JOIN users o ON o.id = n.owner_id
  JOIN users ad ON ad.id = a.admin_id`

const OPERATION_SELECT = `
  SELECT o.id, o.donation_id, COALESCE(d.item, 'Plateforme') AS "item", o.need_id,
         n.title AS "need_title", o.affectation_id, o.actor_id, u.display_name AS "actor_name",
         o.type, o.location, o.note, o.created_at
  FROM operations o
  LEFT JOIN donations d ON d.id = o.donation_id
  JOIN users u ON u.id = o.actor_id
  LEFT JOIN needs n ON n.id = o.need_id`

const USER_COLUMNS =
  'id, role, org_type, display_name, organisation, email, phone, region, city, perimetre, status, created_at'

async function findNeed(id: number): Promise<Need | null> {
  const row = (await one(`${NEED_SELECT} WHERE n.id = ?`, [id])) as NeedRow | null
  return row ? toNeed(row) : null
}

async function findDonation(id: number): Promise<Donation | null> {
  const row = (await one(`${DONATION_SELECT} WHERE d.id = ?`, [id])) as DonationRow | null
  return row ? toDonation(row) : null
}

async function findAffectation(id: number): Promise<Affectation | null> {
  const row = (await one(`${AFFECTATION_SELECT} WHERE a.id = ?`, [id])) as AffectationRow | null
  return row ? toAffectation(row) : null
}

/** Loads the affectations of the given donations and recomputes every total from them. */
async function withAffectations(donations: Donation[]): Promise<Donation[]> {
  if (donations.length === 0) return donations
  const ids = donations.map((donation) => donation.id)
  const rows = (await query(
    `${AFFECTATION_SELECT} WHERE a.donation_id IN (${ids.map(() => '?').join(', ')})
     ORDER BY a.created_at ASC, a.id ASC`,
    ids,
  )) as AffectationRow[]
  const grouped = new Map<number, Affectation[]>()
  for (const row of rows) {
    const affectation = toAffectation(row)
    const list = grouped.get(affectation.donationId) ?? []
    list.push(affectation)
    grouped.set(affectation.donationId, list)
  }
  return donations.map((donation) =>
    applyDonationTotals(donation, grouped.get(donation.id) ?? []),
  )
}

async function findDonationWithAffectations(id: number): Promise<Donation | null> {
  const donation = await findDonation(id)
  if (!donation) return null
  return (await withAffectations([donation]))[0] ?? null
}

async function logOperation(values: {
  donationId: number | null
  needId: number | null
  affectationId?: number | null
  type: OperationType
  actorId: number
  location: string
  note: string
}): Promise<void> {
  await execute(
    `INSERT INTO operations (donation_id, need_id, affectation_id, type, actor_id, location, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      values.donationId,
      values.needId,
      values.affectationId ?? null,
      values.type,
      values.actorId,
      values.location,
      values.note,
      Date.now(),
    ],
  )
}

/** SATISFAITE is computed: engaged accepted quantities cover the requested quantity. */
async function refreshNeedStatus(needId: number | null, now = Date.now()): Promise<void> {
  if (!needId) return
  const need = await findNeed(needId)
  if (!need || need.status === 'cloturee') return
  const next = need.committed >= need.quantity ? 'satisfaite' : 'ouverte'
  if (next !== need.status)
    await execute('UPDATE needs SET status = ?, updated_at = ? WHERE id = ?', [next, now, needId])
}

// ---------------------------------------------------------------------------
// Logistics perimeter
// ---------------------------------------------------------------------------

/**
 * Regional perimeter of a logistics manager. The explicit value `national`
 * grants the whole country; an empty perimeter grants nothing.
 */
export const NATIONAL_PERIMETER = 'national'

function perimetreRegions(user: User): string[] {
  if (user.role !== 'logistique') return []
  if (user.perimetre.trim().toLowerCase() === NATIONAL_PERIMETER) return []
  return user.perimetre
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function hasNationalPerimeter(user: User): boolean {
  return (
    user.role === 'logistique' && user.perimetre.trim().toLowerCase() === NATIONAL_PERIMETER
  )
}

function parsePerimetre(raw: unknown): string {
  if (raw === undefined || raw === null || raw === '') return ''
  if (typeof raw !== 'string') throw new HttpError(400, 'Le champ « Périmètre » est invalide.')
  if (raw.trim().toLowerCase() === NATIONAL_PERIMETER) return NATIONAL_PERIMETER
  const list = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  for (const region of list)
    if (!(REGIONS as readonly string[]).includes(region))
      throw new HttpError(400, `Région de périmètre inconnue : ${region}.`)
  return [...new Set(list)].join(',')
}

function inPerimetre(user: User, region: string): boolean {
  if (user.role !== 'logistique') return true
  if (hasNationalPerimeter(user)) return true
  return perimetreRegions(user).includes(region)
}

/** SQL filter for logistics rows: empty perimeter = no row, `national` = all rows. */
function logisticsRegionFilter(
  column: string,
  user: User,
): { sql: string; params: string[] } {
  if (hasNationalPerimeter(user)) return { sql: '1 = 1', params: [] }
  const regions = perimetreRegions(user)
  if (regions.length === 0) return { sql: '1 = 0', params: [] }
  return { sql: `${column} IN (${regions.map(() => '?').join(', ')})`, params: regions }
}

// ---------------------------------------------------------------------------
// Scopes (every query is filtered by the role perimeter)
// ---------------------------------------------------------------------------

function needScope(user: User): { sql: string; params: (string | number)[] } {
  if (user.role === 'admin') return { sql: '1 = 1', params: [] }
  if (user.role === 'logistique') return logisticsRegionFilter('n.region', user)
  if (user.role === 'structure') return { sql: 'n.owner_id = ?', params: [user.id] }
  return {
    sql: `(EXISTS (SELECT 1 FROM donations sd WHERE sd.need_id = n.id AND sd.donor_id = ?)
      OR EXISTS (SELECT 1 FROM affectations sa JOIN donations sd2 ON sd2.id = sa.donation_id
                 WHERE sa.need_id = n.id AND sd2.donor_id = ?))`,
    params: [user.id, user.id],
  }
}

function donationScope(user: User): { sql: string; params: (string | number)[] } {
  if (user.role === 'admin') return { sql: '1 = 1', params: [] }
  if (user.role === 'logistique') {
    if (hasNationalPerimeter(user)) return { sql: '1 = 1', params: [] }
    const regions = perimetreRegions(user)
    if (regions.length === 0) return { sql: '1 = 0', params: [] }
    const placeholders = regions.map(() => '?').join(', ')
    return {
      sql: `(n.region IN (${placeholders})
        OR EXISTS (SELECT 1 FROM affectations sa JOIN needs sn ON sn.id = sa.need_id
                   WHERE sa.donation_id = d.id AND sn.region IN (${placeholders})))`,
      params: [...regions, ...regions],
    }
  }
  if (user.role === 'donateur') return { sql: 'd.donor_id = ?', params: [user.id] }
  return {
    sql: `(EXISTS (SELECT 1 FROM needs sn WHERE sn.id = d.need_id AND sn.owner_id = ?)
      OR EXISTS (SELECT 1 FROM affectations sa JOIN needs sn2 ON sn2.id = sa.need_id
                 WHERE sa.donation_id = d.id AND sn2.owner_id = ?))`,
    params: [user.id, user.id],
  }
}

function affectationScope(user: User): { sql: string; params: (string | number)[] } {
  if (user.role === 'admin') return { sql: '1 = 1', params: [] }
  if (user.role === 'logistique') return logisticsRegionFilter('n.region', user)
  if (user.role === 'structure') return { sql: 'n.owner_id = ?', params: [user.id] }
  return { sql: 'd.donor_id = ?', params: [user.id] }
}

function operationScope(user: User): { sql: string; params: (string | number)[] } {
  if (user.role === 'admin') return { sql: '1 = 1', params: [] }
  if (user.role === 'logistique') {
    if (hasNationalPerimeter(user)) return { sql: 'o.donation_id IS NOT NULL', params: [] }
    const regions = perimetreRegions(user)
    if (regions.length === 0) return { sql: '1 = 0', params: [] }
    const placeholders = regions.map(() => '?').join(', ')
    return {
      sql: `(o.donation_id IS NOT NULL AND (
        (o.need_id IS NOT NULL AND o.need_id IN (SELECT id FROM needs WHERE region IN (${placeholders})))
        OR (o.affectation_id IS NOT NULL AND o.affectation_id IN (
          SELECT a.id FROM affectations a JOIN needs n ON n.id = a.need_id WHERE n.region IN (${placeholders})))))`,
      params: [...regions, ...regions],
    }
  }
  if (user.role === 'donateur') return { sql: 'd.donor_id = ?', params: [user.id] }
  return {
    sql: `(EXISTS (SELECT 1 FROM needs sn WHERE sn.id = o.need_id AND sn.owner_id = ?)
      OR EXISTS (SELECT 1 FROM affectations sa JOIN needs sn2 ON sn2.id = sa.need_id
                 WHERE sa.donation_id = o.donation_id AND sn2.owner_id = ?)
      OR EXISTS (SELECT 1 FROM affectations sa2 JOIN needs sn3 ON sn3.id = sa2.need_id
                 WHERE sa2.id = o.affectation_id AND sn3.owner_id = ?))`,
    params: [user.id, user.id, user.id],
  }
}

/** A donation is visible to the admin, its donor, its preferred structure and affected structures. */
async function canAccessDonation(user: User, donation: Donation): Promise<boolean> {
  if (user.role === 'admin' || donation.donorId === user.id) return true
  if (user.role === 'logistique') {
    if (donation.needId !== null) {
      const need = await findNeed(donation.needId)
      if (need && inPerimetre(user, need.region)) return true
    }
    return donation.affectations.some((entry) => inPerimetre(user, entry.needRegion))
  }
  if (donation.needOwnerId === user.id) return true
  return donation.affectations.some((entry) => entry.needOwnerId === user.id)
}

// ---------------------------------------------------------------------------
// Referentials and session
// ---------------------------------------------------------------------------

api.get('/api/referentials', async (c) =>
  c.json({
    categories: CATEGORIES,
    regions: REGIONS,
    priorities: PRIORITIES,
    actions: ['accepter', 'refuser', 'retirer', 'collecter', 'distribuer', 'recevoir'],
  }),
)

api.get('/api/session', async (c) => c.json({ user: c.get('user') }))

api.post('/api/auth/register', async (c) => {
  const body = await readBody(c)
  only(body, ['accountType', 'displayName', 'organisation', 'email', 'phone', 'region', 'city', 'password'])
  const accountType = choice(body, 'accountType', 'Type de compte', [
    'donateur',
    'etablissement',
    'association',
  ])
  const role = accountType === 'donateur' ? 'donateur' : 'structure'
  const orgType = accountType === 'donateur' ? null : accountType
  const displayName = text(body, 'displayName', 'Nom', { min: 2, max: 120 })
  const organisation =
    role === 'structure'
      ? text(body, 'organisation', 'Organisation', { min: 2, max: 160 })
      : text(body, 'organisation', 'Organisation', { max: 160, optional: true })
  const address = email(body)
  const phone = text(body, 'phone', 'Téléphone', { max: 30, optional: true })
  const region = choice(body, 'region', 'Région', REGIONS)
  const city = text(body, 'city', 'Ville', { min: 2, max: 80 })
  const secret = password(body)

  const duplicate = (await one('SELECT id FROM users WHERE email = ?', [address])) as { id: number } | null
  if (duplicate) throw new HttpError(409, 'Un compte existe déjà avec cette adresse e-mail.')

  const status = role === 'structure' ? 'en_attente' : 'actif'
  const userId = await insertId(
    `INSERT INTO users (role, org_type, display_name, organisation, email, password_hash, phone, region, city, perimetre, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)`,
    [role, orgType, displayName, organisation, address, await hashPassword(secret), phone, region, city, status, Date.now()],
  )
  const row = (await one(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [userId])) as UserRow
  c.header('Set-Cookie', await createSession(row.id))
  if (role === 'structure')
    await notifyAdmins(
      'compte',
      'Nouvelle structure à valider',
      `${organisation} (${region}) attend la validation de son compte.`,
      'admin',
    )
  return c.json(
    {
      user: toUser(row),
      notice:
        role === 'structure'
          ? 'Votre compte est créé. Il doit être validé par un administrateur avant de publier des demandes.'
          : 'Votre compte donateur est créé.',
    },
    201,
  )
})

api.post('/api/auth/login', async (c) => {
  const body = await readBody(c)
  only(body, ['email', 'password'])
  const address = email(body)
  const secret = password(body)
  const row = (await one(
    `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email = ?`,
    [address],
  )) as (UserRow & { password_hash: string }) | null
  if (!row || !(await verifyPassword(secret, row.password_hash)))
    throw new HttpError(401, 'Adresse e-mail ou mot de passe incorrect.')
  if (row.status === 'refuse')
    throw new HttpError(403, 'Ce compte a été refusé. Contactez un administrateur.')
  c.header('Set-Cookie', await createSession(row.id))
  return c.json({ user: toUser(row) })
})

api.post('/api/auth/logout', async (c) => {
  await revokeSession(readCookie(c.req.header('Cookie'), SESSION_COOKIE))
  c.header('Set-Cookie', clearSessionCookie())
  return c.json({ ok: true })
})

api.get('/api/me', async (c) => c.json({ user: requireUser(c) }))

api.post('/api/me', async (c) => {
  const user = requireUser(c)
  const body = await readBody(c)
  only(body, ['displayName', 'organisation', 'phone', 'region', 'city'])
  const displayName = text(body, 'displayName', 'Nom', { min: 2, max: 120 })
  const organisation =
    user.role === 'structure'
      ? text(body, 'organisation', 'Organisation', { min: 2, max: 160 })
      : text(body, 'organisation', 'Organisation', { max: 160, optional: true })
  const phone = text(body, 'phone', 'Téléphone', { max: 30, optional: true })
  const region = choice(body, 'region', 'Région', REGIONS)
  const city = text(body, 'city', 'Ville', { min: 2, max: 80 })
  await execute(
    'UPDATE users SET display_name = ?, organisation = ?, phone = ?, region = ?, city = ? WHERE id = ?',
    [displayName, organisation, phone, region, city, user.id],
  )
  const row = (await one(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [user.id])) as UserRow
  return c.json({ user: toUser(row) })
})

// ---------------------------------------------------------------------------
// Module 2 — needs (public read, structure write)
// ---------------------------------------------------------------------------

api.get('/api/needs', async (c) => {
  const user = c.get('user')
  const where: string[] = []
  const params: (string | number)[] = []
  if (user?.role === 'logistique') {
    const scope = logisticsRegionFilter('n.region', user)
    where.push(scope.sql)
    params.push(...scope.params)
  }
  const region = c.req.query('region')
  const category = c.req.query('category')
  const status = c.req.query('status')
  const priority = c.req.query('priority')
  const search = c.req.query('q')
  const mine = c.req.query('mine')
  if (region) {
    where.push('n.region = ?')
    params.push(region)
  }
  if (category) {
    where.push('n.category_id = ?')
    params.push(category)
  }
  if (status) {
    where.push('n.status = ?')
    params.push(status)
  }
  if (priority) {
    where.push('n.priority = ?')
    params.push(priority)
  }
  if (mine === '1') {
    const owner = requireUser(c)
    where.push('n.owner_id = ?')
    params.push(owner.id)
  }
  if (search) {
    where.push("(n.title LIKE '%' || ? || '%' OR n.city LIKE '%' || ? || '%' OR n.description LIKE '%' || ? || '%')")
    params.push(search, search, search)
  }
  const sql = `${NEED_SELECT}
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY CASE n.status WHEN 'ouverte' THEN 0 ELSE 1 END, n.created_at DESC
    LIMIT 200`
  const rows = (await query(sql, params)) as NeedRow[]
  return c.json({ needs: rows.map(toNeed) })
})

api.get('/api/needs/:id', async (c) => {
  const need = await findNeed(Number(c.req.param('id')))
  if (!need) throw new HttpError(404, 'Demande introuvable.')
  return c.json({ need })
})

api.post('/api/needs', async (c) => {
  const user = requireActive(c)
  if (user.role !== 'structure')
    throw new HttpError(403, 'Seules les structures bénéficiaires publient des demandes.')
  const body = await readBody(c)
  only(body, ['title', 'description', 'categoryId', 'quantity', 'region', 'city', 'priority'])
  const title = text(body, 'title', 'Intitulé', { min: 3, max: 160 })
  const description = text(body, 'description', 'Description', { max: 600, optional: true })
  const categoryId = choice(body, 'categoryId', 'Catégorie', CATEGORY_IDS)
  const quantity = whole(body, 'quantity', 'Quantité')
  const region = choice(body, 'region', 'Région', REGIONS)
  const city = text(body, 'city', 'Ville', { min: 2, max: 80 })
  const priority = body.priority === undefined ? 'normale' : choice(body, 'priority', 'Priorité', PRIORITY_IDS)
  const now = Date.now()
  const needId = await insertId(
    `INSERT INTO needs (owner_id, title, description, category_id, quantity, region, city, priority, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ouverte', ?, ?)`,
    [user.id, title, description, categoryId, quantity, region, city, priority, now, now],
  )
  const need = await findNeed(needId)
  if (need)
    await notifyRegionDonors(
      region,
      'besoin',
      'Nouvelle demande dans votre région',
      `${need.ownerOrg || need.ownerName} recherche ${quantity} unité(s) de ${CATEGORY_LABELS[categoryId] ?? categoryId} à ${city}.`,
      'needs',
    )
  return c.json({ need }, 201)
})

api.patch('/api/needs/:id', async (c) => {
  const user = requireActive(c)
  const need = await findNeed(Number(c.req.param('id')))
  if (!need) throw new HttpError(404, 'Demande introuvable.')
  if (user.role !== 'structure' || need.ownerId !== user.id)
    throw new HttpError(403, 'Cette demande appartient à une autre structure.')
  const body = await readBody(c)
  only(body, ['title', 'description', 'categoryId', 'quantity', 'region', 'city', 'priority'])
  const title = text(body, 'title', 'Intitulé', { min: 3, max: 160 })
  const description = text(body, 'description', 'Description', { max: 600, optional: true })
  const categoryId = choice(body, 'categoryId', 'Catégorie', CATEGORY_IDS)
  const quantity = whole(body, 'quantity', 'Quantité')
  const region = choice(body, 'region', 'Région', REGIONS)
  const city = text(body, 'city', 'Ville', { min: 2, max: 80 })
  const priority =
    body.priority === undefined ? need.priority : choice(body, 'priority', 'Priorité', PRIORITY_IDS)
  const committed = need.committed + need.reserved
  if (quantity < committed)
    throw new HttpError(
      400,
      `La quantité ne peut pas être inférieure aux ${committed} unité(s) déjà promises (engagées ou réservées).`,
    )
  await execute(
    'UPDATE needs SET title = ?, description = ?, category_id = ?, quantity = ?, region = ?, city = ?, priority = ?, updated_at = ? WHERE id = ?',
    [title, description, categoryId, quantity, region, city, priority, Date.now(), need.id],
  )
  await refreshNeedStatus(need.id)
  return c.json({ need: await findNeed(need.id) })
})

api.patch('/api/needs/:id/status', async (c) => {
  const user = requireActive(c)
  const need = await findNeed(Number(c.req.param('id')))
  if (!need) throw new HttpError(404, 'Demande introuvable.')
  if (user.role !== 'structure' || need.ownerId !== user.id)
    throw new HttpError(403, 'Cette demande appartient à une autre structure.')
  const body = await readBody(c)
  only(body, ['status'])
  const status = choice(body, 'status', 'Statut', ['ouverte', 'cloturee'] as const)
  await execute('UPDATE needs SET status = ?, updated_at = ? WHERE id = ?', [status, Date.now(), need.id])
  if (status === 'ouverte') await refreshNeedStatus(need.id)
  return c.json({ need: await findNeed(need.id) })
})

// ---------------------------------------------------------------------------
// Module 3 — donations (proposal, preferred need, withdrawal)
// ---------------------------------------------------------------------------

api.get('/api/donations', async (c) => {
  const user = requireUser(c)
  const scope = donationScope(user)
  const where = [scope.sql]
  const params: (string | number)[] = [...scope.params]
  const status = c.req.query('status')
  const category = c.req.query('category')
  const needId = c.req.query('needId')
  const mine = c.req.query('mine')
  if (category) {
    where.push('d.category_id = ?')
    params.push(category)
  }
  if (needId) {
    where.push('d.need_id = ?')
    params.push(Number(needId))
  }
  if (mine === '1') {
    where.push('d.donor_id = ?')
    params.push(user.id)
  }
  const rows = (await query(
    `${DONATION_SELECT} WHERE ${where.join(' AND ')} ORDER BY d.created_at DESC LIMIT 300`,
    params,
  )) as DonationRow[]
  let donations = await withAffectations(rows.map(toDonation))
  if (status) donations = donations.filter((donation) => donation.status === status)
  return c.json({ donations })
})

api.post('/api/donations', async (c) => {
  const user = requireActive(c)
  if (user.role !== 'donateur')
    throw new HttpError(403, 'Seuls les donateurs publient des propositions de dons.')
  const body = await readBody(c)
  only(body, ['item', 'quantity', 'categoryId', 'needId', 'note'])
  const item = text(body, 'item', 'Matériel proposé', { min: 3, max: 160 })
  const quantity = whole(body, 'quantity', 'Quantité')
  const categoryId = choice(body, 'categoryId', 'Catégorie', CATEGORY_IDS)
  const needId = optionalId(body, 'needId')
  const note = text(body, 'note', 'Précisions', { max: 400, optional: true })

  // The preferred need is only an indication: no assignment is created here.
  if (needId) {
    const need = await findNeed(needId)
    if (!need) throw new HttpError(404, 'Demande introuvable.')
    if (need.status === 'cloturee')
      throw new HttpError(400, 'Cette demande est clôturée et ne reçoit plus de proposition.')
  }

  const now = Date.now()
  const donationId = await insertId(
    `INSERT INTO donations (donor_id, need_id, category_id, item, quantity, withdrawn_quantity, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    [user.id, needId, categoryId, item, quantity, note, now, now],
  )
  await logOperation({
    donationId,
    needId,
    type: 'proposition',
    actorId: user.id,
    location: '',
    note,
  })
  if (needId) {
    const need = await findNeed(needId)
    if (need)
      await notify(
        need.ownerId,
        'don',
        'Nouvelle proposition de don',
        `${user.displayName} propose ${quantity} unité(s) de ${item} pour « ${need.title} ». Vous serez notifié quand l’administration l’affectera.`,
        'donations',
      )
  }
  return c.json({ donation: await findDonationWithAffectations(donationId) }, 201)
})

/** The donor withdraws quantities that are not reserved or engaged. */
api.post('/api/donations/:id/withdraw', async (c) => {
  const user = requireActive(c)
  if (user.role !== 'donateur')
    throw new HttpError(403, 'Seul le donateur retire ses quantités proposées.')
  const donationId = Number(c.req.param('id'))
  const body = await readBody(c)
  only(body, ['quantity', 'note'])
  const requested = whole(body, 'quantity', 'Quantité à retirer')
  const note = text(body, 'note', 'Motif', { max: 400, optional: true })

  await withTransaction(async () => {
    await one('SELECT id FROM donations WHERE id = ? FOR UPDATE', [donationId])
    const donation = await findDonationWithAffectations(donationId)
    if (!donation) throw new HttpError(404, 'Don introuvable.')
    if (donation.donorId !== user.id)
      throw new HttpError(403, 'Vous n’êtes pas autorisé à effectuer cette action.')
    if (requested > donation.availableQuantity)
      throw new HttpError(
        400,
        `Seules ${donation.availableQuantity} unité(s) sont retirables (hors réservations et engagements).`,
      )
    const now = Date.now()
    await execute(
      'UPDATE donations SET withdrawn_quantity = withdrawn_quantity + ?, updated_at = ? WHERE id = ?',
      [requested, now, donationId],
    )
    await logOperation({
      donationId,
      needId: donation.needId,
      type: 'retrait',
      actorId: user.id,
      location: '',
      note: note || `Retrait de ${requested} unité(s) sur ${donation.quantity} proposée(s).`,
    })
    if (donation.needOwnerId !== null)
      await notify(
        donation.needOwnerId,
        'don',
        'Quantités retirées',
        `${user.displayName} a retiré ${requested} unité(s) de « ${donation.item} »${note ? ` : ${note}` : ''}.`,
        'donations',
      )
  })
  return c.json({ donation: await findDonationWithAffectations(donationId) })
})

// ---------------------------------------------------------------------------
// Affectations — created by the administrator, decided by the structure,
// operated by the logistics manager, received by the owning structure
// ---------------------------------------------------------------------------

api.get('/api/affectations', async (c) => {
  const user = requireUser(c)
  const scope = affectationScope(user)
  const rows = (await query(
    `${AFFECTATION_SELECT} WHERE ${scope.sql} ORDER BY a.created_at DESC, a.id DESC LIMIT 300`,
    scope.params,
  )) as AffectationRow[]
  return c.json({ affectations: rows.map(toAffectation) })
})

api.post('/api/donations/:id/affectations', async (c) => {
  const admin = requireAdmin(c)
  const donationId = Number(c.req.param('id'))
  const body = await readBody(c)
  only(body, ['needId', 'quantity', 'note'])
  const needId = optionalId(body, 'needId')
  if (needId === null) throw new HttpError(400, 'Le champ « Demande » est obligatoire.')
  const quantity = whole(body, 'quantity', 'Quantité affectée')
  const note = text(body, 'note', 'Commentaire', { max: 400, optional: true })

  let affectationId = 0
  await withTransaction(async () => {
    await one('SELECT id FROM donations WHERE id = ? FOR UPDATE', [donationId])
    await one('SELECT id FROM needs WHERE id = ? FOR UPDATE', [needId])
    const donation = await findDonationWithAffectations(donationId)
    if (!donation) throw new HttpError(404, 'Don introuvable.')
    const need = await findNeed(needId)
    if (!need) throw new HttpError(404, 'Demande introuvable.')
    const owner = await one<{ status: string; role: string }>('SELECT status, role FROM users WHERE id = ?', [need.ownerId])
    if (!owner || owner.role !== 'structure' || owner.status !== 'actif')
      throw new HttpError(409, 'La structure propriétaire de cette demande n’est pas un compte validé.')
    if (need.categoryId !== donation.categoryId)
      throw new HttpError(400, 'La demande cible n’est pas de la même catégorie que le don.')
    if (need.status !== 'ouverte')
      throw new HttpError(409, 'Cette demande n’est pas ouverte aux nouvelles affectations.')
    if (quantity > donation.availableQuantity)
      throw new HttpError(
        400,
        `Il ne reste que ${donation.availableQuantity} unité(s) disponible(s) sur ce don.`,
      )
    const capacity = needAvailable(need)
    if (quantity > capacity)
      throw new HttpError(
        400,
        `La quantité dépasse le reste à couvrir de la demande (${capacity} unité(s) disponibles, réservations déduites).`,
      )
    const now = Date.now()
    affectationId = await insertId(
      `INSERT INTO affectations
       (donation_id, need_id, quantity_proposed, quantity_accepted, quantity_received, status, note,
        admin_id, date_acceptation, date_collecte, date_distribution, date_reception, note_reception, created_at)
       VALUES (?, ?, ?, NULL, NULL, 'en_attente_acceptation', ?, ?, NULL, NULL, NULL, NULL, '', ?)`,
      [donation.id, needId, quantity, note, admin.id, now],
    )
    await logOperation({
      donationId: donation.id,
      needId,
      affectationId,
      type: 'affectation',
      actorId: admin.id,
      location: '',
      note: note || `Affectation de ${quantity} unité(s) à la demande « ${need.title} ».`,
    })
    if (need.ownerId !== admin.id)
      await notify(
        need.ownerId,
        'don',
        'Une affectation attend votre décision',
        `${quantity} unité(s) de ${donation.item} vous sont proposées pour « ${need.title} ». Acceptez tout ou partie ou refusez.`,
        'donations',
      )
    if (donation.donorId !== admin.id)
      await notify(
        donation.donorId,
        'don',
        'Votre don a une affectation proposée',
        `${quantity} unité(s) de « ${donation.item} » sont proposées à « ${need.title} » (${need.ownerName}).`,
        'donations',
      )
  })
  return c.json(
    {
      affectation: await findAffectation(affectationId),
      donation: await findDonationWithAffectations(donationId),
    },
    201,
  )
})

/** The structure owning the need accepts (all or part) or refuses its own affectation. */
api.post('/api/affectations/:id/decision', async (c) => {
  const user = requireActive(c)
  if (user.role !== 'structure')
    throw new HttpError(403, 'Seule la structure destinataire décide de son affectation.')
  const id = Number(c.req.param('id'))
  const body = await readBody(c)
  only(body, ['decision', 'quantityAccepted', 'note'])
  const decision = choice(body, 'decision', 'Décision', ['accepter', 'refuser'] as const)
  const note = text(body, 'note', 'Motif', { max: 400, optional: true })

  await withTransaction(async () => {
    await one('SELECT id FROM affectations WHERE id = ? FOR UPDATE', [id])
    const affectation = await findAffectation(id)
    if (!affectation) throw new HttpError(404, 'Affectation introuvable.')
    if (affectation.needOwnerId !== user.id)
      throw new HttpError(403, 'Cette affectation ne concerne pas votre structure.')
    if (affectation.status !== 'en_attente_acceptation')
      throw new HttpError(409, 'Cette affectation a déjà reçu une décision.')
    const now = Date.now()
    if (decision === 'refuser') {
      await execute(
        "UPDATE affectations SET status = 'refusee', note = ? WHERE id = ?",
        [note || affectation.note, id],
      )
      await logOperation({
        donationId: affectation.donationId,
        needId: affectation.needId,
        affectationId: id,
        type: 'refus',
        actorId: user.id,
        location: '',
        note: note || `Affectation refusée (${affectation.quantityProposed} unité(s) libérées).`,
      })
      await notify(
        affectation.donorId,
        'don',
        'Affectation refusée',
        `${user.organisation || user.displayName} a refusé les ${affectation.quantityProposed} unité(s) de « ${affectation.donationItem} »${note ? ` : ${note}` : ''}. Elles redeviennent disponibles.`,
        'donations',
      )
      await notifyAdmins(
        'don',
        'Affectation refusée',
        `${user.organisation || user.displayName} a refusé ${affectation.quantityProposed} unité(s) de « ${affectation.donationItem} » : quantités à réaffecter.`,
        'admin',
      )
      return
    }
    let accepted = affectation.quantityProposed
    if (body.quantityAccepted !== undefined && body.quantityAccepted !== null && body.quantityAccepted !== '') {
      accepted = whole(body, 'quantityAccepted', 'Quantité acceptée', affectation.quantityProposed)
    }
    await execute(
      "UPDATE affectations SET status = 'acceptee', quantity_accepted = ?, date_acceptation = ?, note = ? WHERE id = ?",
      [accepted, now, note || affectation.note, id],
    )
    await logOperation({
      donationId: affectation.donationId,
      needId: affectation.needId,
      affectationId: id,
      type: 'acceptation',
      actorId: user.id,
      location: '',
      note:
        note ||
        (accepted === affectation.quantityProposed
          ? `Affectation acceptée en totalité (${accepted} unité(s)).`
          : `Affectation acceptée partiellement : ${accepted} sur ${affectation.quantityProposed} unité(s).`),
    })
    await refreshNeedStatus(affectation.needId, now)
    await notify(
      affectation.donorId,
      'don',
      'Affectation acceptée',
      `${user.organisation || user.displayName} a accepté ${accepted} unité(s) sur ${affectation.quantityProposed} de « ${affectation.donationItem} » pour « ${affectation.needTitle} ».`,
      'donations',
    )
  })
  const affectation = await findAffectation(id)
  return c.json({
    affectation,
    donation: affectation ? await findDonationWithAffectations(affectation.donationId) : null,
  })
})

/** The administrator cancels a pending affectation; the quantity becomes available again. */
api.post('/api/affectations/:id/cancel', async (c) => {
  const admin = requireAdmin(c)
  const id = Number(c.req.param('id'))
  const body = await readBody(c)
  only(body, ['note'])
  const note = text(body, 'note', 'Motif', { max: 400, optional: true })
  await withTransaction(async () => {
    await one('SELECT id FROM affectations WHERE id = ? FOR UPDATE', [id])
    const affectation = await findAffectation(id)
    if (!affectation) throw new HttpError(404, 'Affectation introuvable.')
    if (affectation.status !== 'en_attente_acceptation')
      throw new HttpError(409, 'Seule une affectation en attente de décision peut être annulée.')
    await execute("UPDATE affectations SET status = 'annulee', note = ? WHERE id = ?", [note || affectation.note, id])
    await logOperation({
      donationId: affectation.donationId,
      needId: affectation.needId,
      affectationId: id,
      type: 'annulation',
      actorId: admin.id,
      location: '',
      note: note || `Affectation annulée par l’administration (${affectation.quantityProposed} unité(s) libérées).`,
    })
    await notify(
      affectation.needOwnerId,
      'don',
      'Affectation annulée',
      `L’administration a annulé la proposition portant sur ${affectation.quantityProposed} unité(s) de « ${affectation.donationItem} ».`,
      'donations',
    )
  })
  const affectation = await findAffectation(id)
  return c.json({
    affectation,
    donation: affectation ? await findDonationWithAffectations(affectation.donationId) : null,
  })
})

/** Logistics manager records the collection of an accepted affectation. */
api.post('/api/affectations/:id/collect', async (c) => {
  const user = requireLogistics(c)
  const id = Number(c.req.param('id'))
  const body = await readBody(c)
  only(body, ['location', 'note'])
  const location = text(body, 'location', 'Lieu de collecte', { min: 2, max: 120 })
  const note = text(body, 'note', 'Commentaire', { max: 400, optional: true })
  await withTransaction(async () => {
    await one('SELECT id FROM affectations WHERE id = ? FOR UPDATE', [id])
    const affectation = await findAffectation(id)
    if (!affectation) throw new HttpError(404, 'Affectation introuvable.')
    if (!inPerimetre(user, affectation.needRegion))
      throw new HttpError(403, 'Cette affectation est hors de votre périmètre logistique.')
    if (affectation.status !== 'acceptee')
      throw new HttpError(409, 'La collecte ne peut être enregistrée qu’après l’acceptation de l’affectation.')
    const now = Date.now()
    await execute(
      "UPDATE affectations SET status = 'en_cours_collecte', date_collecte = ?, note = ? WHERE id = ?",
      [now, affectation.note, id],
    )
    await logOperation({
      donationId: affectation.donationId,
      needId: affectation.needId,
      affectationId: id,
      type: 'collecte',
      actorId: user.id,
      location,
      note: note || `Collecte de ${affectation.quantityAccepted ?? affectation.quantityProposed} unité(s) enregistrée.`,
    })
    await notify(
      affectation.donorId,
      'collecte',
      'Collecte enregistrée',
      `La collecte de « ${affectation.donationItem} » est enregistrée${location ? ` à ${location}` : ''}.`,
      'donations',
    )
    await notify(
      affectation.needOwnerId,
      'collecte',
      'Collecte enregistrée',
      `La collecte de ${affectation.quantityAccepted ?? affectation.quantityProposed} unité(s) de « ${affectation.donationItem} » est enregistrée${location ? ` à ${location}` : ''}.`,
      'donations',
    )
  })
  return c.json({ affectation: await findAffectation(id) })
})

/** Logistics manager records the distribution; the structure then confirms reception. */
api.post('/api/affectations/:id/distribute', async (c) => {
  const user = requireLogistics(c)
  const id = Number(c.req.param('id'))
  const body = await readBody(c)
  only(body, ['location', 'note'])
  const location = text(body, 'location', 'Lieu de distribution', { max: 120, optional: true })
  const note = text(body, 'note', 'Commentaire', { max: 400, optional: true })
  await withTransaction(async () => {
    await one('SELECT id FROM affectations WHERE id = ? FOR UPDATE', [id])
    const affectation = await findAffectation(id)
    if (!affectation) throw new HttpError(404, 'Affectation introuvable.')
    if (!inPerimetre(user, affectation.needRegion))
      throw new HttpError(403, 'Cette affectation est hors de votre périmètre logistique.')
    if (affectation.status !== 'en_cours_collecte')
      throw new HttpError(409, 'La distribution ne peut être enregistrée qu’après la collecte.')
    const now = Date.now()
    await execute(
      "UPDATE affectations SET status = 'distribuee', date_distribution = ? WHERE id = ?",
      [now, id],
    )
    await logOperation({
      donationId: affectation.donationId,
      needId: affectation.needId,
      affectationId: id,
      type: 'distribution',
      actorId: user.id,
      location,
      note: note || `Distribution de ${affectation.quantityAccepted ?? affectation.quantityProposed} unité(s) enregistrée.`,
    })
    await notify(
      affectation.donorId,
      'collecte',
      'Distribution enregistrée',
      `La distribution de « ${affectation.donationItem} » est enregistrée. La structure destinataire confirme la réception.`,
      'donations',
    )
    await notify(
      affectation.needOwnerId,
      'collecte',
      'Matériel distribué : réception à confirmer',
      `La distribution de ${affectation.quantityAccepted ?? affectation.quantityProposed} unité(s) de « ${affectation.donationItem} » est enregistrée. Confirmez la réception de cette affectation.`,
      'donations',
    )
  })
  return c.json({ affectation: await findAffectation(id) })
})

/**
 * The owning structure confirms reception once per affectation. The received
 * quantity is between zero and the accepted quantity; a partial reception
 * requires an explanatory comment and is never counted as complete.
 */
api.post('/api/affectations/:id/receive', async (c) => {
  const user = requireActive(c)
  if (user.role !== 'structure')
    throw new HttpError(403, 'Seule la structure bénéficiaire confirme la réception.')
  const id = Number(c.req.param('id'))
  const body = await readBody(c)
  only(body, ['quantityReceived', 'note'])
  const note = text(body, 'note', 'Note de réception', { max: 400, optional: true })

  await withTransaction(async () => {
    await one('SELECT id FROM affectations WHERE id = ? FOR UPDATE', [id])
    const affectation = await findAffectation(id)
    if (!affectation) throw new HttpError(404, 'Affectation introuvable.')
    if (affectation.needOwnerId !== user.id)
      throw new HttpError(403, 'Cette affectation ne concerne pas votre structure.')
    if (affectation.dateReception !== null)
      throw new HttpError(409, 'La réception de cette affectation est déjà confirmée.')
    if (affectation.status !== 'distribuee')
      throw new HttpError(
        409,
        'La réception se confirme après l’enregistrement de la distribution.',
      )
    const accepted = affectation.quantityAccepted ?? affectation.quantityProposed
    const quantityReceived = nonNegative(body, 'quantityReceived', 'Quantité reçue', accepted)
    const partial = quantityReceived < accepted
    if (partial && !note)
      throw new HttpError(400, 'Une réception partielle nécessite un commentaire explicatif.')
    const status = partial ? 'reception_partielle' : 'reception_confirmee'
    const now = Date.now()
    const updated = await execute(
      `UPDATE affectations
       SET status = ?, quantity_received = ?, date_reception = ?, note_reception = ?
       WHERE id = ? AND date_reception IS NULL`,
      [status, quantityReceived, now, note, id],
    )
    if (updated === 0)
      throw new HttpError(409, 'La réception de cette affectation est déjà confirmée.')
    await logOperation({
      donationId: affectation.donationId,
      needId: affectation.needId,
      affectationId: id,
      type: 'reception',
      actorId: user.id,
      location: '',
      note: [`${quantityReceived} / ${accepted} unité(s) reçue(s).`, note].filter(Boolean).join(' '),
    })
    await notify(
      affectation.donorId,
      'reception',
      partial ? 'Réception partielle confirmée' : 'Réception confirmée',
      `${user.organisation || user.displayName} a confirmé la réception de ${quantityReceived} unité(s) sur ${accepted} de « ${affectation.donationItem} ». Votre reçu est disponible.`,
      'reports',
    )
  })
  const affectation = await findAffectation(id)
  return c.json({
    affectation,
    donation: affectation ? await findDonationWithAffectations(affectation.donationId) : null,
  })
})

api.get('/api/donations/:id/history', async (c) => {
  const user = requireUser(c)
  const donation = await findDonationWithAffectations(Number(c.req.param('id')))
  if (!donation) throw new HttpError(404, 'Don introuvable.')
  if (!(await canAccessDonation(user, donation)))
    throw new HttpError(403, 'Ce don ne vous concerne pas.')
  const rows = (await query(
    `${OPERATION_SELECT} WHERE o.donation_id = ? ORDER BY o.created_at ASC, o.id ASC`,
    [donation.id],
  )) as OperationRow[]
  return c.json({ operations: rows.map(toOperation) })
})

api.get('/api/history', async (c) => {
  const user = requireUser(c)
  const scope = operationScope(user)
  const rows = (await query(
    `${OPERATION_SELECT} WHERE ${scope.sql} ORDER BY o.created_at DESC, o.id DESC LIMIT 200`,
    scope.params,
  )) as OperationRow[]
  return c.json({ operations: rows.map(toOperation) })
})

// ---------------------------------------------------------------------------
// Module 5 — dashboard and statistics (same quantities as the business rules)
// ---------------------------------------------------------------------------

async function computeStats(user: User): Promise<Stats> {
  const needsOf = needScope(user)
  const donationsOf = donationScope(user)
  const operationsOf = operationScope(user)

  const needRows = (await query(`${NEED_SELECT} WHERE ${needsOf.sql} LIMIT 2000`, needsOf.params)) as NeedRow[]
  const needs = needRows.map(toNeed)

  const donationRows = (await query(
    `${DONATION_SELECT} WHERE ${donationsOf.sql} ORDER BY d.created_at DESC LIMIT 2000`,
    donationsOf.params,
  )) as DonationRow[]
  const donations = await withAffectations(donationRows.map(toDonation))

  const pendingAccounts =
    user.role === 'admin'
      ? Number((await one<{ total: number }>("SELECT COUNT(*) AS total FROM users WHERE status = 'en_attente'"))?.total ?? 0)
      : 0

  const categories = new Map<string, { categoryId: string; quantity: number; count: number }>()
  for (const donation of donations) {
    if (donation.acceptedQuantity <= 0) continue
    const entry = categories.get(donation.categoryId) ?? {
      categoryId: donation.categoryId,
      quantity: 0,
      count: 0,
    }
    entry.quantity += donation.acceptedQuantity
    entry.count += 1
    categories.set(donation.categoryId, entry)
  }

  const regions = new Map<string, { region: string; needs: number; requested: number; received: number }>()
  const structures = new Map<
    number,
    { ownerId: number; name: string; organisation: string; needs: number; requested: number; received: number }
  >()
  for (const need of needs) {
    const region = regions.get(need.region) ?? {
      region: need.region,
      needs: 0,
      requested: 0,
      received: 0,
    }
    region.needs += 1
    region.requested += need.quantity
    region.received += need.received
    regions.set(need.region, region)

    const structure = structures.get(need.ownerId) ?? {
      ownerId: need.ownerId,
      name: need.ownerName,
      organisation: need.ownerOrg,
      needs: 0,
      requested: 0,
      received: 0,
    }
    structure.needs += 1
    structure.requested += need.quantity
    structure.received += need.received
    structures.set(need.ownerId, structure)
  }

  const recentRows = (await query(
    `${OPERATION_SELECT} WHERE ${operationsOf.sql} ORDER BY o.created_at DESC, o.id DESC LIMIT 6`,
    operationsOf.params,
  )) as OperationRow[]

  return {
    needsTotal: needs.length,
    needsOpen: needs.filter((need) => need.status === 'ouverte').length,
    needsSatisfied: needs.filter((need) => need.status === 'satisfaite').length,
    needsClosed: needs.filter((need) => need.status === 'cloturee').length,
    requestedQuantity: needs.reduce((total, need) => total + need.quantity, 0),
    proposedQuantity: donations.reduce((total, donation) => total + donation.quantity, 0),
    reservedQuantity: donations.reduce((total, donation) => total + donation.reservedQuantity, 0),
    acceptedQuantity: donations.reduce((total, donation) => total + donation.acceptedQuantity, 0),
    distributedQuantity: donations.reduce((total, donation) => total + donation.distributedQuantity, 0),
    receivedQuantity: donations.reduce((total, donation) => total + donation.receivedQuantity, 0),
    donationsCount: donations.length,
    donationsPending: donations.filter(
      (donation) => donation.status === 'propose' || donation.status === 'en_attente_acceptation',
    ).length,
    donorsCount: new Set(donations.map((donation) => donation.donorId)).size,
    structuresCount: new Set(needs.map((need) => need.ownerId)).size,
    pendingAccounts,
    byCategory: [...categories.values()].sort((a, b) => b.quantity - a.quantity),
    byRegion: [...regions.values()].sort((a, b) => b.requested - a.requested),
    byStructure: [...structures.values()].sort((a, b) => b.requested - a.requested).slice(0, 20),
    recent: recentRows.map(toOperation),
  }
}

api.get('/api/stats', async (c) => c.json({ stats: await computeStats(requireUser(c)) }))

// ---------------------------------------------------------------------------
// Module 6 — cartography, recommendations, notifications, optimisation, exports
// ---------------------------------------------------------------------------

/** Public map of the needs by region (no private data is exposed). */
api.get('/api/map', async (c) => {
  const requested = c.req.query('category')
  const category =
    requested && (CATEGORY_IDS as readonly string[]).includes(requested) ? requested : null
  const where = ["n.status <> 'cloturee'"]
  const params: (string | number)[] = []
  if (category) {
    where.push('n.category_id = ?')
    params.push(category)
  }
  const rows = (await query(`${NEED_SELECT} WHERE ${where.join(' AND ')} LIMIT 2000`, params)) as NeedRow[]
  const regions = new Map<string, MapRegion>()
  for (const need of rows.map(toNeed)) {
    const point = REGION_COORDS[need.region]
    if (!point) continue
    const entry: MapRegion =
      regions.get(need.region) ?? {
        region: need.region,
        lat: point.lat,
        lng: point.lng,
        needs: 0,
        open: 0,
        requested: 0,
        committed: 0,
        received: 0,
        byCategory: {},
      }
    entry.needs += 1
    if (need.status === 'ouverte') entry.open += 1
    entry.requested += need.quantity
    entry.committed += need.committed
    entry.received += need.received
    entry.byCategory[need.categoryId] = (entry.byCategory[need.categoryId] ?? 0) + need.quantity
    regions.set(need.region, entry)
  }
  return c.json({
    category,
    regions: [...regions.values()].sort((a, b) => b.requested - a.requested),
  })
})

api.get('/api/recommendations', async (c) => {
  const user = requireUser(c)
  const originRegion = user.region || REGIONS[0]
  const now = Date.now()
  const rows = (await query(
    `${NEED_SELECT} WHERE n.status = 'ouverte' ${user.role === 'structure' ? 'AND n.owner_id = ?' : ''}
     ORDER BY n.created_at ASC LIMIT 60`,
    user.role === 'structure' ? [user.id] : [],
  )) as NeedRow[]
  const suggestions: Suggestion[] = rows
    .map(toNeed)
    .map((need) => ({ need, ...scoreNeedForDonor(need, originRegion, now) }))
    .filter((entry) => entry.remaining > 0)
    .sort((a, b) => b.score - a.score || a.need.createdAt - b.need.createdAt)
    .slice(0, 6)
  return c.json({ originRegion, suggestions })
})

api.get('/api/notifications', async (c) => {
  const user = requireUser(c)
  return c.json({ notifications: await listNotifications(user.id), unread: await unreadCount(user.id) })
})

api.post('/api/notifications/read', async (c) => {
  const user = requireUser(c)
  return c.json({ updated: await markAllRead(user.id), unread: await unreadCount(user.id) })
})

api.post('/api/notifications/:id/read', async (c) => {
  const user = requireUser(c)
  await markRead(user.id, Number(c.req.param('id')))
  return c.json({ unread: await unreadCount(user.id) })
})

async function currentPlan(): Promise<AllocationPlan> {
  const donationRows = (await query(`${DONATION_SELECT} ORDER BY d.created_at ASC LIMIT 500`, [])) as DonationRow[]
  const donations = (await withAffectations(donationRows.map(toDonation))).filter(
    (donation) => donation.availableQuantity > 0,
  )
  const needRows = (await query(
    `${NEED_SELECT} WHERE n.status = 'ouverte' ORDER BY n.created_at ASC LIMIT 200`,
    [],
  )) as NeedRow[]
  return buildAllocationPlan(donations, needRows.map(toNeed))
}

api.get('/api/admin/allocations', async (c) => {
  requireAdmin(c)
  return c.json({ plan: await currentPlan() })
})

api.post('/api/admin/allocations/apply', async (c) => {
  const admin = requireAdmin(c)
  const body = await readBody(c)
  only(body, [])
  const plan = await currentPlan()
  if (plan.proposals.length === 0)
    throw new HttpError(400, 'Aucune affectation pertinente à appliquer.')

  const applied = await withTransaction(async () => {
    let count = 0
    for (const proposal of plan.proposals) {
      await one('SELECT id FROM donations WHERE id = ? FOR UPDATE', [proposal.donationId])
      const donation = await findDonationWithAffectations(proposal.donationId)
      if (!donation || proposal.quantity > donation.availableQuantity) continue
      await one('SELECT id FROM needs WHERE id = ? FOR UPDATE', [proposal.needId])
      const need = await findNeed(proposal.needId)
      if (!need || need.status !== 'ouverte') continue
      if (need.categoryId !== donation.categoryId) continue
      if (proposal.quantity > needAvailable(need)) continue
      const now = Date.now()
      const affectationId = await insertId(
        `INSERT INTO affectations
         (donation_id, need_id, quantity_proposed, quantity_accepted, quantity_received, status, note,
          admin_id, date_acceptation, date_collecte, date_distribution, date_reception, note_reception, created_at)
         VALUES (?, ?, ?, NULL, NULL, 'en_attente_acceptation', ?, ?, NULL, NULL, NULL, NULL, '', ?)`,
        [
          donation.id,
          need.id,
          proposal.quantity,
          `Affectation optimisée (score ${proposal.score}).`,
          admin.id,
          now,
        ],
      )
      count += 1
      await logOperation({
        donationId: donation.id,
        needId: need.id,
        affectationId,
        type: 'affectation',
        actorId: admin.id,
        location: '',
        note: `Affectation optimisée (score ${proposal.score}, priorité ${need.priority}) vers la demande « ${need.title} » : ${proposal.quantity} unité(s). ${proposal.reasons.join(' · ')}`,
      })
      if (need.ownerId !== admin.id)
        await notify(
          need.ownerId,
          'don',
          'Une affectation attend votre décision',
          `${proposal.quantity} unité(s) de ${donation.item} vous sont proposées pour « ${need.title} ». Acceptez tout ou partie ou refusez.`,
          'donations',
        )
      if (donation.donorId !== admin.id)
        await notify(
          donation.donorId,
          'don',
          'Votre don a une affectation proposée',
          `${proposal.quantity} unité(s) de « ${donation.item} » sont proposées à « ${need.title} » (${need.ownerName}).`,
          'donations',
        )
    }
    return count
  })
  return c.json({ applied, plan: await currentPlan() })
})

/** Receipt of a donation: the donor owner and the administrator only. */
api.get('/api/donations/:id/receipt', async (c) => {
  const user = requireUser(c)
  const donation = await findDonationWithAffectations(Number(c.req.param('id')))
  if (!donation) throw new HttpError(404, 'Don introuvable.')
  if (user.role !== 'admin' && donation.donorId !== user.id)
    throw new HttpError(403, 'Ce reçu ne vous concerne pas.')
  if (donation.receivedAt === null)
    throw new HttpError(409, 'Le reçu sera disponible après la confirmation de réception.')
  const operations = (await query(
    `${OPERATION_SELECT} WHERE o.donation_id = ? ORDER BY o.created_at ASC, o.id ASC`,
    [donation.id],
  )) as OperationRow[]
  const bytes = await buildReceiptPdf({
    donation,
    need: donation.needId ? await findNeed(donation.needId) : null,
    operations: operations.map(toOperation),
  })
  return pdfResponse(bytes, `recu-${receiptNumber(donation)}.pdf`)
})

/** Turns the generated bytes into a downloadable attachment. */
function pdfResponse(bytes: Uint8Array, filename: string): Response {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new Response(copy.buffer, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}

/** Global reports are reserved to the administrator. */
api.get('/api/reports/donations', async (c) => {
  requireAdmin(c)
  const rows = (await query(`${DONATION_SELECT} ORDER BY d.created_at DESC LIMIT 5000`, [])) as DonationRow[]
  const donations = await withAffectations(rows.map(toDonation))
  const stamp = new Date().toISOString().slice(0, 10)
  return new Response(donationsCsv(donations), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="dons-${stamp}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
})

api.get('/api/reports/synthesis', async (c) => {
  const user = requireAdmin(c)
  const stats = await computeStats(user)
  const format = c.req.query('format') ?? 'pdf'
  if (format !== 'pdf' && format !== 'csv')
    throw new HttpError(400, 'Format de rapport non pris en charge.')
  const stamp = new Date().toISOString().slice(0, 10)
  if (format === 'csv')
    return new Response(synthesisCsv(stats), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="synthese-${stamp}.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  const bytes = await buildSynthesisPdf(stats, 'ensemble de la plateforme')
  return pdfResponse(bytes, `synthese-${stamp}.pdf`)
})

// ---------------------------------------------------------------------------
// Module 1 — account validation and secure role attribution
// ---------------------------------------------------------------------------

api.get('/api/admin/users', async (c) => {
  requireAdmin(c)
  const status = c.req.query('status')
  const where = status ? 'WHERE status = ?' : ''
  const params = status ? [status] : []
  const rows = (await query(
    `SELECT ${USER_COLUMNS} FROM users ${where}
     ORDER BY CASE status WHEN 'en_attente' THEN 0 WHEN 'refuse' THEN 2 ELSE 1 END, created_at DESC
     LIMIT 200`,
    params,
  )) as UserRow[]
  return c.json({ users: rows.map(toUser) })
})

api.post('/api/admin/users/:id/status', async (c) => {
  const admin = requireAdmin(c)
  const targetId = Number(c.req.param('id'))
  if (targetId === admin.id)
    throw new HttpError(400, 'Vous ne pouvez pas modifier votre propre compte.')
  const body = await readBody(c)
  only(body, ['status'])
  const status = choice(body, 'status', 'Statut', ['actif', 'refuse', 'en_attente'] as const)
  const target = (await one('SELECT id, role, status FROM users WHERE id = ?', [targetId])) as {
    id: number
    role: string
    status: string
  } | null
  if (!target) throw new HttpError(404, 'Compte introuvable.')
  if (target.role === 'admin' && status !== 'actif')
    throw new HttpError(400, 'Un compte administrateur ne peut pas être désactivé ici.')
  await execute('UPDATE users SET status = ? WHERE id = ?', [status, targetId])
  await logOperation({
    donationId: null,
    needId: null,
    type: 'compte',
    actorId: admin.id,
    location: '',
    note: `Compte ${targetId} : statut « ${status} ».`,
  })
  await notify(
    targetId,
    'compte',
    status === 'actif' ? 'Votre compte est validé' : status === 'refuse' ? 'Votre compte a été refusé' : 'Votre compte est remis en attente',
    status === 'actif'
      ? 'Vous pouvez désormais publier vos demandes de matériel et suivre les dons associés.'
      : 'Contactez l’administration de la plateforme pour connaître la suite à donner.',
    'profile',
  )
  const row = (await one(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [targetId])) as UserRow
  return c.json({ user: toUser(row) })
})

/**
 * Secure role attribution: the public form never creates an administrator or a
 * logistics manager. An administrator can give a non-admin account one of the
 * business roles (donor, structure, logistics); nobody can create an
 * administrator or change their own role through this route.
 */
api.post('/api/admin/users/:id/role', async (c) => {
  const admin = requireAdmin(c)
  const targetId = Number(c.req.param('id'))
  if (targetId === admin.id)
    throw new HttpError(400, 'Vous ne pouvez pas modifier votre propre rôle.')
  const body = await readBody(c)
  only(body, ['role', 'perimetre'])
  const role = choice(body, 'role', 'Rôle', ['donateur', 'structure', 'logistique'] as const)
  const perimetre = role === 'logistique' ? parsePerimetre(body.perimetre) : ''
  const target = (await one('SELECT id, role, org_type FROM users WHERE id = ?', [targetId])) as {
    id: number
    role: string
    org_type: string | null
  } | null
  if (!target) throw new HttpError(404, 'Compte introuvable.')
  if (target.role === 'admin')
    throw new HttpError(403, 'Le rôle administrateur ne peut pas être attribué ni retiré ici.')
  const status = role === 'structure' ? 'en_attente' : 'actif'
  const orgType = role === 'structure' ? (target.org_type ?? 'etablissement') : null
  await execute(
    'UPDATE users SET role = ?, org_type = ?, perimetre = ?, status = ? WHERE id = ?',
    [role, orgType, perimetre, status, targetId],
  )
  await logOperation({
    donationId: null,
    needId: null,
    type: 'compte',
    actorId: admin.id,
    location: '',
    note: `Compte ${targetId} : rôle « ${role} »${perimetre ? ` (périmètre ${perimetre})` : ''}.`,
  })
  await notify(
    targetId,
    'compte',
    'Votre rôle a été mis à jour',
    role === 'structure'
      ? 'Votre compte structure doit être validé avant de publier des demandes.'
      : `Votre rôle est maintenant : ${role}.`,
    'profile',
  )
  const row = (await one(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [targetId])) as UserRow
  return c.json({ user: toUser(row) })
})

// ---------------------------------------------------------------------------
// Static files
// ---------------------------------------------------------------------------

const publicDirectory = fileURLToPath(new URL('../../public', import.meta.url))

/** Explicit MIME map for the static assets of the single-page application. */
const STATIC_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

/** Reads a file from `public/`; returns null when it does not exist. */
async function fileResponse(filePath: string): Promise<Response | null> {
  const extension = filePath.slice(filePath.lastIndexOf('.')).toLowerCase()
  try {
    const contents = await readFile(filePath)
    return new Response(new Uint8Array(contents), {
      headers: { 'Content-Type': STATIC_TYPES[extension] ?? 'application/octet-stream' },
    })
  } catch {
    return null
  }
}

api.get('*', async (c) => {
  const pathname = decodeURIComponent(new URL(c.req.url).pathname)
  if (pathname.startsWith('/api'))
    return c.json({ error: 'Ressource introuvable.' }, 404)
  const filePath = normalize(join(publicDirectory, pathname))
  if (!filePath.startsWith(publicDirectory)) return c.text('Introuvable', 404)
  if (pathname !== '/') {
    const file = await fileResponse(filePath)
    if (file) return file
  }
  return (
    (await fileResponse(join(publicDirectory, 'index.html'))) ?? c.text('Introuvable', 404)
  )
})

api.onError((error, c) => {
  if (error instanceof HttpError) return c.json({ error: error.message }, error.status as 400)
  console.error(error)
  return c.json({ error: 'Une erreur est survenue. Veuillez réessayer.' }, 500)
})

export { api }
export { AFFECTATION_STATUS_LABELS, DONATION_STATUS_LABELS }
