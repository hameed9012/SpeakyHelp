import { useEffect, useRef, useState, type ReactNode } from 'react'
import { setState, showError, updateSettings, useStore } from '../store'
import { listMics } from '../audio'
import { ANSWER_LANGUAGES, CODING_LANGUAGES, DEFAULT_MODELS, DEFAULT_SHORTCUTS } from '../../../shared/config'
import type { ShortcutAction } from '../../../shared/types'
import { ShortcutInput } from '../components/ShortcutInput'
import { IconChevron } from '../components/Icons'

/** A numbered step that folds open, so the page reads as a short checklist instead of a wall of fields. */
export function Section({ n, title, hint, open: initiallyOpen = false, children }: { n: number; title: string; hint?: string; open?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initiallyOpen)
  return (
    <section className="mx-4 my-3 rounded-2xl border border-line bg-raised/40">
      <button className="flex w-full items-center gap-3.5 border-0 bg-transparent px-4 py-3.5 text-left text-text" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-[12px] ${open ? 'border-signal text-signal' : 'border-line-strong text-muted'}`}>{n}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{title}</span>
          {hint && <span className="block text-[12px] text-faint">{hint}</span>}
        </span>
        <span className={`chip h-7 min-w-7 transition-transform ${open ? 'rotate-180' : ''}`} data-icon aria-hidden>
          <IconChevron width={14} height={14} />
        </span>
      </button>
      {open && <div className="fade-in space-y-3.5 border-t border-line px-4 py-4">{children}</div>}
    </section>
  )
}

/** two-choice switch, e.g. Paragraphs | Bullet points */
function Choice<T extends string>({ label, hint, value, options, onChange }: { label: string; hint?: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div>
      <span className="mb-1 block text-[13px] text-muted">{label}</span>
      <div className="seg" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} aria-pressed={value === v} onClick={() => value !== v && onChange(v)}>
            {text}
          </button>
        ))}
      </div>
      {hint && <span className="mt-1 block text-[12px] text-faint">{hint}</span>}
    </div>
  )
}

export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12px] text-faint">{hint}</span>}
    </label>
  )
}

export function ApiKeyBlock({ compact = false }: { compact?: boolean }) {
  const has = useStore((s) => s.settings?.hasApiKey ?? false)
  const [key, setKey] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    setMsg(null)
    const test = await window.speaky.settings.testApiKey(key.trim())
    if (!test.ok) {
      setMsg({ ok: false, text: test.error ?? 'Key did not work.' })
      setBusy(false)
      return
    }
    const r = await window.speaky.settings.setApiKey(key.trim())
    setBusy(false)
    if (!r.ok) return setMsg({ ok: false, text: r.error ?? 'Could not save.' })
    setKey('')
    setMsg({ ok: true, text: 'Key works and is saved, encrypted on this PC.' })
    setState({ settings: await window.speaky.settings.get() })
  }

  const test = async () => {
    setBusy(true)
    const r = await window.speaky.settings.testApiKey()
    setBusy(false)
    setMsg(r.ok ? { ok: true, text: 'Key works.' } : { ok: false, text: r.error ?? 'Key did not work.' })
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          className="field font-mono"
          type="password"
          placeholder={has ? 'A key is saved. Paste a new one to replace it' : 'Paste your Gemini API key'}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && key.trim() && void save()}
          spellCheck={false}
          autoComplete="off"
        />
        <button className="btn btn-primary" disabled={!key.trim() || busy} onClick={() => void save()}>
          Save
        </button>
      </div>
      <div className="flex items-center gap-2">
        {has && (
          <button className="btn" disabled={busy} onClick={() => void test()}>
            Test key
          </button>
        )}
        {has && !compact && (
          <button
            className="btn btn-ghost"
            onClick={async () => {
              await window.speaky.settings.clearApiKey()
              setState({ settings: await window.speaky.settings.get() })
              setMsg(null)
            }}
          >
            Remove
          </button>
        )}
        {busy && <span className="text-[12px] text-muted">Checking…</span>}
      </div>
      {msg && <p className={`m-0 text-[12px] ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}
      <p className="m-0 text-[12px] text-faint">
        Get a free key at{' '}
        <a className="text-signal underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
          aistudio.google.com/apikey
        </a>
        .
      </p>
    </div>
  )
}

