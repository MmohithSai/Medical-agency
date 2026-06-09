# User Roles & Permissions (RBAC)

The app has two roles. Permissions are enforced in **three layers** (defense in depth) so a
restriction cannot be bypassed by editing the UI or calling the backend directly:

1. **UI** — restricted screens/actions are hidden from the sidebar and routes (a Worker who
   types an admin URL sees an "access restricted" page).
2. **IPC channel gate** — every request is checked against an allow-list before it reaches a
   handler (`shared/permissions.ts` · `isChannelAllowed`). Deny-by-default.
3. **Service layer** — sensitive services call `requireAdmin()` and reject the request even
   if the first two layers were bypassed.

The single source of truth for the channel + route allow-lists is
[`shared/permissions.ts`](shared/permissions.ts).

---

## Roles

| Role | Who | Summary |
|---|---|---|
| **Administrator** | Owner / manager | Full access to everything. |
| **Worker** | Counter / delivery staff | Day-to-day sales & operations only. |

New users default to **Worker**. The first-run bootstrap account is an **Administrator**.

## What a Worker CAN do

- **Create invoices** (new sale) and view / reprint their invoices.
- **View** inventory, products, customers, suppliers (read-only).
- **Home deliveries** — create & update status.
- **Complaints** — create & update.
- **Missed sales** — create & update, view the most-missed report.
- **Record fridge temperatures** (AM/PM cold-chain log).
- Global search, change their own password.

Worker sidebar shows only: **Dashboard · New Sale · Invoices · Inventory · Customers ·
Home Delivery · Complaints · Missed Sales · Fridge Temp Log**.

## What a Worker CANNOT do (Administrator only)

- **Cancel invoices**
- Create/edit/delete **products**; create/delete **purchases**
- Manage **suppliers/customers** master data (create/edit/delete)
- **Expenses** and the **daily cash register**
- **Reports** (sales / purchases / inventory / **GST**)
- Statutory **registers**: Schedule H1, Expiry/Returns, Damage (and fridge-unit config)
- **Backup / Restore**
- **Settings**
- **User management** and **Data import**
- **Batch history**

A blocked request returns a `FORBIDDEN` error; the action is never silently ignored.

---

## User management (Administrators)

Open **Users** (admin only). For each user you can:

- **Create** a login (username, temporary password, role).
- **Edit** username, role, active flag, and the "must change password" policy.
- **Reset password** (sets a temporary password; can force a change at next sign-in).
- **Disable / Enable** (a disabled account cannot sign in; it is **never deleted**).
- **Change role** (promote/demote).

Login security:
- Passwords are hashed with bcrypt; the renderer never sees a hash.
- New / reset accounts are flagged **must change password** — the user is forced to set
  their own password on first sign-in.
- A **disabled** account is rejected at login (`AUTH_DISABLED`).
- Each successful login stamps **Last login**.

### Safety rules (built in)

- **Users are never deleted** — disable them instead (keeps history & attribution intact).
- **The last active administrator cannot be disabled or demoted** — this prevents locking
  yourself out of the system. Create a **second administrator** before changing the first.

### Recommended setup

- Keep **two** administrator accounts (owner + a trusted backup) so a forgotten password
  never locks the agency out.
- Give all counter staff **Worker** logins — never share the admin login.
- Every statutory/financial entry is stamped with the signed-in user (`createdBy`), so
  individual logins give you an audit trail.
