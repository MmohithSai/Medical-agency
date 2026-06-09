// Builds the Electron bundles, then runs the app once with MEDAGENCY_SELFTEST=1 so the
// in-Electron self-test (correctness invariants + Milestone 8–16 demonstrations) executes
// against the real better-sqlite3 ABI and prints PASS/FAIL lines, then quits.
//
// C1: the self-test creates AND deletes rows (including append-only audit/statutory rows)
// during cleanup, so it must NEVER touch the operator's live profile database. We launch
// Electron with a fresh disposable userData dir — passed both as the `--user-data-dir`
// switch (which redirects app.getPath('userData')) and as MEDAGENCY_SELFTEST_USERDATA so
// main.ts + the self-test can verify isolation before mutating anything. The temp dir is
// deleted afterwards. The PASS/FAIL log is also mirrored to the project root.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, dirname as up, join } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'

const root = up(dirname(fileURLToPath(import.meta.url)))
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'

console.log('[selftest] building electron bundles…')
const build = spawnSync(npx, ['electron-vite', 'build'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
if (build.status !== 0) process.exit(build.status ?? 1)

const userData = mkdtempSync(join(tmpdir(), 'medagency-selftest-'))
console.log(`[selftest] launching electron with disposable userData: ${userData}`)
const run = spawnSync(npx, ['electron', '.', `--user-data-dir=${userData}`], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, MEDAGENCY_SELFTEST: '1', MEDAGENCY_SELFTEST_USERDATA: userData }
})

// Best-effort cleanup of the disposable database/profile.
try {
  rmSync(userData, { recursive: true, force: true })
} catch {
  /* ignore — OS will reclaim the temp dir */
}

process.exit(run.status ?? 0)
