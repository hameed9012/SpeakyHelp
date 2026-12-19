import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { setState, useStore, type UiAnswer } from '../store'
import { Markdown } from '../components/Markdown'
import { IconDown, IconEar, IconMic, IconSend } from '../components/Icons'
import type { TranscriptEntry } from '../../../shared/types'

/**
 * One feed for everything: transcript lines (compact), spoken answers (large cards, right under
 * the question they answer) and screenshot / snip solutions, in time order.
 *
 * Scrolling: a new answer is scrolled into view and stays put while I read it out, so my own
 * speech ("Me" lines, which is mostly me reading the answer) never pushes it off screen. The feed
 * follows again when the interviewer speaks next.
 */

const clock = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

type Item = { kind: 'line'; ts: number; line: TranscriptEntry } | { kind: 'answer'; ts: number; answer: UiAnswer }

/** overlay: the see-through interview layout, where every line and answer is its own floating bubble */
export function LiveView({ overlay = false }: { overlay?: boolean }) {
  const transcript = useStore((s) => s.transcript)
  const answers = useStore((s) => s.answers)
  const status = useStore((s) => s.status)
  const settings = useStore((s) => s.settings)
  const endedId = useStore((s) => s.endedSessionId)
  const fontSize = settings?.fontSize ?? 19

  const items = useMemo<Item[]>(() => {
    const all: Item[] = [
      ...transcript.filter((t) => t.text.trim()).map((line) => ({ kind: 'line' as const, ts: line.ts, line })),
      ...answers.map((answer) => ({ kind: 'answer' as const, ts: answer.ts, answer }))
    ]
    return all.sort((a, b) => a.ts - b.ts)
  }, [transcript, answers])

  const scroller = useRef<HTMLDivElement>(null)
  const [pinned, setPinned] = useState(true)
  // in the overlay the feed only scrolls once the window has reached its tallest
  const [overflowing, setOverflowing] = useState(false)
  // id of the answer currently held in view while I read it
  const anchor = useRef<string | null>(null)
  const lastSeen = useRef<{ answerId?: string; interviewerLineId?: string }>({})

  const latestAnswer = answers[0] // store keeps newest first
  const lastInterviewerLine = useMemo(() => [...transcript].reverse().find((t) => t.speaker === 'interviewer'), [transcript])

  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const seen = lastSeen.current
    if (latestAnswer && latestAnswer.id !== seen.answerId) {
      // a new answer: bring it into view and hold it there
      seen.answerId = latestAnswer.id
      anchor.current = latestAnswer.id
      const card = el.querySelector<HTMLElement>(`[data-answer="${latestAnswer.id}"]`)
      if (card) el.scrollTop = Math.max(0, card.offsetTop - el.offsetTop - 64)
      setPinned(true)
      return
    }
    if (lastInterviewerLine && lastInterviewerLine.id !== seen.interviewerLineId) {
      // the interviewer is talking again: release the held answer and follow the conversation
      seen.interviewerLineId = lastInterviewerLine.id
      if (anchor.current && lastInterviewerLine.ts > (latestAnswer?.ts ?? 0)) anchor.current = null
    }
    if (pinned && !anchor.current) el.scrollTop = el.scrollHeight
    setOverflowing(el.scrollHeight > el.clientHeight + 1)
  }, [items, latestAnswer, lastInterviewerLine, pinned])

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const onScroll = () => setPinned(el.scrollHeight - el.scrollTop - el.clientHeight < 60 || anchor.current !== null)
    const onWheel = () => (anchor.current = null) // the user took over scrolling
    el.addEventListener('scroll', onScroll)
    el.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('wheel', onWheel)
    }
  }, [])

  const jumpToLatest = () => {
    anchor.current = null
    setPinned(true)
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }

  if (overlay)
    return (
      <div className="relative flex min-h-0 flex-1 flex-col gap-2">
        <AskBox overlay />
        <SnipPrompt />
        <div ref={scroller} data-solid={overflowing || undefined} className="scroll selectable flex min-h-0 flex-1 flex-col gap-1.5">
          {items.length === 0 && <ListeningHint />}
          {items.map((it) =>
            it.kind === 'line' ? <LineBubble key={it.line.id} t={it.line} /> : <AnswerCard key={it.answer.id} a={it.answer} latest={it.answer.id === latestAnswer?.id} overlay />
          )}
        </div>
        {!pinned && overflowing && (
          <button data-solid className="chip absolute bottom-2 left-1/2 -translate-x-1/2 shadow-[var(--shadow)]" onClick={jumpToLatest}>
            <IconDown width={14} height={14} /> Jump to latest
          </button>
        )}
        <style>{`:root{--answer-size:${fontSize}px}`}</style>
      </div>
    )

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <SnipPrompt />

      <div ref={scroller} className="scroll selectable min-h-0 flex-1 px-5 pt-4 pb-2">
        {items.length === 0 && <EmptyState recording={status.recording} />}
        {items.map((it) =>
          it.kind === 'line' ? <Line key={it.line.id} t={it.line} /> : <AnswerCard key={it.answer.id} a={it.answer} latest={it.answer.id === latestAnswer?.id} />
        )}
        {endedId && !status.recording && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-line bg-raised px-4 py-3 text-[13px]">
            <p className="m-0 text-muted">Session saved to History.</p>
            <button className="btn btn-primary" onClick={() => setState({ panel: 'history', historyOpenId: endedId })}>
              Generate summary
            </button>
          </div>
        )}
        {/* room so the newest answer can sit near the top while I read it */}
        <div className="h-[30vh]" aria-hidden />
      </div>

      {!pinned && (
        <button className="chip absolute bottom-[68px] left-1/2 -translate-x-1/2 shadow-[var(--shadow)]" onClick={jumpToLatest}>
          <IconDown width={14} height={14} /> Jump to latest
        </button>
      )}
      <AskBox />
      <style>{`:root{--answer-size:${fontSize}px}`}</style>
    </div>
  )
}

