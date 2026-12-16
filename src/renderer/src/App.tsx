import { useEffect, useRef } from 'react'
import { applyAnswerEvent, getState, reloadSettings, setState, showError, upsertTranscript, useStore, type Tab } from './store'
import { TopBar } from './components/TopBar'
import { Pill } from './components/Pill'
import { ConsentModal } from './components/ConsentModal'
import { IconBack, IconClose, IconGrip, IconHistory, IconPractice } from './components/Icons'
import { TranscriptView } from './views/TranscriptView'
import { AnswersView } from './views/AnswersView'
import { ScreenView } from './views/ScreenView'
import { SettingsView } from './views/SettingsView'
import { HistoryView } from './views/HistoryView'
import { PracticeView } from './views/PracticeView'
import { Onboarding } from './views/Onboarding'

const TABS: { id: Tab; label: string }[] = [
  { id: 'transcript', label: 'Transcript' },
  { id: 'answers', label: 'Answers' },
  { id: 'screen', label: 'Screen' }
]

function useIpc(): void {
  useEffect(() => {
    void reloadSettings()
    const api = window.speaky
    const offs = [
      api.on.transcript(upsertTranscript),
      api.on.answer((e) => {
        applyAnswerEvent(e)
        const s = getState()
        // first event of a new answer: bring its tab forward (unless the user is in a side panel)
        if (!e.delta && !e.done && !s.panel) setState({ tab: e.kind === 'screen' || e.kind === 'snip' ? 'screen' : 'answers' })
      }),
      api.on.status((status) => setState({ status })),
      api.on.error(showError),
      api.on.collapsed((collapsed) => setState({ collapsed })),
      api.on.snipReady((snip) => setState({ snip, tab: 'screen', panel: null })),
      api.on.focusTab((tab) => setState({ tab, panel: getState().panel === 'practice' ? 'practice' : null }))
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

export default function App() {
  useIpc()
  const settings = useStore((s) => s.settings)
  const tab = useStore((s) => s.tab)
  const panel = useStore((s) => s.panel)
  const collapsed = useStore((s) => s.collapsed)
  const error = useStore((s) => s.error)
  const consentOpen = useStore((s) => s.consentOpen)
  const recordingInterview = useStore((s) => s.status.recording && s.status.mode === 'interview')
  const answering = useStore((s) => s.answers.some((a) => !a.done && (a.kind === 'auto' || a.kind === 'manual')))

  useEffect(() => {
    document.documentElement.dataset.theme = settings?.theme ?? 'dark'
  }, [settings?.theme])

  if (!settings) return null
  if (collapsed) return <Pill />

  return (
    <div className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-line-strong bg-panel shadow-[var(--shadow)]">
      <TopBar />

      {panel ? (
        <div className="drag flex h-10 shrink-0 items-center gap-1 border-b border-line px-2">
          <button className="btn btn-ghost icon-btn" onClick={() => setState({ panel: null, historyOpenId: null })} title="Back">
            <IconBack />
          </button>
          <span className="text-[14px] font-semibold">{PANEL_TITLES[panel]}</span>
        </div>
      ) : (
        <nav className="flex h-10 shrink-0 items-stretch gap-4 border-b border-line px-4" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              className={`relative border-0 bg-transparent px-0 text-[13px] font-medium ${tab === t.id ? 'text-text' : 'text-muted hover:text-text'}`}
              onClick={() => setState({ tab: t.id })}
            >
              {t.label}
              {t.id === 'answers' && answering && tab !== 'answers' && <span className="ml-1 text-signal">•</span>}
              {tab === t.id && <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded bg-signal" />}
            </button>
          ))}
          <div className="flex-1" />
          <button className="btn btn-ghost h-7 self-center px-2 text-[12px] text-muted" title="Practice mode" disabled={recordingInterview} onClick={() => setState({ panel: 'practice' })}>
            <IconPractice width={14} height={14} /> Practice
          </button>
          <button className="btn btn-ghost h-7 self-center px-2 text-[12px] text-muted" title="Session history" onClick={() => setState({ panel: 'history', historyOpenId: null })}>
            <IconHistory width={14} height={14} /> History
          </button>
        </nav>
      )}

      {error && (
        <div className="fade-in flex items-start gap-2 border-b border-danger bg-danger-soft px-3 py-2 text-[13px]" role="alert">
          <span className="flex-1 leading-snug">{error}</span>
          <button className="btn btn-ghost icon-btn h-6 w-6" onClick={() => setState({ error: null })} title="Dismiss">
            <IconClose width={12} height={12} />
          </button>
        </div>
      )}

      <main className="min-h-0 flex-1">
        {panel === 'settings' && <SettingsView />}
        {panel === 'history' && <HistoryView />}
        {panel === 'practice' && <PracticeView />}
        {!panel && tab === 'transcript' && <TranscriptView />}
        {!panel && tab === 'answers' && <AnswersView />}
        {!panel && tab === 'screen' && <ScreenView />}
      </main>

      {!settings.onboarded && <Onboarding />}
      {consentOpen && <ConsentModal />}
      <ResizeGrip />
    </div>
  )
}
