// Serializable DTOs shared between main and renderer. Dates are ISO strings (JSON/sync friendly).
import type {
  UnitType,
  CustomerType,
  InvoiceStatus,
  PurchaseStatus,
  AuditAction,
  PaymentMode,
  GoodsReturnType,
  CreditNoteStatus,
  FridgeSlot,
  DamageReason,
  ExpenseCategory,
  ExpensePaymentMode,
  CashDayStatus,
  DeliveryStatus,
  ComplaintType,
  ComplaintStatus,
  MissedSaleReason,
  MissedSaleStatus,
  UserRole
} from './enums'

export interface ProductDTO {
  id: string
  productCode: string
  productName: string
  genericName: string
  brandName: string
  category: string
  hsnCode: string
  gstRatePercent: number
  unitType: UnitType
  purchasePrice: number
  sellingPrice: number
  mrp: number
  currentStock: number
  minimumStockLevel: number
  notes: string
  isActive: boolean
  isScheduleH: boolean
  isScheduleH1: boolean
  isScheduleX: boolean
  requiresColdChain: boolean
  storageMinTempC: number | null
  storageMaxTempC: number | null
  createdAt: string
  updatedAt: string
}

export interface ProductInput {
  productCode: string
  productName: string
  genericName?: string
  brandName?: string
  category?: string
  hsnCode?: string
  gstRatePercent: number
  unitType: UnitType
  purchasePrice: number
  sellingPrice: number
  mrp: number
  minimumStockLevel: number
  notes?: string
  isScheduleH?: boolean
  isScheduleH1?: boolean
  isScheduleX?: boolean
  requiresColdChain?: boolean
  storageMinTempC?: number | null
  storageMaxTempC?: number | null
}

export interface BatchDTO {
  id: string
  productId: string
  productName?: string
  productCode?: string
  unitType?: string
  batchNumber: string
  quantity: number
  manufacturingDate: string | null
  expiryDate: string
  purchasePrice: number
  createdAt: string
  updatedAt: string
}

