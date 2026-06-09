// Rebuilds (or downloads a prebuilt) native module binary for the Electron ABI.
//
// This machine has no Visual Studio C++ toolchain, so compiling better-sqlite3 from
// source is not possible. Instead we fetch the matching PREBUILT binary published by
// WiseLibs for the installed Electron version (ABI). If a prebuild is missing we fall
// back to a source compile (which then requires build tools) with a clear message.
import { spawnSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const electronPkgPath = join(root, 'node_modules', 'electron', 'package.json')
const bsqliteDir = join(root, 'node_modules', 'better-sqlite3')

if (!existsSync(electronPkgPath)) {
  console.error('[rebuild-native] electron not installed yet — skipping.')
  process.exit(0)
}
if (!existsSync(bsqliteDir)) {
  console.error('[rebuild-native] better-sqlite3 not installed yet — skipping.')
  process.exit(0)
}

const electronVersion = JSON.parse(readFileSync(electronPkgPath, 'utf8')).version
console.log(`[rebuild-native] Target: electron ${electronVersion} (better-sqlite3 prebuild)`)

// Try to download the prebuilt Electron binary (no compiler required).
const prebuild = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['prebuild-install', '-r', 'electron', '-t', electronVersion, '--tag-prefix', 'v'],
  { cwd: bsqliteDir, stdio: 'inherit', shell: process.platform === 'win32' }
)

if (prebuild.status === 0) {
  console.log('[rebuild-native] Prebuilt better-sqlite3 binary installed for Electron.')
  process.exit(0)
}

console.warn('[rebuild-native] No prebuilt binary found — falling back to source compile.')
console.warn('[rebuild-native] (This requires Visual Studio C++ Build Tools on Windows.)')

const rebuild = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['@electron/rebuild', '-f', '-w', 'better-sqlite3'],
  { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' }
)
process.exit(rebuild.status ?? 1)
