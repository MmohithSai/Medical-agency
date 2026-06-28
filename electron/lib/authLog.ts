/**
 * SEC-2: the first-run admin bootstrap must never write the seed password to a log.
 * This builder takes ONLY the username, so a password literally cannot reach the log line.
 * The account is created with `mustChangePassword: true`, and the default credential is
 * documented for operators in DEPLOYMENT.md — not emitted at runtime.
 */
export function bootstrapAdminLogLine(username: string): string {
  return `[auth] bootstrapped default admin "${username}" (must change password on first login)`
}
