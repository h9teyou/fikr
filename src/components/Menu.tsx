import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'

export interface MenuItem {
  id: string
  label: string
  icon?: ReactNode
  shortcut?: string
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}

interface MenuProps {
  label: string
  items: MenuItem[]
  trigger?: ReactNode
  align?: 'start' | 'end'
  className?: string
  buttonClassName?: string
}

export function Menu({
  label,
  items,
  trigger,
  align = 'end',
  className = '',
  buttonClassName = 'icon-btn',
}: MenuProps) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    if (!open) return
    const root = rootRef.current
    const onPointerDown = (event: PointerEvent) => {
      if (root && !root.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    const timer = window.setTimeout(() => itemRefs.current[0]?.focus(), 0)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.clearTimeout(timer)
    }
  }, [open])

  const close = (restoreFocus = true) => {
    setOpen(false)
    if (restoreFocus) window.setTimeout(() => buttonRef.current?.focus(), 0)
  }

  const moveFocus = (direction: 1 | -1, index: number) => {
    const enabled = itemRefs.current.filter((item): item is HTMLButtonElement => Boolean(item))
    if (enabled.length === 0) return
    const current = itemRefs.current[index]
    const position = current ? enabled.indexOf(current) : -1
    const next = enabled[(position + direction + enabled.length) % enabled.length]
    next?.focus()
  }

  return (
    <div className={`menu-root ${className}`} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={buttonClassName}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(event) => {
          event.stopPropagation()
          setOpen((value) => !value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setOpen(true)
          }
        }}
      >
        {trigger ?? <MoreHorizontal size={18} aria-hidden="true" />}
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className={`menu ${align === 'start' ? 'menu-start' : 'menu-end'}`}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              close()
              return
            }
          }}
        >
          {items.map((item, index) => (
            <button
              key={item.id}
              ref={(element) => {
                itemRefs.current[index] = element
              }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={`menu-item ${item.danger ? 'menu-item-danger' : ''}`}
              disabled={item.disabled}
              onClick={(event) => {
                event.stopPropagation()
                close(false)
                item.onSelect()
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  moveFocus(1, index)
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault()
                  moveFocus(-1, index)
                } else if (event.key === 'Home') {
                  event.preventDefault()
                  itemRefs.current[0]?.focus()
                } else if (event.key === 'End') {
                  event.preventDefault()
                  itemRefs.current[itemRefs.current.length - 1]?.focus()
                } else if (event.key === 'Tab') {
                  close(false)
                }
              }}
            >
              {item.icon ? (
                <span className="menu-icon" aria-hidden="true">
                  {item.icon}
                </span>
              ) : null}
              <span className="menu-label">{item.label}</span>
              {item.shortcut ? <span className="menu-shortcut">{item.shortcut}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
