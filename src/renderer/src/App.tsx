import { useEffect, useLayoutEffect, useRef } from 'react'
import { applyAnswerEvent, getState, reloadSettings, setState, showError, upsertTranscript, useStore } from './store'
import { CommandBar } from './components/CommandBar'
import { Pill } from './components/Pill'
import { ConsentModal } from './components/ConsentModal'
import { IconBack, IconClose, IconGrip } from './components/Icons'
import { LiveView } from './views/LiveView'
import { SettingsView } from './views/SettingsView'
import { HistoryView } from './views/HistoryView'
import { PracticeView } from './views/PracticeView'
import { Onboarding } from './views/Onboarding'

function useIpc(): void {
  useEffect(() => {
    void reloadSettings()
    const api = window.speaky
    const offs = [
      api.on.transcript(upsertTranscript),
      api.on.answer(applyAnswerEvent),
      api.on.status((status) => setState({ status })),
      api.on.error(showError),
      api.on.collapsed((collapsed) => setState({ collapsed })),
      api.on.large((large) => setState({ large })),
      api.on.snipReady((snip) => setState({ snip, panel: null })),
      api.on.focusTab(() => setState({ panel: getState().panel === 'practice' ? 'practice' : null }))
    ]
    return () => offs.forEach((off) => off())
  }, [])
}

function ResizeGrip() {
  const start = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  return (
    <div
      className="no-drag absolute right-0 bottom-0 z-20 flex h-4 w-4 cursor-nwse-resize items-end justify-end text-faint"
      onPointerDown={async (e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        const { width, height } = await window.speaky.win.getSize()
        start.current = { x: e.screenX, y: e.screenY, w: width, h: height }
      }}
      onPointerMove={(e) => {
        const s = start.current
        if (s) window.speaky.win.resizeTo(s.w + e.screenX - s.x, s.h + e.screenY - s.y)
      }}
      onPointerUp={() => (start.current = null)}
      aria-hidden
    >
      <IconGrip width={14} height={14} />
    </div>
  )
}

const PANEL_TITLES = { settings: 'Settings', history: 'History', practice: 'Practice' } as const

/**
 * Mouse pass-through. With click-through on, only the bar takes the mouse. In the live overlay the
 * see-through gaps between bubbles also let clicks through to the app underneath, so the window
 * never blocks more than what it shows. Anything marked data-solid takes the mouse.
 */
function useMousePassThrough(live: boolean, clickThrough: boolean): void {
  useEffect(() => {
    let ignoring = false
    const set = (v: boolean) => {
      if (v === ignoring) return
      ignoring = v
      window.speaky.win.ignoreMouse(v)
    }
    if (!live && !clickThrough) {
      set(false)
      return
    }
    const onMove = (e: MouseEvent) => {
      const el = e.target as Element | null
      if (getState().menuOpen) return set(false)
      if (clickThrough) return set(!el?.closest('[data-bar]'))
      set(!el?.closest('[data-solid]'))
    }
    window.addEventListener('mousemove', onMove)
    return () => {
      window.removeEventListener('mousemove', onMove)
      set(false)
    }
  }, [live, clickThrough])
}

function ErrorStrip({ error }: { error: string }) {
  return (
    <div data-solid className="surface fade-in flex shrink-0 items-start gap-2 border-danger px-4 py-2.5 text-[13px]" role="alert">
      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-danger" aria-hidden />
      <span className="flex-1 leading-snug">{error}</span>
      <button className="btn btn-ghost icon-btn h-6 w-6" onClick={() => setState({ error: null })} title="Dismiss">
        <IconClose width={12} height={12} />
      </button>
    </div>
  )
}

