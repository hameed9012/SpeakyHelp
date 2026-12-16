import type { ReactNode } from 'react'

export function Modal({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-scrim p-5" role="dialog" aria-modal="true" aria-label={label}>
      <div className="fade-in w-full max-w-[360px] rounded-xl border border-line-strong bg-raised p-5 shadow-[var(--shadow)]">{children}</div>
    </div>
  )
}
