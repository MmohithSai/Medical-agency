import { contextBridge, ipcRenderer } from 'electron'
import type { IpcChannel, IpcParams, IpcResultData, IpcResult } from '@shared/ipc'

// The ONLY surface exposed to the renderer. The renderer never touches Node, Prisma or SQLite.
const api = {
  invoke<K extends IpcChannel>(
    channel: K,
    params: IpcParams<K>
  ): Promise<IpcResult<IpcResultData<K>>> {
    return ipcRenderer.invoke('api', channel, params)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type PreloadApi = typeof api
