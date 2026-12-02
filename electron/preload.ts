import { contextBridge, ipcRenderer, webFrame } from 'electron'
import type { Board, BoardListResult, BoardMeta, FikrBridge, ImagePayload, Settings, Theme } from '../src/engine/types'

webFrame.setVisualZoomLevelLimits(1, 1)

const api: Omit<FikrBridge, 'platform' | 'isDesktop'> = {
  listBoards: () => ipcRenderer.invoke('boards:list') as Promise<BoardListResult>,
  getBoard: (id) => ipcRenderer.invoke('boards:get', id) as Promise<Board | null>,
  saveBoard: (board, thumb) => ipcRenderer.invoke('boards:save', board, thumb) as Promise<BoardMeta>,
  deleteBoard: (id) => ipcRenderer.invoke('boards:delete', id) as Promise<void>,
  openImage: () => ipcRenderer.invoke('images:open') as Promise<ImagePayload | null>,
  saveImage: (dataUrl, extension) => ipcRenderer.invoke('images:save', dataUrl, extension) as Promise<string>,
  savePng: (dataUrl, suggestedName) => ipcRenderer.invoke('png:save', dataUrl, suggestedName) as Promise<boolean>,
  getSettings: () => ipcRenderer.invoke('settings:get') as Promise<Settings>,
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings) as Promise<void>,
  setTitleBarTheme: (theme: Theme) => ipcRenderer.send('app:set-titlebar-theme', theme),
  revealFile: (file: string) => ipcRenderer.send('app:reveal-file', file),
  onFlushRequest: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('app:flush-request', listener)
    return () => ipcRenderer.removeListener('app:flush-request', listener)
  },
  flushDone: () => ipcRenderer.send('app:flush-done'),
}

contextBridge.exposeInMainWorld('fikr', {
  ...api,
  platform: process.platform,
  isDesktop: true,
})
