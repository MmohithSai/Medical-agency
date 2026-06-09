# Data Import Guide

Bulk-load your existing **Products**, **Customers**, and **Suppliers** from a spreadsheet.
Import is **admin-only** and runs fully offline.

Screen: **Import Data** (System section, administrators only).

---

## File format: CSV

The importer reads **CSV** files (comma-separated values). This is the universal spreadsheet
interchange format and keeps the app fully offline with no extra software.

**If your data is in Excel (.xlsx):** open it and choose **File → Save As → CSV (Comma
delimited) (*.csv)**, then import that file. (One sheet at a time.)

Tips:
- The first row must be the **header row** with the column names below.
- UTF-8 is handled (₹, accents, etc.); a leading BOM is fine.
- Numbers may include `₹`, commas, `%` and spaces — they're cleaned automatically
  (e.g. `₹1,250` → `1250`).
- Blank rows are ignored. Unknown extra columns are ignored.
- Column order doesn't matter — columns are matched by header name (case-insensitive).

The quickest start: click **Download template** on the Import screen for the exact headers
plus one example row, fill it in, and save as CSV.

---

## Columns

### Products
| Column | Required | Notes |
|---|---|---|
| Product Code | optional | Unique code. If blank, one is generated from the name. |
| Product Name | **yes** | |
| Generic Name | optional | |
| HSN | optional | HSN code for GST. |
| GST Rate | optional | Percent (e.g. 5 / 12 / 18). Defaults to 12. |
| MRP | optional | Rupees. |
| Purchase Price | optional | Rupees. |
| Selling Price | optional | Rupees. |
| Unit | optional | `STRIP` / `BOX` / `BOTTLE` / `PIECE`. Defaults to STRIP. |
| Minimum Stock | optional | Whole number low-stock threshold. |

> Importing a product **does not** create stock. Add opening stock via a **Purchase** so
> batches and expiry are tracked correctly.

### Customers
| Column | Required | Notes |
|---|---|---|
| Name | **yes** | |
| Phone | optional | |
| Address | optional | |
| GSTIN | optional | |
| Type | optional | `PHARMACY` / `HOSPITAL` / `CLINIC` / `INDIVIDUAL`. Defaults to PHARMACY. |

### Suppliers
| Column | Required | Notes |
|---|---|---|
| Name | **yes** | |
| Phone | optional | |
| Address | optional | |
| GSTIN | optional | |

---

## Workflow

1. **Download template** for the type you're importing, or save your sheet as CSV.
2. Click **Choose CSV…** and pick the file.
3. **Preview** the parsed rows. Each row shows a status:
   - **OK** — valid and new.
   - **error** — a problem (e.g. missing name, non-numeric price) with the reason.
   - **Already exists** / **Duplicate in file** — a duplicate (see below).
4. The summary shows counts: Rows / Ready / Errors / Duplicates.
5. Fix any issues in the file and re-choose it. When everything is **Ready**, click **Import**.

## All-or-nothing

Import is **transactional**: either **every** row imports, or **nothing** does. If any row
has an error or is a duplicate, the **Import** button is disabled and a commit is refused —
so a partial/half-finished import can never happen. Fix the file and retry.

## Duplicate detection

Duplicates are detected against **existing records** and against **earlier rows in the same
file**:

- **Products** — by Product Code (or by Product Name when no code is given).
- **Customers** — by Name + Phone.
- **Suppliers** — by Name + Phone.

Remove or correct duplicates before importing. To intentionally re-import a changed record,
edit it in-app instead (import only **creates** new records, it does not update existing ones).
