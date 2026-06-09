import { z } from 'zod'
import { UNIT_TYPES, CUSTOMER_TYPES, PAYMENT_MODES, GOODS_RETURN_TYPES, CREDIT_NOTE_STATUS, FRIDGE_SLOTS, DAMAGE_REASONS, EXPENSE_CATEGORIES, EXPENSE_PAYMENT_MODES, DELIVERY_STATUS, COMPLAINT_TYPES, COMPLAINT_STATUS, MISSED_SALE_REASONS, MISSED_SALE_STATUS, USER_ROLES } from '@shared/enums'

export const productInputSchema = z.object({
  productCode: z.string().trim().min(1, 'Product code is required'),
  productName: z.string().trim().min(1, 'Product name is required'),
  genericName: z.string().trim().default(''),
  brandName: z.string().trim().default(''),
  category: z.string().trim().default(''),
  hsnCode: z.string().trim().default(''),
  gstRatePercent: z.number().min(0).max(100),
  unitType: z.enum(UNIT_TYPES),
  purchasePrice: z.number().min(0),
  sellingPrice: z.number().min(0),
  mrp: z.number().min(0),
  minimumStockLevel: z.number().int().min(0),
  notes: z.string().trim().default(''),
  isScheduleH: z.boolean().default(false),
  isScheduleH1: z.boolean().default(false),
  isScheduleX: z.boolean().default(false),
  requiresColdChain: z.boolean().default(false),
  storageMinTempC: z.number().nullish(),
  storageMaxTempC: z.number().nullish()
})

export const supplierInputSchema = z.object({
  supplierName: z.string().trim().min(1, 'Supplier name is required'),
  contactPerson: z.string().trim().default(''),
  phone: z.string().trim().default(''),
  email: z.string().trim().default(''),
  gstNumber: z.string().trim().default(''),
  address: z.string().trim().default('')
})

export const customerInputSchema = z.object({
  name: z.string().trim().min(1, 'Customer name is required'),
  customerType: z.enum(CUSTOMER_TYPES),
  phone: z.string().trim().default(''),
  email: z.string().trim().default(''),
  gstNumber: z.string().trim().default(''),
  drugLicenseNumber: z.string().trim().default(''),
  address: z.string().trim().default(''),
  stateCode: z.string().trim().default('')
})

export const settingsInputSchema = z.object({
  agencyName: z.string().trim().default(''),
  gstNumber: z.string().trim().default(''),
  drugLicenseNumber: z.string().trim().default(''),
  address: z.string().trim().default(''),
  phone: z.string().trim().default(''),
  email: z.string().trim().default(''),
  stateCode: z.string().trim().default(''),
  logoPath: z.string().trim().default(''),
  invoicePrefix: z.string().trim().default('INV-'),
  invoiceNumberStart: z.number().int().min(1),
  lowStockDefault: z.number().int().min(0),
  backupKeepCount: z.number().int().min(1)
})

const purchaseLineSchema = z.object({
  productId: z.string().min(1),
  batchNumber: z.string().trim().min(1, 'Batch number is required'),
  quantity: z.number().int().positive('Quantity must be positive'),
  purchasePrice: z.number().min(0),
  expiryDate: z.string().min(1, 'Expiry date is required'),
  manufacturingDate: z.string().nullish()
})

export const purchaseInputSchema = z.object({
  supplierId: z.string().min(1, 'Supplier is required'),
  date: z.string().optional(),
  referenceNo: z.string().trim().default(''),
  notes: z.string().trim().default(''),
  lineItems: z.array(purchaseLineSchema).min(1, 'Add at least one line item')
})

const saleLineSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().positive('Quantity must be positive'),
  sellingPrice: z.number().min(0),
  discountPercent: z.number().min(0, 'Discount % cannot be negative').max(100, 'Discount % cannot exceed 100').optional()
})

const h1CaptureSchema = z.object({
  productId: z.string().min(1),
  patientName: z.string().trim().min(1, 'Patient name is required'),
  patientAddress: z.string().trim().default(''),
  patientPhone: z.string().trim().default(''),
  prescriberName: z.string().trim().min(1, 'Prescriber name is required'),
  prescriberAddress: z.string().trim().default(''),
  prescriberRegNo: z.string().trim().default(''),
  prescriberPhone: z.string().trim().default(''),
  prescriptionImagePath: z.string().nullish()
})

export const saleInputSchema = z.object({
  customerId: z.string().min(1, 'Customer is required'),
  date: z.string().optional(),
  notes: z.string().trim().default(''),
  paymentMode: z.enum(PAYMENT_MODES).default('CASH'),
  amountReceived: z.number().min(0).default(0),
  lineItems: z.array(saleLineSchema).min(1, 'Add at least one line item'),
  h1Entries: z.array(h1CaptureSchema).default([])
})

export const goodsReturnInputSchema = z.object({
  type: z.enum(GOODS_RETURN_TYPES),
  batchId: z.string().min(1, 'Batch is required'),
  quantity: z.number().int().positive('Quantity must be positive'),
  supplierId: z.string().nullish(),
  reason: z.string().trim().default(''),
  actionTaken: z.string().trim().default('')
})

export const creditNoteInputSchema = z.object({
  creditNoteRef: z.string().trim().min(1, 'Credit note reference is required'),
  creditNoteDate: z.string().min(1, 'Credit note date is required'),
  creditNoteAmount: z.number().min(0, 'Amount cannot be negative'),
  itcReversedAmount: z.number().min(0).nullish()
})

export const goodsReturnQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  type: z.enum(GOODS_RETURN_TYPES).optional(),
  creditNoteStatus: z.enum(CREDIT_NOTE_STATUS).optional()
})

