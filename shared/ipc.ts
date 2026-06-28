// Typed IPC contract. The preload exposes a single generic `invoke`; the renderer wraps it
// in a typed client (src/lib/api.ts) and the main process routes channels to handlers.
import type {
  ProductDTO,
  ProductInput,
  BatchDTO,
  SupplierDTO,
  SupplierInput,
  CustomerDTO,
  CustomerInput,
  SettingsDTO,
  SettingsInput,
  PurchaseDTO,
  PurchaseInput,
  InvoiceDTO,
  SaleInput,
  AuditLogDTO,
  SecurityEventDTO,
  UserDTO,
  DashboardSummary,
  RegisterExportRequest,
  GlobalSearchResults,
  H1RegisterEntryDTO,
  H1RegisterQuery,
  GoodsReturnDTO,
  GoodsReturnInput,
  CreditNoteInput,
  GoodsReturnQuery,
  GoodsReturnReport,
  FridgeUnitDTO,
  FridgeUnitInput,
  FridgeLogDTO,
  FridgeLogInput,
  FridgeLogQuery,
  FridgeTodayStatus,
  DamageEntryDTO,
  DamageEntryInput,
  DamageQuery,
  DamageReport,
  ExpenseDTO,
  ExpenseInput,
  ExpenseQuery,
  ExpenseReport,
  CashRegisterDayDTO,
  CashRegisterDayInput,
  CashRegisterQuery,
  CashRegisterReport,
  HomeDeliveryDTO,
  HomeDeliveryInput,
  DeliveryStatusInput,
  HomeDeliveryQuery,
  ComplaintDTO,
  ComplaintInput,
  ComplaintResolveInput,
  ComplaintQuery,
  MissedSaleDTO,
  MissedSaleInput,
  MissedSaleStatusInput,
  MissedSaleQuery,
  MissedSaleReport,
  SalesReport,
  PurchaseReport,
  InventoryReport,
  GstSummary,
  UserCreateInput,
  UserUpdateInput,
  ResetPasswordInput,
  ImportKind,
  ImportPreview,
  ImportResult,
  BatchHistoryRow,
  BatchTimeline,
  BatchHistoryQuery
} from './dto'

export interface AppErrorShape {
  message: string
  code?: string
}

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: AppErrorShape }

export interface ProductListQuery {
  search?: string
  category?: string
  onlyActive?: boolean
  lowStock?: boolean
  outOfStock?: boolean
}

export interface ExpiryQuery {
  withinDays?: number // 30 | 60 | 90 ; omit for expired-only via `expired`
  expired?: boolean
}

export interface DateRangeQuery {
  from: string
  to: string
}

export interface LoginInput {
  username: string
  password: string
}

export interface ChangePasswordInput {
  currentPassword: string
  newPassword: string
}

// Channel -> { params, result }
export interface IpcContract {
  'app:ping': { params: void; result: string }

  'auth:status': { params: void; result: { initialised: boolean; loggedIn: boolean; user: UserDTO | null } }
  'auth:login': { params: LoginInput; result: UserDTO }
  'auth:logout': { params: void; result: true }
  'auth:changePassword': { params: ChangePasswordInput; result: true }

  'settings:get': { params: void; result: SettingsDTO }
  'settings:update': { params: SettingsInput; result: SettingsDTO }

  'product:list': { params: ProductListQuery | void; result: ProductDTO[] }
  'product:get': { params: { id: string }; result: ProductDTO }
  'product:create': { params: ProductInput; result: ProductDTO }
  'product:update': { params: { id: string } & ProductInput; result: ProductDTO }
  'product:delete': { params: { id: string }; result: { deactivated: boolean } }
  'product:categories': { params: void; result: string[] }

  'batch:listByProduct': { params: { productId: string }; result: BatchDTO[] }

  'supplier:list': { params: { search?: string } | void; result: SupplierDTO[] }
  'supplier:create': { params: SupplierInput; result: SupplierDTO }
  'supplier:update': { params: { id: string } & SupplierInput; result: SupplierDTO }
  'supplier:delete': { params: { id: string }; result: { deactivated: boolean } }
  'supplier:purchases': { params: { id: string }; result: PurchaseDTO[] }

  'customer:list': { params: { search?: string } | void; result: CustomerDTO[] }
  'customer:create': { params: CustomerInput; result: CustomerDTO }
  'customer:update': { params: { id: string } & CustomerInput; result: CustomerDTO }
  'customer:delete': { params: { id: string }; result: { deactivated: boolean } }
  'customer:invoices': { params: { id: string }; result: InvoiceDTO[] }

  'purchase:list': { params: DateRangeQuery | void; result: PurchaseDTO[] }
  'purchase:get': { params: { id: string }; result: PurchaseDTO }
  'purchase:create': { params: PurchaseInput; result: PurchaseDTO }
  'purchase:delete': { params: { id: string }; result: true }

  'sale:create': { params: SaleInput; result: InvoiceDTO }
  'sale:preview': { params: SaleInput; result: InvoiceDTO } // computed, not persisted
  'invoice:list': { params: { search?: string } & Partial<DateRangeQuery> | void; result: InvoiceDTO[] }
  'invoice:get': { params: { id: string }; result: InvoiceDTO }
  'invoice:cancel': { params: { id: string }; result: InvoiceDTO }
  'invoice:pdf': { params: { id: string }; result: { path: string } }

  'inventory:list': { params: ProductListQuery | void; result: ProductDTO[] }
  'inventory:expiry': { params: ExpiryQuery; result: BatchDTO[] }
  'inventory:reconcile': { params: void; result: { updated: number } }
  'inventory:audit': { params: { productId?: string } | void; result: AuditLogDTO[] }

