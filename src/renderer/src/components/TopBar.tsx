import { useEffect, useState } from 'react'
import { setState, useStore } from '../store'
import { requestStartInterview, stopSession } from '../actions'
import { IconCollapse, IconGear, IconPlay, IconScreen, IconSnip, IconStop } from './Icons'

export function useElapsed(startedAt: number | null): string {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!startedAt) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [startedAt])
  if (!startedAt) return '00:00'
  const s = Math.max(0, Math.floor((now - startedAt) / 1000))
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function TopBar() {
  const status = useStore((s) => s.status)
  const autoMode = useStore((s) => s.settings?.autoMode ?? true)
  const panel = useStore((s) => s.panel)
  const elapsed = useElapsed(status.startedAt)
  const rec = status.recording
  const practice = status.mode === 'practice'

  const toggleAuto = async () => {
    const s = await window.speaky.settings.set({ autoMode: !autoMode })
    setState({ settings: s })
  }

  return (
    <header className="drag flex h-12 shrink-0 items-center gap-1.5 border-b border-line px-2.5">
      <div className="flex min-w-0 items-center gap-2 pr-1" title={rec ? 'Recording' : 'Not recording'}>
        <span className="live-dot" data-on={rec} />
        <span className="font-mono text-[13px] tabular-nums text-muted">{elapsed}</span>
      </div>

      {rec ? (
        <button className="btn btn-danger" onClick={() => void stopSession()} title="Stop session">
          <IconStop width={12} height={12} /> Stop
        </button>
      ) : (
        <button className="btn btn-primary" onClick={requestStartInterview} title="Start interview">
          <IconPlay width={12} height={12} /> Start interview
        </button>
      )}

      {!practice && (
        <button
          className={`btn h-7 px-2 text-[12px] ${autoMode ? 'border-signal text-signal' : 'text-muted'}`}
          onClick={() => void toggleAuto()}
          title="Auto Mode answers questions as soon as the interviewer stops talking"
          aria-pressed={autoMode}
        >
          Auto {autoMode ? 'on' : 'off'}
        </button>
      )}

      <div className="flex-1" />

      <button className="btn btn-ghost icon-btn" title="Snip a region (Ctrl+Shift+S)" onClick={() => void window.speaky.screen.startSnip()}>
        <IconSnip />
      </button>
      <button className="btn btn-ghost icon-btn" title="Screenshot and solve (Ctrl+Shift+U)" onClick={() => void window.speaky.screen.capture()}>
        <IconScreen />
      </button>
      <button className={`btn btn-ghost icon-btn ${panel === 'settings' ? 'text-signal' : ''}`} title="Settings" onClick={() => setState({ panel: panel === 'settings' ? null : 'settings' })}>
        <IconGear />
      </button>
      <button className="btn btn-ghost icon-btn" title="Collapse (Ctrl+Shift+Space)" onClick={() => void window.speaky.win.toggleCollapse()}>
        <IconCollapse />
      </button>
    </header>
  )
}
