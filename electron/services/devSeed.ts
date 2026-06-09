import { getPrisma } from '../db/client'
import { ensureSettings } from './settingsService'

function daysFromNow(days: number): Date {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d
}

/**
 * Dev convenience: seed sample data on first launch if the catalogue is empty.
 * Runs INSIDE Electron (so the better-sqlite3 ABI matches). Never runs in packaged builds.
 */
export async function seedIfEmpty(): Promise<void> {
  const prisma = getPrisma()

  const productCount = await prisma.product.count()

  // Admin user is bootstrapped by authService.ensureAdminBootstrap() (prod + dev), not here.

  // Fill in sample agency settings if blank.
  const settings = await ensureSettings()
  if (!settings.agencyName) {
    await prisma.settings.update({
      where: { id: settings.id },
      data: {
        agencyName: 'Sunrise Pharma Distributors',
        gstNumber: '27ABCDE1234F1Z5',
        drugLicenseNumber: 'MH-MZ1-123456 / MH-MZ2-123457',
        address: '12 Market Road, Andheri East, Mumbai, Maharashtra 400069',
        phone: '+91 98200 00000',
        email: 'billing@sunrisepharma.example',
        stateCode: '27',
        invoicePrefix: 'INV-2026-',
        invoiceNumberStart: 1,
        invoiceNextNumber: 1
      }
    })
  }

  if (productCount > 0) return

  await prisma.supplier.createMany({
    data: [
      {
        supplierName: 'Cipla Ltd',
        contactPerson: 'Rahul Mehta',
        phone: '+91 22 2345 6789',
        gstNumber: '27AAACC1234M1Z2',
        address: 'Mumbai, Maharashtra'
      },
      {
        supplierName: 'Sun Pharmaceutical Industries',
        contactPerson: 'Priya Nair',
        phone: '+91 22 9876 5432',
        gstNumber: '24AAACS5678N1Z9',
        address: 'Vadodara, Gujarat'
      }
    ]
  })

  await prisma.customer.createMany({
    data: [
      {
        name: 'Wellness Pharmacy',
        customerType: 'PHARMACY',
        phone: '+91 99300 11111',
        gstNumber: '27WELLN1234P1Z0',
        stateCode: '27',
        address: 'Bandra, Mumbai'
      },
      {
        name: 'City Care Hospital',
        customerType: 'HOSPITAL',
        phone: '+91 98765 22222',
        gstNumber: '29CITYC9876Q1Z4',
        stateCode: '29',
        address: 'Bengaluru, Karnataka'
      },
      {
        name: 'Walk-in Customer',
        customerType: 'INDIVIDUAL',
        stateCode: '27'
      }
    ]
  })

  const sampleProducts = [
    { code: 'PARA500', name: 'Paracetamol 500mg', generic: 'Paracetamol', brand: 'Crocin', cat: 'Analgesic', hsn: '30049099', gst: 12, pp: 8, sp: 12, mrp: 15, unit: 'STRIP', qty: 240, expDays: 540 },
    { code: 'AMOX250', name: 'Amoxicillin 250mg', generic: 'Amoxicillin', brand: 'Mox', cat: 'Antibiotic', hsn: '30041020', gst: 12, pp: 22, sp: 30, mrp: 38, unit: 'STRIP', qty: 120, expDays: 300 },
    { code: 'CETZ10', name: 'Cetirizine 10mg', generic: 'Cetirizine', brand: 'Cetzine', cat: 'Antihistamine', hsn: '30049099', gst: 5, pp: 6, sp: 9, mrp: 12, unit: 'STRIP', qty: 80, expDays: 70 },
    { code: 'ORS200', name: 'ORS Powder', generic: 'Oral Rehydration Salts', brand: 'Electral', cat: 'Supplement', hsn: '30049099', gst: 18, pp: 14, sp: 20, mrp: 24, unit: 'BOTTLE', qty: 18, expDays: 200 },
    { code: 'VITD60K', name: 'Vitamin D3 60000 IU', generic: 'Cholecalciferol', brand: 'Uprise D3', cat: 'Supplement', hsn: '30045090', gst: 12, pp: 28, sp: 40, mrp: 55, unit: 'STRIP', qty: 6, expDays: 25 }
  ] as const

  for (const p of sampleProducts) {
    const product = await prisma.product.create({
      data: {
        productCode: p.code,
        productName: p.name,
        genericName: p.generic,
        brandName: p.brand,
        category: p.cat,
        hsnCode: p.hsn,
        gstRatePercent: p.gst,
        unitType: p.unit,
        purchasePrice: p.pp,
        sellingPrice: p.sp,
        mrp: p.mrp,
        minimumStockLevel: 20,
        currentStock: 0
      }
    })
    await prisma.batch.create({
      data: {
        productId: product.id,
        batchNumber: `B-${p.code}-01`,
        quantity: p.qty,
        manufacturingDate: daysFromNow(-120),
        expiryDate: daysFromNow(p.expDays),
        purchasePrice: p.pp
      }
    })
    await prisma.product.update({
      where: { id: product.id },
      data: { currentStock: p.qty }
    })
  }

  console.log('[seed] sample products, batches, suppliers and customers created')
}
