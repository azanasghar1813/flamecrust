export {}

declare global {
  interface Window {
    electronAPI?: {
      windowMinimize: () => void
      windowMaximize: () => void
      windowClose: () => void
      appQuit: () => void
      retryStartup: () => void
      getAppVersion: () => Promise<string>
      getZoomFactor: () => Promise<number>
      setZoomFactor: (factor: number) => Promise<number>
    }
    updateStatus?: (message: string, isError?: boolean, errorLog?: string) => void
  }
}
