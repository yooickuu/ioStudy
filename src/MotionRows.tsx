import { useLayoutEffect, useRef, useState, type ReactElement } from 'react'

// Keep a departing row inert for its short exit. Large filter changes and the
// initial render use a single page transition instead of animating each row.
export function MotionRows({ children }: { children: ReactElement[] }) {
  const ids = children.map((c) => c.key).join(':')
  const previous = useRef<ReactElement[]>(null)
  const [exit, setExit] = useState<{ index: number; element: ReactElement } | null>(null)
  const [entered, setEntered] = useState<string[]>([])
  useLayoutEffect(() => {
    const old = previous.current
    previous.current = children
    if (!old || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ids = new Set(children.map((c) => c.key)),
      before = new Set(old.map((c) => c.key))
    const added = children.filter((c) => !before.has(c.key))
    const removed = old.filter((c) => !ids.has(c.key))
    setEntered(added.length <= 2 ? added.map((c) => String(c.key)) : [])
    setExit(removed.length === 1 ? { index: old.indexOf(removed[0]), element: removed[0] } : null)
    const timer = setTimeout(() => {
      setEntered([])
      setExit(null)
    }, 195)
    return () => clearTimeout(timer)
  }, [ids])
  const items = children.map((c) => (
    <div key={c.key} className={entered.includes(String(c.key)) ? 'arriving' : ''}>
      {c}
    </div>
  ))
  if (exit && !children.some((c) => c.key === exit.element.key))
    items.splice(
      exit.index,
      0,
      <div inert key={exit.element.key} className="departing">
        {exit.element}
      </div>,
    )
  return items
}
