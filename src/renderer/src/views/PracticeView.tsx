import { useEffect, useMemo, useState } from 'react'
import { showError, useStore } from '../store'
import { speak, startPracticeSession, stopSession } from '../actions'
import { Markdown } from '../components/Markdown'

type Phase = 'setup' | 'asking' | 'listening' | 'feedback'

export function PracticeView() {
  const status = useStore((s) => s.status)
  const transcript = useStore((s) => s.transcript)
  const [role, setRole] = useState('')
  const [phase, setPhase] = useState<Phase>('setup')
  const [question, setQuestion] = useState('')
  const [questionAt, setQuestionAt] = useState(0)
  const [feedback, setFeedback] = useState('')
  const [count, setCount] = useState(0)

  const running = status.recording && status.mode === 'practice'

  useEffect(
    () =>
      window.speaky.on.stream((e) => {
        if (e.streamId === 'practice' && e.delta) setQuestion((q) => q + e.delta)
        if (e.streamId === 'practice-feedback' && e.delta) setFeedback((f) => f + e.delta)
        if (e.error) showError(e.error)
      }),
    []
  )

  useEffect(() => {
    if (!running && phase !== 'setup') setPhase('setup')
  }, [running, phase])

  const myAnswer = useMemo(
    () =>
      transcript
        .filter((t) => t.speaker === 'me' && t.ts >= questionAt)
        .map((t) => t.text)
        .join(' '),
    [transcript, questionAt]
  )

  const ask = async () => {
    setPhase('asking')
    setQuestion('')
    setFeedback('')
    try {
      const q = await window.speaky.practice.nextQuestion()
      setQuestion(q)
      setCount((c) => c + 1)
      await speak(q)
      setQuestionAt(Date.now())
      setPhase('listening')
    } catch {
      setPhase('feedback')
    }
  }

  const start = async () => {
    if (!role.trim()) return
    if (await startPracticeSession(role.trim())) {
      setCount(0)
      await ask()
    }
  }

  const done = async () => {
    window.speechSynthesis?.cancel()
    setPhase('feedback')
    setFeedback('')
    try {
      await window.speaky.practice.feedback(myAnswer)
    } catch {
      /* error shown via stream */
    }
  }

  if (!running) {
    return (
      <div className="scroll h-full px-4 py-5">
        <h2 className="m-0 text-[16px] font-semibold">Practice interview</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">An AI interviewer asks questions out loud. Answer with your voice, then get feedback on each answer.</p>
        <label className="mt-4 block">
          <span className="mb-1 block text-[13px] text-muted">Role you're practising for</span>
          <input className="field" placeholder="e.g. Junior backend engineer at a fintech" value={role} onChange={(e) => setRole(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void start()} />
        </label>
        <button className="btn btn-primary mt-3" disabled={!role.trim() || status.recording} onClick={() => void start()}>
          Start practice
        </button>
        {status.recording && <p className="mt-2 text-[12px] text-faint">Stop the current interview session first.</p>}
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2 text-[12px] text-muted">
        <span>Question {count}</span>
        <div className="flex-1" />
        <button className="btn btn-ghost" onClick={() => void speak(question)} disabled={!question}>
          Repeat
        </button>
        <button className="btn btn-danger" onClick={() => void stopSession()}>
          End practice
        </button>
      </div>
      <div className="scroll min-h-0 flex-1 px-4 py-4">
        <p className="reading m-0">
          {question}
          {phase === 'asking' && <span className="caret" />}
        </p>

        {(phase === 'listening' || phase === 'feedback') && (
          <div className="mt-5 rounded-lg border border-line bg-raised p-3">
            <p className="m-0 mb-1 text-[12px] text-me">Your answer</p>
            <p className="selectable m-0 text-[14px] leading-relaxed">{myAnswer || <span className="text-faint">{phase === 'listening' ? 'Listening… start speaking.' : 'Nothing was heard.'}</span>}</p>
          </div>
        )}

        {phase === 'feedback' && (
          <div className="mt-4">
            {feedback ? <Markdown text={feedback} /> : <p className="text-[13px] text-muted">Thinking about your answer…</p>}
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-3 py-2">
        {phase === 'listening' && (
          <button className="btn btn-primary" onClick={() => void done()}>
            I'm done answering
          </button>
        )}
        {phase === 'feedback' && (
          <button className="btn btn-primary" onClick={() => void ask()}>
            Next question
          </button>
        )}
      </div>
    </div>
  )
}
