import type {
  FridgeUnitDTO,
  FridgeUnitInput,
  FridgeLogInput,
  FridgeLogDTO,
  FridgeLogQuery,
  FridgeTodayStatus
} from '@shared/dto'
import type { FridgeSlot } from '@shared/enums'
import { FRIDGE_SLOTS } from '@shared/enums'
import type { FridgeUnit, FridgeTempLog } from '../../src/generated/prisma/client'
import { getPrisma } from '../db/client'
import { requireUserId, requireAdmin } from './authService'
import { fridgeUnitInputSchema, fridgeLogInputSchema, fridgeLogQuerySchema } from './validation'
import { ValidationError, NotFoundError } from '../lib/errors'

function toUnitDTO(u: FridgeUnit): FridgeUnitDTO {
  return { id: u.id, name: u.name, minTempC: u.minTempC, maxTempC: u.maxTempC, isActive: u.isActive, createdAt: u.createdAt.toISOString() }
}

function toLogDTO(l: FridgeTempLog, unitName: string): FridgeLogDTO {
  return {
    id: l.id,
    fridgeUnitId: l.fridgeUnitId,
    fridgeUnitName: unitName,
    date: l.date.toISOString(),
    slot: l.slot as FridgeSlot,
    currentTempC: l.currentTempC,
    minTempC: l.minTempC,
    maxTempC: l.maxTempC,
    allowedMinC: l.allowedMinC,
    allowedMaxC: l.allowedMaxC,
    withinRange: l.withinRange,
    excursionAction: l.excursionAction,
    recordedBy: l.recordedBy,
    isCorrection: l.isCorrection,
    correctsEntryId: l.correctsEntryId,
    createdAt: l.createdAt.toISOString()
  }
}

/** Local calendar-day boundaries for a given date (defaults to today). */
function dayBounds(dateStr?: string): { start: Date; end: Date; mid: Date } {
  const d = dateStr ? new Date(dateStr) : new Date()
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)
  const mid = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0)
  return { start, end, mid }
}

export const fridgeService = {
  async listUnits(): Promise<FridgeUnitDTO[]> {
    const rows = await getPrisma().fridgeUnit.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } })
    return rows.map(toUnitDTO)
  },

  async createUnit(input: FridgeUnitInput): Promise<FridgeUnitDTO> {
    requireAdmin() // configuring fridge units is admin; workers only log readings
    const data = fridgeUnitInputSchema.parse(input)
    const row = await getPrisma().fridgeUnit.create({ data })
    return toUnitDTO(row)
  },

  async updateUnit(id: string, input: FridgeUnitInput): Promise<FridgeUnitDTO> {
    requireAdmin()
    const data = fridgeUnitInputSchema.parse(input)
    const existing = await getPrisma().fridgeUnit.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Fridge unit not found')
    const row = await getPrisma().fridgeUnit.update({ where: { id }, data })
    return toUnitDTO(row)
  },

  /** Append a twice-daily reading. Auto-flags range; requires an excursion action when out of range. */
  async logTemp(input: FridgeLogInput): Promise<FridgeLogDTO> {
    const data = fridgeLogInputSchema.parse(input)
    const recordedBy = requireUserId()
    const prisma = getPrisma()
    const unit = await prisma.fridgeUnit.findUnique({ where: { id: data.fridgeUnitId } })
    if (!unit) throw new NotFoundError('Fridge unit not found')
    if (data.maxTempC < data.minTempC) throw new ValidationError('Max temp cannot be below min temp')

    const withinRange =
      data.minTempC >= unit.minTempC &&
      data.maxTempC <= unit.maxTempC &&
      data.currentTempC >= unit.minTempC &&
      data.currentTempC <= unit.maxTempC

    if (!withinRange && !data.excursionAction.trim()) {
      throw new ValidationError('Temperature is out of range — record the action taken (excursion).')
    }

    const { mid } = dayBounds(data.date)
    const row = await prisma.fridgeTempLog.create({
      data: {
        fridgeUnitId: unit.id,
        date: mid,
        slot: data.slot,
        currentTempC: data.currentTempC,
        minTempC: data.minTempC,
        maxTempC: data.maxTempC,
        allowedMinC: unit.minTempC,
        allowedMaxC: unit.maxTempC,
        withinRange,
        excursionAction: data.excursionAction,
        recordedBy
      }
    })
    return toLogDTO(row, unit.name)
  },

  async listLogs(query: FridgeLogQuery = {}): Promise<FridgeLogDTO[]> {
    const q = fridgeLogQuerySchema.parse(query)
    const where: Record<string, unknown> = {}
    if (q.from && q.to) where.date = { gte: dayBounds(q.from).start, lte: dayBounds(q.to).end }
    if (q.fridgeUnitId) where.fridgeUnitId = q.fridgeUnitId
    const rows = await getPrisma().fridgeTempLog.findMany({ where, orderBy: [{ date: 'desc' }, { slot: 'asc' }], include: { fridgeUnit: true } })
    return rows.map((r) => toLogDTO(r, r.fridgeUnit.name))
  },

  /** Which active units still need an AM / PM reading today (drives the dashboard badge). */
  async todayStatus(): Promise<FridgeTodayStatus> {
    const prisma = getPrisma()
    const units = await prisma.fridgeUnit.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } })
    const { start, end } = dayBounds()
    const todays = await prisma.fridgeTempLog.findMany({
      where: { date: { gte: start, lte: end }, isCorrection: false },
      select: { fridgeUnitId: true, slot: true }
    })
    const done = new Set(todays.map((t) => `${t.fridgeUnitId}:${t.slot}`))
    let missing = 0
    const out = units.map((u) => {
      const amDone = done.has(`${u.id}:AM`)
      const pmDone = done.has(`${u.id}:PM`)
      if (!amDone) missing++
      if (!pmDone) missing++
      return { unitId: u.id, name: u.name, amDone, pmDone }
    })
    // If no units configured yet, nothing is "due".
    return { units: out, missing: units.length === 0 ? 0 : missing }
  }
}

export const FRIDGE_SLOT_VALUES = FRIDGE_SLOTS
