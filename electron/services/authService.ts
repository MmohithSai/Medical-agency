import bcrypt from 'bcryptjs'
import type { LoginInput, ChangePasswordInput } from '@shared/ipc'
import type { UserDTO } from '@shared/dto'
import { getPrisma } from '../db/client'
import { toUserDTO } from '../repositories/mappers'
import { loginSchema, changePasswordSchema } from './validation'
import { AppError, NotFoundError, ValidationError } from '../lib/errors'

const DEFAULT_ADMIN = { username: 'admin', password: 'admin123' }
const BCRYPT_ROUNDS = 10

/**
 * Main-process auth session. A single logged-in user for the lifetime of the window.
 * Holds `currentUser` so every statutory/financial register entry can stamp `createdBy`.
 * The renderer NEVER sees the password hash — only the UserDTO.
 */
let currentUser: UserDTO | null = null

/**
 * Production-safe first-run bootstrap: ensure at least one admin exists so the app is
 * never lockable-out. In V1 there is a single ADMIN. Runs on every launch (idempotent),
 * including packaged builds where the dev seed does not run.
 */
export async function ensureAdminBootstrap(): Promise<void> {
  const prisma = getPrisma()
  const count = await prisma.user.count()
  if (count > 0) return
  await prisma.user.create({
    data: {
      username: DEFAULT_ADMIN.username,
      passwordHash: bcrypt.hashSync(DEFAULT_ADMIN.password, BCRYPT_ROUNDS),
      role: 'ADMIN',
      mustChangePassword: true
    }
  })
  console.log(`[auth] bootstrapped default admin (${DEFAULT_ADMIN.username} / ${DEFAULT_ADMIN.password})`)
}

export const authService = {
  /** Whether the app has any user yet, and the current session state. */
  async status(): Promise<{ initialised: boolean; loggedIn: boolean; user: UserDTO | null }> {
    const initialised = (await getPrisma().user.count()) > 0
    return { initialised, loggedIn: currentUser !== null, user: currentUser }
  },

  async login(input: LoginInput): Promise<UserDTO> {
    const { username, password } = loginSchema.parse(input)
    const prisma = getPrisma()
    const user = await prisma.user.findUnique({ where: { username } })
    // Same message for unknown user vs wrong password — don't leak which is wrong.
    if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
      throw new AppError('Invalid username or password', 'AUTH_FAILED')
    }
    // A disabled account can never start a session (it is never hard-deleted).
    if (!user.isActive) {
      throw new AppError('This account has been disabled. Contact an administrator.', 'AUTH_DISABLED')
    }
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() }
    })
    currentUser = toUserDTO(updated)
    return currentUser
  },

  logout(): true {
    currentUser = null
    return true
  },

  async changePassword(input: ChangePasswordInput): Promise<true> {
    if (!currentUser) throw new AppError('Not signed in', 'AUTH_REQUIRED')
    const { currentPassword, newPassword } = changePasswordSchema.parse(input)
    const prisma = getPrisma()
    const user = await prisma.user.findUnique({ where: { id: currentUser.id } })
    if (!user) throw new NotFoundError('User not found')
    if (!bcrypt.compareSync(currentPassword, user.passwordHash)) {
      throw new ValidationError('Current password is incorrect')
    }
    if (bcrypt.compareSync(newPassword, user.passwordHash)) {
      throw new ValidationError('New password must differ from the current password')
    }
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: bcrypt.hashSync(newPassword, BCRYPT_ROUNDS),
        mustChangePassword: false
      }
    })
    currentUser = toUserDTO(updated)
    return true
  }
}

/** Current signed-in user id, or null. Used to stamp `createdBy` on register entries. */
export function getCurrentUserId(): string | null {
  return currentUser?.id ?? null
}

/** The current signed-in user DTO (no password hash), or null. */
export function getCurrentUser(): UserDTO | null {
  return currentUser
}

/**
 * H2: re-validate the in-memory session against the DB. An admin can disable or demote a user
 * while that user is signed in; the in-memory session must not stay privileged. Call this at the
 * IPC gate before authorising a request:
 *  - no session -> null
 *  - user deleted or deactivated -> session cleared, returns null (access revoked immediately)
 *  - otherwise -> session refreshed from the DB (picks up role/username/flag changes), returned
 */
export async function revalidateSession(): Promise<UserDTO | null> {
  if (!currentUser) return null
  const fresh = await getPrisma().user.findUnique({ where: { id: currentUser.id } })
  if (!fresh || !fresh.isActive) {
    currentUser = null
    return null
  }
  currentUser = toUserDTO(fresh)
  return currentUser
}

/** Current signed-in user id, throwing if no one is signed in. For audited/statutory writes. */
export function requireUserId(): string {
  if (!currentUser) throw new AppError('Not signed in', 'AUTH_REQUIRED')
  return currentUser.id
}

/**
 * Service-layer RBAC guard (defense in depth). Admin-only services call this so a request
 * is rejected even if it bypasses the UI and the IPC channel gate. Returns the admin's id.
 */
export function requireAdmin(): string {
  if (!currentUser) throw new AppError('Not signed in', 'AUTH_REQUIRED')
  if (currentUser.role !== 'ADMIN') {
    throw new AppError('Administrator access is required for this action', 'FORBIDDEN')
  }
  return currentUser.id
}
