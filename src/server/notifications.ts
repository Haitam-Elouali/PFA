import { execute, one, query, ts } from './db'
import type { Notification, NotificationKind } from '../shared/types'

type NotificationRow = {
  id: number
  kind: string
  title: string
  body: string
  link: string
  read_at: Date | string | null
  created_at: Date | string
}

const toNotification = (row: NotificationRow): Notification => ({
  id: Number(row.id),
  kind: row.kind as NotificationKind,
  title: row.title,
  body: row.body,
  link: row.link,
  readAt: row.read_at === null ? null : Number(row.read_at),
  createdAt: Number(row.created_at),
})

/**
 * Notifications are in-app only: a row per recipient, never an outbound e-mail,
 * so the platform has no dependency on an external delivery service.
 */
export async function notify(
  userId: number,
  kind: NotificationKind,
  title: string,
  body: string,
  link = '',
): Promise<void> {
  await execute(
    `INSERT INTO notifications (user_id, kind, title, body, link, read_at, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?)`,
    [userId, kind, title, body, link, ts(Date.now())],
  )
}

export async function notifyAdmins(
  kind: NotificationKind,
  title: string,
  body: string,
  link = '',
): Promise<void> {
  const rows = await query<{ id: number }>("SELECT id FROM users WHERE role = 'admin'")
  for (const row of rows) await notify(row.id, kind, title, body, link)
}

/** Alerts every active donor of a region when a request is published there. */
export async function notifyRegionDonors(
  region: string,
  kind: NotificationKind,
  title: string,
  body: string,
  link = '',
): Promise<void> {
  const rows = await query<{ id: number }>(
    "SELECT id FROM users WHERE role = 'donateur' AND status = 'actif' AND region = ?",
    [region],
  )
  for (const row of rows) await notify(row.id, kind, title, body, link)
}

export async function listNotifications(userId: number, limit = 40): Promise<Notification[]> {
  const rows = await query<NotificationRow>(
    `SELECT id, kind, title, body, link, read_at, created_at FROM notifications
     WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`,
    [userId, limit],
  )
  return rows.map(toNotification)
}

export async function unreadCount(userId: number): Promise<number> {
  const row = await one<{ total: number }>(
    'SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND read_at IS NULL',
    [userId],
  )
  return Number(row?.total ?? 0)
}

/** Marks every notification of this user as read (scoped by user id). */
export async function markAllRead(userId: number): Promise<number> {
  return execute('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [
    ts(Date.now()),
    userId,
  ])
}

/** Marks one notification as read, only when it belongs to this user. */
export async function markRead(userId: number, notificationId: number): Promise<number> {
  return execute(
    'UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL',
    [ts(Date.now()), notificationId, userId],
  )
}
