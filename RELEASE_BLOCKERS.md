# Release Blockers

Derived from `AUDIT_REVIEW.md` (independent verification). Scope: **Critical** and **High** findings only.
Goal: increase production readiness without destabilizing the system — smallest safe fixes, no redesign, preserve FEFO / audit / GST / RBAC / schema.

Status legend: ☐ Not started · ◐ In progress · ☑ Done

---

## Ranking

### 1. Must fix before release
Direct risk to recoverability, statutory/audit integrity, compliance, or financial accuracy.

| # | ID | Blocker | Effort | Status |
|---|----|---------|--------|--------|
| 1 | C1 | Self-test must not run against / mutate the live DB or delete append-only rows | M (0.5–1 d) | ☑ Done |
| 2 | C2 | Backup restore must be atomic with validation + rollback | L (1–2 d) | ☑ Done |
| 3 | C3 | Restore must enforce a strict ZIP allowlist / reject traversal & unknown entries | S–M (0.5 d, shares C2 work) | ☑ Done |
| 4 | C4 | Invoice PDF must render mandatory buyer GST/pharma fields | M (0.5–1 d) | ☑ Done |
| 5 | H1 | Server-side date ranges must include the whole `to` day | M (0.5–1 d) | ☑ Done |

### 2. Should fix before release
Real risk but narrower blast radius (single-machine desktop, low live exploitability, or partial mitigation already present).

| # | ID | Blocker | Effort | Status |
|---|----|---------|--------|--------|
| 6 | H5 | Neutralize CSV formula injection in exports | S (2–3 h) | ☑ Done |
| 7 | H2 | Revalidate RBAC session against DB after disable/demotion | M (0.5 d) | ☑ Done |
| 8 | H3 | Treat bootstrap failure as fatal (safe error window, don't open normal UI) | S–M (3–5 h) | ☑ Done |
| 9 | H6 | Harden hidden PDF/export BrowserWindows | S (2–3 h) | ☑ Done |

### 3. Can wait until first patch release
Confirmed, but no integrity/compliance break; safe to ship with a known-issue note.

| # | ID | Blocker | Effort | Status |
|---|----|---------|--------|--------|
| 10 | H4 | Tighten purchase reversal provenance / stop `purchasePrice` overwrite on append | M (0.5–1 d) | ☐ |

---

## Rationale for tier placement

- **C1–C4 (Tier 1):** Each can cause irreversible real-world harm — erased audit/statutory data (C1), a stranded business after a bad restore (C2/C3), or a non-compliant printed invoice (C4). These are the audit's headline blockers and all VALID.
- **H1 (Tier 1):** Statutory/GST/cash registers silently undercount the last day of any range when the UI passes bare dates — a correctness bug in the numbers the business reports to inspectors. Must fix.
- **H5 (Tier 2):** Genuine injection vector, but requires the operator to open an exported CSV containing attacker-supplied text; cheap to fix, so do it now.
- **H2 (Tier 2):** Real, but the desktop app holds a single in-process session; the stale-privilege window closes on next launch. Worth fixing pre-release given low effort.
- **H3 (Tier 2):** A failed bootstrap opening a half-initialized UI is bad, but migrations are transactional and idempotent; small fix, do pre-release.
- **H6 (Tier 2):** Defense-in-depth — the windows only load locally-generated, escaped `data:` URLs, so live exploitability is low. Cheap, so include.
- **H4 (Tier 3):** Downgraded in review — the stock invariants hold (no negative, `currentStock` always recomputed from batches). The residual issue is reversal provenance + cost overwrite; safe to defer with a guard added in a patch.

---

## Execution order (Phase 3)

One blocker per branch, smallest safe fix, add automated tests, run typecheck → test → selftest → build, then update this file.

1. **C1** — `fix/c1-selftest-isolation` ☑
2. **C2 + C3** — `fix/c2-c3-restore-atomic-allowlist` (same file/flow; done together but tested separately)
3. **C4** — `fix/c4-invoice-pdf-buyer-fields`
4. **H1** — `fix/h1-date-range-normalization`
5. **H5** — `fix/h5-csv-injection`
6. **H2** — `fix/h2-rbac-session-revalidation`
7. **H3** — `fix/h3-fatal-bootstrap`
8. **H6** — `fix/h6-pdf-window-hardening`
9. **H4** — `fix/h4-purchase-reversal-guard` (Tier 3 — patch release)

---

## Execution log
See `REMEDIATION_LOG.md` for per-blocker task breakdown, branch, tests added, and command results.
