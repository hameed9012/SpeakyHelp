import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { setState, useStore } from '../store'
import { IconDown } from '../components/Icons'

const fmt = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

export function TranscriptView() {
  const transcript = useStore((s) => s.transcript)
  const status = useStore((s) => s.status)
  const endedId = useStore((s) => s.endedSessionId)
  const ref = useRef<HTMLDivElement>(null)
  const [pinned, setPinned] = useState(true)

  useLayoutEffect(() => {
    const el = ref.current
    if (el && pinned) el.scrollTop = el.scrollHeight
  }, [transcript, pinned])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onScroll = () => setPinned(el.scrollHeight - el.scrollTop - el.clientHeight < 40)
    el.addEventListener('scroll', onScroll)
    return () => el.removeEventListener('scroll', onScroll)
  }, [])

  const st = status.streams
  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {status.recording && (
        <div className="flex gap-3 border-b border-line px-4 py-1.5 text-[12px] text-muted">
          <span>Interviewer audio: {label(st.interviewer)}</span>
          <span>Your mic: {label(st.me)}</span>
        </div>
      )}
      <div ref={ref} className="scroll selectable min-h-0 flex-1 space-y-3 px-4 py-3">
        {transcript.length === 0 && (
          <p className="mt-6 text-center text-[13px] leading-relaxed text-faint">
            {status.recording ? 'Listening. Speech appears here as it is heard.' : 'Start an interview to see the live transcript.'}
          </p>
        )}
        {transcript.map((t) => (
          <div key={t.id} className="fade-in">
            <div className="mb-0.5 flex items-baseline gap-2 text-[12px]">
              <span className={t.speaker === 'me' ? 'font-semibold text-me' : 'font-semibold text-signal'}>{t.speaker === 'me' ? 'Me' : 'Interviewer'}</span>
              <span className="font-mono text-faint">{fmt(t.ts)}</span>
            </div>
            <p className="m-0 text-[14.5px] leading-relaxed">{t.text}</p>
          </div>
        ))}
        {endedId && !status.recording && (
          <div className="mt-4 rounded-lg border border-line bg-raised p-3 text-[13px]">
            <p className="m-0 mb-2 text-muted">Session saved.</p>
            <button className="btn btn-primary" onClick={() => setState({ panel: 'history', historyOpenId: endedId })}>
              Generate summary
            </button>
          </div>
        )}
      </div>
      {!pinned && (
        <button
          className="btn absolute bottom-3 left-1/2 -translate-x-1/2 shadow-[var(--shadow)]"
          onClick={() => {
            setPinned(true)
            if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
          }}
        >
          <IconDown width={14} height={14} /> Jump to latest
        </button>
      )}
    </div>
  )
}

function label(s: string): string {
  return { off: 'waiting', connecting: 'connecting…', live: 'live', reconnecting: 'reconnecting…', error: 'error' }[s] ?? s
}
