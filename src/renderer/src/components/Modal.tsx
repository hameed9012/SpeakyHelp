import type { ReactNode } from 'react'

export function Modal({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="absolute inset-1.5 z-40 flex items-center justify-center rounded-[18px] bg-scrim p-5" role="dialog" aria-modal="true" aria-label={label}>
      <div className="popover fade-in w-full max-w-[400px] p-5">{children}</div>
    </div>
  )
}
