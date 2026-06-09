import { ipcMain } from 'electron'
import { ZodError } from 'zod'
import type { IpcChannel, IpcParams, IpcResultData, IpcResult, AppErrorShape } from '@shared/ipc'
import { isChannelAllowed } from '@shared/permissions'
import { AppError } from '../lib/errors'
import { getCurrentUser, revalidateSession } from '../services/authService'

type Handler<K extends IpcChannel> = (
  params: IpcParams<K>
) => Promise<IpcResultData<K>> | IpcResultData<K>

const handlers = new Map<string, (params: unknown) => Promise<unknown>>()

/** Register a typed handler for an IPC channel. */
export function handle<K extends IpcChannel>(channel: K, fn: Handler<K>): void {
  handlers.set(channel, fn as (p: unknown) => Promise<unknown>)
}

function toError(err: unknown): AppErrorShape {
  if (err instanceof ZodError) {
    const first = err.issues[0]
    const path = first?.path?.join('.') ?? ''
    return { message: (path ? `${path}: ` : '') + (first?.message ?? 'Invalid input'), code: 'VALIDATION' }
  }
  if (err instanceof AppError) {
    return { message: err.message, code: err.code }
  }
  if (err instanceof Error) {
    console.error('[ipc] unhandled error:', err)
    return { message: err.message, code: 'INTERNAL' }
  }
  return { message: 'Unknown error', code: 'INTERNAL' }
}

/** Wire the single routed IPC entrypoint. Renderer calls invoke('api', channel, params). */
export function registerIpcBridge(): void {
  ipcMain.handle(
    'api',
    async (_event, channel: string, params: unknown): Promise<IpcResult<unknown>> => {
      const fn = handlers.get(channel)
      if (!fn) {
        return { ok: false, error: { message: `Unknown channel: ${channel}`, code: 'NO_CHANNEL' } }
      }
      // RBAC gate (defense in depth — also enforced in services + UI). Reject before the
      // handler runs if the current session's role may not call this channel.
      // H2: re-validate an authenticated session against the DB first, so a user disabled or
      // demoted while signed in loses access immediately (the in-memory role is refreshed/cleared).
      let role = getCurrentUser()?.role ?? null
      if (role !== null) {
        role = (await revalidateSession())?.role ?? null
      }
      if (!isChannelAllowed(channel, role)) {
        return role
          ? { ok: false, error: { message: 'You do not have permission to perform this action', code: 'FORBIDDEN' } }
          : { ok: false, error: { message: 'Authentication required', code: 'AUTH_REQUIRED' } }
      }
      try {
        const data = await fn(params)
        return { ok: true, data }
      } catch (err) {
        return { ok: false, error: toError(err) }
      }
    }
  )
}
