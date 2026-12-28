import type { User } from '../shared/types'

export type Method = 'GET' | 'POST' | 'PATCH'

export async function api<T>(
  path: string,
  method: Method = 'GET',
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = (await response.json().catch(() => ({
    error: 'Réponse illisible du serveur.',
  }))) as T & { error?: string }
  if (!response.ok) throw new Error(payload.error ?? 'La requête a échoué.')
  return payload
}

export function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Une erreur est survenue.'
}

export const isAdmin = (user: User) => user.role === 'admin'
export const isLogistics = (user: User) => user.role === 'logistique'
export const canPublishNeed = (user: User) =>
  user.role === 'structure' && user.status === 'actif'
export const canDonate = (user: User) =>
  user.role === 'donateur' && user.status === 'actif'

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('')
}

const CHIP_TONES: Record<string, string> = {
  actif: 'ok',
  ouverte: 'ok',
  satisfaite: 'ok',
  acceptee: 'ok',
  reception_confirmee: 'ok',
  receptionne: 'ok',
  en_attente_acceptation: 'wait',
  en_attente_collecte: 'wait',
  en_cours_collecte: 'wait',
  accepte: 'wait',
  propose: 'wait',
  distribuee: 'info',
  distribue: 'info',
  reception_partielle: 'info',
  basse: 'neutral',
  normale: 'neutral',
  haute: 'wait',
  urgente: 'danger',
  refuse: 'danger',
  refusee: 'danger',
  annulee: 'neutral',
  cloturee: 'neutral',
  retire: 'neutral',
  en_attente: 'wait',
}

export function chipClass(status: string): string {
  return `chip chip--${CHIP_TONES[status] ?? 'neutral'}`
}
