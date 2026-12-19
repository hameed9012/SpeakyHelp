import { useEffect, useRef, useState } from 'react'
import { setState, updateSettings, useStore } from '../store'
import { answerNow, requestStartInterview, stopSession } from '../actions'
import { QuickMenu } from './QuickMenu'
import {
  IconBolt,
  IconChevronUp,
  IconEar,
  IconExpand,
  IconGear,
  IconHistory,
  IconMark,
  IconMic,
  IconPlay,
  IconPractice,
  IconScreen,
  IconSnip,
  IconStop
} from './Icons'
import type { Speaker, StreamState } from '../../../shared/types'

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

const STATE_TEXT: Record<StreamState, string> = { off: 'waiting', connecting: 'connecting', live: 'live', reconnecting: 'reconnecting', error: 'error' }

/**
 * One side of the conversation. The dot shows transcription health; clicking switches whether the
 * AI gets this side's words. It is transcribed and saved either way, so the final transcript is whole.
 */
function StreamChip({ label, state, icon, speaker, aiHears }: { label: string; state: StreamState; icon: 'ear' | 'mic'; speaker: Speaker; aiHears: boolean }) {
  const Icon = icon === 'ear' ? IconEar : IconMic
  return (
    <button
      className="chip stream-chip"
      data-icon
      data-state={state}
      data-muted={!aiHears || undefined}
      aria-pressed={aiHears}
      onClick={() => window.speaky.session.setAiHears(speaker, !aiHears)}
      title={`${label}: ${STATE_TEXT[state]}. ${aiHears ? 'The AI hears it. Click to stop sending it to the AI (still transcribed and saved).' : 'Not sent to the AI (still transcribed and saved). Click to send it again.'}`}
    >
      <Icon width={15} height={15} className={state === 'off' ? 'text-faint' : ''} />
      {!aiHears && <span className="chip-slash" aria-hidden />}
    </button>
  )
}

/**
 * The floating command capsule: every control in one row, so nothing during an interview needs
 * a menu. Labels drop away on narrow windows; icons stay.
 */
export function CommandBar() {
  const status = useStore((s) => s.status)
  const settings = useStore((s) => s.settings)
  const panel = useStore((s) => s.panel)
  const clickThrough = useStore((s) => s.clickThrough)
  const elapsed = useElapsed(status.startedAt)
  const menu = useStore((s) => s.menuOpen)
  const large = useStore((s) => s.large)
  const setMenu = (menuOpen: boolean) => setState({ menuOpen })
  const wrap = useRef<HTMLDivElement>(null)
  const rec = status.recording
  const practice = status.mode === 'practice'
  const autoMode = settings?.autoMode ?? true

  // close the quick menu on outside click / Escape
  useEffect(() => {
    if (!menu) return
    const onDown = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setMenu(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [menu])

  const togglePanel = (p: 'settings' | 'history' | 'practice') => setState({ panel: panel === p ? null : p, historyOpenId: null })

  return (
    <div
      ref={wrap}
      // data-bar: still takes the mouse with click-through on (see useMousePassThrough)
      data-bar
      data-solid
      className="relative z-30 shrink-0"
    >
      <header className="capsule drag flex h-12 items-center gap-1.5 pr-2 pl-2">
        <button className="chip" data-icon onClick={() => void window.speaky.win.toggleCollapse()} title={`Shrink to a pill (${settings?.shortcuts.toggle ?? 'Ctrl+Shift+Space'})`}>
          <IconChevronUp width={15} height={15} />
        </button>
        <div className="flex shrink-0 items-center gap-2 pr-1 pl-0.5" title={rec ? 'Recording' : 'Not recording'}>
          <IconMark width={20} height={20} className={rec ? 'text-signal' : 'text-muted'} />
          <span className="text-[13.5px] font-semibold tracking-tight max-[820px]:hidden">SpeakyHelp</span>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-sunken px-2.5 py-1 max-[700px]:hidden">
          <span className="live-dot" data-on={rec} />
          <span className="font-mono text-[12px] tabular-nums text-muted">{elapsed}</span>
        </span>

        {rec ? (
          <button className="chip chip-stop" onClick={() => void stopSession()} title="Stop session">
            <IconStop width={11} height={11} /> Stop
          </button>
        ) : (
          <button className="chip chip-primary" onClick={requestStartInterview} title="Start interview">
            <IconPlay width={11} height={11} /> Start<span className="max-[700px]:hidden"> interview</span>
          </button>
        )}

        {!practice && (
          <div className="seg" role="group" aria-label="Answer mode" title="Auto answers each question as soon as the interviewer stops talking">
            <button aria-pressed={autoMode} onClick={() => !autoMode && void updateSettings({ autoMode: true })}>
              Auto
            </button>
            <button aria-pressed={!autoMode} onClick={() => autoMode && void updateSettings({ autoMode: false })}>
              Manual
            </button>
          </div>
        )}

        <button className="chip" onClick={() => void answerNow()} disabled={!rec} title="Answer the latest question now (Ctrl+Enter)">
          <IconBolt width={14} height={14} className="text-signal" />
          <span className="max-[900px]:hidden">Answer now</span>
        </button>

        <span className="bar-sep max-[620px]:hidden" aria-hidden />
        <button className="chip max-[620px]:hidden" data-icon onClick={() => void window.speaky.screen.capture()} title={`Screenshot and solve (${settings?.shortcuts.screenshot ?? 'Ctrl+Shift+U'})`}>
          <IconScreen width={15} height={15} />
        </button>
        <button className="chip max-[620px]:hidden" data-icon onClick={() => void window.speaky.screen.startSnip()} title={`Snip part of the screen (${settings?.shortcuts.snip ?? 'Ctrl+Shift+S'})`}>
          <IconSnip width={15} height={15} />
        </button>

        <div className="min-w-2 flex-1" />

        {rec && (
          <>
            <StreamChip label="Interviewer audio" state={status.streams.interviewer} icon="ear" speaker="interviewer" aiHears={status.aiHears?.interviewer ?? true} />
            {status.mode === 'interview' && <StreamChip label="Your mic" state={status.streams.me} icon="mic" speaker="me" aiHears={status.aiHears?.me ?? true} />}
            <span className="bar-sep max-[760px]:hidden" aria-hidden />
          </>
        )}

        <button className="chip max-[760px]:hidden" data-icon data-active={panel === 'practice'} disabled={rec && !practice} onClick={() => togglePanel('practice')} title="Practice mode">
          <IconPractice width={15} height={15} />
        </button>
        <button className="chip" data-icon data-active={panel === 'history'} onClick={() => togglePanel('history')} title="Session history">
          <IconHistory width={15} height={15} />
        </button>
        <button className="chip" data-icon data-active={menu || clickThrough} onClick={() => setMenu(!menu)} title="Settings menu" aria-expanded={menu}>
          <IconGear width={15} height={15} />
        </button>
        <button className="chip" data-icon data-active={large} onClick={() => void window.speaky.win.toggleLarge()} title={large ? 'Back to the normal size' : 'Make the window large'}>
          <IconExpand width={15} height={15} />
        </button>
      </header>

      {menu && <QuickMenu onClose={() => setMenu(false)} />}
    </div>
  )
}