export interface SupplierDTO {
  id: string
  supplierName: string
  contactPerson: string
  phone: string
  email: string
  gstNumber: string
  address: string
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface SupplierInput {
  supplierName: string
  contactPerson?: string
  phone?: string
  email?: string
  gstNumber?: string
  address?: string
}

export interface CustomerDTO {
  id: string
  name: string
  customerType: CustomerType
  phone: string
  email: string
  gstNumber: string
  drugLicenseNumber: string
  address: string
  stateCode: string
  outstandingBalance: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface CustomerInput {
  name: string
  customerType: CustomerType
  phone?: string
  email?: string
  gstNumber?: string
  drugLicenseNumber?: string
  address?: string
  stateCode?: string
}

export interface SettingsDTO {
  id: string
  agencyName: string
  gstNumber: string
  drugLicenseNumber: string
  address: string
  phone: string
  email: string
  stateCode: string
  logoPath: string
  invoicePrefix: string
  invoiceNumberStart: number
  invoiceNextNumber: number
  lowStockDefault: number
  backupKeepCount: number
  createdAt: string
  updatedAt: string
}

export interface SettingsInput {
  agencyName: string
  gstNumber: string
  drugLicenseNumber: string
  address: string
  phone: string
  email: string
  stateCode: string
  logoPath?: string
  invoicePrefix: string
  invoiceNumberStart: number
  lowStockDefault: number
  backupKeepCount: number
}

export interface PurchaseLineInput {
  productId: string
  batchNumber: string
  quantity: number
  purchasePrice: number
  expiryDate: string
  manufacturingDate?: string | null
}

export interface PurchaseInput {
  supplierId: string
  date?: string
  referenceNo?: string
  notes?: string
  lineItems: PurchaseLineInput[]
}

export interface PurchaseLineDTO {
  id: string
  productId: string
  productName: string
  batchId: string | null
  batchNumber: string
  quantity: number
  purchasePrice: number
  expiryDate: string
  manufacturingDate: string | null
  lineTotal: number
}

export interface PurchaseDTO {
  id: string
  supplierId: string
  supplierName: string
  date: string
  referenceNo: string
  totalAmount: number
  notes: string
  status: PurchaseStatus
  lineItems: PurchaseLineDTO[]
  createdAt: string
}

export interface SaleLineInput {
  productId: string
  quantity: number
  sellingPrice: number
  discountPercent?: number // 0–100; resolved to a rupee amount server-side
}

// One H1 capture per Schedule-H1 product line on a sale (mandatory before save).
export interface H1CaptureInput {
  productId: string
  patientName: string
  patientAddress?: string
  patientPhone?: string
  prescriberName: string
  prescriberAddress?: string
  prescriberRegNo?: string
  prescriberPhone?: string
  prescriptionImagePath?: string | null
}

export interface SaleInput {
  customerId: string
  date?: string
  notes?: string
  paymentMode?: PaymentMode
  amountReceived?: number
  lineItems: SaleLineInput[]
  h1Entries?: H1CaptureInput[]
}

export interface H1RegisterEntryDTO {
  id: string
  invoiceId: string
  invoiceNumber: string
  invoiceLineId: string | null
  productId: string
  drugNameSnapshot: string
  quantity: number
  supplyDate: string
  patientName: string
  patientAddress: string
  patientPhone: string
  prescriberName: string
  prescriberAddress: string
  prescriberRegNo: string
  prescriberPhone: string
  prescriptionImagePath: string | null
  createdBy: string
  isCorrection: boolean
  correctsEntryId: string | null
  note: string
  createdAt: string
}

export interface H1RegisterQuery {
  from?: string
  to?: string
  patient?: string
  prescriber?: string
  drug?: string
}

// --- Expiry / goods-return register (M10) ---------------------------------
export interface GoodsReturnInput {
  type: GoodsReturnType
  batchId: string
  quantity: number
  supplierId?: string | null
  reason?: string
  actionTaken?: string
}

export interface CreditNoteInput {
  creditNoteRef: string
  creditNoteDate: string
  creditNoteAmount: number
  itcReversedAmount?: number | null
}

export interface GoodsReturnDTO {
  id: string
  type: GoodsReturnType
  supplierId: string | null
  supplierName: string
  batchId: string
  productId: string
  productNameSnapshot: string
  batchNumber: string
  quantity: number
  expirySnapshot: string
  reason: string
  actionTaken: string
  costValue: number
  creditNoteRef: string
  creditNoteDate: string | null
  creditNoteAmount: number | null
  itcReversedAmount: number | null
  creditNoteStatus: CreditNoteStatus
  createdBy: string
  createdAt: string
}

export interface GoodsReturnQuery {
  from?: string
  to?: string
  type?: GoodsReturnType
  creditNoteStatus?: CreditNoteStatus
}

export interface GoodsReturnReportRow {
  month: string // YYYY-MM
  lostValue: number // cost of goods removed
  recoveredValue: number // credit-note amounts received
  netLoss: number
}

export interface GoodsReturnReport {
  rows: GoodsReturnReportRow[]
  totalLost: number
  totalRecovered: number
  totalNetLoss: number
  pendingCreditNotes: number
}

// --- Refrigerator temperature log (M11) -----------------------------------
export interface FridgeUnitDTO {
  id: string
  name: string
  minTempC: number
  maxTempC: number
  isActive: boolean
  createdAt: string
}

export interface FridgeUnitInput {
  name: string
  minTempC: number
  maxTempC: number
}

export interface FridgeLogInput {
  fridgeUnitId: string
  date?: string // defaults to today
  slot: FridgeSlot
  currentTempC: number
  minTempC: number
  maxTempC: number
  excursionAction?: string
}

export interface FridgeLogDTO {
  id: string
  fridgeUnitId: string
  fridgeUnitName: string
  date: string
  slot: FridgeSlot
  currentTempC: number
  minTempC: number
  maxTempC: number
  allowedMinC: number
  allowedMaxC: number
  withinRange: boolean
  excursionAction: string
  recordedBy: string
  isCorrection: boolean
  correctsEntryId: string | null
  createdAt: string
}

export interface FridgeLogQuery {
  from?: string
  to?: string
  fridgeUnitId?: string
}

export interface FridgeUnitTodayStatus {
  unitId: string
  name: string
  amDone: boolean
  pmDone: boolean
}

export interface FridgeTodayStatus {
  units: FridgeUnitTodayStatus[]
  missing: number // count of due AM/PM readings across active units
}

// --- Damage register (M12) ------------------------------------------------
export interface DamageEntryInput {
  batchId: string
  quantity: number
  reason: DamageReason
  notes?: string
  photoPath?: string // optional damage photo (attachments/damage/uuid.ext)
}

export interface DamageEntryDTO {
  id: string
  batchId: string
  productId: string
  productNameSnapshot: string
  batchNumber: string
  quantity: number
  expirySnapshot: string
  reason: DamageReason
  notes: string
  costValue: number
  photoPath: string
  createdBy: string
  createdAt: string
}

export interface DamageQuery {
  from?: string
  to?: string
  reason?: DamageReason
}

export interface DamageReportRow {
  month: string // YYYY-MM
  entries: number
  unitsLost: number
  shrinkageValue: number
}

export interface DamageReport {
  rows: DamageReportRow[]
  totalEntries: number
  totalUnitsLost: number
  totalShrinkageValue: number
}

// --- Expenses (M13) -------------------------------------------------------
export interface ExpenseInput {
  date?: string // defaults to today
  category: ExpenseCategory
  description?: string
  amount: number
  paymentMode: ExpensePaymentMode
  isRecurring?: boolean
  notes?: string
}

export interface ExpenseDTO {
  id: string
  date: string
  category: ExpenseCategory
  description: string
  amount: number
  paymentMode: ExpensePaymentMode
  isRecurring: boolean
  notes: string
  createdBy: string
  createdAt: string
}

export interface ExpenseQuery {
  from?: string
  to?: string
  category?: ExpenseCategory
}

export interface ExpenseCategoryTotal {
  category: ExpenseCategory
  total: number
  count: number
}

export interface ExpenseReport {
  byCategory: ExpenseCategoryTotal[]
  totalAmount: number
  totalCount: number
  recurringCount: number
}

// --- Daily cash register (M13) --------------------------------------------
// `cashSalesTotal` / `cashExpensesTotal` / `expectedClosing` are auto-derived: computed live while the
// day is OPEN, frozen as a snapshot when CLOSED.
export interface CashRegisterDayDTO {
  id: string | null // null = not yet persisted (a draft for a fresh day)
  date: string
  openingCash: number
  cashSalesTotal: number
  cashExpensesTotal: number
  otherInflow: number
  otherOutflow: number
  expectedClosing: number
  actualClosing: number
  variance: number
  notes: string
  status: CashDayStatus
  closedAt: string | null
  createdBy: string
}

export interface CashRegisterDayInput {
  date: string
  openingCash: number
  otherInflow?: number
  otherOutflow?: number
  actualClosing: number
  notes?: string
}

export interface CashRegisterQuery {
  from: string
  to: string
}

export interface CashRegisterReport {
  rows: CashRegisterDayDTO[]
  totalCashSales: number
  totalCashExpenses: number
  totalVariance: number
  daysClosed: number
}

// --- Home delivery (M14) --------------------------------------------------
export interface HomeDeliveryInput {
  invoiceId?: string | null
  customerId?: string | null
  customerName: string
  address: string
  phone?: string
  deliveryPerson?: string
  charge?: number
  notes?: string
}

export interface DeliveryStatusInput {
  status: DeliveryStatus
  failedReason?: string
  proofPath?: string
  deliveryPerson?: string
}

export interface HomeDeliveryDTO {
  id: string
  invoiceId: string | null
  invoiceNumber: string
  customerId: string | null
  customerName: string
  address: string
  phone: string
  deliveryPerson: string
  charge: number
  status: DeliveryStatus
  dispatchedAt: string | null
  deliveredAt: string | null
  failedReason: string
  proofPath: string
  notes: string
  createdBy: string
  createdAt: string
}

export interface HomeDeliveryQuery {
  from?: string
  to?: string
  status?: DeliveryStatus
  search?: string
}

// --- Complaint register (M14) ---------------------------------------------
export interface ComplaintInput {
  type: ComplaintType
  customerId?: string | null
  customerName?: string
  invoiceId?: string | null
  description: string
}

export interface ComplaintResolveInput {
  status: ComplaintStatus
  resolution?: string
  handledBy?: string
}

export interface ComplaintDTO {
  id: string
  type: ComplaintType
  customerId: string | null
  customerName: string
  invoiceId: string | null
  invoiceNumber: string
  description: string
  status: ComplaintStatus
  resolution: string
  resolvedAt: string | null
  handledBy: string
  createdBy: string
  createdAt: string
}

export interface ComplaintQuery {
  from?: string
  to?: string
  type?: ComplaintType
  status?: ComplaintStatus
  search?: string
}

// --- Missed sales (M14) ---------------------------------------------------
export interface MissedSaleInput {
  date?: string
  productText: string
  strength?: string
  quantity: number
  productId?: string | null
  customerName?: string
  customerId?: string | null
  reason: MissedSaleReason
  notes?: string
}

export interface MissedSaleStatusInput {
  status: MissedSaleStatus
}

export interface MissedSaleDTO {
  id: string
  date: string
  productText: string
  strength: string
  quantity: number
  productId: string | null
  customerName: string
  customerId: string | null
  reason: MissedSaleReason
  status: MissedSaleStatus
  notes: string
  createdBy: string
  createdAt: string
}

export interface MissedSaleQuery {
  from?: string
  to?: string
  reason?: MissedSaleReason
  status?: MissedSaleStatus
  search?: string
}

export interface MissedSaleReportRow {
  productKey: string // normalised productText + strength
  productText: string
  strength: string
  occurrences: number
  unitsMissed: number
  productId: string | null
}

export interface MissedSaleReport {
  rows: MissedSaleReportRow[] // most-missed first
  totalOccurrences: number
  totalUnitsMissed: number
  openCount: number
}

export interface InvoiceLineDTO {
  id: string
  productId: string
  productName: string
  batchId: string
  batchNumber: string
  expiryDate: string
  hsnCode: string
  unitType: UnitType
  quantity: number
  mrp: number
  sellingPrice: number
  discountPercent: number
  discount: number
  gstRatePercent: number
  taxableValue: number
  cgst: number
  sgst: number
  igst: number
  lineTax: number
  lineTotal: number
}

export interface InvoiceDTO {
  id: string
  invoiceNumber: string
  date: string
  customerId: string
  customerName: string
  // Buyer (Bill To) details for a Rule-46-complete GST/pharma invoice PDF.
  customerAddress: string
  customerGstNumber: string
  customerDrugLicenseNumber: string
  customerStateCode: string
  customerPhone: string
  isInterState: boolean
  subtotal: number
  discount: number
  taxableTotal: number
  cgstTotal: number
  sgstTotal: number
  igstTotal: number
  taxTotal: number
  roundOff: number
  grandTotal: number
  paymentMode: PaymentMode
  amountReceived: number
  status: InvoiceStatus
  cancelledAt: string | null
  notes: string
  lineItems: InvoiceLineDTO[]
  createdAt: string
}

export interface AuditLogDTO {
  id: string
  date: string
  productId: string
  productName: string
  batchId: string | null
  action: AuditAction
  quantityDelta: number
  referenceId: string
  referenceType: string
  note: string
}

// SEC-4: a row of the append-only security event log (auth, user mgmt, backup/restore, settings).
export interface SecurityEventDTO {
  id: string
  createdAt: string
  action: string
  userId: string | null
  username: string
  detail: string
}

export interface UserDTO {
  id: string
  username: string
  role: UserRole
  mustChangePassword: boolean
  isActive: boolean
  lastLoginAt: string | null
  createdAt: string
}

// --- User management (M16.2, admin-only) ----------------------------------
export interface UserCreateInput {
  username: string
  password: string
  role: UserRole
  mustChangePassword?: boolean // default true — new accounts must set their own password
}

export interface UserUpdateInput {
  username?: string
  role?: UserRole
  isActive?: boolean
  mustChangePassword?: boolean
}

export interface ResetPasswordInput {
  newPassword: string
  mustChangePassword?: boolean // default true
}

// --- Shared register/report export (M8.5) ---------------------------------
// Rows are pre-resolved to a cell matrix because functions cannot cross IPC.
export interface RegisterExportColumn {
  header: string
  align?: 'left' | 'right'
}

export interface RegisterExportRequest {
  title: string
  subtitle?: string
  dateRange?: { from: string; to: string }
  meta?: { label: string; value: string }[] // extra header facts (e.g. agency, total rows)
  columns: RegisterExportColumn[]
  rows: (string | number)[][]
  format: 'pdf' | 'csv'
  fileBaseName?: string
}

// --- Global search (M8.7) -------------------------------------------------
// `type` is open-ended so later modules (H1 entries, complaints, deliveries) can extend it.
export type GlobalSearchType = 'product' | 'customer' | 'supplier' | 'invoice'

export interface GlobalSearchItem {
  type: GlobalSearchType
  id: string
  label: string
  sublabel: string
}

export interface GlobalSearchResults {
  items: GlobalSearchItem[]
  total: number
}

// --- Reports hub (M15) ----------------------------------------------------
// GST is captured & reported, NOT filed (decision: e-filing/IRP stays V2).
export interface GstRateSummaryRow {
  rate: number // 0 / 5 / 12 / 18 / 28
  taxableValue: number
  cgst: number
  sgst: number
  igst: number
  tax: number // cgst + sgst + igst
}

export interface SalesReportRow {
  invoiceId: string
  invoiceNumber: string
  date: string
  customerName: string
  taxableTotal: number
  taxTotal: number
  grandTotal: number
  status: InvoiceStatus
}

export interface SalesReport {
  rows: SalesReportRow[]
  invoiceCount: number // ACTIVE invoices counted in the totals
  taxableTotal: number
  taxTotal: number
  grandTotal: number
  gstByRate: GstRateSummaryRow[] // output tax by rate (ACTIVE invoices)
}

export interface PurchaseReportRow {
  purchaseId: string
  date: string
  supplierName: string
  referenceNo: string
  totalAmount: number
  estimatedInputTax: number // derived from product GST rate × line value
}

export interface PurchaseReport {
  rows: PurchaseReportRow[]
  purchaseCount: number
  totalAmount: number
  estimatedInputTax: number
}

export interface InventoryReportRow {
  productId: string
  productCode: string
  productName: string
  currentStock: number
  minimumStockLevel: number
  purchasePrice: number
  stockValue: number // currentStock × purchasePrice
  low: boolean
}

export interface InventoryReport {
  rows: InventoryReportRow[]
  productCount: number
  totalStockValue: number
  lowStockCount: number
  outOfStockCount: number
}

// Captured-not-filed GST position for a period (output − estimated input + credit-note reversals).
export interface GstSummary {
  outputByRate: GstRateSummaryRow[]
  outputTaxableTotal: number
  outputCgst: number
  outputSgst: number
  outputIgst: number
  outputTaxTotal: number
  estimatedInputTax: number // from purchases (derived, informational)
  creditNoteTotal: number // goods-return credit notes RECEIVED
  itcReversedTotal: number // ITC reversed on those credit notes
  netOutputTax: number // outputTaxTotal − estimatedInputTax (informational only)
}

// --- Data import (M16.3) --------------------------------------------------
export type ImportKind = 'products' | 'customers' | 'suppliers'

// One parsed-and-validated row from an uploaded CSV.
export interface ImportRowPreview {
  rowNumber: number // 1-based data row (excludes the header)
  values: Record<string, string> // resolved/cleaned cell values keyed by canonical field
  errors: string[] // validation problems for this row (empty = valid)
  duplicate: 'none' | 'file' | 'existing' // duplicate of an earlier row, or of an existing record
}

export interface ImportPreview {
  kind: ImportKind
  columns: string[] // canonical field headers, in order
  rows: ImportRowPreview[]
  totalRows: number
  validRows: number
  errorRows: number
  duplicateRows: number
  canImport: boolean // true only when every row is valid and non-duplicate
}

export interface ImportResult {
  kind: ImportKind
  imported: number
}

// --- Batch history (M16.4) ------------------------------------------------
export interface BatchHistoryRow {
  batchId: string
  productId: string
  productCode: string
  productName: string
  unitType: UnitType
  batchNumber: string
  purchaseDate: string | null // when the batch was first created (earliest movement)
  expiryDate: string
  initialQuantity: number // total ever received into the batch (sum of additions)
  currentQuantity: number // batch.quantity now (source of truth)
  expired: boolean
}

export type BatchMovementType =
  | 'PURCHASE'
  | 'SALE'
  | 'SALE_CANCELLED'
  | 'EXPIRY_RETURN'
  | 'DAMAGE_WRITEOFF'
  | 'PURCHASE_DELETED'
  | 'ADJUSTMENT'
  | 'RECONCILE'

export interface BatchMovement {
  id: string
  date: string
  type: BatchMovementType
  quantityDelta: number // +received / -removed
  referenceType: string
  referenceId: string
  note: string
}

export interface BatchTimeline {
  batch: BatchHistoryRow
  movements: BatchMovement[] // chronological (oldest first)
}

export interface BatchHistoryQuery {
  productId?: string
  search?: string // batch number / product name / code
  from?: string
  to?: string
}

export interface DashboardSummary {
  totalProducts: number
  totalStockValue: number
  todaysSales: number
  monthlySales: number
  lowStockCount: number
  expiringSoonCount: number
}
