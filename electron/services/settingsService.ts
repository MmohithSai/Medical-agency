import type { SettingsDTO, SettingsInput } from '@shared/dto'
import { getPrisma } from '../db/client'
import type { Tx } from '../db/client'
import { toSettingsDTO } from '../repositories/mappers'
import { settingsInputSchema } from './validation'
import { requireAdmin, getCurrentUser } from './authService'
import { securityEventService } from './securityEventService'

const SINGLETON = 'singleton'

/** Ensures the singleton settings row exists and returns it (within a tx if provided). */
export async function ensureSettings(c?: Tx) {
  const client = c ?? getPrisma()
  const existing = await client.settings.findUnique({ where: { id: SINGLETON } })
  if (existing) return existing
  return client.settings.create({ data: { id: SINGLETON } })
}

export const settingsService = {
  async get(): Promise<SettingsDTO> {
    return toSettingsDTO(await ensureSettings())
  },

  async update(input: SettingsInput): Promise<SettingsDTO> {
    requireAdmin()
    const data = settingsInputSchema.parse(input)
    const prisma = getPrisma()
    await ensureSettings()
    const row = await prisma.settings.update({
      where: { id: SINGLETON },
      data
    })
    const actor = getCurrentUser()
    await securityEventService.record({
      action: 'SETTINGS_CHANGED',
      userId: actor?.id ?? null,
      username: actor?.username ?? '',
      detail: `fields=${Object.keys(data).join(',')}`
    })
    return toSettingsDTO(row)
  }
}
