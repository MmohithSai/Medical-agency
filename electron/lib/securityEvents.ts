/**
 * SEC-4: canonical security-event actions + a pure row builder. Kept separate from the
 * DB-writing service so the normalization rules (no secrets, bounded detail) are unit-testable
 * without a database. The DB insert lives in securityEventService.
 */
export const SECURITY_ACTIONS = [
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'LOGIN_LOCKED',
  'LOGOUT',
  'PASSWORD_CHANGED',
  'USER_CREATED',
  'USER_DISABLED',
  'USER_ENABLED',
  'USER_ROLE_CHANGED',
  'USER_PASSWORD_RESET',
  'BACKUP_CREATED',
  'BACKUP_RESTORED',
  'SETTINGS_CHANGED'
] as const

export type SecurityAction = (typeof SECURITY_ACTIONS)[number]

export interface SecurityEventInput {
  action: SecurityAction
  userId?: string | null
  username?: string | null
  detail?: string
}

export interface SecurityEventRow {
  action: SecurityAction
  userId: string | null
  username: string
  detail: string
}

const DETAIL_MAX = 500

/** Normalize an event into the row shape: never null strings, bounded detail, no secrets. */
export function buildSecurityEvent(input: SecurityEventInput): SecurityEventRow {
  return {
    action: input.action,
    userId: input.userId ?? null,
    username: (input.username ?? '').slice(0, 120),
    detail: (input.detail ?? '').slice(0, DETAIL_MAX)
  }
}