export function ResumeBlock() {
  const s = useStore((st) => st.settings)
  const [resume, setResume] = useState(s?.resumeText ?? '')
  useEffect(() => setResume(s?.resumeText ?? ''), [s?.resumeText])
  const upload = async () => {
    const r = await window.speaky.settings.importResume()
    if (r.ok) setState({ settings: await window.speaky.settings.get() })
    else if (r.error) showError(r.error)
  }
  return (
    <Row label="Resume / CV" hint={s?.resumeFileName ? `Loaded from ${s.resumeFileName}. You can edit the text.` : 'Upload a PDF or DOCX, or paste the text.'}>
      <div className="mb-2 flex gap-2">
        <button className="btn" onClick={() => void upload()}>
          Upload PDF or DOCX
        </button>
      </div>
      <textarea className="field" rows={5} value={resume} onChange={(e) => setResume(e.target.value)} onBlur={() => resume !== s?.resumeText && void updateSettings({ resumeText: resume })} placeholder="Paste your resume text" />
    </Row>
  )
}

function TextSetting({ field, label, hint, rows = 4 }: { field: 'jobDescription' | 'notes'; label: string; hint?: string; rows?: number }) {
  const value = useStore((st) => st.settings?.[field] ?? '')
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return (
    <Row label={label} hint={hint}>
      <textarea className="field" rows={rows} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && void updateSettings({ [field]: v })} />
    </Row>
  )
}

const SHORTCUT_LABELS: Record<ShortcutAction, string> = {
  toggle: 'Show / collapse panel',
  answer: 'Answer now (active during a session)',
  screenshot: 'Screenshot and solve',
  snip: 'Snip a region'
}

