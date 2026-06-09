import type {
  Product,
  Settings,
  Supplier,
  Customer,
  Batch,
  InventoryAuditLog,
  User
} from '../../src/generated/prisma/client'
import type {
  ProductDTO,
  SettingsDTO,
  SupplierDTO,
  CustomerDTO,
  BatchDTO,
  AuditLogDTO,
  UserDTO
} from '@shared/dto'
import type { UnitType, CustomerType, AuditAction, UserRole } from '@shared/enums'

const iso = (d: Date): string => d.toISOString()
const isoOrNull = (d: Date | null): string | null => (d ? d.toISOString() : null)

/** Maps a User row to a DTO. NEVER includes the password hash. */
export function toUserDTO(u: User): UserDTO {
  return {
    id: u.id,
    username: u.username,
    role: u.role as UserRole,
    mustChangePassword: u.mustChangePassword,
    isActive: u.isActive,
    lastLoginAt: isoOrNull(u.lastLoginAt),
    createdAt: iso(u.createdAt)
  }
}

export function toProductDTO(p: Product): ProductDTO {
  return {
    id: p.id,
    productCode: p.productCode,
    productName: p.productName,
    genericName: p.genericName,
    brandName: p.brandName,
    category: p.category,
    hsnCode: p.hsnCode,
    gstRatePercent: p.gstRatePercent,
    unitType: p.unitType as UnitType,
    purchasePrice: p.purchasePrice,
    sellingPrice: p.sellingPrice,
    mrp: p.mrp,
    currentStock: p.currentStock,
    minimumStockLevel: p.minimumStockLevel,
    notes: p.notes,
    isActive: p.isActive,
    isScheduleH: p.isScheduleH,
    isScheduleH1: p.isScheduleH1,
    isScheduleX: p.isScheduleX,
    requiresColdChain: p.requiresColdChain,
    storageMinTempC: p.storageMinTempC,
    storageMaxTempC: p.storageMaxTempC,
    createdAt: iso(p.createdAt),
    updatedAt: iso(p.updatedAt)
  }
}

export function toSettingsDTO(s: Settings): SettingsDTO {
  return {
    id: s.id,
    agencyName: s.agencyName,
    gstNumber: s.gstNumber,
    drugLicenseNumber: s.drugLicenseNumber,
    address: s.address,
    phone: s.phone,
    email: s.email,
    stateCode: s.stateCode,
    logoPath: s.logoPath,
    invoicePrefix: s.invoicePrefix,
    invoiceNumberStart: s.invoiceNumberStart,
    invoiceNextNumber: s.invoiceNextNumber,
    lowStockDefault: s.lowStockDefault,
    backupKeepCount: s.backupKeepCount,
    createdAt: iso(s.createdAt),
    updatedAt: iso(s.updatedAt)
  }
}

export function toSupplierDTO(s: Supplier): SupplierDTO {
  return {
    id: s.id,
    supplierName: s.supplierName,
    contactPerson: s.contactPerson,
    phone: s.phone,
    email: s.email,
    gstNumber: s.gstNumber,
    address: s.address,
    isActive: s.isActive,
    createdAt: iso(s.createdAt),
    updatedAt: iso(s.updatedAt)
  }
}

export function toCustomerDTO(c: Customer): CustomerDTO {
  return {
    id: c.id,
    name: c.name,
    customerType: c.customerType as CustomerType,
    phone: c.phone,
    email: c.email,
    gstNumber: c.gstNumber,
    drugLicenseNumber: c.drugLicenseNumber,
    address: c.address,
    stateCode: c.stateCode,
    outstandingBalance: c.outstandingBalance,
    isActive: c.isActive,
    createdAt: iso(c.createdAt),
    updatedAt: iso(c.updatedAt)
  }
}

export function toBatchDTO(b: Batch): BatchDTO {
  return {
    id: b.id,
    productId: b.productId,
    batchNumber: b.batchNumber,
    quantity: b.quantity,
    manufacturingDate: isoOrNull(b.manufacturingDate),
    expiryDate: iso(b.expiryDate),
    purchasePrice: b.purchasePrice,
    createdAt: iso(b.createdAt),
    updatedAt: iso(b.updatedAt)
  }
}

export function toAuditLogDTO(a: InventoryAuditLog, productName: string): AuditLogDTO {
  return {
    id: a.id,
    date: iso(a.date),
    productId: a.productId,
    productName,
    batchId: a.batchId,
    action: a.action as AuditAction,
    quantityDelta: a.quantityDelta,
    referenceId: a.referenceId,
    referenceType: a.referenceType,
    note: a.note
  }
}
