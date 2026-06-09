// SQLite has no native enums; these are the allowed string values, shared by main + renderer.

export const UNIT_TYPES = ['STRIP', 'BOX', 'BOTTLE', 'PIECE'] as const
export type UnitType = (typeof UNIT_TYPES)[number]

export const CUSTOMER_TYPES = ['PHARMACY', 'HOSPITAL', 'CLINIC', 'INDIVIDUAL'] as const
export type CustomerType = (typeof CUSTOMER_TYPES)[number]

export const GST_RATES = [0, 5, 12, 18, 28] as const
export type GstRate = (typeof GST_RATES)[number]

export const INVOICE_STATUS = ['ACTIVE', 'CANCELLED'] as const
export type InvoiceStatus = (typeof INVOICE_STATUS)[number]

export const PURCHASE_STATUS = ['ACTIVE', 'DELETED'] as const
export type PurchaseStatus = (typeof PURCHASE_STATUS)[number]

export const AUDIT_ACTIONS = [
  'PURCHASE_ADDED',
  'SALE_CREATED',
  'SALE_CANCELLED',
  'PURCHASE_DELETED',
  'MANUAL_ADJUSTMENT',
  'RECONCILE',
  // Phase 2 stock-removing actions (follow mutate-batch -> recompute -> audit -> commit):
  'EXPIRY_RETURN',
  'DAMAGE_WRITEOFF'
] as const
export type AuditAction = (typeof AUDIT_ACTIONS)[number]

// Phase 2: how a sale was paid (feeds the daily cash register).
export const PAYMENT_MODES = ['CASH', 'UPI', 'BANK', 'CREDIT', 'MIXED'] as const
export type PaymentMode = (typeof PAYMENT_MODES)[number]

// Phase 2 (M10): expiry/goods-return disposition.
export const GOODS_RETURN_TYPES = ['RETURN_TO_SUPPLIER', 'DESTROYED', 'WRITE_OFF'] as const
export type GoodsReturnType = (typeof GOODS_RETURN_TYPES)[number]

// Credit-note follow-up status for a goods return.
export const CREDIT_NOTE_STATUS = ['NONE', 'AWAITING', 'RECEIVED'] as const
export type CreditNoteStatus = (typeof CREDIT_NOTE_STATUS)[number]

// Phase 2 (M11): refrigerator temperature is logged twice daily.
export const FRIDGE_SLOTS = ['AM', 'PM'] as const
export type FridgeSlot = (typeof FRIDGE_SLOTS)[number]

// Phase 2 (M12): why stock was damaged / written off.
export const DAMAGE_REASONS = ['BROKEN', 'STRIP_CUT', 'TEMP_EXCURSION', 'OTHER'] as const
export type DamageReason = (typeof DAMAGE_REASONS)[number]

// Phase 2 (M13): expense categories and how an expense was paid.
export const EXPENSE_CATEGORIES = ['RENT', 'ELECTRICITY', 'SALARY', 'DELIVERY', 'INTERNET', 'MISC'] as const
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]

// Expenses are paid in cash or non-cash modes (no CREDIT/MIXED — those are sale-side concepts).
export const EXPENSE_PAYMENT_MODES = ['CASH', 'UPI', 'BANK'] as const
export type ExpensePaymentMode = (typeof EXPENSE_PAYMENT_MODES)[number]

// Phase 2 (M13): a daily cash register row is OPEN (editable) until it is CLOSED (locked).
export const CASH_DAY_STATUS = ['OPEN', 'CLOSED'] as const
export type CashDayStatus = (typeof CASH_DAY_STATUS)[number]

// Phase 2 (M14): home delivery lifecycle.
export const DELIVERY_STATUS = ['PENDING', 'DISPATCHED', 'DELIVERED', 'FAILED'] as const
export type DeliveryStatus = (typeof DELIVERY_STATUS)[number]

// Phase 2 (M14): complaint classification + lifecycle.
export const COMPLAINT_TYPES = ['PRODUCT_QUALITY', 'SERVICE', 'BILLING', 'DELIVERY', 'OTHER'] as const
export type ComplaintType = (typeof COMPLAINT_TYPES)[number]

export const COMPLAINT_STATUS = ['OPEN', 'IN_PROGRESS', 'RESOLVED'] as const
export type ComplaintStatus = (typeof COMPLAINT_STATUS)[number]

// Phase 2 (M14): why a sale was missed + its follow-up state.
export const MISSED_SALE_REASONS = ['OUT_OF_STOCK', 'NOT_STOCKED', 'EXPIRED', 'OTHER'] as const
export type MissedSaleReason = (typeof MISSED_SALE_REASONS)[number]

export const MISSED_SALE_STATUS = ['OPEN', 'ORDERED', 'FULFILLED', 'DROPPED'] as const
export type MissedSaleStatus = (typeof MISSED_SALE_STATUS)[number]

// M16 RBAC: ADMIN has full access; WORKER is restricted (see shared/permissions.ts).
export const USER_ROLES = ['ADMIN', 'WORKER'] as const
export type UserRole = (typeof USER_ROLES)[number]
