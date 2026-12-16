import { useEffect, useState, type ReactNode } from 'react'
import { setState, showError, updateSettings, useStore } from '../store'
import { listMics } from '../audio'
import { CODING_LANGUAGES, DEFAULT_MODELS, DEFAULT_SHORTCUTS } from '../../../shared/config'
import type { ShortcutAction } from '../../../shared/types'
import { ShortcutInput } from '../components/ShortcutInput'

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-4">
      <h2 className="m-0 mb-3 text-[14px] font-semibold">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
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

export function SettingsView() {
  const s = useStore((st) => st.settings)
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  useEffect(() => {
    void listMics().then(setMics)
  }, [])
  if (!s) return null

  return (
    <div className="scroll h-full">
      <Section title="Gemini API key">
        <ApiKeyBlock />
      </Section>

      <Section title="About you">
        <ResumeBlock />
        <TextSetting field="jobDescription" label="Job description" hint="Paste the posting so answers match the role." />
        <TextSetting field="notes" label="Extra notes" hint="Things not on your CV: projects, stories, why this company, salary range." rows={3} />
      </Section>

      <Section title="Answers">
        <label className="flex items-center justify-between gap-3">
          <span className="text-[13px]">
            Auto Mode
            <span className="block text-[12px] text-faint">Answer as soon as the interviewer finishes a question.</span>
          </span>
          <input type="checkbox" className="h-4 w-4 accent-[var(--signal)]" checked={s.autoMode} onChange={(e) => void updateSettings({ autoMode: e.target.checked })} />
        </label>
        <Row label="Manual answer style (Ctrl+Enter)">
          <select className="field" value={s.manualStyle} onChange={(e) => void updateSettings({ manualStyle: e.target.value as 'full' | 'points' })}>
            <option value="full">Full answer</option>
            <option value="points">Talking points</option>
          </select>
        </Row>
        <Row label="Coding language">
          <select className="field" value={s.codingLanguage} onChange={(e) => void updateSettings({ codingLanguage: e.target.value })}>
            {CODING_LANGUAGES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </Row>
      </Section>

      <Section title="Audio">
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
      </Section>

      <Section title="Appearance">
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
            }}
            onPointerUp={(e) => void updateSettings({ opacity: Number((e.target as HTMLInputElement).value) / 100 })}
          />
        </Row>
      </Section>

      <Section title="Shortcuts">
        <ShortcutList editable />
        <button className="btn btn-ghost" onClick={() => void updateSettings({ shortcuts: { ...DEFAULT_SHORTCUTS } })}>
          Reset to defaults
        </button>
      </Section>

      <Section title="Advanced">
        {(['live', 'text', 'vision'] as const).map((k) => (
          <Row key={k} label={{ live: 'Live transcription model', text: 'Answer model', vision: 'Screenshot model' }[k]} hint={`Default: ${DEFAULT_MODELS[k]}`}>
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

      <div className="flex justify-between px-4 py-4">
        <span className="text-[12px] text-faint">SpeakyHelp 1.0</span>
        <button className="btn btn-ghost text-danger" onClick={() => window.speaky.win.close()}>
          Quit SpeakyHelp
        </button>
      </div>
    </div>
  )
}

function ModelInput({ k }: { k: 'live' | 'text' | 'vision' }) {
  const models = useStore((st) => st.settings?.models)
  const [v, setV] = useState(models?.[k] ?? '')
  useEffect(() => setV(models?.[k] ?? ''), [models, k])
  if (!models) return null
  return <input className="field font-mono" value={v} spellCheck={false} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() && v !== models[k] && void updateSettings({ models: { ...models, [k]: v.trim() } })} />
}
