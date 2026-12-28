import { randomUUID } from 'node:crypto'
import { hash, verify } from '@node-rs/argon2'
import type { User } from '../shared/types'
import { execute, one, toUser, ts, type UserRow } from './db'

const COOKIE = 'ms_session'
const SESSION_DAYS = 7
const DAY = 86_400_000

export function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    if (part.slice(0, index).trim() === name)
      return decodeURIComponent(part.slice(index + 1).trim())
  }
  return null
}

/** argon2id is the recommended variant: memory-hard and time-tunable. */
export function hashPassword(password: string): Promise<string> {
  return hash(password, { memoryCost: 19_456, timeCost: 2, parallelism: 1 })
}

export function verifyPassword(password: string, hashed: string): Promise<boolean> {
  return verify(hashed, password).catch(() => false)
}

/** Creates a server-side session and returns the Set-Cookie header value. */
export async function createSession(userId: number): Promise<string> {
  const token = `${randomUUID()}${randomUUID()}`.replaceAll('-', '')
  const now = Date.now()
  await execute(
    'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    [token, userId, ts(now), ts(now + SESSION_DAYS * DAY)],
  )
  return cookieHeader(token, SESSION_DAYS * 24 * 60 * 60)
}

export function clearSessionCookie(): string {
  return cookieHeader('', 0)
}

export async function revokeSession(token: string | null): Promise<void> {
  if (token) await execute('DELETE FROM sessions WHERE token = ?', [token])
}

function cookieHeader(token: string, maxAge: number): string {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`
}

/** Resolves the signed-in account from the session cookie. */
export async function currentUser(cookieHeaderValue: string | undefined): Promise<User | null> {
  const token = readCookie(cookieHeaderValue, COOKIE)
  if (!token) return null
  const row = await one<UserRow>(
    `SELECT u.id, u.role, u.org_type, u.display_name, u.organisation, u.email, u.phone,
            u.region, u.city, u.perimetre, u.status, u.created_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > now()`,
    [token],
  )
  return row ? toUser(row) : null
}

export const SESSION_COOKIE = COOKIE
