---
name: india-gst-invoice
description: Use whenever building or changing invoice generation, line-item pricing, tax calculation, or invoice printing/PDF.
---

# India pharma GST invoicing — compliance rules

## Per-line tax (never a single flat invoice rate)
- Each **Product** carries its own **HSN code** + **`gstRatePercent`** (medicines span **5 / 12 / 18%**).
- Compute tax **per line**, then sum. Taxable value per line = `quantity * sellingPrice - lineDiscount`.
- `lineTax = taxableValue * gstRatePercent / 100`; `lineTotal = taxableValue + lineTax`.

## CGST/SGST vs IGST
- **Intra-state** (customer state == agency state): split line tax into **CGST + SGST**, half each.
- **Inter-state**: single **IGST** = full line tax.
- Derive state from the GSTIN (first 2 digits = state code) or the address state field.

## Mandatory fields (GST Rule 46 + pharma)
- Agency: name, address, **GSTIN**, **drug license number** (from Settings) — on every invoice.
- Buyer: name, address, GSTIN (+ optional drug licence).
- Unique **sequential invoice number**, invoice date.
- Per line: product, **HSN**, **batch no.**, **expiry date**, **MRP**, qty, rate, taxable value,
  GST rate, GST amount (CGST/SGST or IGST), line total.
- **Tax summary grouped by GST rate** (taxable + CGST + SGST + IGST per rate band).
- Grand total + **amount in words**.

## PDF/print
- Generate locally (no internet, no remote fonts). Clean professional layout: agency header with
  logo + GSTIN + DL number, line table, tax summary, grand total in words.

## Future-proofing (V2 — do NOT build, leave hooks)
- Keep nullable `irn` / `qrCode` fields on Invoice for future IRP e-invoicing.
- NPPA price ceilings & e-invoicing above ₹5 crore turnover are V2 — note in README only.