/** During an interview: the bar, then the feed as floating bubbles on a see-through window that grows with it. */
function LiveOverlay() {
  const error = useStore((s) => s.error)
  const menuOpen = useStore((s) => s.menuOpen)
  const root = useRef<HTMLDivElement>(null)
  // never taller than most of the screen; past that the feed scrolls
  const cap = Math.round(window.screen.availHeight * 0.82)

  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const fit = () => window.speaky.win.fitHeight(el.offsetHeight)
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <div ref={root} className="overlay flex flex-col gap-2 p-1.5" style={{ maxHeight: cap, minHeight: menuOpen ? Math.min(cap, 420) : undefined }}>
      <CommandBar />
      {error && <ErrorStrip error={error} />}
      <LiveView overlay />
    </div>
  )
}

export default function App() {
  useIpc()
  const settings = useStore((s) => s.settings)
  const panel = useStore((s) => s.panel)
  const collapsed = useStore((s) => s.collapsed)
  const error = useStore((s) => s.error)
  const consentOpen = useStore((s) => s.consentOpen)
  const status = useStore((s) => s.status)
  const clickThrough = useStore((s) => s.clickThrough)
  const endedId = useStore((s) => s.endedSessionId)

  // the see-through overlay while interviewing; the full sheet for setup, settings, history, practice
  const live = !!settings && status.recording && status.mode !== 'practice' && !panel && !consentOpen && settings.onboarded

  useEffect(() => {
    document.documentElement.dataset.theme = settings?.theme ?? 'dark'
  }, [settings?.theme])
  useEffect(() => {
    if (settings) window.speaky.win.setLayout(live ? 'live' : 'setup')
  }, [live, !!settings])
  useMousePassThrough(live && !collapsed, clickThrough && !collapsed)

  if (!settings) return null
  if (collapsed) return <Pill />
  if (live) return <LiveOverlay />

  // before an interview the setup is what's open; during one, settings etc. open as panels
  const showPanel = panel ?? (status.recording ? null : 'setup')

  return (
    <div className="relative flex h-full flex-col gap-2 p-1.5">
      <CommandBar />

      {error && <ErrorStrip error={error} />}

      <section data-solid className="surface relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {panel && (
          <div className="drag flex h-11 shrink-0 items-center gap-1.5 border-b border-line px-2.5">
            <button className="btn btn-ghost icon-btn" onClick={() => setState({ panel: null, historyOpenId: null })} title={status.recording ? 'Back to the interview' : 'Back to setup'}>
              <IconBack />
            </button>
            <span className="text-[14px] font-semibold">{PANEL_TITLES[panel]}</span>
          </div>
        )}
        <main className="min-h-0 flex-1">
          {showPanel === 'setup' && (
            <SettingsView intro={<SetupIntro endedId={endedId} />} />
          )}
          {showPanel === 'settings' && <SettingsView />}
          {showPanel === 'history' && <HistoryView />}
          {showPanel === 'practice' && <PracticeView />}
          {showPanel === null && <LiveView />}
        </main>
        <ResizeGrip />
      </section>

      {!settings.onboarded && <Onboarding />}
      {consentOpen && <ConsentModal />}
    </div>
  )
}

/** Top of the setup sheet: what happens when I press Start, and the last session if one just ended. */
function SetupIntro({ endedId }: { endedId: string | null }) {
  return (
    <div className="mx-4 mt-4 mb-1">
      {endedId && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-signal/40 bg-signal-soft px-4 py-3 text-[13px]">
          <p className="m-0">Interview saved. The transcript and every answer are in History.</p>
          <button className="btn btn-primary shrink-0" onClick={() => setState({ panel: 'history', historyOpenId: endedId })}>
            Open and summarize
          </button>
        </div>
      )}
      <h1 className="m-0 text-[20px] font-semibold tracking-tight">Get ready</h1>
      <p className="m-0 mt-1 text-[13px] text-muted">
        Fill in the steps, then press <span className="font-semibold text-signal">Start interview</span>. The window turns into a slim bar at the top of your screen, and the conversation and your answers appear under it as they happen.
      </p>
    </div>
  )
}