function Line({ t }: { t: TranscriptEntry }) {
  const me = t.speaker === 'me'
  return (
    <p className={`fade-in m-0 mb-1.5 flex gap-2.5 text-[13.5px] leading-snug ${me ? 'text-muted' : 'text-text'}`}>
      <span className={`mt-[1px] w-9 shrink-0 text-[10.5px] font-semibold tracking-wider uppercase ${me ? 'text-me' : 'text-signal'}`}>{me ? 'You' : 'Them'}</span>
      <span className="min-w-0">
        {t.text}
        {t.offAi && <span className="ml-2 text-[11px] text-faint">not sent to AI</span>}
      </span>
    </p>
  )
}

/** One transcript line in the overlay: who's talking as a small badge, the words in a bubble. */
function LineBubble({ t }: { t: TranscriptEntry }) {
  const me = t.speaker === 'me'
  const Icon = me ? IconMic : IconEar
  return (
    <div className="fade-in flex shrink-0 items-start gap-2">
      <span data-solid className={`bubble-badge ${me ? 'text-me' : 'text-signal'}`} title={me ? 'You' : 'Interviewer'}>
        <Icon width={14} height={14} />
      </span>
      <p data-solid className={`bubble m-0 max-w-[86%] px-3 py-1.5 text-[13.5px] leading-snug ${me || t.offAi ? 'text-muted' : 'text-text'} ${t.offAi ? 'border-dashed' : ''}`}>
        {t.text}
        {t.offAi && <span className="ml-2 text-[11px] whitespace-nowrap text-faint">not sent to AI</span>}
      </p>
    </div>
  )
}

function ListeningHint() {
  const settings = useStore((s) => s.settings)
  return (
    <p data-solid className="bubble fade-in m-0 self-start px-3 py-1.5 text-[12.5px] text-muted">
      {settings?.autoMode ? 'Listening. Answers appear here as soon as the interviewer asks something.' : 'Listening. Press Ctrl+Enter or Answer now to answer the latest question.'}
    </p>
  )
}

function AnswerCard({ a, latest, overlay = false }: { a: UiAnswer; latest: boolean; overlay?: boolean }) {
  const screen = a.kind === 'screen' || a.kind === 'snip'
  const replaced = a.error === 'Replaced by a newer question.'
  const tag = screen ? (a.kind === 'screen' ? 'Screenshot' : 'Snip') : a.kind === 'auto' ? 'Say this' : 'Answer'
  return (
    <article
      data-answer={a.id}
      data-solid
      className={`fade-in relative overflow-hidden py-3.5 pr-4 pl-5 ${overlay ? `bubble my-1 shrink-0 ${latest && !replaced ? 'border-signal/50' : ''}` : `my-3 rounded-2xl border ${latest && !replaced ? 'border-line-strong bg-raised' : 'border-line bg-raised/50'}`} ${replaced ? 'opacity-50' : ''}`}
    >
      {latest && !replaced && <span className="absolute top-3 bottom-3 left-0 w-[3px] rounded-r-full bg-signal" aria-hidden />}
      <p className="m-0 mb-2 text-[12px] leading-snug text-muted">
        <span className="mr-1 rounded-full bg-signal-soft px-2 py-0.5 text-[11px] font-semibold text-signal">{tag}</span> {clock(a.ts)}
        {(!screen || a.kind === 'snip') && a.question && a.question !== 'Screen snip' ? ` · ${a.question}` : ''}
      </p>
      {screen && a.imageDataUrl && (
        <details className="mb-2">
          <summary className="cursor-pointer text-[12px] text-faint">Show image</summary>
          <img src={a.imageDataUrl} alt="Captured screen" className="mt-2 w-full rounded-md border border-line" />
        </details>
      )}
      {replaced ? (
        <p className="m-0 text-[13px] text-faint">Skipped: a newer question came in.</p>
      ) : screen ? (
        <>
          {a.text ? <Markdown text={a.text} /> : !a.error && <p className="m-0 text-[13px] text-muted">Reading the screen…</p>}
          {!a.done && a.text && <span className="caret" />}
        </>
      ) : (
        <div className={latest ? 'reading whitespace-pre-wrap' : 'whitespace-pre-wrap text-[15px] leading-relaxed'}>
          {a.text || (!a.done && <span className="text-[13px] text-muted">Thinking…</span>)}
          {!a.done && a.text && <span className="caret" />}
        </div>
      )}
      {a.error && !replaced && <p className="m-0 mt-2 text-[13px] text-danger">{a.error}</p>}
    </article>
  )
}

