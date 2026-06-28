import { app, BrowserWindow, dialog, shell } from 'electron'
import { join } from 'node:path'
import { runMigrations } from './db/migrator'
import { getPrisma, disconnectPrisma } from './db/client'
import { ensureSettings } from './services/settingsService'
import { ensureAdminBootstrap } from './services/authService'
import { reconcileStock } from './services/stockCore'
import { backupService } from './services/backupService'
import { seedIfEmpty } from './services/devSeed'
import { registerHandlers } from './ipc/handlers'
import { registerIpcBridge } from './ipc/registry'
import { isSelfTestUserDataIsolated } from './lib/selftestGuard'
import { BOOTSTRAP_FAILURE_TITLE, bootstrapFailureMessage } from './lib/bootstrapFailure'
import { isAllowedExternalUrl } from './lib/externalLink'

// Injected at build time by electron-vite `define` (false unless built with `npm run build:demo`).
declare const __DEMO_SEED__: boolean

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#fafafa',
    title: 'Medical Agency',
    webPreferences: {
      preload: join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  // Open external links in the OS browser, never in-app. SEC-1: only hand safe protocols
  // (web links, mailto) to the OS shell; deny file:/custom-protocol targets outright.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

async function bootstrap(): Promise<void> {
  // 1) Apply pending migrations to the live DB (userData) BEFORE Prisma connects.
  const { applied, dbPath } = runMigrations()
  console.log(`[main] DB ready at ${dbPath}; migrations applied: ${applied.length}`)

  // 2) Initialise Prisma + ensure singleton settings row exists.
  getPrisma()
  await ensureSettings()

  // 2a) Ensure an admin account exists (production-safe first-run bootstrap, every launch).
  await ensureAdminBootstrap()

  // 2b) Seed sample data on first launch of an empty DB. Always in dev; in packaged builds
  // only when produced with the demo flag (`npm run build:demo`) so go-live builds stay empty.
  if (!app.isPackaged || __DEMO_SEED__) {
    await seedIfEmpty()
  }

  // 3) Self-heal any stock-cache drift on every launch.
  const { updated } = await reconcileStock()
  if (updated > 0) console.log(`[main] reconcileStock fixed ${updated} product(s)`)

  // 3b) Automatic daily backup (once per day).
  await backupService.autoDaily()

  // 4) Wire IPC.
  registerHandlers()
  registerIpcBridge()

  // Optional in-Electron correctness self-test (MEDAGENCY_SELFTEST=1), then quit.
  if (process.env.MEDAGENCY_SELFTEST === '1') {
    const { runSelfTest } = await import('./services/selftest')
    await runSelfTest()
    app.quit()
  }
}

app.whenReady().then(async () => {
  // C1: the self-test mutates/deletes rows (incl. append-only audit/statutory rows) during
  // cleanup, so it must NEVER run against the operator's live profile database. Refuse to
  // proceed unless launched with a disposable, test-only userData (see scripts/selftest.mjs).
  if (process.env.MEDAGENCY_SELFTEST === '1') {
    if (!isSelfTestUserDataIsolated(process.env.MEDAGENCY_SELFTEST_USERDATA, app.getPath('userData'))) {
      console.error(
        '[selftest] REFUSED: the self-test must run against a disposable userData, never the live ' +
          `database. Run it via "npm run selftest" (active userData: ${app.getPath('userData')}).`
      )
      app.exit(2)
      return
    }
  }

  try {
    await bootstrap()
  } catch (err) {
    // H3: bootstrap failure is fatal. Do NOT open the normal renderer against a half-initialised
    // app (broken migrations/DB could corrupt data). Surface a clear message and quit.
    console.error('[main] bootstrap failed:', err)
    if (process.env.MEDAGENCY_SELFTEST === '1') {
      app.exit(1)
      return
    }
    dialog.showErrorBox(BOOTSTRAP_FAILURE_TITLE, bootstrapFailureMessage(err))
    app.quit()
    return
  }
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  void disconnectPrisma()
})
