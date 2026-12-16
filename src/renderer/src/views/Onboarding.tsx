import { useState } from 'react'
import { updateSettings, useStore } from '../store'
import { ApiKeyBlock, ResumeBlock, ShortcutList } from './SettingsView'

const STEPS = ['Gemini key', 'Your resume', 'Recording notice', 'Shortcuts'] as const

export function Onboarding() {
  const [step, setStep] = useState(0)
  const hasKey = useStore((s) => s.settings?.hasApiKey ?? false)
  const last = step === STEPS.length - 1

  return (
    <div className="absolute inset-0 z-30 flex flex-col rounded-2xl bg-ink">
      <div className="drag border-b border-line px-5 pt-5 pb-4">
        <p className="m-0 text-[12px] text-muted">
          Step {step + 1} of {STEPS.length}
        </p>
        <h1 className="m-0 mt-1 text-[20px] font-semibold">{['Welcome to SpeakyHelp', 'Tell it about you', 'Before every interview', 'Keyboard shortcuts'][step]}</h1>
        <div className="mt-3 flex gap-1">
          {STEPS.map((s, i) => (
            <span key={s} className={`h-0.5 flex-1 rounded ${i <= step ? 'bg-signal' : 'bg-line-strong'}`} />
          ))}
        </div>
      </div>

      <div className="scroll min-h-0 flex-1 px-5 py-4 text-[14px] leading-relaxed">
        {step === 0 && (
          <>
            <p className="mt-0 text-muted">SpeakyHelp listens to your interview, transcribes both sides and writes answers in your voice. It runs on Google Gemini with your own API key.</p>
            <ApiKeyBlock compact />
          </>
        )}
        {step === 1 && (
          <>
            <p className="mt-0 text-muted">Answers only use facts from what you give here. You can change it any time in Settings.</p>
            <ResumeBlock />
          </>
        )}
        {step === 2 && (
          <>
            <p className="mt-0">When you press Start interview, SpeakyHelp shows this notice once:</p>
            <blockquote className="mx-0 my-3 rounded-lg border border-line bg-raised p-3 text-[15px]">This session will be transcribed. Let the other participants know.</blockquote>
            <p className="text-muted">Recording laws differ by place. Tell the people on the call that you're using a transcription assistant.</p>
            <p className="text-muted">SpeakyHelp is a normal window: it shows up in screen shares and recordings like any other app.</p>
          </>
        )}
        {step === 3 && (
          <>
            <p className="mt-0 text-muted">These work from any app. Change them in Settings.</p>
            <ShortcutList editable={false} />
          </>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-line px-5 py-3">
        {step > 0 && (
          <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
        <div className="flex-1" />
        {step === 0 && !hasKey && (
          <button className="btn btn-ghost" onClick={() => setStep(1)}>
            Skip for now
          </button>
        )}
        <button className="btn btn-primary" disabled={step === 0 && !hasKey} onClick={() => (last ? void updateSettings({ onboarded: true }) : setStep(step + 1))}>
          {last ? 'Finish' : 'Continue'}
        </button>
      </div>
    </div>
  )
}
