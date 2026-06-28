import bcrypt from 'bcryptjs'
import { getPrisma } from '../db/client'
import { ensureSettings } from './settingsService'

function daysFromNow(days: number): Date {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d
}

/**
 * Manufacturing date roughly 18 months before the batch expires — realistic and
 * works for already-expired batches (the offset just goes further into the past).
 */
function mfgFor(expDays: number): Date {
  return daysFromNow(expDays - 540)
}

/** One catalogue row. Optional flags default to false / undefined. */
type SeedProduct = {
  code: string
  name: string
  generic: string
  brand: string
  cat: string
  hsn: string
  gst: 5 | 12 | 18
  unit: 'STRIP' | 'BOX' | 'BOTTLE' | 'PIECE'
  pp: number // purchase price
  sp: number // selling price
  mrp: number
  min: number // minimum stock level
  qty: number // opening batch quantity
  expDays: number // days from now the single opening batch expires (negative = already expired)
  h?: boolean // Schedule H
  h1?: boolean // Schedule H1 (triggers the H1 register at billing)
  x?: boolean // Schedule X
  cold?: boolean // requires cold chain (2–8 °C)
}

// ~107 realistic Indian pharma SKUs across every category, with deliberate variety so the
// client can exercise every feature: Schedule H / H1 / X flags, cold-chain (fridge log),
// near-expiry & expired batches (expiry-return register), and below-minimum stock (low-stock report).
const PRODUCTS: SeedProduct[] = [
  // ── Analgesics / Antipyretics / NSAIDs ───────────────────────────────────────
  { code: 'PARA500', name: 'Paracetamol 500mg Tablet', generic: 'Paracetamol', brand: 'Crocin', cat: 'Analgesic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 8, sp: 12, mrp: 15, min: 40, qty: 320, expDays: 540 },
  { code: 'PARA650', name: 'Paracetamol 650mg Tablet', generic: 'Paracetamol', brand: 'Dolo 650', cat: 'Analgesic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 11, sp: 16, mrp: 20, min: 40, qty: 280, expDays: 600 },
  { code: 'IBU400', name: 'Ibuprofen 400mg Tablet', generic: 'Ibuprofen', brand: 'Brufen', cat: 'Analgesic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 9, sp: 14, mrp: 18, min: 30, qty: 150, expDays: 420 },
  { code: 'ACEP', name: 'Aceclofenac 100 + Paracetamol 325 Tablet', generic: 'Aceclofenac+Paracetamol', brand: 'Zerodol-P', cat: 'Analgesic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 18, sp: 27, mrp: 34, min: 30, qty: 120, expDays: 360, h: true },
  { code: 'DICLO50', name: 'Diclofenac 50mg Tablet', generic: 'Diclofenac', brand: 'Voveran', cat: 'Analgesic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 10, sp: 15, mrp: 19, min: 30, qty: 90, expDays: 300, h: true },
  { code: 'NIME100', name: 'Nimesulide 100mg Tablet', generic: 'Nimesulide', brand: 'Nimulid', cat: 'Analgesic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 12, sp: 18, mrp: 23, min: 25, qty: 60, expDays: -25, h: true },
  { code: 'TRAMA50', name: 'Tramadol 50mg Capsule', generic: 'Tramadol', brand: 'Ultradol', cat: 'Analgesic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 22, sp: 33, mrp: 42, min: 20, qty: 70, expDays: 330, h: true, h1: true },
  { code: 'ASP75', name: 'Aspirin 75mg Tablet', generic: 'Aspirin', brand: 'Ecosprin', cat: 'Cardiac', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 4, sp: 7, mrp: 9, min: 40, qty: 260, expDays: 500 },
  { code: 'NAPRO250', name: 'Naproxen 250mg Tablet', generic: 'Naproxen', brand: 'Naprosyn', cat: 'Analgesic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 16, sp: 24, mrp: 30, min: 20, qty: 18, expDays: 280, h: true },
  { code: 'KETO10', name: 'Ketorolac 10mg Tablet', generic: 'Ketorolac', brand: 'Ketanov', cat: 'Analgesic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 20, sp: 30, mrp: 38, min: 20, qty: 80, expDays: 240, h: true },

  // ── Antibiotics ──────────────────────────────────────────────────────────────
  { code: 'AMOX250', name: 'Amoxicillin 250mg Capsule', generic: 'Amoxicillin', brand: 'Mox 250', cat: 'Antibiotic', hsn: '30041020', gst: 12, unit: 'STRIP', pp: 22, sp: 32, mrp: 40, min: 30, qty: 140, expDays: 300, h: true },
  { code: 'AMOX500', name: 'Amoxicillin 500mg Capsule', generic: 'Amoxicillin', brand: 'Mox 500', cat: 'Antibiotic', hsn: '30041020', gst: 12, unit: 'STRIP', pp: 38, sp: 56, mrp: 70, min: 30, qty: 110, expDays: 330, h: true },
  { code: 'AMC625', name: 'Amoxicillin 500 + Clavulanic 125 Tablet', generic: 'Amoxicillin+Clavulanate', brand: 'Augmentin 625', cat: 'Antibiotic', hsn: '30041020', gst: 12, unit: 'STRIP', pp: 95, sp: 138, mrp: 172, min: 20, qty: 90, expDays: 270, h: true, h1: true },
  { code: 'AZITH500', name: 'Azithromycin 500mg Tablet', generic: 'Azithromycin', brand: 'Azee 500', cat: 'Antibiotic', hsn: '30042090', gst: 12, unit: 'STRIP', pp: 48, sp: 70, mrp: 88, min: 25, qty: 100, expDays: 360, h: true, h1: true },
  { code: 'CIPRO500', name: 'Ciprofloxacin 500mg Tablet', generic: 'Ciprofloxacin', brand: 'Ciplox 500', cat: 'Antibiotic', hsn: '30042090', gst: 12, unit: 'STRIP', pp: 26, sp: 39, mrp: 49, min: 25, qty: 85, expDays: 24, h: true, h1: true },
  { code: 'OFLOX200', name: 'Ofloxacin 200mg Tablet', generic: 'Ofloxacin', brand: 'Oflox 200', cat: 'Antibiotic', hsn: '30042090', gst: 12, unit: 'STRIP', pp: 24, sp: 36, mrp: 45, min: 20, qty: 95, expDays: 300, h: true, h1: true },
  { code: 'CEFIX200', name: 'Cefixime 200mg Tablet', generic: 'Cefixime', brand: 'Taxim-O 200', cat: 'Antibiotic', hsn: '30042090', gst: 12, unit: 'STRIP', pp: 58, sp: 84, mrp: 105, min: 20, qty: 70, expDays: 330, h: true, h1: true },
  { code: 'CEFTRI1G', name: 'Ceftriaxone 1g Injection', generic: 'Ceftriaxone', brand: 'Monocef 1g', cat: 'Antibiotic', hsn: '30042090', gst: 12, unit: 'PIECE', pp: 32, sp: 48, mrp: 62, min: 15, qty: 60, expDays: 420, h: true, h1: true },
  { code: 'DOXY100', name: 'Doxycycline 100mg Capsule', generic: 'Doxycycline', brand: 'Doxt', cat: 'Antibiotic', hsn: '30042090', gst: 12, unit: 'STRIP', pp: 18, sp: 27, mrp: 34, min: 20, qty: 75, expDays: 300, h: true },
  { code: 'METRO400', name: 'Metronidazole 400mg Tablet', generic: 'Metronidazole', brand: 'Flagyl 400', cat: 'Antibiotic', hsn: '30042090', gst: 12, unit: 'STRIP', pp: 12, sp: 18, mrp: 23, min: 25, qty: 130, expDays: 360, h: true },
  { code: 'LEVO500', name: 'Levofloxacin 500mg Tablet', generic: 'Levofloxacin', brand: 'Levoflox 500', cat: 'Antibiotic', hsn: '30042090', gst: 12, unit: 'STRIP', pp: 42, sp: 62, mrp: 78, min: 20, qty: 65, expDays: 300, h: true, h1: true },
  { code: 'CLARI500', name: 'Clarithromycin 500mg Tablet', generic: 'Clarithromycin', brand: 'Claribid 500', cat: 'Antibiotic', hsn: '30042090', gst: 12, unit: 'STRIP', pp: 88, sp: 128, mrp: 160, min: 15, qty: 40, expDays: 270, h: true, h1: true },
  { code: 'LINEZ600', name: 'Linezolid 600mg Tablet', generic: 'Linezolid', brand: 'Linospan 600', cat: 'Antibiotic', hsn: '30042090', gst: 12, unit: 'STRIP', pp: 165, sp: 240, mrp: 300, min: 10, qty: 25, expDays: 240, h: true, h1: true },
  { code: 'NORFLOX400', name: 'Norfloxacin 400mg Tablet', generic: 'Norfloxacin', brand: 'Norflox 400', cat: 'Antibiotic', hsn: '30042090', gst: 12, unit: 'STRIP', pp: 16, sp: 24, mrp: 30, min: 20, qty: 60, expDays: 18, h: true },
  { code: 'CEPHLEX500', name: 'Cephalexin 500mg Capsule', generic: 'Cephalexin', brand: 'Sporidex 500', cat: 'Antibiotic', hsn: '30042090', gst: 12, unit: 'STRIP', pp: 34, sp: 50, mrp: 63, min: 20, qty: 70, expDays: 330, h: true },

  // ── Antihistamines / Anti-allergy ────────────────────────────────────────────
  { code: 'CETZ10', name: 'Cetirizine 10mg Tablet', generic: 'Cetirizine', brand: 'Cetzine', cat: 'Antihistamine', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 6, sp: 9, mrp: 12, min: 30, qty: 200, expDays: 480 },
  { code: 'LEVOCET5', name: 'Levocetirizine 5mg Tablet', generic: 'Levocetirizine', brand: 'Levocet', cat: 'Antihistamine', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 8, sp: 12, mrp: 15, min: 30, qty: 180, expDays: 450 },
  { code: 'FEXO120', name: 'Fexofenadine 120mg Tablet', generic: 'Fexofenadine', brand: 'Allegra 120', cat: 'Antihistamine', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 28, sp: 42, mrp: 52, min: 20, qty: 90, expDays: 360 },
  { code: 'LORA10', name: 'Loratadine 10mg Tablet', generic: 'Loratadine', brand: 'Lorfast', cat: 'Antihistamine', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 9, sp: 14, mrp: 18, min: 20, qty: 70, expDays: 400 },
  { code: 'MONTLC', name: 'Montelukast 10 + Levocetirizine 5 Tablet', generic: 'Montelukast+Levocetirizine', brand: 'Montair-LC', cat: 'Respiratory', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 38, sp: 56, mrp: 70, min: 20, qty: 110, expDays: 360 },
  { code: 'CHLOR4', name: 'Chlorpheniramine 4mg Tablet', generic: 'Chlorpheniramine Maleate', brand: 'CPM', cat: 'Antihistamine', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 3, sp: 5, mrp: 7, min: 25, qty: 140, expDays: 420 },

  // ── Antacids / PPI / Gastro ──────────────────────────────────────────────────
  { code: 'PAN40', name: 'Pantoprazole 40mg Tablet', generic: 'Pantoprazole', brand: 'Pan 40', cat: 'Gastro', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 22, sp: 33, mrp: 42, min: 30, qty: 220, expDays: 420 },
  { code: 'OME20', name: 'Omeprazole 20mg Capsule', generic: 'Omeprazole', brand: 'Omez', cat: 'Gastro', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 14, sp: 21, mrp: 27, min: 30, qty: 160, expDays: 360 },
  { code: 'RABE20', name: 'Rabeprazole 20mg Tablet', generic: 'Rabeprazole', brand: 'Rablet 20', cat: 'Gastro', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 24, sp: 36, mrp: 45, min: 20, qty: 95, expDays: 330 },
  { code: 'ESO40', name: 'Esomeprazole 40mg Tablet', generic: 'Esomeprazole', brand: 'Nexpro 40', cat: 'Gastro', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 32, sp: 48, mrp: 60, min: 20, qty: 80, expDays: 360 },
  { code: 'DOMP10', name: 'Domperidone 10mg Tablet', generic: 'Domperidone', brand: 'Domstal', cat: 'Gastro', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 10, sp: 15, mrp: 19, min: 20, qty: 75, expDays: 300 },
  { code: 'ONDAN4', name: 'Ondansetron 4mg Tablet', generic: 'Ondansetron', brand: 'Emeset 4', cat: 'Gastro', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 13, sp: 20, mrp: 25, min: 20, qty: 60, expDays: 22, h: true },
  { code: 'DIGENE', name: 'Antacid Gel Mint 200ml', generic: 'Magnesium+Aluminium Hydroxide', brand: 'Digene', cat: 'Gastro', hsn: '30049099', gst: 12, unit: 'BOTTLE', pp: 70, sp: 102, mrp: 128, min: 15, qty: 48, expDays: 300 },
  { code: 'SUCRAL', name: 'Sucralfate Suspension 200ml', generic: 'Sucralfate', brand: 'Sucrafil', cat: 'Gastro', hsn: '30049099', gst: 12, unit: 'BOTTLE', pp: 95, sp: 138, mrp: 172, min: 12, qty: 30, expDays: 260 },

  // ── Antidiabetics ────────────────────────────────────────────────────────────
  { code: 'METF500', name: 'Metformin 500mg Tablet', generic: 'Metformin', brand: 'Glycomet 500', cat: 'Antidiabetic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 8, sp: 12, mrp: 16, min: 40, qty: 300, expDays: 540 },
  { code: 'METF1000', name: 'Metformin 1000mg Tablet', generic: 'Metformin', brand: 'Glycomet 1g', cat: 'Antidiabetic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 14, sp: 21, mrp: 27, min: 30, qty: 180, expDays: 500 },
  { code: 'GLIM1', name: 'Glimepiride 1mg Tablet', generic: 'Glimepiride', brand: 'Amaryl 1', cat: 'Antidiabetic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 18, sp: 27, mrp: 34, min: 25, qty: 120, expDays: 420 },
  { code: 'GLIM2', name: 'Glimepiride 2mg Tablet', generic: 'Glimepiride', brand: 'Amaryl 2', cat: 'Antidiabetic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 26, sp: 39, mrp: 49, min: 25, qty: 110, expDays: 420 },
  { code: 'GLIMMET', name: 'Glimepiride 2 + Metformin 500 Tablet', generic: 'Glimepiride+Metformin', brand: 'Gluconorm-G2', cat: 'Antidiabetic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 30, sp: 45, mrp: 56, min: 25, qty: 95, expDays: 390 },
  { code: 'SITA100', name: 'Sitagliptin 100mg Tablet', generic: 'Sitagliptin', brand: 'Januvia 100', cat: 'Antidiabetic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 165, sp: 240, mrp: 300, min: 15, qty: 45, expDays: 360 },
  { code: 'TENEL20', name: 'Teneligliptin 20mg Tablet', generic: 'Teneligliptin', brand: 'Tenepride 20', cat: 'Antidiabetic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 58, sp: 86, mrp: 108, min: 20, qty: 70, expDays: 330 },
  { code: 'VOGLI03', name: 'Voglibose 0.3mg Tablet', generic: 'Voglibose', brand: 'Volix 0.3', cat: 'Antidiabetic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 36, sp: 54, mrp: 68, min: 15, qty: 16, expDays: 300 },
  { code: 'INSGLAR', name: 'Insulin Glargine 100IU/ml Cartridge', generic: 'Insulin Glargine', brand: 'Lantus', cat: 'Antidiabetic', hsn: '30043900', gst: 5, unit: 'PIECE', pp: 290, sp: 410, mrp: 512, min: 12, qty: 36, expDays: 300, cold: true },
  { code: 'INSMIX', name: 'Insulin 30/70 40IU/ml Vial', generic: 'Insulin Isophane', brand: 'Mixtard', cat: 'Antidiabetic', hsn: '30043900', gst: 5, unit: 'PIECE', pp: 140, sp: 198, mrp: 248, min: 12, qty: 28, expDays: 26, cold: true },

  // ── Antihypertensives / Cardiac / Lipid ──────────────────────────────────────
  { code: 'AML5', name: 'Amlodipine 5mg Tablet', generic: 'Amlodipine', brand: 'Amlong 5', cat: 'Cardiac', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 6, sp: 9, mrp: 12, min: 40, qty: 240, expDays: 480 },
  { code: 'TELMI40', name: 'Telmisartan 40mg Tablet', generic: 'Telmisartan', brand: 'Telma 40', cat: 'Cardiac', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 14, sp: 21, mrp: 27, min: 30, qty: 160, expDays: 450 },
  { code: 'TELMIH', name: 'Telmisartan 40 + Hydrochlorothiazide 12.5 Tablet', generic: 'Telmisartan+HCTZ', brand: 'Telma-H', cat: 'Cardiac', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 18, sp: 27, mrp: 34, min: 25, qty: 120, expDays: 420 },
  { code: 'LOSAR50', name: 'Losartan 50mg Tablet', generic: 'Losartan', brand: 'Losar 50', cat: 'Cardiac', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 10, sp: 15, mrp: 19, min: 30, qty: 140, expDays: 420 },
  { code: 'METOP50', name: 'Metoprolol 50mg Tablet', generic: 'Metoprolol', brand: 'Metolar 50', cat: 'Cardiac', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 12, sp: 18, mrp: 23, min: 25, qty: 90, expDays: 360, h: true },
  { code: 'ATEN50', name: 'Atenolol 50mg Tablet', generic: 'Atenolol', brand: 'Aten 50', cat: 'Cardiac', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 8, sp: 12, mrp: 16, min: 25, qty: 110, expDays: 400, h: true },
  { code: 'RAMI5', name: 'Ramipril 5mg Capsule', generic: 'Ramipril', brand: 'Cardace 5', cat: 'Cardiac', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 16, sp: 24, mrp: 30, min: 20, qty: 80, expDays: 360 },
  { code: 'ATOR10', name: 'Atorvastatin 10mg Tablet', generic: 'Atorvastatin', brand: 'Atorva 10', cat: 'Cardiac', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 14, sp: 21, mrp: 27, min: 30, qty: 170, expDays: 450 },
  { code: 'ATOR20', name: 'Atorvastatin 20mg Tablet', generic: 'Atorvastatin', brand: 'Storvas 20', cat: 'Cardiac', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 22, sp: 33, mrp: 42, min: 25, qty: 130, expDays: 420 },
  { code: 'ROSU10', name: 'Rosuvastatin 10mg Tablet', generic: 'Rosuvastatin', brand: 'Rosuvas 10', cat: 'Cardiac', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 28, sp: 42, mrp: 52, min: 20, qty: 100, expDays: 420 },
  { code: 'CLOPI75', name: 'Clopidogrel 75mg Tablet', generic: 'Clopidogrel', brand: 'Clopilet 75', cat: 'Cardiac', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 18, sp: 27, mrp: 34, min: 20, qty: 90, expDays: 360, h: true },
  { code: 'NITRO26', name: 'Nitroglycerin 2.6mg SR Tablet', generic: 'Nitroglycerin', brand: 'Nitrocontin 2.6', cat: 'Cardiac', hsn: '30049099', gst: 5, unit: 'STRIP', pp: 22, sp: 33, mrp: 42, min: 15, qty: 50, expDays: 300, h: true },

  // ── Respiratory / Cough ──────────────────────────────────────────────────────
  { code: 'SALBU4', name: 'Salbutamol 4mg Tablet', generic: 'Salbutamol', brand: 'Asthalin 4', cat: 'Respiratory', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 9, sp: 14, mrp: 18, min: 20, qty: 80, expDays: 360, h: true },
  { code: 'LEVOSAL', name: 'Levosalbutamol Syrup 100ml', generic: 'Levosalbutamol', brand: 'Levolin Syrup', cat: 'Respiratory', hsn: '30049099', gst: 12, unit: 'BOTTLE', pp: 58, sp: 84, mrp: 105, min: 15, qty: 40, expDays: 300, h: true },
  { code: 'DEXTRO', name: 'Dextromethorphan Cough Syrup 100ml', generic: 'Dextromethorphan', brand: 'Benadryl DR', cat: 'Respiratory', hsn: '30049099', gst: 12, unit: 'BOTTLE', pp: 78, sp: 112, mrp: 140, min: 15, qty: 55, expDays: -15, h: true },
  { code: 'CODEINE', name: 'Codeine + Chlorpheniramine Cough Syrup 100ml', generic: 'Codeine Phosphate', brand: 'Corex', cat: 'Respiratory', hsn: '30049099', gst: 12, unit: 'BOTTLE', pp: 95, sp: 138, mrp: 172, min: 12, qty: 24, expDays: 280, h: true, h1: true, x: true },
  { code: 'AMBROX', name: 'Ambroxol + Guaifenesin Syrup 100ml', generic: 'Ambroxol', brand: 'Mucolite', cat: 'Respiratory', hsn: '30049099', gst: 12, unit: 'BOTTLE', pp: 62, sp: 90, mrp: 112, min: 15, qty: 45, expDays: 320 },
  { code: 'BUDECORT', name: 'Budesonide Inhaler 200mcg', generic: 'Budesonide', brand: 'Budecort', cat: 'Respiratory', hsn: '30049099', gst: 12, unit: 'PIECE', pp: 245, sp: 350, mrp: 438, min: 10, qty: 30, expDays: 330, h: true },
  { code: 'THEO400', name: 'Theophylline 400mg SR Tablet', generic: 'Theophylline', brand: 'Theo-Asthalin 400', cat: 'Respiratory', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 18, sp: 27, mrp: 34, min: 15, qty: 14, expDays: 300, h: true },

  // ── Dermatology (creams / ointments / lotions) ───────────────────────────────
  { code: 'CLOTRI', name: 'Clotrimazole 1% Cream 15g', generic: 'Clotrimazole', brand: 'Candid Cream', cat: 'Dermatology', hsn: '30049099', gst: 12, unit: 'PIECE', pp: 45, sp: 66, mrp: 82, min: 20, qty: 90, expDays: 420 },
  { code: 'KETOCRM', name: 'Ketoconazole 2% Cream 15g', generic: 'Ketoconazole', brand: 'Ketovate', cat: 'Dermatology', hsn: '30049099', gst: 12, unit: 'PIECE', pp: 52, sp: 76, mrp: 95, min: 15, qty: 60, expDays: 360 },
  { code: 'MUPIRO', name: 'Mupirocin 2% Ointment 5g', generic: 'Mupirocin', brand: 'T-Bact', cat: 'Dermatology', hsn: '30049099', gst: 12, unit: 'PIECE', pp: 95, sp: 138, mrp: 172, min: 12, qty: 40, expDays: 360, h: true },
  { code: 'BETAMETH', name: 'Betamethasone 0.05% Cream 15g', generic: 'Betamethasone', brand: 'Betnovate', cat: 'Dermatology', hsn: '30049099', gst: 12, unit: 'PIECE', pp: 42, sp: 62, mrp: 78, min: 15, qty: 70, expDays: 330, h: true },
  { code: 'PERMETH', name: 'Permethrin 5% Lotion 60ml', generic: 'Permethrin', brand: 'Permite', cat: 'Dermatology', hsn: '30049099', gst: 12, unit: 'BOTTLE', pp: 88, sp: 128, mrp: 160, min: 12, qty: 35, expDays: 300 },
  { code: 'SILVEREX', name: 'Silver Sulfadiazine 1% Cream 25g', generic: 'Silver Sulfadiazine', brand: 'Silverex', cat: 'Dermatology', hsn: '30049099', gst: 12, unit: 'PIECE', pp: 65, sp: 95, mrp: 118, min: 10, qty: 28, expDays: 330, h: true },

  // ── Ophthalmic / ENT drops ───────────────────────────────────────────────────
  { code: 'MOXIEYE', name: 'Moxifloxacin 0.5% Eye Drops 5ml', generic: 'Moxifloxacin', brand: 'Vigamox', cat: 'Ophthalmic', hsn: '30049099', gst: 12, unit: 'BOTTLE', pp: 105, sp: 152, mrp: 190, min: 12, qty: 44, expDays: 300, h: true },
  { code: 'CMCEYE', name: 'Carboxymethylcellulose 0.5% Eye Drops 10ml', generic: 'Carboxymethylcellulose', brand: 'Refresh Tears', cat: 'Ophthalmic', hsn: '30049099', gst: 12, unit: 'BOTTLE', pp: 95, sp: 138, mrp: 172, min: 12, qty: 50, expDays: 360 },
  { code: 'OFLOXEAR', name: 'Ofloxacin 0.3% Ear Drops 5ml', generic: 'Ofloxacin', brand: 'Otek', cat: 'ENT', hsn: '30049099', gst: 12, unit: 'BOTTLE', pp: 48, sp: 70, mrp: 88, min: 12, qty: 38, expDays: 330, h: true },

  // ── Vitamins / Supplements / Nutrition ───────────────────────────────────────
  { code: 'VITD60K', name: 'Vitamin D3 60000 IU Sachet/Capsule', generic: 'Cholecalciferol', brand: 'Uprise D3', cat: 'Supplement', hsn: '30045090', gst: 12, unit: 'STRIP', pp: 28, sp: 42, mrp: 52, min: 20, qty: 130, expDays: 420 },
  { code: 'VITB12', name: 'Methylcobalamin 1500mcg Tablet', generic: 'Methylcobalamin', brand: 'Nurokind', cat: 'Supplement', hsn: '30045090', gst: 12, unit: 'STRIP', pp: 22, sp: 33, mrp: 42, min: 20, qty: 100, expDays: 400 },
  { code: 'BCOMPLEX', name: 'B-Complex with Vitamin C Capsule', generic: 'Vitamin B Complex', brand: 'Becosules', cat: 'Supplement', hsn: '30045090', gst: 18, unit: 'STRIP', pp: 24, sp: 36, mrp: 45, min: 25, qty: 150, expDays: 450 },
  { code: 'CALCIVIT', name: 'Calcium Carbonate + Vitamin D3 Tablet', generic: 'Calcium+Vitamin D3', brand: 'Shelcal 500', cat: 'Supplement', hsn: '30045090', gst: 12, unit: 'STRIP', pp: 38, sp: 56, mrp: 70, min: 25, qty: 160, expDays: 480 },
  { code: 'IRONFOLIC', name: 'Ferrous Ascorbate + Folic Acid Tablet', generic: 'Iron+Folic Acid', brand: 'Livogen', cat: 'Supplement', hsn: '30045090', gst: 12, unit: 'STRIP', pp: 18, sp: 27, mrp: 34, min: 25, qty: 140, expDays: 420 },
  { code: 'MULTIVIT', name: 'Multivitamin + Multimineral Tablet', generic: 'Multivitamin', brand: 'Zincovit', cat: 'Supplement', hsn: '30045090', gst: 18, unit: 'STRIP', pp: 32, sp: 48, mrp: 60, min: 25, qty: 170, expDays: 450 },
  { code: 'ZINCSYR', name: 'Zinc Sulphate Syrup 60ml', generic: 'Zinc Sulphate', brand: 'Zinconia', cat: 'Supplement', hsn: '30045090', gst: 12, unit: 'BOTTLE', pp: 42, sp: 62, mrp: 78, min: 15, qty: 50, expDays: 300 },
  { code: 'ORS200', name: 'ORS Powder 21.8g Sachet', generic: 'Oral Rehydration Salts', brand: 'Electral', cat: 'Supplement', hsn: '30049099', gst: 5, unit: 'BOTTLE', pp: 14, sp: 21, mrp: 26, min: 30, qty: 120, expDays: 360 },
  { code: 'PROTEIN', name: 'Protein Powder 400g', generic: 'Protein Supplement', brand: 'Protinex', cat: 'Nutrition', hsn: '21069099', gst: 18, unit: 'BOX', pp: 320, sp: 455, mrp: 569, min: 10, qty: 22, expDays: 420 },

  // ── Antimalarial / Antiparasitic ─────────────────────────────────────────────
  { code: 'HCQS200', name: 'Hydroxychloroquine 200mg Tablet', generic: 'Hydroxychloroquine', brand: 'HCQS 200', cat: 'Antimalarial', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 28, sp: 42, mrp: 52, min: 15, qty: 60, expDays: 360, h: true },
  { code: 'ARTEMET', name: 'Artemether 80 + Lumefantrine 480 Tablet', generic: 'Artemether+Lumefantrine', brand: 'Lumerax', cat: 'Antimalarial', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 65, sp: 95, mrp: 118, min: 12, qty: 30, expDays: 300, h: true },
  { code: 'ALBEN400', name: 'Albendazole 400mg Tablet', generic: 'Albendazole', brand: 'Zentel', cat: 'Antiparasitic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 10, sp: 15, mrp: 19, min: 20, qty: 90, expDays: 420 },
  { code: 'IVERMEC', name: 'Ivermectin 12mg Tablet', generic: 'Ivermectin', brand: 'Ivermectol 12', cat: 'Antiparasitic', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 22, sp: 33, mrp: 42, min: 15, qty: 40, expDays: 300, h: true },

  // ── Antifungal (oral) ────────────────────────────────────────────────────────
  { code: 'FLUCO150', name: 'Fluconazole 150mg Tablet', generic: 'Fluconazole', brand: 'Forcan 150', cat: 'Antifungal', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 16, sp: 24, mrp: 30, min: 20, qty: 75, expDays: 360 },
  { code: 'ITRACO100', name: 'Itraconazole 100mg Capsule', generic: 'Itraconazole', brand: 'Itaspor 100', cat: 'Antifungal', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 58, sp: 84, mrp: 105, min: 15, qty: 45, expDays: 330, h: true },
  { code: 'TERBIN250', name: 'Terbinafine 250mg Tablet', generic: 'Terbinafine', brand: 'Terbicip 250', cat: 'Antifungal', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 34, sp: 50, mrp: 63, min: 15, qty: 55, expDays: 360 },

  // ── Psychiatric / Neuro (Schedule H1 / X) ────────────────────────────────────
  { code: 'ALPRA05', name: 'Alprazolam 0.5mg Tablet', generic: 'Alprazolam', brand: 'Alprax 0.5', cat: 'Psychiatric', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 14, sp: 21, mrp: 27, min: 15, qty: 50, expDays: 330, h: true, h1: true, x: true },
  { code: 'CLONA05', name: 'Clonazepam 0.5mg Tablet', generic: 'Clonazepam', brand: 'Rivotril 0.5', cat: 'Psychiatric', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 18, sp: 27, mrp: 34, min: 15, qty: 45, expDays: 330, h: true, h1: true, x: true },
  { code: 'DIAZ5', name: 'Diazepam 5mg Tablet', generic: 'Diazepam', brand: 'Calmpose 5', cat: 'Psychiatric', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 12, sp: 18, mrp: 23, min: 15, qty: 40, expDays: 300, h: true, h1: true, x: true },
  { code: 'ESCITA10', name: 'Escitalopram 10mg Tablet', generic: 'Escitalopram', brand: 'Nexito 10', cat: 'Psychiatric', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 24, sp: 36, mrp: 45, min: 15, qty: 60, expDays: 360, h: true },
  { code: 'SERTRA50', name: 'Sertraline 50mg Tablet', generic: 'Sertraline', brand: 'Daxid 50', cat: 'Psychiatric', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 28, sp: 42, mrp: 52, min: 15, qty: 50, expDays: 360, h: true },
  { code: 'GABA300', name: 'Gabapentin 300mg Capsule', generic: 'Gabapentin', brand: 'Gabapin 300', cat: 'Neuro', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 32, sp: 48, mrp: 60, min: 15, qty: 55, expDays: 330, h: true },
  { code: 'PREGAB75', name: 'Pregabalin 75mg Capsule', generic: 'Pregabalin', brand: 'Pregalin 75', cat: 'Neuro', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 36, sp: 54, mrp: 68, min: 15, qty: 48, expDays: 330, h: true, h1: true },
  { code: 'AMITRIP25', name: 'Amitriptyline 25mg Tablet', generic: 'Amitriptyline', brand: 'Amitone 25', cat: 'Psychiatric', hsn: '30049099', gst: 12, unit: 'STRIP', pp: 14, sp: 21, mrp: 27, min: 12, qty: 35, expDays: 300, h: true },

  // ── Cold-chain injectables / vaccines ────────────────────────────────────────
  { code: 'TETVAC', name: 'Tetanus Toxoid Vaccine 0.5ml', generic: 'Tetanus Toxoid', brand: 'TT Vaccine', cat: 'Vaccine', hsn: '30022012', gst: 5, unit: 'PIECE', pp: 28, sp: 42, mrp: 52, min: 15, qty: 60, expDays: 240, cold: true },
  { code: 'HEPBVAC', name: 'Hepatitis B Vaccine 1ml (Adult)', generic: 'Hepatitis B Surface Antigen', brand: 'Engerix-B', cat: 'Vaccine', hsn: '30022012', gst: 5, unit: 'PIECE', pp: 145, sp: 210, mrp: 262, min: 12, qty: 30, expDays: 300, cold: true },
  { code: 'RABIVAC', name: 'Rabies Vaccine 1ml', generic: 'Purified Chick Embryo Rabies', brand: 'Rabipur', cat: 'Vaccine', hsn: '30022012', gst: 5, unit: 'PIECE', pp: 320, sp: 455, mrp: 569, min: 10, qty: 20, expDays: 21, cold: true },
  { code: 'INSASP', name: 'Insulin Aspart 100IU/ml FlexPen', generic: 'Insulin Aspart', brand: 'NovoRapid', cat: 'Antidiabetic', hsn: '30043900', gst: 5, unit: 'PIECE', pp: 310, sp: 438, mrp: 548, min: 10, qty: 24, expDays: 300, cold: true },
  { code: 'ENOXA', name: 'Enoxaparin 40mg/0.4ml Prefilled Syringe', generic: 'Enoxaparin', brand: 'Clexane 40', cat: 'Cardiac', hsn: '30049099', gst: 12, unit: 'PIECE', pp: 220, sp: 318, mrp: 398, min: 10, qty: 18, expDays: 270, cold: true, h: true, h1: true }
]

const SUPPLIERS = [
  { supplierName: 'Cipla Ltd', contactPerson: 'Rahul Mehta', phone: '+91 22 2345 6789', email: 'orders@cipla-dist.example', gstNumber: '27AAACC1234M1Z2', address: 'Plot 5, MIDC, Andheri East, Mumbai, Maharashtra 400093' },
  { supplierName: 'Sun Pharmaceutical Industries Ltd', contactPerson: 'Priya Nair', phone: '+91 22 9876 5432', email: 'sales@sunpharma-dist.example', gstNumber: '24AAACS5678N1Z9', address: 'SPARC, Tandalja, Vadodara, Gujarat 390020' },
  { supplierName: "Dr. Reddy's Laboratories Ltd", contactPerson: 'Anil Kumar', phone: '+91 40 4900 2000', email: 'distributor@drreddys.example', gstNumber: '36AAACD1234R1Z5', address: '8-2-337, Road No. 3, Banjara Hills, Hyderabad, Telangana 500034' },
  { supplierName: 'Lupin Ltd', contactPerson: 'Sneha Joshi', phone: '+91 22 6640 2323', email: 'orders@lupin-dist.example', gstNumber: '27AAACL2345P1Z8', address: 'Kalpataru Inspire, Santacruz East, Mumbai, Maharashtra 400055' },
  { supplierName: 'Mankind Pharma Ltd', contactPerson: 'Vikas Sharma', phone: '+91 11 4654 3210', email: 'sales@mankind-dist.example', gstNumber: '07AAACM6789K1Z1', address: '262, Okhla Industrial Estate Phase III, New Delhi 110020' },
  { supplierName: 'Alkem Laboratories Ltd', contactPerson: 'Meera Iyer', phone: '+91 22 3982 9999', email: 'orders@alkem-dist.example', gstNumber: '27AAACA4567L1Z3', address: 'Devashish, Adani Inspire, BKC, Mumbai, Maharashtra 400051' },
  { supplierName: 'Torrent Pharmaceuticals Ltd', contactPerson: 'Hardik Patel', phone: '+91 79 2696 5000', email: 'distributor@torrent.example', gstNumber: '24AAACT7890T1Z7', address: 'Torrent House, Off Ashram Road, Ahmedabad, Gujarat 380009' },
  { supplierName: 'Zydus Lifesciences Ltd', contactPerson: 'Nisha Desai', phone: '+91 79 7180 0000', email: 'orders@zydus-dist.example', gstNumber: '24AAACZ3456C1Z4', address: 'Zydus Corporate Park, Sarkhej, Ahmedabad, Gujarat 382210' },
  { supplierName: 'Glenmark Pharmaceuticals Ltd', contactPerson: 'Rohan Kulkarni', phone: '+91 22 4018 9999', email: 'sales@glenmark-dist.example', gstNumber: '27AAACG5678D1Z6', address: 'B/2 Mahalaxmi Chambers, Bhulabhai Desai Road, Mumbai, Maharashtra 400026' },
  { supplierName: 'Abbott Healthcare Pvt Ltd', contactPerson: 'Karan Malhotra', phone: '+91 22 5046 1000', email: 'distributor@abbott.example', gstNumber: '27AAACA9012H1Z0', address: 'Godrej BKC, Bandra East, Mumbai, Maharashtra 400051' },
  { supplierName: 'Intas Pharmaceuticals Ltd', contactPerson: 'Pooja Shah', phone: '+91 79 6764 0000', email: 'orders@intas-dist.example', gstNumber: '24AAACI3456S1Z2', address: 'Chinubhai Centre, Ashram Road, Ahmedabad, Gujarat 380009' },
  { supplierName: 'MedLink Wholesale Distributors', contactPerson: 'Imran Sheikh', phone: '+91 22 2756 8800', email: 'desk@medlink-wholesale.example', gstNumber: '27AAACM2233W1Z9', address: 'Unit 14, Bhiwandi Logistics Park, Thane, Maharashtra 421302' }
]

const CUSTOMERS = [
  { name: 'Wellness Forever Pharmacy', customerType: 'PHARMACY', phone: '+91 99300 11111', email: 'bandra@wellnessforever.example', gstNumber: '27WELLN1234P1Z0', drugLicenseNumber: 'MH-MZ1-200111 / MH-MZ2-200112', stateCode: '27', address: 'Linking Road, Bandra West, Mumbai, Maharashtra 400050' },
  { name: 'Apollo Pharmacy - Andheri', customerType: 'PHARMACY', phone: '+91 98201 22222', email: 'andheri@apollopharm.example', gstNumber: '27APOLO5678Q1Z3', drugLicenseNumber: 'MH-MZ1-200221 / MH-MZ2-200222', stateCode: '27', address: 'SV Road, Andheri West, Mumbai, Maharashtra 400058' },
  { name: 'City Care Hospital', customerType: 'HOSPITAL', phone: '+91 80 4123 3333', email: 'pharmacy@citycarehosp.example', gstNumber: '29CITYC9876R1Z4', drugLicenseNumber: 'KA-B3-300333 / KA-B4-300334', stateCode: '29', address: 'Koramangala 5th Block, Bengaluru, Karnataka 560095' },
  { name: 'Lifeline Multispeciality Hospital', customerType: 'HOSPITAL', phone: '+91 20 6677 4444', email: 'stores@lifelinehosp.example', gstNumber: '27LIFEL3456S1Z7', drugLicenseNumber: 'MH-PN1-400443 / MH-PN2-400444', stateCode: '27', address: 'Baner Road, Pune, Maharashtra 411045' },
  { name: 'Sunrise Family Clinic', customerType: 'CLINIC', phone: '+91 99876 55555', email: 'frontdesk@sunriseclinic.example', gstNumber: '24SUNRI7890T1Z2', drugLicenseNumber: 'GJ-AH1-500553', stateCode: '24', address: 'CG Road, Navrangpura, Ahmedabad, Gujarat 380009' },
  { name: 'Dr. Rao Children Clinic', customerType: 'CLINIC', phone: '+91 40 2998 6666', email: 'reception@raoclinic.example', gstNumber: '36RAOCL1234U1Z9', drugLicenseNumber: 'TS-HY1-600663', stateCode: '36', address: 'Ameerpet, Hyderabad, Telangana 500016' },
  { name: 'Rakesh Sharma', customerType: 'INDIVIDUAL', phone: '+91 98330 77777', email: '', gstNumber: '', drugLicenseNumber: '', stateCode: '27', address: 'Ghatkopar East, Mumbai, Maharashtra 400077' },
  { name: 'Walk-in Customer', customerType: 'INDIVIDUAL', phone: '', email: '', gstNumber: '', drugLicenseNumber: '', stateCode: '27', address: '' }
]

const DEMO_WORKER = { username: 'worker', password: 'worker123' }
const BCRYPT_ROUNDS = 10

/**
 * Seed comprehensive sample data on first launch when the catalogue is empty.
 * Runs INSIDE Electron (so the better-sqlite3 ABI matches). In dev it runs every launch
 * of an empty DB; in packaged builds it runs only when the build was produced with the
 * MEDAGENCY_DEMO_SEED flag (see `npm run build:demo`) — go-live builds stay empty.
 * Idempotent: each section guards itself, so re-running never duplicates rows.
 */
export async function seedIfEmpty(): Promise<void> {
  const prisma = getPrisma()

  // Fill in sample agency settings if blank (admin is bootstrapped by authService).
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

  // Demo Worker account so the client can test RBAC (Admin vs Worker) immediately.
  // mustChangePassword:false so it logs straight in — this is a demo convenience.
  const workerExists = await prisma.user.findUnique({ where: { username: DEMO_WORKER.username } })
  if (!workerExists) {
    await prisma.user.create({
      data: {
        username: DEMO_WORKER.username,
        passwordHash: bcrypt.hashSync(DEMO_WORKER.password, BCRYPT_ROUNDS),
        role: 'WORKER',
        mustChangePassword: false
      }
    })
    console.log(`[seed] demo worker account created (${DEMO_WORKER.username} / ${DEMO_WORKER.password})`)
  }

  const productCount = await prisma.product.count()
  if (productCount > 0) return

  await prisma.supplier.createMany({ data: SUPPLIERS })
  await prisma.customer.createMany({ data: CUSTOMERS })

  for (const p of PRODUCTS) {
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
        minimumStockLevel: p.min,
        currentStock: 0,
        isScheduleH: p.h ?? false,
        isScheduleH1: p.h1 ?? false,
        isScheduleX: p.x ?? false,
        requiresColdChain: p.cold ?? false,
        storageMinTempC: p.cold ? 2 : null,
        storageMaxTempC: p.cold ? 8 : null
      }
    })
    await prisma.batch.create({
      data: {
        productId: product.id,
        batchNumber: `B-${p.code}-01`,
        quantity: p.qty,
        manufacturingDate: mfgFor(p.expDays),
        expiryDate: daysFromNow(p.expDays),
        purchasePrice: p.pp
      }
    })
    // currentStock is a cache of SUM(batch.quantity); reconcileStock() on startup re-verifies it.
    await prisma.product.update({ where: { id: product.id }, data: { currentStock: p.qty } })
  }

  console.log(`[seed] ${PRODUCTS.length} products + batches, ${SUPPLIERS.length} suppliers, ${CUSTOMERS.length} customers created`)
}
