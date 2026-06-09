import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'
import { PrismaClient } from '../../src/generated/prisma/client'
import { getDbPath } from './paths'

// Single Prisma client for the whole main process, backed by the Rust-free better-sqlite3
// driver adapter. Migrations have already run (see migrator) by the time this is created.
let client: PrismaClient | null = null

export function getPrisma(): PrismaClient {
  if (!client) {
    const adapter = new PrismaBetterSqlite3({ url: `file:${getDbPath()}` })
    client = new PrismaClient({ adapter })
  }
  return client
}

export async function disconnectPrisma(): Promise<void> {
  if (client) {
    await client.$disconnect()
    client = null
  }
}

export type Prisma = PrismaClient
/** A transaction client type — the argument Prisma passes to `$transaction(async (tx) => ...)`. */
export type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0]
