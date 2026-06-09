import type { ProductDTO } from '@shared/dto'
import type { ProductInput } from '@shared/dto'
import type { ProductListQuery } from '@shared/ipc'
import { productRepository } from '../repositories/productRepository'
import { toProductDTO } from '../repositories/mappers'
import { productInputSchema } from './validation'
import { ConflictError, NotFoundError } from '../lib/errors'
import { requireAdmin } from './authService'

export const productService = {
  async list(query: ProductListQuery = {}): Promise<ProductDTO[]> {
    let rows = await productRepository.list(query)
    if (query.lowStock) {
      rows = rows.filter((p) => p.currentStock <= p.minimumStockLevel)
    }
    if (query.outOfStock) {
      rows = rows.filter((p) => p.currentStock <= 0)
    }
    return rows.map(toProductDTO)
  },

  async get(id: string): Promise<ProductDTO> {
    const row = await productRepository.getById(id)
    if (!row) throw new NotFoundError('Product not found')
    return toProductDTO(row)
  },

  async create(input: ProductInput): Promise<ProductDTO> {
    requireAdmin()
    const data = productInputSchema.parse(input)
    const existing = await productRepository.getByCode(data.productCode)
    if (existing) throw new ConflictError(`Product code "${data.productCode}" already exists`)
    const row = await productRepository.create({ ...data, currentStock: 0 })
    return toProductDTO(row)
  },

  async update(id: string, input: ProductInput): Promise<ProductDTO> {
    requireAdmin()
    const data = productInputSchema.parse(input)
    const current = await productRepository.getById(id)
    if (!current) throw new NotFoundError('Product not found')
    if (data.productCode !== current.productCode) {
      const clash = await productRepository.getByCode(data.productCode)
      if (clash) throw new ConflictError(`Product code "${data.productCode}" already exists`)
    }
    // currentStock is never set here — it is a cache recomputed from batches only.
    const row = await productRepository.update(id, data)
    return toProductDTO(row)
  },

  async remove(id: string): Promise<{ deactivated: boolean }> {
    requireAdmin()
    const current = await productRepository.getById(id)
    if (!current) throw new NotFoundError('Product not found')
    const refs = await productRepository.countReferences(id)
    if (refs.purchaseLines > 0 || refs.invoiceLines > 0 || refs.batches > 0) {
      // Cannot hard-delete a product with history — soft-deactivate instead.
      await productRepository.deactivate(id)
      return { deactivated: true }
    }
    await productRepository.hardDelete(id)
    return { deactivated: false }
  },

  async categories(): Promise<string[]> {
    return productRepository.categories()
  }
}
