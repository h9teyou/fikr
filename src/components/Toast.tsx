import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'

export interface ToastAction {
  label: string
  onAction: () => void
}

export interface ToastOptions {
  tone?: 'default' | 'error' | 'success'
  action?: ToastAction
  duration?: number
}

interface ToastRecord extends ToastOptions {
  id: number
  message: string
}

interface ToastApi {
  push: (message: string, options?: ToastOptions) => number
  dismiss: (id: number) => void
}

const ToastContext = createContext<ToastApi | null>(null)

let nextToastId = 1

export function useToast(): ToastApi {
  const value = useContext(ToastContext)
  if (!value) throw new Error('useToast must be used inside ToastProvider')
  return value
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([])
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id)
    if (timer) clearTimeout(timer)
    timers.current.delete(id)
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const push = useCallback(
    (message: string, options: ToastOptions = {}) => {
      const id = nextToastId++
      const record: ToastRecord = {
        id,
        message,
        tone: options.tone ?? 'default',
        action: options.action,
        duration: options.duration ?? (options.action ? 9000 : 4200),
      }
      setToasts((current) => [...current.slice(-2), record])
      return id
    },
    [],
  )

  useEffect(() => {
    for (const toast of toasts) {
      if (timers.current.has(toast.id)) continue
      const timer = setTimeout(() => dismiss(toast.id), toast.duration)
      timers.current.set(toast.id, timer)
    }
    for (const [id, timer] of timers.current) {
      if (!toasts.some((toast) => toast.id === id)) {
        clearTimeout(timer)
        timers.current.delete(id)
      }
    }
  }, [toasts, dismiss])

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) clearTimeout(timer)
      timers.current.clear()
    },
    [],
  )

  const api = useMemo(() => ({ push, dismiss }), [push, dismiss])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-viewport" aria-live="polite" aria-relevant="additions">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast toast-${toast.tone ?? 'default'}`}
            role={toast.tone === 'error' ? 'alert' : 'status'}
          >
            <span className="toast-icon" aria-hidden="true">
              {toast.tone === 'error' ? (
                <AlertCircle size={18} />
              ) : toast.tone === 'success' ? (
                <CheckCircle2 size={18} />
              ) : (
                <Info size={18} />
              )}
            </span>
            <span className="toast-message">{toast.message}</span>
            {toast.action ? (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  toast.action?.onAction()
                  dismiss(toast.id)
                }}
              >
                {toast.action.label}
              </button>
            ) : null}
            <button
              type="button"
              className="toast-close"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
