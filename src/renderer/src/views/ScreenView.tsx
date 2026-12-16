import { useEffect, useRef, useState } from 'react'
import { setState, useStore } from '../store'
import { Markdown } from '../components/Markdown'
import { IconScreen, IconSnip } from '../components/Icons'

const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export function ScreenView() {
  const all = useStore((s) => s.answers)
  const snip = useStore((s) => s.snip)
  const lang = useStore((s) => s.settings?.codingLanguage ?? 'Python')
  const shortcuts = useStore((s) => s.settings?.shortcuts)
  const results = all.filter((a) => a.kind === 'screen' || a.kind === 'snip')
  const [question, setQuestion] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (snip) {
      setQuestion('')
      box.current?.focus()
    }
  }, [snip])

  const analyze = () => {
    setState({ snip: null })
    void window.speaky.screen.analyzeSnip(question)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <button className="btn" onClick={() => void window.speaky.screen.capture()}>
          <IconScreen width={14} height={14} /> Screenshot
        </button>
        <button className="btn" onClick={() => void window.speaky.screen.startSnip()}>
          <IconSnip width={14} height={14} /> Snip
        </button>
        <div className="flex-1" />
        <span className="text-[12px] text-faint">Solving in {lang}</span>
      </div>

      <div className="scroll min-h-0 flex-1 px-4 py-3">
        {snip && (
          <div className="fade-in mb-4 rounded-lg border border-signal bg-raised p-3">
            <img src={snip} alt="Selected region" className="max-h-48 w-full rounded-md border border-line object-contain" />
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
        )}

        {results.length === 0 && !snip && (
          <p className="mt-6 text-center text-[13px] leading-relaxed text-faint">
            Open the coding problem, then press {shortcuts?.screenshot ?? 'Ctrl+Shift+U'} for the whole screen or {shortcuts?.snip ?? 'Ctrl+Shift+S'} to snip part of it.
          </p>
        )}

        {results.map((r, i) => (
          <article key={r.id} className={`fade-in ${i > 0 ? 'mt-5 border-t border-line pt-4' : ''}`}>
            <p className="m-0 mb-2 text-[13px] text-muted">
              <span className="text-signal">{r.kind === 'screen' ? 'Screenshot' : 'Snip'}</span> · {time(r.ts)}
              {r.kind === 'snip' && r.question !== 'Screen snip' ? ` · ${r.question}` : ''}
            </p>
            {r.imageDataUrl && (
              <details className="mb-2">
                <summary className="cursor-pointer text-[12px] text-faint">Show image</summary>
                <img src={r.imageDataUrl} alt="Captured screen" className="mt-2 w-full rounded-md border border-line" />
              </details>
            )}
            {r.text ? <Markdown text={r.text} /> : !r.error && <p className="text-[13px] text-muted">Reading the screen…</p>}
            {!r.done && r.text && <span className="caret" />}
            {r.error && <p className="text-[13px] text-danger">{r.error}</p>}
          </article>
        ))}
      </div>
    </div>
  )
}
