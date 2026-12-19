import { setState, useStore } from '../store'
import { useElapsed } from './CommandBar'
import { IconChevron, IconGear, IconHistory, IconPlay, IconStop } from './Icons'
import { requestStartInterview, stopSession } from '../actions'

/** open the full bar first, then whatever the pill button was for */
async function expandThen(patch: Parameters<typeof setState>[0]): Promise<void> {
  await window.speaky.win.toggleCollapse()
  setState(patch)
}

/** The window shrunk to a pill: expand, the session dot, start or stop, history and the gear. */
export function Pill() {
  const status = useStore((s) => s.status)
  const latest = useStore((s) => s.answers.find((a) => a.kind === 'auto' || a.kind === 'manual'))
  const elapsed = useElapsed(status.startedAt)
  const busy = latest && !latest.done
  const rec = status.recording
  return (
    <div className="capsule drag fixed inset-0.5 flex items-center gap-1.5 overflow-hidden px-2">
      <button className="chip h-8 min-w-8" data-icon title="Expand (Ctrl+Shift+Space)" onClick={() => void window.speaky.win.toggleCollapse()}>
        <IconChevron width={15} height={15} />
      </button>
      <span className="live-dot" data-on={rec} title={busy ? 'Answering…' : rec ? 'Listening' : 'Not recording'} />
      {rec && <span className="font-mono text-[12px] tabular-nums text-muted">{elapsed}</span>}
      <div className="flex flex-1 justify-center">
        {rec ? (
          <button className="chip chip-stop" onClick={() => void stopSession()} title="Stop session">
            <IconStop width={11} height={11} /> Stop
          </button>
        ) : (
          <button className="chip chip-primary" onClick={() => void expandThen({}).then(requestStartInterview)} title="Start interview">
            <IconPlay width={11} height={11} /> Start
          </button>
        )}
      </div>
      <button className="chip h-8 min-w-8" data-icon title="Session history" onClick={() => void expandThen({ panel: 'history', historyOpenId: null })}>
        <IconHistory width={15} height={15} />
      </button>
      <button className="chip h-8 min-w-8" data-icon title="Settings menu" onClick={() => void expandThen({ menuOpen: true })}>
        <IconGear width={15} height={15} />
      </button>
    </div>
  )
}
