---
name: prisma-electron-offline
description: Use whenever wiring Prisma, SQLite, the Electron main/preload process, IPC, or electron-builder packaging.
---

# Prisma 7 (Rust-free) + better-sqlite3 + Electron, fully offline

## Prisma generator — MUST be Rust-free
```prisma
generator client {
  provider        = "prisma-client"
  previewFeatures = ["queryCompiler", "driverAdapters"]
  output          = "../src/generated/prisma"
}

datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}
```
After `prisma generate`, verify **no** `query-engine-*` / Rust `.node` binary exists in
`src/generated/prisma`. If one appears, the generator config is wrong — fix before continuing.

## DB client (driver adapter)
```ts
import { PrismaBetterSQLite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '../generated/prisma/client';
const adapter = new PrismaBetterSQLite3({ url: `file:${dbPath}` });
const prisma = new PrismaClient({ adapter });
```

## Hard rules
1. **All DB access in the Electron MAIN process only.** Renderer never imports Prisma/SQLite.
   It talks to main via `contextBridge` (preload) + typed IPC (`ipcMain.handle` / `ipcRenderer.invoke`).
2. **BrowserWindow security:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
3. **DB file lives in `app.getPath('userData')`**, never in the asar/app bundle (read-only).
   Create + migrate it there on first launch (`<userData>/medagency.db`).
4. **better-sqlite3 is native** — run `@electron/rebuild` against the Electron ABI on install
   (postinstall) so it matches. A mismatch crashes the packaged app even though dev works.
5. **Packaging:** `asarUnpack` the native module — `**/better-sqlite3/**`, `**/*.node`.
6. **Runtime migrations:** ship generated SQL migration files; on startup apply pending ones
   programmatically inside a transaction, tracked via a `_migrations` table (no Prisma CLI on
   the user's machine).
7. **No network at runtime.** No CDNs, remote fonts, telemetry. Generate PDFs locally.

## When unsure about current APIs
Use the **context7** MCP to pull version-specific docs for Prisma 7, Electron, electron-vite,
electron-builder, and better-sqlite3 rather than relying on memory — these APIs change often.
