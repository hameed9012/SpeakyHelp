import { useEffect, useState } from 'react'
import { setState, showError, useStore } from '../store'
import { Markdown } from '../components/Markdown'
import { IconBack } from '../components/Icons'
import type { HistoryDetail, SessionListItem } from '../../../shared/types'

const when = (ts: number) => new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
const hm = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const duration = (a: number, b?: number) => (b ? `${Math.max(1, Math.round((b - a) / 60000))} min` : 'unfinished')

export function HistoryView() {
  const openId = useStore((s) => s.historyOpenId)
  const [items, setItems] = useState<SessionListItem[]>([])
  const [query, setQuery] = useState('')

  useEffect(() => {
    const t = setTimeout(() => void window.speaky.history.list(query).then(setItems), 150)
    return () => clearTimeout(t)
  }, [query, openId])

  if (openId) return <SessionDetail id={openId} />

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-line p-3">
        <input className="field" placeholder="Search transcripts and answers" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="scroll min-h-0 flex-1">
        {items.length === 0 && <p className="mt-6 text-center text-[13px] text-faint">{query ? 'No sessions match.' : 'Past sessions appear here.'}</p>}
        {items.map((it) => (
          <button key={it.id} className="block w-full border-b border-line px-4 py-3 text-left hover:bg-raised focus-visible:bg-raised" onClick={() => setState({ historyOpenId: it.id })}>
            <span className="block text-[14px] font-medium">{it.title}</span>
            <span className="mt-0.5 block text-[12px] text-muted">
              {when(it.startedAt)}, {duration(it.startedAt, it.endedAt)}, {it.questionCount} {it.questionCount === 1 ? 'suggestion' : 'suggestions'}
            </span>
            {it.preview && <span className="mt-1 block truncate text-[12px] text-faint">{it.preview}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

function SessionDetail({ id }: { id: string }) {
  const [detail, setDetail] = useState<HistoryDetail | null>(null)
  const [summary, setSummary] = useState('')
  const [summarizing, setSummarizing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [view, setView] = useState<'transcript' | 'answers'>('transcript')

  useEffect(() => {
    void window.speaky.history.get(id).then((d) => {
      setDetail(d)
      setSummary(d?.session.summary ?? '')
    })
  }, [id])

  useEffect(
    () =>
      window.speaky.on.stream((e) => {
        if (e.streamId !== `summary:${id}`) return
        if (e.delta) setSummary((s) => s + e.delta)
        if (e.done) setSummarizing(false)
        if (e.error) showError(e.error)
      }),
    [id]
  )

  if (!detail) return <p className="p-4 text-[13px] text-muted">Loading…</p>
  const s = detail.session

  const summarize = async () => {
    setSummary('')
    setSummarizing(true)
    try {
      await window.speaky.history.summarize(id)
    } catch {
      setSummarizing(false)
    }
  }

  const exportAs = async (f: 'md' | 'txt') => {
    const r = await window.speaky.history.exportAs(id, f)
    if (r.ok) showError(`Exported to ${r.path}`)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1 border-b border-line px-2 py-2">
        <button className="btn btn-ghost icon-btn" title="Back to history" onClick={() => setState({ historyOpenId: null })}>
          <IconBack />
        </button>
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-[14px] font-medium">{s.title}</p>
          <p className="m-0 text-[12px] text-muted">
            {when(s.startedAt)}, {duration(s.startedAt, s.endedAt)}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-b border-line px-3 py-2">
        <button className="btn btn-primary" disabled={summarizing} onClick={() => void summarize()}>
          {summarizing ? 'Summarizing…' : summary ? 'Regenerate summary' : 'Generate summary'}
        </button>
        <button className="btn" onClick={() => void exportAs('md')}>
          Export .md
        </button>
        <button className="btn" onClick={() => void exportAs('txt')}>
          Export .txt
        </button>
        <div className="flex-1" />
        {confirmDelete ? (
          <>
            <button
              className="btn btn-danger"
              onClick={async () => {
                await window.speaky.history.remove(id)
                setState({ historyOpenId: null })
              }}
            >
              Delete for good
            </button>
            <button className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
          </>
        ) : (
          <button className="btn btn-ghost" onClick={() => setConfirmDelete(true)}>
            Delete
          </button>
        )}
      </div>

      <div className="scroll min-h-0 flex-1 px-4 py-3">
        {(summary || summarizing) && (
          <div className="mb-4 rounded-lg border border-line bg-raised p-3">
            {summary ? <Markdown text={summary} /> : <p className="m-0 text-[13px] text-muted">Reading the interview…</p>}
          </div>
        )}
        <div className="mb-3 flex gap-1" role="tablist">
          {(['transcript', 'answers'] as const).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} className={`btn h-7 px-2.5 text-[12px] ${view === v ? 'border-signal text-signal' : 'btn-ghost'}`} onClick={() => setView(v)}>
              {v === 'transcript' ? `Transcript (${s.transcript.length})` : `AI suggestions (${s.answers.length})`}
            </button>
          ))}
        </div>
        {view === 'transcript' ? (
          <div className="selectable space-y-3">
            {s.transcript.length === 0 && <p className="text-[13px] text-faint">No transcript.</p>}
            {s.transcript.map((t) => (
              <div key={t.id}>
                <div className="text-[12px]">
                  <span className={t.speaker === 'me' ? 'font-semibold text-me' : 'font-semibold text-signal'}>{t.speaker === 'me' ? 'Me' : 'Interviewer'}</span>
                  <span className="ml-2 font-mono text-faint">{hm(t.ts)}</span>
                </div>
                <p className="m-0 text-[14px] leading-relaxed">{t.text}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {s.answers.length === 0 && <p className="text-[13px] text-faint">No AI suggestions.</p>}
            {s.answers.map((a) => (
              <details key={a.id} className="rounded-lg border border-line bg-raised px-3 py-2">
                <summary className="cursor-pointer text-[13px] text-muted">
                  {hm(a.ts)} · {a.question}
                </summary>
                {a.image && detail.images[a.image] && <img src={detail.images[a.image]} alt="Screenshot" className="mt-2 w-full rounded-md border border-line" />}
                <div className="mt-2">{a.kind === 'screen' || a.kind === 'snip' ? <Markdown text={a.text} /> : <p className="selectable m-0 whitespace-pre-wrap text-[14px] leading-relaxed">{a.text}</p>}</div>
              </details>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
