import type { IpcChannel, IpcParams, IpcResultData, IpcResult } from '@shared/ipc'

declare global {
  interface Window {
    api: {
      invoke<K extends IpcChannel>(
        channel: K,
        params: IpcParams<K>
      ): Promise<IpcResult<IpcResultData<K>>>
    }
  }
}

export {}
