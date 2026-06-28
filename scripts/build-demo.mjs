// Build a packaged installer pre-loaded with demo seed data for the client to test with.
//
// - Sets MEDAGENCY_DEMO_SEED=1, which electron.vite.config.ts bakes into the main bundle as
//   __DEMO_SEED__ = true, so the app seeds sample data on first launch of an empty DB.
// - Names the installer with a MOCKDATA marker so it's obvious this build is NOT for go-live.
//
// Works regardless of the calling shell (PowerShell / cmd): env is passed to the spawned
// processes directly, and the artifactName override has no spaces so shell quoting is a non-issue.
import { spawnSync } from 'node:child_process'
import process from 'node:process'

const isWin = process.platform === 'win32'
const npm = isWin ? 'npm.cmd' : 'npm'
const npx = isWin ? 'npx.cmd' : 'npx'
const env = { ...process.env, MEDAGENCY_DEMO_SEED: '1' }

function run(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: true, env })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

// 1) typecheck → 2) bundle (demo-seed flag baked in) → 3) installer named MedicalAgency-MOCKDATA-Setup-<version>.exe
// ${version} / ${ext} are electron-builder template tokens (left literal for cmd/PowerShell; expanded by electron-builder).
run(npm, ['run', 'typecheck'])
run(npx, ['electron-vite', 'build'])
run(npx, ['electron-builder', '-c.win.artifactName=MedicalAgency-MOCKDATA-Setup-${version}.${ext}'])

console.log('\n[build:demo] Done. Installer: release/MedicalAgency-MOCKDATA-Setup-1.0.0.exe')
