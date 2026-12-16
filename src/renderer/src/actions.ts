import { getState, setState, showError } from './store'
import { startCapture, stopCapture } from './audio'

const api = (): typeof window.speaky => window.speaky

/** Start Interview button → consent notice (only here, never mid-session). */
export function requestStartInterview(): void {
  const s = getState().settings
  if (!s?.hasApiKey) {
    showError('Add your Gemini API key in Settings first.')
    setState({ panel: 'settings' })
    return
  }
  setState({ consentOpen: true })
}

export async function confirmStartInterview(): Promise<void> {
  setState({ consentOpen: false })
  const s = getState().settings
  const res = await api().session.start('interview')
  if (!res.ok) {
    showError(res.error ?? 'Could not start the session.')
    return
  }
  setState({ transcript: [], answers: [], endedSessionId: null, tab: s?.autoMode ? 'answers' : 'transcript', panel: null, snip: null })
  await startCapture({ system: true, mic: true, micDeviceId: s?.micDeviceId ?? 'default', onError: showError })
}

export async function stopSession(): Promise<void> {
  stopCapture()
  const { id } = await api().session.stop()
  if (id && getState().status.mode !== 'practice') setState({ endedSessionId: id })
}

export async function startPracticeSession(role: string): Promise<boolean> {
  const res = await api().session.start('practice', role)
  if (!res.ok) {
    showError(res.error ?? 'Could not start practice.')
    return false
  }
  setState({ transcript: [], answers: [], endedSessionId: null })
  const s = getState().settings
  await startCapture({ system: false, mic: true, micDeviceId: s?.micDeviceId ?? 'default', onError: showError })
  return true
}

export async function answerNow(): Promise<void> {
  setState({ tab: 'answers', panel: null })
  await api().session.answerNow()
}

export function speak(text: string): Promise<void> {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis
    if (!synth) return resolve()
    synth.cancel()
    const u = new SpeechSynthesisUtterance(text.replace(/[*_#`]/g, ''))
    const voices = synth.getVoices()
    u.voice = voices.find((v) => /en[-_](US|GB)/i.test(v.lang) && /natural|online/i.test(v.name)) ?? voices.find((v) => /^en/i.test(v.lang)) ?? null
    u.rate = 1
    u.onend = () => resolve()
    u.onerror = () => resolve()
    synth.speak(u)
  })
}