  'dashboard:summary': { params: void; result: DashboardSummary }

  'search:global': { params: { query: string }; result: GlobalSearchResults }

  'h1:list': { params: H1RegisterQuery | void; result: H1RegisterEntryDTO[] }

  'goodsReturn:create': { params: GoodsReturnInput; result: GoodsReturnDTO }
  'goodsReturn:attachCreditNote': { params: { id: string } & CreditNoteInput; result: GoodsReturnDTO }
  'goodsReturn:list': { params: GoodsReturnQuery | void; result: GoodsReturnDTO[] }
  'goodsReturn:report': { params: DateRangeQuery | void; result: GoodsReturnReport }

  'fridge:listUnits': { params: void; result: FridgeUnitDTO[] }
  'fridge:createUnit': { params: FridgeUnitInput; result: FridgeUnitDTO }
  'fridge:updateUnit': { params: { id: string } & FridgeUnitInput; result: FridgeUnitDTO }
  'fridge:logTemp': { params: FridgeLogInput; result: FridgeLogDTO }
  'fridge:listLogs': { params: FridgeLogQuery | void; result: FridgeLogDTO[] }
  'fridge:todayStatus': { params: void; result: FridgeTodayStatus }

  'damage:create': { params: DamageEntryInput; result: DamageEntryDTO }
  'damage:list': { params: DamageQuery | void; result: DamageEntryDTO[] }
  'damage:report': { params: DateRangeQuery | void; result: DamageReport }

  'expense:create': { params: ExpenseInput; result: ExpenseDTO }
  'expense:update': { params: { id: string } & ExpenseInput; result: ExpenseDTO }
  'expense:delete': { params: { id: string }; result: { deleted: boolean } }
  'expense:list': { params: ExpenseQuery | void; result: ExpenseDTO[] }
  'expense:report': { params: DateRangeQuery | void; result: ExpenseReport }

  'cash:getDay': { params: { date: string }; result: CashRegisterDayDTO }
  'cash:save': { params: CashRegisterDayInput; result: CashRegisterDayDTO }
  'cash:close': { params: { date: string }; result: CashRegisterDayDTO }
  'cash:reopen': { params: { date: string }; result: CashRegisterDayDTO }
  'cash:list': { params: CashRegisterQuery; result: CashRegisterDayDTO[] }
  'cash:report': { params: CashRegisterQuery; result: CashRegisterReport }

  'delivery:create': { params: HomeDeliveryInput; result: HomeDeliveryDTO }
  'delivery:setStatus': { params: { id: string } & DeliveryStatusInput; result: HomeDeliveryDTO }
  'delivery:list': { params: HomeDeliveryQuery | void; result: HomeDeliveryDTO[] }

  'complaint:create': { params: ComplaintInput; result: ComplaintDTO }
  'complaint:setStatus': { params: { id: string } & ComplaintResolveInput; result: ComplaintDTO }
  'complaint:list': { params: ComplaintQuery | void; result: ComplaintDTO[] }

  'missedSale:create': { params: MissedSaleInput; result: MissedSaleDTO }
  'missedSale:setStatus': { params: { id: string } & MissedSaleStatusInput; result: MissedSaleDTO }
  'missedSale:list': { params: MissedSaleQuery | void; result: MissedSaleDTO[] }
  'missedSale:report': { params: DateRangeQuery | void; result: MissedSaleReport }

  'report:sales': { params: DateRangeQuery | void; result: SalesReport }
  'report:purchases': { params: DateRangeQuery | void; result: PurchaseReport }
  'report:inventory': { params: void; result: InventoryReport }
  'report:gst': { params: DateRangeQuery | void; result: GstSummary }

  'register:export': { params: RegisterExportRequest; result: { path: string } }

  'attachment:pick': { params: { category: string }; result: { relativePath: string } | null }
  'attachment:open': { params: { relativePath: string }; result: true }
  'attachment:reveal': { params: { relativePath: string }; result: true }

  'backup:create': { params: void; result: { path: string } }
  'backup:restore': { params: { path: string }; result: true }
  'backup:list': { params: void; result: { path: string; createdAt: string; sizeBytes: number }[] }

  // --- User management (M16.2, admin-only) ---
  'user:list': { params: void; result: UserDTO[] }
  'user:create': { params: UserCreateInput; result: UserDTO }
  'user:update': { params: { id: string } & UserUpdateInput; result: UserDTO }
  'user:resetPassword': { params: { id: string } & ResetPasswordInput; result: true }

  // --- Security event log (SEC-4, admin-only, read-only) ---
  'security:list': { params: { limit?: number } | void; result: SecurityEventDTO[] }

  // --- Data import (M16.3, admin-only) ---
  'import:template': { params: { kind: ImportKind }; result: { path: string } | null }
  'import:pickFile': { params: void; result: { name: string; content: string } | null }
  'import:parse': { params: { kind: ImportKind; content: string }; result: ImportPreview }
  'import:commit': { params: { kind: ImportKind; content: string }; result: ImportResult }

  // --- Batch history (M16.4, admin-only) ---
  'batch:history': { params: BatchHistoryQuery | void; result: BatchHistoryRow[] }
  'batch:timeline': { params: { batchId: string }; result: BatchTimeline }
}

export type IpcChannel = keyof IpcContract
export type IpcParams<K extends IpcChannel> = IpcContract[K]['params']
export type IpcResultData<K extends IpcChannel> = IpcContract[K]['result']
