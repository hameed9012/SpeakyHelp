import { useStore, updateSettings, type UiAnswer } from '../store'
import { answerNow } from '../actions'
import { IconBolt } from '../components/Icons'

const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function AnswerText({ a, large }: { a: UiAnswer; large: boolean }) {
  return (
    <div className={large ? 'reading selectable whitespace-pre-wrap' : 'selectable whitespace-pre-wrap text-[14.5px] leading-relaxed'}>
      {a.text}
      {!a.done && <span className="caret" />}
      {a.error && <p className="mt-2 text-[13px] text-danger">{a.error}</p>}
    </div>
  )
}

export function AnswersView() {
  const all = useStore((s) => s.answers)
  const settings = useStore((s) => s.settings)
  const recording = useStore((s) => s.status.recording)
  const answers = all.filter((a) => a.kind === 'auto' || a.kind === 'manual')
  const [latest, ...older] = answers
  const fontSize = settings?.fontSize ?? 19

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <button className="btn btn-primary" onClick={() => void answerNow()} disabled={!recording} title="Answer the latest question (Ctrl+Enter)">
          <IconBolt width={14} height={14} /> Answer now
        </button>
        <span className="text-[12px] text-faint">Ctrl+Enter</span>
        <div className="flex-1" />
        <div className="flex items-center gap-1" aria-label="Answer text size">
          <button className="btn btn-ghost icon-btn h-7 w-7 text-[12px]" onClick={() => void updateSettings({ fontSize: Math.max(14, fontSize - 1) })} title="Smaller text">
            A−
          </button>
          <span className="w-6 text-center font-mono text-[12px] text-muted">{fontSize}</span>
          <button className="btn btn-ghost icon-btn h-7 w-7 text-[14px]" onClick={() => void updateSettings({ fontSize: Math.min(32, fontSize + 1) })} title="Larger text">
            A+
          </button>
        </div>
      </div>

      <div className="scroll min-h-0 flex-1 px-4 py-4">
        {!latest && (
          <div className="mt-6 text-center text-[13px] leading-relaxed text-faint">
            <p className="m-0">{settings?.autoMode ? 'Auto Mode is on. Answers appear here as soon as the interviewer finishes a question.' : 'Auto Mode is off. Press Ctrl+Enter to answer the latest question.'}</p>
            {!settings?.resumeText && <p className="mt-2">Add your resume in Settings so answers are about you.</p>}
          </div>
        )}
        {latest && (
          <article className="fade-in" key={latest.id}>
            <p className="m-0 mb-2 text-[13px] leading-snug text-muted">
              <span className="text-signal">{latest.kind === 'auto' ? 'Auto' : 'Answer'}</span> · {time(latest.ts)} · {latest.question}
            </p>
            <AnswerText a={latest} large />
          </article>
        )}
        {older.length > 0 && (
          <div className="mt-6 space-y-1.5 border-t border-line pt-3">
            <p className="m-0 mb-1 text-[12px] text-faint">Earlier answers</p>
            {older.map((a) => (
              <details key={a.id} className="rounded-lg border border-line bg-raised px-3 py-2">
                <summary className="cursor-pointer text-[13px] text-muted">
                  {time(a.ts)} · {a.question}
                </summary>
                <div className="mt-2">
                  <AnswerText a={a} large={false} />
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
      <style>{`:root{--answer-size:${fontSize}px}`}</style>
    </div>
  )
}
