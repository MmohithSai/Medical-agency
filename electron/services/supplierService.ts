import type { SupplierDTO, SupplierInput } from '@shared/dto'
import { supplierRepository } from '../repositories/supplierRepository'
import { toSupplierDTO } from '../repositories/mappers'
import { supplierInputSchema } from './validation'
import { requireAdmin } from './authService'
import { NotFoundError } from '../lib/errors'

export const supplierService = {
  async list(search?: string): Promise<SupplierDTO[]> {
    return (await supplierRepository.list(search)).map(toSupplierDTO)
  },
  async create(input: SupplierInput): Promise<SupplierDTO> {
    requireAdmin()
    const data = supplierInputSchema.parse(input)
    return toSupplierDTO(await supplierRepository.create(data))
  },
  async update(id: string, input: SupplierInput): Promise<SupplierDTO> {
    requireAdmin()
    const data = supplierInputSchema.parse(input)
    if (!(await supplierRepository.getById(id))) throw new NotFoundError('Supplier not found')
    return toSupplierDTO(await supplierRepository.update(id, data))
  },
  async remove(id: string): Promise<{ deactivated: boolean }> {
    requireAdmin()
    if (!(await supplierRepository.getById(id))) throw new NotFoundError('Supplier not found')
    if ((await supplierRepository.countPurchases(id)) > 0) {
      await supplierRepository.deactivate(id)
      return { deactivated: true }
    }
    await supplierRepository.hardDelete(id)
    return { deactivated: false }
  }
}
