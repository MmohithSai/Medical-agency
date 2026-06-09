---
name: inventory-invariants
description: Use whenever writing or changing any code that moves stock — sales, purchases, cancellations, adjustments, batches, or the audit log.
---

# Inventory invariants — non-negotiable

## Stock source of truth
**Batch quantities are the single source of truth.** `Product.currentStock` is a cache.
The ONLY legal way to change `currentStock` is to recompute it from the sum of that product's
batches — never apply a delta directly, never write it as an independent value.

Every stock-changing op runs in **ONE SQLite transaction**, in this exact order:
```
1. mutate Batch quantities
2. recompute Product.currentStock = SUM(quantity of that product's batches)
3. write audit log entry/entries
4. commit
```
If batches and currentStock ever disagree, **batches are right**.

## Rules
1. **No negative inventory, ever.** Reject any sale line whose qty exceeds available batch stock;
   validate before committing.
2. **Sales deduct by FEFO** — earliest expiry first, **never from expired batches**. A line may
   span multiple batches → record `batchId` per allocation/line.
3. **Save sale** (atomic): FEFO-decrement batches → recompute currentStock → create invoice+lines
   → write `SALE_CREATED` audit entries.
4. **Cancel invoice** (atomic): restore the exact recorded batch quantities (by `batchId`) →
   recompute currentStock → mark invoice `CANCELLED` (never delete) → `SALE_CANCELLED` audit.
5. **Save purchase** (atomic): create/append batches → recompute currentStock → `PURCHASE_ADDED`.
6. **Delete purchase**: reverse the additions only if no batch would go negative (stock not yet
   sold); else block with a clear message. Write audit entries.
6a. **Expiry-return / damage write-off** (Phase 2, atomic, same order): decrement the specific
   batch by the chosen qty (≤ batch qty) → recompute currentStock → write a
   **`EXPIRY_RETURN`** or **`DAMAGE_WRITEOFF`** audit entry → commit. Never negative; never
   hard-delete the batch (keep zero-qty). These are the only new stock-removing actions; they
   obey rules #1, #2-style validation, #7, #8 exactly like a sale. The register row
   (`GoodsReturn` / `DamageEntry`) is created in the **same transaction** and is append-only.
7. **Audit log is append-only** — never UPDATE/DELETE rows. Every stock movement writes one.
8. **Never hard-delete batches** — keep zero-qty batches for history/traceability.
9. **Product delete** blocked if any purchase/invoice references it → offer soft-deactivate.
10. **Invoice numbers** sequential + gapless (prefix + start from Settings), generated **inside**
    the save transaction to avoid duplicates.
11. **`reconcileStock()`** recomputes every product's currentStock from its batch sum. Run on
    startup and expose as a manual "Recalculate stock" action. This self-heals drift.

> Alternative that is also acceptable: don't store currentStock at all and compute
> `SUM(batch.quantity)` on read (index `Batch.productId`). If you keep the cache, rule #11 is mandatory.
