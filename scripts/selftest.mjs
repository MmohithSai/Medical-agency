// Builds the Electron bundles, then runs the app once with MEDAGENCY_SELFTEST=1 so the
// in-Electron self-test (correctness invariants + Milestone 8 demonstrations) executes
// against the real better-sqlite3 ABI and prints PASS/FAIL lines, then quits.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, dirname as up, join } from 'node:path'

const root = up(dirname(fileURLToPath(import.meta.url)))
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'

console.log('[selftest] building electron bundles…')
const build = spawnSync(npx, ['electron-vite', 'build'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
if (build.status !== 0) process.exit(build.status ?? 1)

console.log('[selftest] launching electron with MEDAGENCY_SELFTEST=1…')
const run = spawnSync(npx, ['electron', '.'], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, MEDAGENCY_SELFTEST: '1' }
})
process.exit(run.status ?? 0)
