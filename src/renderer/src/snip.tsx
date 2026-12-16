import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { physicalSize } from '../../shared/crop'
import './styles.css'

interface Pt {
  x: number
  y: number
}

function SnipOverlay() {
  const [info, setInfo] = useState({ displayId: 0, scaleFactor: 1 })
  const [a, setA] = useState<Pt | null>(null)
  const [b, setB] = useState<Pt | null>(null)

  useEffect(() => {
    void window.snip.info().then(setInfo)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && window.snip.cancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const rect = a && b ? { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) } : null
  const size = rect ? physicalSize(rect, info.scaleFactor) : null

  return (
    <div
      className="fixed inset-0"
      onPointerDown={(e) => {
        if (e.button !== 0) return window.snip.cancel()
        e.currentTarget.setPointerCapture(e.pointerId)
        setA({ x: e.clientX, y: e.clientY })
        setB({ x: e.clientX, y: e.clientY })
      }}
      onPointerMove={(e) => a && setB({ x: e.clientX, y: e.clientY })}
      onPointerUp={() => {
        if (rect && rect.width > 3 && rect.height > 3) window.snip.done({ displayId: info.displayId, ...rect })
        else {
          setA(null)
          setB(null)
        }
      }}
    >
      {/* dim everything except the selection using four panels */}
      {!rect && <div className="absolute inset-0 bg-[var(--snip-dim)]" />}
      {rect && (
        <>
          <div className="absolute right-0 left-0 top-0 bg-[var(--snip-dim)]" style={{ height: rect.y }} />
          <div className="absolute right-0 bottom-0 left-0 bg-[var(--snip-dim)]" style={{ top: rect.y + rect.height }} />
          <div className="absolute left-0 bg-[var(--snip-dim)]" style={{ top: rect.y, height: rect.height, width: rect.x }} />
          <div className="absolute right-0 bg-[var(--snip-dim)]" style={{ top: rect.y, height: rect.height, left: rect.x + rect.width }} />
          <div className="absolute border-2 border-[var(--snip-edge)]" style={{ left: rect.x - 1, top: rect.y - 1, width: rect.width + 2, height: rect.height + 2 }} />
          <div
            className="absolute rounded-md bg-[var(--ink)] px-2 py-0.5 font-mono text-[12px] text-[var(--text)]"
            style={{ left: rect.x, top: rect.y + rect.height + 8 > window.innerHeight - 30 ? rect.y - 28 : rect.y + rect.height + 8 }}
          >
            {size!.width} × {size!.height}
          </div>
        </>
      )}
      {!a && (
        <div className="pointer-events-none absolute top-6 left-1/2 -translate-x-1/2 rounded-lg bg-[var(--ink)] px-3 py-1.5 text-[13px] text-[var(--text)]">
          Drag to select a region. Esc cancels.
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SnipOverlay />
  </StrictMode>
)
