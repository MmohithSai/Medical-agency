import type { SecurityEventDTO } from '@shared/dto'
import { getPrisma } from '../db/client'
import type { Tx } from '../db/client'
import { buildSecurityEvent, type SecurityEventInput } from '../lib/securityEvents'

/**
 * SEC-4: append-only security event log writer. Used by auth, user management, backup/restore,
 * and settings flows. Inserts only (never updates/deletes). Best-effort: a logging failure must
 * never break the operation being audited, so write errors are swallowed with a warning.
 *
 * Pass a `tx` to enlist the event in the caller's transaction (e.g. user-management changes), so
 * the event and the change commit or roll back together.
 */
export const securityEventService = {
  async record(input: SecurityEventInput, tx?: Tx): Promise<void> {
    const data = buildSecurityEvent(input)
    try {
      const db = tx ?? getPrisma()
      await db.securityAuditLog.create({ data })
    } catch (err) {
      console.warn(`[security] failed to record event ${data.action}:`, err)
    }
  },

  /** Read-only listing for an admin security/audit view (newest first). */
  async list(limit = 500): Promise<SecurityEventDTO[]> {
    const rows = await getPrisma().securityAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit
    })
    return rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      action: r.action,
      userId: r.userId,
      username: r.username,
      detail: r.detail
    }))
  }
}
