import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ProductDTO, ProductInput } from '@shared/dto'
import { call } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { formatINR } from '@shared/money'
import { Page } from '../../components/AppShell'
import { Icon } from '../../components/Icon'
import { ProductForm } from './ProductForm'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'

export function ProductsPage() {
  const toast = useToast()
  const [products, setProducts] = useState<ProductDTO[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ProductDTO | null>(null)
  const [deleting, setDeleting] = useState<ProductDTO | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [list, cats] = await Promise.all([
        call('product:list', { search: search.trim() || undefined }),
        call('product:categories', undefined)
      ])
      setProducts(list)
      setCategories(cats)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to load products')
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  useEffect(() => {
    const t = setTimeout(load, 180)
    return () => clearTimeout(t)
  }, [load])

  const openAdd = () => {
    setEditing(null)
    setFormOpen(true)
  }
  const openEdit = (p: ProductDTO) => {
    setEditing(p)
    setFormOpen(true)
  }

  async function submit(input: ProductInput) {
    if (editing) {
      await call('product:update', { id: editing.id, ...input })
      toast.success('Product updated')
    } else {
      await call('product:create', input)
      toast.success('Product added')
    }
    setFormOpen(false)
    await load()
  }

  async function confirmDelete() {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      const res = await call('product:delete', { id: deleting.id })
      toast.success(res.deactivated ? 'Product deactivated (has history)' : 'Product deleted')
      setDeleting(null)
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to delete')
    } finally {
      setDeleteBusy(false)
    }
  }

  const totalValue = useMemo(
    () => products.reduce((sum, p) => sum + p.currentStock * p.purchasePrice, 0),
    [products]
  )

  return (
    <Page
      title="Products"
      subtitle={`${products.length} products · stock value ${formatINR(totalValue)}`}
      actions={
        <button className="btn btn-primary" onClick={openAdd}>
          <Icon name="plus" size={15} /> Add product
        </button>
      }
    >
      <div className="card mb-4 px-3 py-2 flex items-center gap-2" style={{ maxWidth: 380 }}>
        <span className="text-[var(--color-mute)]">
          <Icon name="search" size={15} />
        </span>
        <input
          className="flex-1 bg-transparent outline-none text-[14px]"
          placeholder="Search by name, code, generic, brand…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="card overflow-hidden">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="th">Code</th>
              <th className="th">Product</th>
              <th className="th">Category</th>
              <th className="th text-right">GST</th>
              <th className="th text-right">Selling</th>
              <th className="th text-right">MRP</th>
              <th className="th text-right">Stock</th>
              <th className="th"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td className="td text-[var(--color-mute)]" colSpan={8}>
                  Loading…
                </td>
              </tr>
            )}
            {!loading && products.length === 0 && (
              <tr>
                <td className="td" colSpan={8}>
                  <div className="py-10 text-center">
                    <div className="text-[15px] font-medium mb-1">No products yet</div>
                    <div className="text-[13px] text-[var(--color-mute)] mb-4">
                      Add your first product to start tracking inventory.
                    </div>
                    <button className="btn btn-primary mx-auto" onClick={openAdd}>
                      <Icon name="plus" size={15} /> Add product
                    </button>
                  </div>
                </td>
              </tr>
            )}
            {!loading &&
              products.map((p) => {
                const low = p.currentStock <= p.minimumStockLevel
                const out = p.currentStock <= 0
                return (
                  <tr key={p.id} className="hover:bg-[var(--color-canvas-soft)]">
                    <td className="td font-mono text-[12px] text-[var(--color-body)]">{p.productCode}</td>
                    <td className="td">
                      <div className="font-medium flex items-center gap-2">
                        {p.productName}
                        {!p.isActive && <span className="badge">Inactive</span>}
                      </div>
                      {p.genericName && (
                        <div className="text-[12px] text-[var(--color-mute)]">{p.genericName}</div>
                      )}
                    </td>
                    <td className="td text-[13px] text-[var(--color-body)]">{p.category || '—'}</td>
                    <td className="td text-right text-[13px]">{p.gstRatePercent}%</td>
                    <td className="td text-right">{formatINR(p.sellingPrice)}</td>
                    <td className="td text-right text-[var(--color-body)]">{formatINR(p.mrp)}</td>
                    <td className="td text-right">
                      <span className={out ? 'badge badge-error' : low ? 'badge badge-warn' : ''}>
                        {p.currentStock} {p.unitType.toLowerCase()}
                      </span>
                    </td>
                    <td className="td text-right whitespace-nowrap">
                      <button className="btn btn-ghost h-7 px-2 text-[13px]" onClick={() => openEdit(p)}>
                        Edit
                      </button>
                      <button
                        className="btn btn-ghost h-7 px-2 text-[13px] text-[var(--color-error)]"
                        onClick={() => setDeleting(p)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                )
              })}
          </tbody>
        </table>
      </div>

      <ProductForm
        open={formOpen}
        initial={editing}
        categories={categories}
        onClose={() => setFormOpen(false)}
        onSubmit={submit}
      />

      <ConfirmDialog
        open={!!deleting}
        title="Delete product?"
        message={
          deleting
            ? `Delete "${deleting.productName}"? If it has any batches or transaction history it will be deactivated instead of deleted.`
            : ''
        }
        confirmLabel="Delete"
        danger
        busy={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </Page>
  )
}
