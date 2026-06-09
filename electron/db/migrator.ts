import Database from 'better-sqlite3'
import { existsSync, readdirSync, readFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { getDbPath, getMigrationsDir } from './paths'

interface MigrationRow {
  name: string
}

/**
 * Applies any pending SQL migrations to the live DB BEFORE the Prisma client is created.
 * Uses a raw better-sqlite3 connection so we depend on no Prisma CLI at runtime.
 * Each migration runs inside a transaction and is tracked in `_migrations`.
 */
export function runMigrations(): { applied: string[]; dbPath: string } {
  const dbPath = getDbPath()
  mkdirSync(dirname(dbPath), { recursive: true })

  const db = new Database(dbPath)
  const applied: string[] = []
  try {
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')

    db.exec(
      `CREATE TABLE IF NOT EXISTS _migrations (
        name TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      )`
    )

    const migrationsDir = getMigrationsDir()
    if (!existsSync(migrationsDir)) {
      console.warn(`[migrator] migrations dir not found: ${migrationsDir}`)
      return { applied, dbPath }
    }

    const done = new Set(
      (db.prepare('SELECT name FROM _migrations').all() as MigrationRow[]).map((r) => r.name)
    )

    const dirs = readdirSync(migrationsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort() // timestamp-prefixed names sort chronologically

    const insert = db.prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)')

    for (const name of dirs) {
      if (done.has(name)) continue
      const sqlPath = join(migrationsDir, name, 'migration.sql')
      if (!existsSync(sqlPath)) continue
      const sql = readFileSync(sqlPath, 'utf8')

      const apply = db.transaction(() => {
        db.exec(sql)
        insert.run(name, new Date().toISOString())
      })
      apply()
      applied.push(name)
      console.log(`[migrator] applied migration: ${name}`)
    }
  } finally {
    db.close()
  }

  return { applied, dbPath }
}