export function ShortcutList({ editable }: { editable: boolean }) {
  const s = useStore((st) => st.settings)
  if (!s) return null
  return (
    <div className="space-y-2">
      {(Object.keys(SHORTCUT_LABELS) as ShortcutAction[]).map((a) => {
        const ok = s.shortcutStatus.find((x) => x.action === a)?.ok ?? true
        return (
          <div key={a} className="flex items-center justify-between gap-3">
            <span className="text-[13px]">{SHORTCUT_LABELS[a]}</span>
            {editable ? (
              <ShortcutInput value={s.shortcuts[a]} ok={ok} onChange={(v) => void updateSettings({ shortcuts: { ...s.shortcuts, [a]: v } })} />
            ) : (
              <kbd className="rounded-md border border-line bg-sunken px-2 py-1 font-mono text-[12px]">{s.shortcuts[a]}</kbd>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function SettingsView({ intro }: { intro?: ReactNode }) {
  const s = useStore((st) => st.settings)
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  const opacitySaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    void listMics().then(setMics)
  }, [])
  if (!s) return null

  return (
    <div className="scroll h-full pb-2">
      {intro}
      <Section n={1} title="Interview setup" hint="The role you're interviewing for" open>
        <TextSetting field="jobDescription" label="Job description" hint="Paste the posting so answers match the role." />
        <TextSetting field="notes" label="Extra notes" hint="Things not on your CV: projects, stories, why this company, salary range." rows={3} />
      </Section>

      <Section n={2} title="Documents" hint={s.resumeFileName ? `Resume: ${s.resumeFileName}` : 'Your resume, so answers are about you'} open={!s.resumeText}>
        <ResumeBlock />
      </Section>

      <Section n={3} title="Answers" hint={`Auto Mode ${s.autoMode ? 'on' : 'off'} · ${s.answerLanguage} · coding in ${s.codingLanguage}`}>
        <label className="flex items-center justify-between gap-3">
          <span className="text-[13px]">
            Auto Mode
            <span className="block text-[12px] text-faint">Answer as soon as the interviewer finishes a question.</span>
          </span>
          <input type="checkbox" className="h-4 w-4 accent-[var(--signal)]" checked={s.autoMode} onChange={(e) => void updateSettings({ autoMode: e.target.checked })} />
        </label>
        <Choice
          label="Auto answers"
          hint="Paragraphs read naturally out loud. Bullet points are quicker to glance at and put into your own words."
          value={s.autoStyle}
          options={[
            ['full', 'Paragraphs'],
            ['points', 'Bullet points']
          ]}
          onChange={(v) => void updateSettings({ autoStyle: v })}
        />
        <Row label="Manual answer style (Ctrl+Enter)">
          <select className="field" value={s.manualStyle} onChange={(e) => void updateSettings({ manualStyle: e.target.value as 'full' | 'points' })}>
            <option value="full">Full answer</option>
            <option value="points">Talking points</option>
          </select>
        </Row>
        <Row label="AI answer language" hint="The language answers and screenshot explanations are written in. Code stays code.">
          <select className="field" value={s.answerLanguage} onChange={(e) => void updateSettings({ answerLanguage: e.target.value })}>
            {(ANSWER_LANGUAGES as readonly string[]).includes(s.answerLanguage) ? null : <option>{s.answerLanguage}</option>}
            {ANSWER_LANGUAGES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </Row>
        <Choice
          label="Screenshot answers"
          hint="Quality thinks the problem through before answering. Faster starts writing sooner and keeps the explanation short."
          value={s.screenshotMode}
          options={[
            ['quality', 'Quality'],
            ['fast', 'Faster']
          ]}
          onChange={(v) => void updateSettings({ screenshotMode: v })}
        />
        <label className="flex items-center justify-between gap-3">
          <span className="text-[13px]">
            Skip noise
            <span className="block text-[12px] text-faint">Don't answer "um", "hmm" or background noise, and leave filler words out of what the AI reads. The saved transcript keeps every word.</span>
          </span>
          <input type="checkbox" className="h-4 w-4 accent-[var(--signal)]" checked={s.skipNoise} onChange={(e) => void updateSettings({ skipNoise: e.target.checked })} />
        </label>
        <Row label="Coding language">
          <select className="field" value={s.codingLanguage} onChange={(e) => void updateSettings({ codingLanguage: e.target.value })}>
            {CODING_LANGUAGES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </Row>
      </Section>

      <Section n={4} title="Audio and look" hint="Microphone, theme, text size, transparency">
        <Row label="Microphone" hint="The interviewer is captured from your PC's speaker output automatically. Use headphones so your mic doesn't pick them up.">
          <select className="field" value={s.micDeviceId} onChange={(e) => void updateSettings({ micDeviceId: e.target.value })}>
            <option value="default">System default</option>
            {mics
              .filter((m) => m.deviceId !== 'default' && m.deviceId !== 'communications')
              .map((m) => (
                <option key={m.deviceId} value={m.deviceId}>
                  {m.label || 'Microphone'}
                </option>
              ))}
          </select>
        </Row>
        <Row label="Theme">
          <select className="field" value={s.theme} onChange={(e) => void updateSettings({ theme: e.target.value as 'dark' | 'light' })}>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </Row>
        <Row label={`Answer text size: ${s.fontSize}px`}>
          <input type="range" min={14} max={32} value={s.fontSize} className="w-full accent-[var(--signal)]" onChange={(e) => void updateSettings({ fontSize: Number(e.target.value) })} />
        </Row>
        <Row label={`Panel opacity: ${Math.round(s.opacity * 100)}%`}>
          <input
            type="range"
            min={30}
            max={100}
            value={Math.round(s.opacity * 100)}
            className="w-full accent-[var(--signal)]"
            onChange={(e) => {
              const v = Number(e.target.value) / 100
              window.speaky.win.setOpacity(v)
              setState({ settings: { ...s, opacity: v } })
              // Save once the slider settles, whether it was moved by mouse, touch or keyboard.
              if (opacitySaveTimer.current) clearTimeout(opacitySaveTimer.current)
              opacitySaveTimer.current = setTimeout(() => void window.speaky.settings.set({ opacity: v }), 300)
            }}
          />
        </Row>
      </Section>

      <Section n={5} title="Shortcuts" hint="Global keys that work while you're in the call">
        <ShortcutList editable />
        <button className="btn btn-ghost" onClick={() => void updateSettings({ shortcuts: { ...DEFAULT_SHORTCUTS } })}>
          Reset to defaults
        </button>
      </Section>

      <Section n={6} title="Gemini and advanced" hint={s.hasApiKey ? 'API key saved' : 'Add your API key to start'} open={!s.hasApiKey}>
        <div>
          <span className="mb-1 block text-[13px] text-muted">Gemini API key</span>
          <ApiKeyBlock />
        </div>
        {(['live', 'text', 'vision'] as const).map((k) => (
          <Row key={k} label={{ live: 'Live transcription model', text: 'Answer model', vision: 'Screenshot model' }[k]} hint={{ live: 'Turns speech into text. Only models that can transcribe live are listed.', text: 'Writes your spoken answers. Lighter models answer faster.', vision: 'Reads screenshots and snips.' }[k]}>
            <ModelInput k={k} />
          </Row>
        ))}
        <div className="flex gap-2">
          <button className="btn" onClick={() => void updateSettings({ onboarded: false })}>
            Show welcome again
          </button>
          <button className="btn btn-ghost" onClick={() => window.speaky.win.openDevTools()}>
            Developer tools
          </button>
        </div>
      </Section>

      <div className="flex items-center justify-between px-5 py-3">
        <span className="text-[12px] text-faint">SpeakyHelp 1.0</span>
        <button className="btn btn-ghost text-danger" onClick={() => window.speaky.win.close()}>
          Quit SpeakyHelp
        </button>
      </div>
    </div>
  )
}

type ModelInfo = { id: string; displayName: string; actions: string[] }
// one request per app run, shared by the three dropdowns
let modelList: Promise<{ ok: boolean; models?: ModelInfo[]; error?: string }> | null = null
const loadModels = (fresh = false) => {
  if (!modelList || fresh) modelList = window.speaky.settings.listModels()
  return modelList
}
/** shown when the list can't be fetched (no key yet, offline) */
const KNOWN_MODELS: Record<'live' | 'text' | 'vision', string[]> = {
  live: ['gemini-transcribe-live-1', 'gemini-4-live'],
  text: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.8-flash'],
  vision: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.8-flash']
}
const NOT_FOR_TEXT = /embedding|tts|image|live|transcribe|aqa|audio|robotics|computer-use|customtools/i
/** speech models that don't fit transcription (they translate, or drive robots) */
const NOT_FOR_LIVE = /translate|robotics/i

/** Pick from the models this key can actually use (fetched from Gemini), not a typed name. */
export function ModelInput({ k }: { k: 'live' | 'text' | 'vision' }) {
  const models = useStore((st) => st.settings?.models)
  const hasKey = useStore((st) => st.settings?.hasApiKey ?? false)
  const [list, setList] = useState<ModelInfo[] | null>(null)
  const [note, setNote] = useState<string | null>(null)
  useEffect(() => {
    if (!hasKey) return
    let live = true
    void loadModels().then((r) => {
      if (!live) return
      if (r.ok && r.models) setList(r.models)
      else setNote(r.error ?? 'Could not load the model list.')
    })
    return () => {
      live = false
    }
  }, [hasKey])
  if (!models) return null

  const fetched = list
    ?.filter((m) => (k === 'live' ? m.actions.includes('bidiGenerateContent') && !NOT_FOR_LIVE.test(m.id) : m.actions.includes('generateContent') && !NOT_FOR_TEXT.test(m.id)))
    .map((m) => ({ id: m.id, label: m.displayName && m.displayName !== m.id ? `${m.displayName} (${m.id})` : m.id }))
  const options = fetched?.length ? fetched : KNOWN_MODELS[k].map((id) => ({ id, label: id }))
  // the saved choice always appears, even if Google no longer lists it
  if (!options.some((o) => o.id === models[k])) options.unshift({ id: models[k], label: `${models[k]} (not in your list)` })
  options.sort((a, b) => (a.id === DEFAULT_MODELS[k] ? -1 : b.id === DEFAULT_MODELS[k] ? 1 : a.id.localeCompare(b.id)))

  return (
    <>
      <select
        className="field"
        value={models[k]}
        onChange={(e) => void updateSettings({ models: { ...models, [k]: e.target.value }, ...(k === 'live' ? { liveModelChosen: true } : {}) })}
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
            {o.id === DEFAULT_MODELS[k] ? '  (recommended)' : ''}
          </option>
        ))}
      </select>
      {note && <span className="mt-1 block text-[12px] text-faint">{note} Showing the usual models instead.</span>}
    </>
  )
}
