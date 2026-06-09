import { resolve } from 'node:path'

/**
 * C1 safety guard. The in-Electron self-test creates and DELETES rows (including append-only
 * audit/statutory rows) as part of its cleanup, so it must only ever run against a disposable,
 * test-only `userData` directory — never the operator's live profile database.
 *
 * `npm run selftest` (scripts/selftest.mjs) launches Electron with a fresh temp dir passed both
 * as Electron's `--user-data-dir` switch (which redirects `app.getPath('userData')`) and as the
 * `MEDAGENCY_SELFTEST_USERDATA` env var. This helper verifies the two agree, proving the active
 * userData really is the disposable one and not the live install.
 *
 * Pure (path-only) so it can be unit-tested without booting Electron.
 */
export function isSelfTestUserDataIsolated(
  expectedUserData: string | undefined,
  actualUserData: string | undefined
): boolean {
  if (!expectedUserData || !actualUserData) return false
  return resolve(expectedUserData) === resolve(actualUserData)
}
