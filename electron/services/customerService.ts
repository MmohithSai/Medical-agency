import type { CustomerDTO, CustomerInput } from '@shared/dto'
import { customerRepository } from '../repositories/customerRepository'
import { toCustomerDTO } from '../repositories/mappers'
import { customerInputSchema } from './validation'
import { requireAdmin } from './authService'
import { NotFoundError } from '../lib/errors'

export const customerService = {
  async list(search?: string): Promise<CustomerDTO[]> {
    return (await customerRepository.list(search)).map(toCustomerDTO)
  },
  async create(input: CustomerInput): Promise<CustomerDTO> {
    requireAdmin()
    const data = customerInputSchema.parse(input)
    return toCustomerDTO(await customerRepository.create(data))
  },
  async update(id: string, input: CustomerInput): Promise<CustomerDTO> {
    requireAdmin()
    const data = customerInputSchema.parse(input)
    if (!(await customerRepository.getById(id))) throw new NotFoundError('Customer not found')
    return toCustomerDTO(await customerRepository.update(id, data))
  },
  async remove(id: string): Promise<{ deactivated: boolean }> {
    requireAdmin()
    if (!(await customerRepository.getById(id))) throw new NotFoundError('Customer not found')
    if ((await customerRepository.countInvoices(id)) > 0) {
      await customerRepository.deactivate(id)
      return { deactivated: true }
    }
    await customerRepository.hardDelete(id)
    return { deactivated: false }
  }
}
