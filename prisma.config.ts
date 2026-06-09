import 'dotenv/config'
import path from 'node:path'
import { defineConfig, env } from 'prisma/config'

// Prisma 7 CLI config. The datasource URL here is used ONLY by the Prisma CLI
// (migrate dev / studio / db) during development. At runtime the Electron main
// process opens the DB at <userData>/medagency.db via the better-sqlite3 adapter.
export default defineConfig({
  schema: path.join('prisma', 'schema.prisma'),
  migrations: {
    path: path.join('prisma', 'migrations')
  },
  datasource: {
    url: env('DATABASE_URL')
  }
})
