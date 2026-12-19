import { useRef, type ReactNode } from 'react'
import { getState, setState, updateSettings, useStore } from '../store'

function Toggle({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-2.5">
      <span className="min-w-0">
        <span className="block text-[13px]">{label}</span>
        {hint && <span className="block text-[11.5px] leading-snug text-faint">{hint}</span>}
      </span>
      <button className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
    </div>
  )
}

function Group({ children }: { children: ReactNode }) {
  return <div className="border-b border-line py-1.5 last:border-b-0">{children}</div>
}

/**
 * The gear: window controls you may want at any time. The full settings sheet is one item away,
 * and only between interviews, so a call never jumps back to the big settings page.
 */
export function QuickMenu({ onClose }: { onClose: () => void }) {
  const s = useStore((st) => st.settings)
  const clickThrough = useStore((st) => st.clickThrough)
  const inCall = useStore((st) => st.status.recording && st.status.mode === 'interview')
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  if (!s) return null

  // the slider is transparency, so it runs the other way from window opacity
  const transparency = Math.round((1 - s.opacity) * 100)
  const setTransparency = (t: number) => {
    const v = Math.round(100 - t) / 100
    window.speaky.win.setOpacity(v)
    setState({ settings: { ...s, opacity: v } })
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => void window.speaky.settings.set({ opacity: v }), 300)
  }

  const setClickThrough = (on: boolean) => {
    setState({ clickThrough: on })
    window.speaky.win.setClickThrough(on)
  }

  const item = 'block w-full border-0 bg-transparent px-4 py-2.5 text-left text-[13px] text-text hover:bg-raised disabled:opacity-40'
  return (
    <div className="popover no-drag fade-in scroll absolute top-[54px] right-2 max-h-[calc(100vh-62px)] w-[290px]" role="dialog" aria-label="Settings menu">
      <Group>
        <div className="px-4 pt-2 pb-1.5">
          <div className="flex items-center justify-between text-[13px]">
            <span>Transparency</span>
            <span className="font-mono text-[12px] text-muted">{transparency}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={70}
            value={transparency}
            aria-label="Window transparency"
            className="mt-2 w-full accent-[var(--signal)]"
            onChange={(e) => setTransparency(Number(e.target.value))}
          />
        </div>
      </Group>
      <Group>
        <Toggle label="Keep on top" hint="Window stays above your other apps" on={s.alwaysOnTop} onChange={(v) => void updateSettings({ alwaysOnTop: v })} />
        <Toggle label="Click-through" hint="Clicks go to the app underneath. The top bar stays usable." on={clickThrough} onChange={setClickThrough} />
      </Group>
      <Group>
        <button
          className={item}
          disabled={inCall}
          title={inCall ? 'Opens after you stop the interview' : undefined}
          onClick={() => {
            onClose()
            setState({ panel: getState().panel === 'settings' ? null : 'settings' })
          }}
        >
          {inCall ? 'All settings (after the interview)' : 'All settings…'}
        </button>
        <button className="block w-full border-0 bg-transparent px-4 py-2.5 text-left text-[13px] text-danger hover:bg-raised" onClick={() => window.speaky.win.close()}>
          Quit SpeakyHelp
        </button>
      </Group>
    </div>
  )
}