function EmptyState({ recording }: { recording: boolean }) {
  const settings = useStore((s) => s.settings)
  const sc = settings?.shortcuts
  return (
    <div className="mx-auto mt-10 max-w-[600px] text-balance space-y-2 text-center text-[13px] leading-relaxed text-faint">
      <p className="m-0 text-[15px] text-muted">
        {recording
          ? settings?.autoMode
            ? 'Listening. The conversation and your answers appear here.'
            : 'Listening. Press Ctrl+Enter to answer the latest question.'
          : 'Press Start interview. The conversation, your answers and screen solutions all appear here.'}
      </p>
      <p className="m-0">
        Coding problem? {sc?.screenshot ?? 'Ctrl+Shift+U'} solves the whole screen, {sc?.snip ?? 'Ctrl+Shift+S'} a part of it.
      </p>
      {!settings?.resumeText && <p className="m-0">Add your resume in Settings so answers are about you.</p>}
    </div>
  )
}

/** Shown above the feed after a snip, until I analyze or discard it. */
function SnipPrompt() {
  const snip = useStore((s) => s.snip)
  const [question, setQuestion] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (snip) {
      setQuestion('')
      box.current?.focus()
    }
  }, [snip])
  if (!snip) return null
  const analyze = () => {
    setState({ snip: null })
    void window.speaky.screen.analyzeSnip(question)
  }
  return (
    <div data-solid className="fade-in m-3 mb-0 rounded-2xl border border-signal bg-raised p-3 [.overlay_&]:m-0 [.overlay_&]:bg-bar">
      <img src={snip} alt="Selected region" className="max-h-36 w-full rounded-md border border-line object-contain" />
      <textarea
        ref={box}
        className="field mt-2"
        rows={2}
        value={question}
        placeholder="Ask about this snip (optional), then press Enter"
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            analyze()
          }
        }}
      />
      <div className="mt-2 flex justify-end gap-2">
        <button
          className="btn btn-ghost"
          onClick={() => {
            setState({ snip: null })
            void window.speaky.screen.discardSnip()
          }}
        >
          Discard
        </button>
        <button className="btn btn-primary" onClick={analyze}>
          Analyze
        </button>
      </div>
    </div>
  )
}

/** Type a question and get an answer, any time (during a session it also uses the conversation). */
function AskBox({ overlay = false }: { overlay?: boolean }) {
  const [text, setText] = useState('')
  const rec = useStore((s) => s.status.recording)
  const send = () => {
    const q = text.trim()
    if (!q) return
    setText('')
    void window.speaky.session.ask(q)
  }
  return (
    <div className={overlay ? 'shrink-0' : 'shrink-0 border-t border-line px-3 py-2.5'}>
      <div data-solid className={`flex items-center gap-2 rounded-full border py-1 pr-1 pl-4 focus-within:border-signal ${overlay ? 'bubble rounded-full' : 'border-line bg-sunken'}`}>
        <input
          className="ask-input min-w-0 flex-1 border-0 bg-transparent text-[13.5px] text-text placeholder:text-faint"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
          placeholder={rec ? 'Type a question the interviewer asked…' : 'Type a question to get an answer…'}
          aria-label="Type a question"
        />
        <span className="kbd max-[640px]:hidden">Enter</span>
        <button className="chip chip-primary" data-icon disabled={!text.trim()} onClick={send} title="Answer this">
          <IconSend width={15} height={15} />
        </button>
      </div>
    </div>
  )
}
