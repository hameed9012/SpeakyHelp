import { useState } from 'react'

const KEYMAP: Record<string, string> = {
  ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc',
  '+': 'Plus', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Home: 'Home', End: 'End',
  PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert'
}

/** KeyboardEvent → Electron accelerator ("Ctrl+Shift+U"), or null while only modifiers are held. */
export function toAccelerator(e: { key: string; code: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey: boolean }): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null
  let key = KEYMAP[e.key]
  if (!key) {
    if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3)
    else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5)
    else if (/^F\d{1,2}$/.test(e.key)) key = e.key
    else if (e.key.length === 1) key = e.key.toUpperCase()
    else return null
  }
  const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean)
  if (mods.length === 0 && !/^F\d/.test(key)) return null // require a modifier for global shortcuts
  return [...mods, key].join('+')
}

export function ShortcutInput({ value, ok, onChange }: { value: string; ok: boolean; onChange: (v: string) => void }) {
  const [recording, setRecording] = useState(false)
  return (
    <button
      className={`btn h-8 min-w-36 justify-between font-mono text-[12px] ${recording ? 'border-signal text-signal' : ''} ${!ok ? 'border-danger' : ''}`}
      onClick={() => setRecording(true)}
      onBlur={() => setRecording(false)}
      onKeyDown={(e) => {
        if (!recording) return
        e.preventDefault()
        if (e.key === 'Escape') return setRecording(false)
        const acc = toAccelerator(e)
        if (acc) {
          onChange(acc)
          setRecording(false)
        }
      }}
      title={ok ? 'Click, then press the new key combination' : 'Another app is already using this shortcut'}
    >
      {recording ? 'Press keys…' : value}
      {!ok && !recording && <span className="text-danger">in use</span>}
    </button>
  )
}
