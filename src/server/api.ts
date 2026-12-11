import { Hono, type Context } from 'hono'
import { readFile } from 'node:fs/promises'
import { join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CATEGORY_IDS,
  REGION_COORDS,
  REGIONS,
  type ActionName,
  type AllocationPlan,
  type Donation,
  type MapRegion,
  type Need,
  type Notification,
  type NotificationKind,
  type Operation,
  type Stats,
  type Suggestion,
  type User,
} from '../shared/types'
import {
  execute,
  insertId,
  one,
  query,
  toDonation,
  toNeed,
  toOperation,
  toUser,
  withTransaction,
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

const NEED_SELECT = `
  SELECT n.id, n.owner_id, u.display_name AS "owner_name", u.organisation AS "owner_org",
         n.title, n.description, n.category_id, n.quantity, n.region, n.city, n.status,
         n.created_at, n.updated_at,
         (SELECT COALESCE(SUM(d.quantity), 0) FROM donations d
           WHERE d.need_id = n.id AND d.status IN ('accepte', 'en_collecte', 'distribue')) AS "committed",
         (SELECT COALESCE(SUM(d.quantity), 0) FROM donations d
           WHERE d.need_id = n.id AND d.status = 'distribue' AND d.received_at IS NOT NULL) AS "received"
  FROM needs n JOIN users u ON u.id = n.owner_id`

const DONATION_SELECT = `
  SELECT d.id, d.donor_id, u.display_name AS "donor_name", u.region AS "donor_region", d.need_id,
         n.title AS "need_title", n.owner_id AS "need_owner_id", bo.display_name AS "need_owner_name",
         d.category_id, d.item, d.quantity,
         d.status, d.note, d.received_at, d.created_at, d.updated_at
  FROM donations d
  JOIN users u ON u.id = d.donor_id
  LEFT JOIN needs n ON n.id = d.need_id
  LEFT JOIN users bo ON bo.id = n.owner_id`

const OPERATION_SELECT = `
  SELECT o.id, o.donation_id, d.item AS "item", o.need_id, n.title AS "need_title",
         o.actor_id, u.display_name AS "actor_name", o.type, o.location, o.note, o.created_at
  FROM operations o
  JOIN donations d ON d.id = o.donation_id
  JOIN users u ON u.id = o.actor_id
  LEFT JOIN needs n ON n.id = o.need_id`

async function findNeed(id: number): Promise<Need | null> {
  const row = await one(`${NEED_SELECT} WHERE n.id = ?`, [id]) as NeedRow | null
  return row ? toNeed(row) : null
}

async function findDonation(id: number): Promise<Donation | null> {
  const row = await one(`${DONATION_SELECT} WHERE d.id = ?`, [id]) as DonationRow | null
  return row ? toDonation(row) : null
}

async function committedQuantity(needId: number): Promise<number> {
  const row = await one(`SELECT COALESCE(SUM(quantity), 0) AS "total" FROM donations
       WHERE need_id = ? AND status IN ('accepte', 'en_collecte', 'distribue')`, [needId]) as { total: number }
  return Number(row.total)
}

async function logOperation(values: {
  donationId: number
  needId: number | null
  type: string
  actorId: number
  location: string
  note: string
}): Promise<void> {
  await execute(`INSERT INTO operations (donation_id, need_id, type, actor_id, location, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`, [values.donationId,
    values.needId,
    values.type,
    values.actorId,
    values.location,
    values.note,
    Date.now(),])
}

async function refreshNeedStatus(needId: number | null): Promise<void> {
  if (!needId) return
  const need = await findNeed(needId)
  if (!need || need.status !== 'ouverte') return
  if (need.committed >= need.quantity)
    await execute("UPDATE needs SET status = 'satisfaite', updated_at = ? WHERE id = ?", [Date.now(),
      needId,])
}

/** Each life-cycle step warns the party that now has to act. */
async function notifyDonationEvent(
  action: ActionName,
  donation: Donation,
  actor: User,
): Promise<void> {
  const events: Record<
    ActionName,
    { recipient: number | null; kind: NotificationKind; title: string; body: string }
  > = {
    accepter: {
      recipient: donation.donorId,
      kind: 'don',
      title: 'Don accepté',
      body: `${donation.needOwnerName ?? 'La structure'} a accepté « ${donation.item} ». Vous pouvez organiser la collecte.`,
    },
    collecter: {
      recipient: donation.needOwnerId,
      kind: 'collecte',
      title: 'Collecte organisée',
      body: `${donation.donorName} a lancé la collecte de « ${donation.item} ».`,
    },
    distribuer: {
      recipient: donation.needOwnerId,
      kind: 'collecte',
      title: 'Matériel en cours de distribution',
      body: `${donation.donorName} a remis « ${donation.item} ». Confirmez la réception pour clôturer le don.`,
    },
    recevoir: {
      recipient: donation.donorId,
      kind: 'reception',
      title: 'Réception confirmée',
      body: `${donation.needOwnerName ?? 'La structure'} a confirmé la réception de ${donation.quantity} unité(s) de « ${donation.item} ». Votre reçu est disponible.`,
    },
  }
  const event = events[action]
  if (event.recipient === null || event.recipient === actor.id) return
  await notify(event.recipient, event.kind, event.title, event.body, action === 'recevoir' ? 'reports' : 'donations')
}

// ---------------------------------------------------------------------------
// Referentials and session
// ---------------------------------------------------------------------------

api.get('/api/referentials', async (c) =>
  c.json({
    categories: CATEGORIES,
    regions: REGIONS,
    actions: ['accepter', 'collecter', 'distribuer', 'recevoir'],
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

  const duplicate = await one('SELECT id FROM users WHERE email = ?', [address]) as { id: number } | null
  if (duplicate) throw new HttpError(409, 'Un compte existe déjà avec cette adresse e-mail.')

  const status = role === 'structure' ? 'en_attente' : 'actif'
  const userId = await insertId(`INSERT INTO users (role, org_type, display_name, organisation, email, password_hash, phone, region, city, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [role,
      orgType,
      displayName,
      organisation,
      address,
      await hashPassword(secret),
      phone,
      region,
      city,
      status,
      Date.now(),])
  const row = await one(`SELECT id, role, org_type, display_name, organisation, email, phone, region, city, status, created_at
       FROM users WHERE id = ?`, [userId]) as UserRow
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
  const row = await one(`SELECT id, role, org_type, display_name, organisation, email, phone, region, city, status, created_at, password_hash
       FROM users WHERE email = ?`, [address]) as (UserRow & { password_hash: string }) | null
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
  await execute('UPDATE users SET display_name = ?, organisation = ?, phone = ?, region = ?, city = ? WHERE id = ?', [displayName, organisation, phone, region, city, user.id])
  const row = await one(`SELECT id, role, org_type, display_name, organisation, email, phone, region, city, status, created_at
       FROM users WHERE id = ?`, [user.id]) as UserRow
  return c.json({ user: toUser(row) })
})

// ---------------------------------------------------------------------------
// Module 2 — needs
// ---------------------------------------------------------------------------

api.get('/api/needs', async (c) => {
  requireUser(c)
  const where: string[] = []
  const params: (string | number)[] = []
  const region = c.req.query('region')
  const category = c.req.query('category')
  const status = c.req.query('status')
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
  if (mine === '1') {
    where.push('n.owner_id = ?')
    params.push(requireUser(c).id)
  }
  if (search)
    where.push("(n.title LIKE '%' || ? || '%' OR n.city LIKE '%' || ? || '%' OR n.description LIKE '%' || ? || '%')")
  if (search) params.push(search, search, search)
  const sql = `${NEED_SELECT}
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY CASE n.status WHEN 'ouverte' THEN 0 ELSE 1 END, n.created_at DESC
    LIMIT 200`
  const rows = await query(sql, params) as NeedRow[]
  return c.json({ needs: rows.map(toNeed) })
})

api.post('/api/needs', async (c) => {
  const user = requireActive(c)
  if (user.role !== 'structure')
    throw new HttpError(403, 'Seules les structures bénéficiaires publient des demandes.')
  const body = await readBody(c)
  only(body, ['title', 'description', 'categoryId', 'quantity', 'region', 'city'])
  const title = text(body, 'title', 'Intitulé', { min: 3, max: 160 })
  const description = text(body, 'description', 'Description', { max: 600, optional: true })
  const categoryId = choice(body, 'categoryId', 'Catégorie', CATEGORY_IDS)
  const quantity = whole(body, 'quantity', 'Quantité')
  const region = choice(body, 'region', 'Région', REGIONS)
  const city = text(body, 'city', 'Ville', { min: 2, max: 80 })
  const now = Date.now()
  const needId = await insertId(`INSERT INTO needs (owner_id, title, description, category_id, quantity, region, city, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ouverte', ?, ?)`, [user.id, title, description, categoryId, quantity, region, city, now, now])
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
  const user = requireUser(c)
  const need = await findNeed(Number(c.req.param('id')))
  if (!need) throw new HttpError(404, 'Demande introuvable.')
  if (need.ownerId !== user.id && user.role !== 'admin')
    throw new HttpError(403, 'Cette demande appartient à une autre structure.')
  const body = await readBody(c)
  only(body, ['title', 'description', 'categoryId', 'quantity', 'region', 'city'])
  const title = text(body, 'title', 'Intitulé', { min: 3, max: 160 })
  const description = text(body, 'description', 'Description', { max: 600, optional: true })
  const categoryId = choice(body, 'categoryId', 'Catégorie', CATEGORY_IDS)
  const quantity = whole(body, 'quantity', 'Quantité')
  const region = choice(body, 'region', 'Région', REGIONS)
  const city = text(body, 'city', 'Ville', { min: 2, max: 80 })
  if (quantity < need.committed)
    throw new HttpError(
      400,
      `La quantité ne peut pas être inférieure aux ${need.committed} unités déjà promises par des donateurs.`,
    )
  await execute('UPDATE needs SET title = ?, description = ?, category_id = ?, quantity = ?, region = ?, city = ?, updated_at = ? WHERE id = ?', [title, description, categoryId, quantity, region, city, Date.now(), need.id])
  await refreshNeedStatus(need.id)
  return c.json({ need: await findNeed(need.id) })
})

api.patch('/api/needs/:id/status', async (c) => {
  const user = requireUser(c)
  const need = await findNeed(Number(c.req.param('id')))
  if (!need) throw new HttpError(404, 'Demande introuvable.')
  if (need.ownerId !== user.id && user.role !== 'admin')
    throw new HttpError(403, 'Cette demande appartient à une autre structure.')
  const body = await readBody(c)
  only(body, ['status'])
  const status = choice(body, 'status', 'Statut', ['ouverte', 'satisfaite', 'cloturee'] as const)
  if (status === 'satisfaite' && need.committed < need.quantity)
    throw new HttpError(
      400,
      'La demande ne peut être marquée satisfaite que lorsque la quantité promise couvre le besoin.',
    )
  await execute('UPDATE needs SET status = ?, updated_at = ? WHERE id = ?', [status,
    Date.now(),
    need.id,])
  return c.json({ need: await findNeed(need.id) })
})

// ---------------------------------------------------------------------------
// Module 3 — donations
// ---------------------------------------------------------------------------

function donationScope(user: User): { sql: string; params: number[] } {
  if (user.role === 'admin') return { sql: '1 = 1', params: [] }
  if (user.role === 'donateur') return { sql: 'd.donor_id = ?', params: [user.id] }
  return {
    sql: 'EXISTS (SELECT 1 FROM needs sn WHERE sn.id = d.need_id AND sn.owner_id = ?)',
    params: [user.id],
  }
}

function needScope(user: User): { sql: string; params: number[] } {
  if (user.role === 'admin') return { sql: '1 = 1', params: [] }
  if (user.role === 'structure') return { sql: 'n.owner_id = ?', params: [user.id] }
  return {
    sql: 'EXISTS (SELECT 1 FROM donations sd WHERE sd.need_id = n.id AND sd.donor_id = ?)',
    params: [user.id],
  }
}

function operationScope(user: User): { sql: string; params: number[] } {
  if (user.role === 'admin') return { sql: '1 = 1', params: [] }
  if (user.role === 'donateur') return { sql: 'd.donor_id = ?', params: [user.id] }
  return {
    sql: 'EXISTS (SELECT 1 FROM needs sn WHERE sn.id = o.need_id AND sn.owner_id = ?)',
    params: [user.id],
  }
}

api.get('/api/donations', async (c) => {
  const user = requireUser(c)
  const scope = donationScope(user)
  const where = [scope.sql]
  const params: (string | number)[] = [...scope.params]
  const status = c.req.query('status')
  const category = c.req.query('category')
  const needId = c.req.query('needId')
  const mine = c.req.query('mine')
  if (status) {
    where.push('d.status = ?')
    params.push(status)
  }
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
  const rows = await query(`${DONATION_SELECT} WHERE ${where.join(' AND ')} ORDER BY d.created_at DESC LIMIT 200`, params) as DonationRow[]
  return c.json({ donations: rows.map(toDonation) })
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

  if (needId) {
    const need = await findNeed(needId)
    if (!need) throw new HttpError(404, 'Demande introuvable.')
    if (need.status !== 'ouverte')
      throw new HttpError(400, 'Cette demande n’accepte plus de propositions.')
    const remaining = need.quantity - need.committed
    if (quantity > remaining)
      throw new HttpError(
        400,
        `Il ne reste que ${remaining} unité(s) à couvrir sur cette demande.`,
      )
  }

  const now = Date.now()
  const donationId = await insertId(`INSERT INTO donations (donor_id, need_id, category_id, item, quantity, status, note, received_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'propose', ?, NULL, ?, ?)`, [user.id, needId, categoryId, item, quantity, note, now, now])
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
        `${user.displayName} propose ${quantity} unité(s) de ${item} pour « ${need.title} ».`,
        'donations',
      )
  }
  return c.json({ donation: await findDonation(donationId) }, 201)
})

const TRANSITIONS: Record<
  ActionName,
  { from: string; to: string; by: 'donor' | 'beneficiary'; label: string }
> = {
  accepter: { from: 'propose', to: 'accepte', by: 'beneficiary', label: 'acceptation' },
  collecter: { from: 'accepte', to: 'en_collecte', by: 'donor', label: 'collecte' },
  distribuer: { from: 'en_collecte', to: 'distribue', by: 'donor', label: 'distribution' },
  recevoir: { from: 'distribue', to: 'distribue', by: 'beneficiary', label: 'reception' },
}

api.post('/api/donations/:id/action', async (c) => {
  const user = requireUser(c)
  const donation = await findDonation(Number(c.req.param('id')))
  if (!donation) throw new HttpError(404, 'Don introuvable.')
  const body = await readBody(c)
  only(body, ['action', 'location', 'note'])
  const action = choice(body, 'action', 'Action', [
    'accepter',
    'collecter',
    'distribuer',
    'recevoir',
  ] as const)
  const transition = TRANSITIONS[action]

  const isDonor = donation.donorId === user.id
  const isBeneficiary = donation.needOwnerId !== null && donation.needOwnerId === user.id
  const isAdmin = user.role === 'admin'
  const allowed =
    isAdmin || (transition.by === 'donor' ? isDonor : isBeneficiary)
  if (!allowed) throw new HttpError(403, 'Vous n’êtes pas autorisé à effectuer cette action.')
  if (action !== 'recevoir' && user.status !== 'actif')
    throw new HttpError(403, 'Votre compte doit être validé par un administrateur.')

  if (action === 'recevoir') {
    if (donation.receivedAt !== null)
      throw new HttpError(400, 'La réception de ce don est déjà confirmée.')
  }
  if (donation.status !== transition.from)
    throw new HttpError(
      400,
      `Ce don est au statut « ${donation.status} » ; l’action « ${action} » n’est pas possible.`,
    )

  if (action === 'accepter') {
    if (donation.needId === null)
      throw new HttpError(400, 'Associez d’abord ce don à une demande avant de l’accepter.')
    const need = await findNeed(donation.needId)
    if (!need) throw new HttpError(404, 'Demande introuvable.')
    const remaining = need.quantity - need.committed
    if (donation.quantity > remaining)
      throw new HttpError(
        400,
        `La quantité proposée dépasse le reste à couvrir (${remaining} unité(s)).`,
      )
  }

  const location = text(body, 'location', 'Lieu', { max: 120, optional: true })
  const note = text(body, 'note', 'Commentaire', { max: 400, optional: true })
  const now = Date.now()

  await withTransaction(async () => {
    // Two simultaneous acceptances must not exceed the remaining quantity: the
    // request row is locked for the duration of the transaction.
    if (action === 'accepter' && donation.needId !== null) {
      await one('SELECT id FROM needs WHERE id = ? FOR UPDATE', [donation.needId])
      const locked = await findNeed(donation.needId)
      const remaining = locked ? locked.quantity - locked.committed : 0
      if (!locked || donation.quantity > remaining)
        throw new HttpError(
          400,
          `La quantité proposée dépasse le reste à couvrir (${remaining} unité(s)).`,
        )
    }

    if (action === 'recevoir') {
      await execute('UPDATE donations SET received_at = ?, updated_at = ? WHERE id = ?', [
        now,
        now,
        donation.id,
      ])
    } else {
      await execute('UPDATE donations SET status = ?, updated_at = ? WHERE id = ?', [
        transition.to,
        now,
        donation.id,
      ])
    }
    await logOperation({
      donationId: donation.id,
      needId: donation.needId,
      type: transition.label,
      actorId: user.id,
      location,
      note,
    })
    if (action === 'accepter') await refreshNeedStatus(donation.needId)
    await notifyDonationEvent(action, donation, user)
  })
  return c.json({ donation: await findDonation(donation.id) })
})

api.get('/api/donations/:id/history', async (c) => {
  const user = requireUser(c)
  const donation = await findDonation(Number(c.req.param('id')))
  if (!donation) throw new HttpError(404, 'Don introuvable.')
  const allowed =
    user.role === 'admin' || donation.donorId === user.id || donation.needOwnerId === user.id
  if (!allowed) throw new HttpError(403, 'Ce don ne vous concerne pas.')
  const rows = await query(`${OPERATION_SELECT} WHERE o.donation_id = ? ORDER BY o.created_at ASC, o.id ASC`, [donation.id]) as OperationRow[]
  return c.json({ operations: rows.map(toOperation) })
})

api.get('/api/history', async (c) => {
  const user = requireUser(c)
  const scope = operationScope(user)
  const rows = await query(`${OPERATION_SELECT} WHERE ${scope.sql} ORDER BY o.created_at DESC, o.id DESC LIMIT 200`, scope.params) as OperationRow[]
  return c.json({ operations: rows.map(toOperation) })
})

// ---------------------------------------------------------------------------
// Module 5 — dashboard and statistics
// ---------------------------------------------------------------------------

async function computeStats(user: User): Promise<Stats> {
  const donationsOf = donationScope(user)
  const needsOf = needScope(user)
  const operationsOf = operationScope(user)

  const needAgg = await one(`SELECT COUNT(*) AS "total",
              COALESCE(SUM(CASE WHEN n.status = 'ouverte' THEN 1 ELSE 0 END), 0) AS "open",
              COALESCE(SUM(CASE WHEN n.status = 'satisfaite' THEN 1 ELSE 0 END), 0) AS "satisfied",
              COALESCE(SUM(CASE WHEN n.status = 'cloturee' THEN 1 ELSE 0 END), 0) AS "closed",
              COALESCE(SUM(n.quantity), 0) AS "requested"
       FROM needs n WHERE ${needsOf.sql}`, needsOf.params) as {
    total: number
    open: number
    satisfied: number
    closed: number
    requested: number
  }

  const donationAgg = await one(`SELECT COUNT(*) AS "total",
              COALESCE(SUM(CASE WHEN d.status = 'propose' THEN 1 ELSE 0 END), 0) AS "pending",
              COALESCE(SUM(CASE WHEN d.status IN ('accepte', 'en_collecte', 'distribue') THEN d.quantity ELSE 0 END), 0) AS "donated",
              COALESCE(SUM(CASE WHEN d.status = 'distribue' AND d.received_at IS NOT NULL THEN d.quantity ELSE 0 END), 0) AS "distributed",
              COUNT(DISTINCT d.donor_id) AS "donors"
       FROM donations d WHERE ${donationsOf.sql}`, donationsOf.params) as {
    total: number
    pending: number
    donated: number
    distributed: number
    donors: number
  }

  const structures = await one(`SELECT COUNT(DISTINCT n.owner_id) AS "total" FROM needs n WHERE ${needsOf.sql}`, needsOf.params) as { total: number }

  const pendingAccounts =
    user.role === 'admin'
      ? (await one<{ total: number }>(
          `SELECT COUNT(*) AS "total" FROM users WHERE status = 'en_attente'`,
          [],
        ))!.total
      : 0

  const byCategory = await query(`SELECT d.category_id AS "categoryId", COALESCE(SUM(d.quantity), 0) AS "quantity", COUNT(*) AS "count"
       FROM donations d
       WHERE ${donationsOf.sql} AND d.status <> 'propose'
       GROUP BY d.category_id
       ORDER BY quantity DESC`, donationsOf.params) as { categoryId: string; quantity: number; count: number }[]

  const byRegion = await query(`SELECT n.region AS "region", COUNT(*) AS "needs", COALESCE(SUM(n.quantity), 0) AS "requested",
              COALESCE(SUM((SELECT COALESCE(SUM(d2.quantity), 0) FROM donations d2
                 WHERE d2.need_id = n.id AND d2.status = 'distribue' AND d2.received_at IS NOT NULL)), 0) AS "received"
       FROM needs n WHERE ${needsOf.sql}
       GROUP BY n.region
       ORDER BY requested DESC`, needsOf.params) as {
    region: string
    needs: number
    requested: number
    received: number
  }[]

  const byStructure = await query(`SELECT n.owner_id AS "ownerId", u.display_name AS "name", u.organisation AS "organisation",
              COUNT(*) AS "needs", COALESCE(SUM(n.quantity), 0) AS "requested",
              COALESCE(SUM((SELECT COALESCE(SUM(d2.quantity), 0) FROM donations d2
                 WHERE d2.need_id = n.id AND d2.status = 'distribue' AND d2.received_at IS NOT NULL)), 0) AS "received"
       FROM needs n JOIN users u ON u.id = n.owner_id
       WHERE ${needsOf.sql}
       GROUP BY n.owner_id, u.display_name, u.organisation
       ORDER BY requested DESC
       LIMIT 20`, needsOf.params) as {
    ownerId: number
    name: string
    organisation: string
    needs: number
    requested: number
    received: number
  }[]

  const recentRows = await query(`${OPERATION_SELECT} WHERE ${operationsOf.sql} ORDER BY o.created_at DESC, o.id DESC LIMIT 6`, operationsOf.params) as OperationRow[]

  const stats: Stats = {
    needsTotal: needAgg.total,
    needsOpen: needAgg.open,
    needsSatisfied: needAgg.satisfied,
    needsClosed: needAgg.closed,
    requestedQuantity: Number(needAgg.requested),
    donatedQuantity: Number(donationAgg.donated),
    distributedQuantity: Number(donationAgg.distributed),
    donationsCount: donationAgg.total,
    donationsPending: donationAgg.pending,
    donorsCount: donationAgg.donors,
    structuresCount: structures.total,
    pendingAccounts: Number(pendingAccounts),
    byCategory: byCategory.map((row) => ({
      categoryId: row.categoryId,
      quantity: Number(row.quantity),
      count: row.count,
    })),
    byRegion: byRegion.map((row) => ({ ...row, received: Number(row.received) })),
    byStructure: byStructure.map((row) => ({ ...row, received: Number(row.received) })),
    recent: recentRows.map(toOperation),
  }
  return stats
}

api.get('/api/stats', async (c) => c.json({ stats: await computeStats(requireUser(c)) }))

// ---------------------------------------------------------------------------
// Module 6 — cartography, recommendations, notifications, optimisation, exports
// ---------------------------------------------------------------------------

api.get('/api/map', async (c) => {
  requireUser(c)
  const requested = c.req.query('category')
  const category =
    requested && (CATEGORY_IDS as readonly string[]).includes(requested) ? requested : null
  const where = ["n.status <> 'cloturee'"]
  const params: (string | number)[] = []
  if (category) {
    where.push('n.category_id = ?')
    params.push(category)
  }
  const rows = await query(`SELECT n.region AS "region", n.category_id AS "categoryId", COUNT(*) AS "needs",
              COALESCE(SUM(CASE WHEN n.status = 'ouverte' THEN 1 ELSE 0 END), 0) AS "open",
              COALESCE(SUM(n.quantity), 0) AS "requested",
              COALESCE(SUM((SELECT COALESCE(SUM(d.quantity), 0) FROM donations d
                 WHERE d.need_id = n.id AND d.status IN ('accepte', 'en_collecte', 'distribue'))), 0) AS "committed",
              COALESCE(SUM((SELECT COALESCE(SUM(d.quantity), 0) FROM donations d
                 WHERE d.need_id = n.id AND d.status = 'distribue' AND d.received_at IS NOT NULL)), 0) AS "received"
       FROM needs n WHERE ${where.join(' AND ')}
       GROUP BY n.region, n.category_id`, params) as {
    region: string
    categoryId: string
    needs: number
    open: number
    requested: number
    committed: number
    received: number
  }[]

  const regions = new Map<string, MapRegion>()
  for (const row of rows) {
    const point = REGION_COORDS[row.region]
    if (!point) continue
    const entry: MapRegion =
      regions.get(row.region) ?? {
        region: row.region,
        lat: point.lat,
        lng: point.lng,
        needs: 0,
        open: 0,
        requested: 0,
        committed: 0,
        received: 0,
        byCategory: {},
      }
    entry.needs += Number(row.needs)
    entry.open += Number(row.open)
    entry.requested += Number(row.requested)
    entry.committed += Number(row.committed)
    entry.received += Number(row.received)
    entry.byCategory[row.categoryId] =
      (entry.byCategory[row.categoryId] ?? 0) + Number(row.requested)
    regions.set(row.region, entry)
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
  const rows = await query(`${NEED_SELECT} WHERE n.status = 'ouverte' ${user.role === 'structure' ? 'AND n.owner_id = ?' : ''}
       ORDER BY n.created_at ASC LIMIT 60`, (user.role === 'structure' ? [user.id] : [])) as NeedRow[]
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

async function currentPlan(): Promise<AllocationPlan> {
  const donationRows = await query(`${DONATION_SELECT} WHERE d.status = 'propose' AND d.need_id IS NULL ORDER BY d.created_at ASC`, []) as DonationRow[]
  const needRows = await query(`${NEED_SELECT} WHERE n.status = 'ouverte' ORDER BY n.created_at ASC LIMIT 200`, []) as NeedRow[]
  return buildAllocationPlan(donationRows.map(toDonation), needRows.map(toNeed))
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
      const changes = await execute(
        "UPDATE donations SET need_id = ?, updated_at = ? WHERE id = ? AND need_id IS NULL AND status = 'propose'",
        [proposal.needId, Date.now(), proposal.donationId],
      )
      if (changes === 0) continue
      count += 1
      await logOperation({
        donationId: proposal.donationId,
        needId: proposal.needId,
        type: 'affectation',
        actorId: admin.id,
        location: '',
        note: `Affectation optimisée (score ${proposal.score}) vers la demande « ${proposal.needTitle} ».`,
      })
      const need = await findNeed(proposal.needId)
      if (need) {
        await notify(
          need.ownerId,
          'don',
          'Un don a été affecté à votre demande',
          `${proposal.quantity} unité(s) de ${proposal.donationItem} ont été associées à « ${need.title} ».`,
          'donations',
        )
      }
      const donor = await one('SELECT donor_id FROM donations WHERE id = ?', [proposal.donationId]) as { donor_id: number } | null
      if (donor)
        await notify(
          donor.donor_id,
          'don',
          'Votre don est affecté',
          `« ${proposal.donationItem} » a été associé à la demande « ${proposal.needTitle} ».`,
          'donations',
        )
    }
    return count
  })
  return c.json({ applied, plan: await currentPlan() })
})

api.get('/api/donations/:id/receipt', async (c) => {
  const user = requireUser(c)
  const donation = await findDonation(Number(c.req.param('id')))
  if (!donation) throw new HttpError(404, 'Don introuvable.')
  const allowed =
    user.role === 'admin' || donation.donorId === user.id || donation.needOwnerId === user.id
  if (!allowed) throw new HttpError(403, 'Ce don ne vous concerne pas.')
  if (donation.receivedAt === null)
    throw new HttpError(409, 'Le reçu sera disponible après la confirmation de réception.')
  const operations = await query(`${OPERATION_SELECT} WHERE o.donation_id = ? ORDER BY o.created_at ASC, o.id ASC`, [donation.id]) as OperationRow[]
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

function scopeLabel(user: User): string {
  if (user.role === 'admin') return 'ensemble de la plateforme'
  if (user.role === 'donateur') return 'vos dons'
  return 'les demandes de votre structure'
}

api.get('/api/reports/donations', async (c) => {
  const user = requireUser(c)
  const scope = donationScope(user)
  const rows = await query(`${DONATION_SELECT} WHERE ${scope.sql} ORDER BY d.created_at DESC LIMIT 5000`, scope.params) as DonationRow[]
  const stamp = new Date().toISOString().slice(0, 10)
  return new Response(donationsCsv(rows.map(toDonation)), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="dons-${stamp}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
})

api.get('/api/reports/synthesis', async (c) => {
  const user = requireUser(c)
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
  const bytes = await buildSynthesisPdf(stats, scopeLabel(user))
  return pdfResponse(bytes, `synthese-${stamp}.pdf`)
})

// ---------------------------------------------------------------------------
// Module 1 — account validation
// ---------------------------------------------------------------------------

api.get('/api/admin/users', async (c) => {
  requireAdmin(c)
  const status = c.req.query('status')
  const where = status ? 'WHERE status = ?' : ''
  const params = status ? [status] : []
  const rows = await query(`SELECT id, role, org_type, display_name, organisation, email, phone, region, city, status, created_at
       FROM users ${where}
       ORDER BY CASE status WHEN 'en_attente' THEN 0 WHEN 'refuse' THEN 2 ELSE 1 END, created_at DESC
       LIMIT 200`, params) as UserRow[]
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
  const target = await one('SELECT id, role FROM users WHERE id = ?', [targetId]) as { id: number; role: string } | null
  if (!target) throw new HttpError(404, 'Compte introuvable.')
  if (target.role === 'admin' && status !== 'actif')
    throw new HttpError(400, 'Un compte administrateur ne peut pas être désactivé ici.')
  await execute('UPDATE users SET status = ? WHERE id = ?', [status, targetId])
  await notify(
    targetId,
    'compte',
    status === 'actif' ? 'Votre compte est validé' : 'Votre compte a été refusé',
    status === 'actif'
      ? 'Vous pouvez désormais publier vos demandes de matériel et suivre les dons associés.'
      : 'Contactez l’administration de la plateforme pour connaître la suite à donner.',
    'profile',
  )
  const row = await one(`SELECT id, role, org_type, display_name, organisation, email, phone, region, city, status, created_at
       FROM users WHERE id = ?`, [targetId]) as UserRow
  return c.json({ user: toUser(row) })
})

// ---------------------------------------------------------------------------
// Static files
// ---------------------------------------------------------------------------

const publicDirectory = fileURLToPath(new URL('../../public', import.meta.url))

/** Explicit MIME map: a manifest or service worker needs its real type. */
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