export const fridgeUnitInputSchema = z.object({
  name: z.string().trim().min(1, 'Unit name is required'),
  minTempC: z.number(),
  maxTempC: z.number()
}).refine((d) => d.maxTempC > d.minTempC, { message: 'Max temp must be greater than min temp', path: ['maxTempC'] })

export const fridgeLogInputSchema = z.object({
  fridgeUnitId: z.string().min(1, 'Fridge unit is required'),
  date: z.string().optional(),
  slot: z.enum(FRIDGE_SLOTS),
  currentTempC: z.number(),
  minTempC: z.number(),
  maxTempC: z.number(),
  excursionAction: z.string().trim().default('')
})

export const fridgeLogQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  fridgeUnitId: z.string().optional()
})

export const damageEntryInputSchema = z.object({
  batchId: z.string().min(1, 'Batch is required'),
  quantity: z.number().int().positive('Quantity must be positive'),
  reason: z.enum(DAMAGE_REASONS),
  notes: z.string().trim().default(''),
  photoPath: z.string().trim().default('')
})

export const damageQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  reason: z.enum(DAMAGE_REASONS).optional()
})

export const expenseInputSchema = z.object({
  date: z.string().optional(),
  category: z.enum(EXPENSE_CATEGORIES),
  description: z.string().trim().default(''),
  amount: z.number().positive('Amount must be positive'),
  paymentMode: z.enum(EXPENSE_PAYMENT_MODES),
  isRecurring: z.boolean().default(false),
  notes: z.string().trim().default('')
})

export const expenseQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  category: z.enum(EXPENSE_CATEGORIES).optional()
})

export const cashRegisterDayInputSchema = z.object({
  date: z.string().min(1, 'Date is required'),
  openingCash: z.number().min(0, 'Opening cash cannot be negative'),
  otherInflow: z.number().min(0).default(0),
  otherOutflow: z.number().min(0).default(0),
  actualClosing: z.number().min(0, 'Counted cash cannot be negative'),
  notes: z.string().trim().default('')
})

export const cashRegisterQuerySchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1)
})

export const homeDeliveryInputSchema = z.object({
  invoiceId: z.string().nullish(),
  customerId: z.string().nullish(),
  customerName: z.string().trim().min(1, 'Customer / recipient name is required'),
  address: z.string().trim().min(1, 'Delivery address is required'),
  phone: z.string().trim().default(''),
  deliveryPerson: z.string().trim().default(''),
  charge: z.number().min(0).default(0),
  notes: z.string().trim().default('')
})

export const deliveryStatusInputSchema = z.object({
  status: z.enum(DELIVERY_STATUS),
  failedReason: z.string().trim().default(''),
  proofPath: z.string().trim().default(''),
  deliveryPerson: z.string().trim().default('')
})

export const homeDeliveryQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  status: z.enum(DELIVERY_STATUS).optional(),
  search: z.string().optional()
})

export const complaintInputSchema = z.object({
  type: z.enum(COMPLAINT_TYPES),
  customerId: z.string().nullish(),
  customerName: z.string().trim().default(''),
  invoiceId: z.string().nullish(),
  description: z.string().trim().min(1, 'Describe the complaint')
})

export const complaintResolveInputSchema = z.object({
  status: z.enum(COMPLAINT_STATUS),
  resolution: z.string().trim().default(''),
  handledBy: z.string().trim().default('')
})

export const complaintQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  type: z.enum(COMPLAINT_TYPES).optional(),
  status: z.enum(COMPLAINT_STATUS).optional(),
  search: z.string().optional()
})

export const missedSaleInputSchema = z.object({
  date: z.string().optional(),
  productText: z.string().trim().min(1, 'Product is required'),
  strength: z.string().trim().default(''),
  quantity: z.number().int().positive('Quantity must be positive'),
  productId: z.string().nullish(),
  customerName: z.string().trim().default(''),
  customerId: z.string().nullish(),
  reason: z.enum(MISSED_SALE_REASONS),
  notes: z.string().trim().default('')
})

export const missedSaleStatusInputSchema = z.object({
  status: z.enum(MISSED_SALE_STATUS)
})

export const missedSaleQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  reason: z.enum(MISSED_SALE_REASONS).optional(),
  status: z.enum(MISSED_SALE_STATUS).optional(),
  search: z.string().optional()
})

export const h1RegisterQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  patient: z.string().optional(),
  prescriber: z.string().optional(),
  drug: z.string().optional()
})

export const registerExportSchema = z.object({
  title: z.string().trim().min(1),
  subtitle: z.string().optional(),
  dateRange: z.object({ from: z.string(), to: z.string() }).optional(),
  meta: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
  columns: z.array(z.object({ header: z.string(), align: z.enum(['left', 'right']).optional() })).min(1),
  rows: z.array(z.array(z.union([z.string(), z.number()]))),
  format: z.enum(['pdf', 'csv']),
  fileBaseName: z.string().optional()
})

export const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1)
})

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6, 'New password must be at least 6 characters')
})

// --- User management (M16.2) ----------------------------------------------
export const userCreateSchema = z.object({
  username: z.string().trim().min(3, 'Username must be at least 3 characters'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(USER_ROLES),
  mustChangePassword: z.boolean().default(true)
})

export const userUpdateSchema = z.object({
  username: z.string().trim().min(3, 'Username must be at least 3 characters').optional(),
  role: z.enum(USER_ROLES).optional(),
  isActive: z.boolean().optional(),
  mustChangePassword: z.boolean().optional()
})

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(6, 'Password must be at least 6 characters'),
  mustChangePassword: z.boolean().default(true)
})
