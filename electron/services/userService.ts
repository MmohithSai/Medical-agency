import bcrypt from 'bcryptjs'
import type { UserDTO, UserCreateInput, UserUpdateInput, ResetPasswordInput } from '@shared/dto'
import { getPrisma } from '../db/client'
import { toUserDTO } from '../repositories/mappers'
import { userCreateSchema, userUpdateSchema, resetPasswordSchema } from './validation'
import { requireAdmin, getCurrentUserId, getCurrentUser } from './authService'
import { ConflictError, NotFoundError, ValidationError } from '../lib/errors'
import { securityEventService } from './securityEventService'

/** Actor (admin) identity for the security event log. */
function actor(): { userId: string | null; username: string } {
  const u = getCurrentUser()
  return { userId: u?.id ?? null, username: u?.username ?? '' }
}

const BCRYPT_ROUNDS = 10

/**
 * Count ACTIVE admins, optionally excluding one user id (the one being changed). Used to
 * prevent the system being locked out: there must always be at least one active admin.
 */
async function activeAdminCount(excludeId?: string): Promise<number> {
  const prisma = getPrisma()
  return prisma.user.count({
    where: { role: 'ADMIN', isActive: true, ...(excludeId ? { id: { not: excludeId } } : {}) }
  })
}

/**
 * User management (M16.2) — admin-only. Users are NEVER hard-deleted (disable instead),
 * and the last active admin can never be disabled or demoted (lockout protection).
 */
export const userService = {
  async list(): Promise<UserDTO[]> {
    requireAdmin()
    const rows = await getPrisma().user.findMany({ orderBy: [{ isActive: 'desc' }, { username: 'asc' }] })
    return rows.map(toUserDTO)
  },

  async create(input: UserCreateInput): Promise<UserDTO> {
    requireAdmin()
    const data = userCreateSchema.parse(input)
    const prisma = getPrisma()
    const existing = await prisma.user.findUnique({ where: { username: data.username } })
    if (existing) throw new ConflictError(`Username "${data.username}" already exists`)
    const row = await prisma.user.create({
      data: {
        username: data.username,
        passwordHash: bcrypt.hashSync(data.password, BCRYPT_ROUNDS),
        role: data.role,
        mustChangePassword: data.mustChangePassword,
        isActive: true
      }
    })
    await securityEventService.record({ action: 'USER_CREATED', ...actor(), detail: `target=${row.username} role=${row.role}` })
    return toUserDTO(row)
  },

  async update(id: string, input: UserUpdateInput): Promise<UserDTO> {
    requireAdmin()
    const data = userUpdateSchema.parse(input)
    const prisma = getPrisma()
    const user = await prisma.user.findUnique({ where: { id } })
    if (!user) throw new NotFoundError('User not found')

    // Username uniqueness (if changing).
    if (data.username && data.username !== user.username) {
      const clash = await prisma.user.findUnique({ where: { username: data.username } })
      if (clash) throw new ConflictError(`Username "${data.username}" already exists`)
    }

    // Lockout protection: the last active admin cannot be disabled or demoted.
    const wasActiveAdmin = user.role === 'ADMIN' && user.isActive
    const willDisable = data.isActive === false
    const willDemote = data.role !== undefined && data.role !== 'ADMIN'
    if (wasActiveAdmin && (willDisable || willDemote)) {
      const others = await activeAdminCount(id)
      if (others === 0) {
        throw new ValidationError('Cannot disable or demote the last active administrator')
      }
    }

    const row = await prisma.user.update({
      where: { id },
      data: {
        ...(data.username !== undefined ? { username: data.username } : {}),
        ...(data.role !== undefined ? { role: data.role } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        ...(data.mustChangePassword !== undefined ? { mustChangePassword: data.mustChangePassword } : {})
      }
    })

    // SEC-4: record meaningful account-state transitions for forensics.
    const a = actor()
    if (data.isActive === false && user.isActive) {
      await securityEventService.record({ action: 'USER_DISABLED', ...a, detail: `target=${user.username}` })
    } else if (data.isActive === true && !user.isActive) {
      await securityEventService.record({ action: 'USER_ENABLED', ...a, detail: `target=${user.username}` })
    }
    if (data.role !== undefined && data.role !== user.role) {
      await securityEventService.record({
        action: 'USER_ROLE_CHANGED',
        ...a,
        detail: `target=${user.username} ${user.role}->${data.role}`
      })
    }
    return toUserDTO(row)
  },

  async resetPassword(id: string, input: ResetPasswordInput): Promise<true> {
    requireAdmin()
    const data = resetPasswordSchema.parse(input)
    const prisma = getPrisma()
    const user = await prisma.user.findUnique({ where: { id } })
    if (!user) throw new NotFoundError('User not found')
    await prisma.user.update({
      where: { id },
      data: {
        passwordHash: bcrypt.hashSync(data.newPassword, BCRYPT_ROUNDS),
        mustChangePassword: data.mustChangePassword
      }
    })
    await securityEventService.record({ action: 'USER_PASSWORD_RESET', ...actor(), detail: `target=${user.username}` })
    return true
  }
}

/** Exposed for completeness / future use: whether a user id is the current session. */
export function isSelf(id: string): boolean {
  return getCurrentUserId() === id
}
