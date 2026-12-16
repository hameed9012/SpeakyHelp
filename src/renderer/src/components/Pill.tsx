import { useStore } from '../store'
import { useElapsed } from './TopBar'
import { IconExpand } from './Icons'
import { answerNow } from '../actions'

export function Pill() {
  const status = useStore((s) => s.status)
  const latest = useStore((s) => s.answers.find((a) => a.kind === 'auto' || a.kind === 'manual'))
  const elapsed = useElapsed(status.startedAt)
  const busy = latest && !latest.done
  return (
    <div className="drag flex h-full items-center gap-2.5 rounded-full border border-line-strong bg-panel px-3.5 shadow-[var(--shadow)]">
      <span className="live-dot" data-on={status.recording} />
      <span className="font-mono text-[13px] tabular-nums text-muted">{elapsed}</span>
      <span className="truncate text-[12px] text-muted">{busy ? 'Answering…' : status.recording ? 'Listening' : 'Idle'}</span>
      <div className="flex-1" />
      {status.recording && (
        <button className="btn h-7 px-2 text-[12px]" onClick={() => void answerNow()} title="Answer now (Ctrl+Enter)">
          Answer
        </button>
      )}
      <button className="btn btn-ghost icon-btn h-7 w-7" title="Expand (Ctrl+Shift+Space)" onClick={() => void window.speaky.win.toggleCollapse()}>
        <IconExpand width={14} height={14} />
      </button>
    </div>
  )
}
