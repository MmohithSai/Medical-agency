import type { IpcChannel, IpcParams, IpcResultData } from '@shared/ipc'

export class ApiError extends Error {
  code?: string
  constructor(message: string, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
  }
}

/** Typed IPC call. Unwraps the result envelope and throws ApiError on failure. */
export async function call<K extends IpcChannel>(
  channel: K,
  params: IpcParams<K>
): Promise<IpcResultData<K>> {
  const res = await window.api.invoke(channel, params)
  if (!res.ok) throw new ApiError(res.error.message, res.error.code)
  return res.data
}
