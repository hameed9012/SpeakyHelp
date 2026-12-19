import { describe, expect, it, vi } from 'vitest'
import { SessionController } from '../src/main/services/sessionController'
import type { LLMProvider, StreamTextRequest, TranscriptionCallbacks, TranscriptionProvider } from '../src/main/providers/types'
import type { Settings } from '../src/shared/types'
import { DEFAULT_MODELS, DEFAULT_SHORTCUTS } from '../src/shared/config'

const base: Settings = {
  autoMode: true,
  manualStyle: 'full',
  autoStyle: 'full',
  answerLanguage: 'English',
  screenshotMode: 'quality',
  skipNoise: true,
  resumeText: '',
  resumeFileName: '',
  jobDescription: '',
  notes: '',
  codingLanguage: 'Python',
  micDeviceId: 'default',
  shortcuts: { ...DEFAULT_SHORTCUTS },
  theme: 'dark',
  fontSize: 19,
  opacity: 1,
  alwaysOnTop: true,
  onboarded: true,
  models: { ...DEFAULT_MODELS }
}

function setup(over: Partial<Settings> = {}) {
  const settings = { ...base, ...over }
  const reqs: StreamTextRequest[] = []
  const llm: LLMProvider = {
    async streamText(req, onDelta) {
      reqs.push(req)
      onDelta('ok')
      return 'ok'
    },
    async test() {},
    async listModels() {
      return []
    }
  }
  const cbs: Record<string, TranscriptionCallbacks> = {}
  const stt: TranscriptionProvider = {
    createStream(label, callbacks) {
      cbs[label] = callbacks
      return { send() {}, close() {} }
    }
  }
  const store = { save: async () => {}, load: async () => null, saveScreenshot: async () => {} }
  const c = new SessionController(llm, stt, store as never, () => settings, { transcript() {}, answer() {}, status() {}, error() {}, stream() {} })
  const say = (text: string) => {
    c.audio('interviewer', Buffer.alloc(2), 0)
    cbs['Interviewer'].onText(text)
    cbs['Interviewer'].onTurnEnd()
  }
  const user = (r: StreamTextRequest) => r.messages[r.messages.length - 1].text
  return { c, say, reqs, user }
}

describe('AI answer options', () => {
  it('skip noise: no auto answer to fillers, and fillers left out of the question', async () => {
    vi.useFakeTimers()
    const { c, say, reqs, user } = setup()
    c.start('interview')
    say('Um, uh... hmm.')
    await vi.advanceTimersByTimeAsync(5000)
    expect(reqs).toHaveLength(0)
    say('Um, so, uh, tell me about your last job?')
    await vi.advanceTimersByTimeAsync(5000)
    expect(reqs).toHaveLength(1)
    expect(user(reqs[0])).toContain('tell me about your last job?')
    expect(user(reqs[0])).not.toMatch(/\bUm\b/)
    expect(c.current!.transcript.some((t) => t.text.startsWith('Um, uh'))).toBe(true) // saved transcript keeps every word
    await c.stop()
    vi.useRealTimers()
  })

  it('language and auto answer shape go into the answer prompt', async () => {
    vi.useFakeTimers()
    const { c, say, reqs } = setup({ answerLanguage: 'Spanish', autoStyle: 'points' })
    c.start('interview')
    say('What is your biggest strength?')
    await vi.advanceTimersByTimeAsync(5000)
    expect(reqs[0].system).toContain('write everything in Spanish')
    expect(reqs[0].system).toContain('bullet points')
    await c.stop()
    vi.useRealTimers()
  })

  it('screenshot answers: quality thinks hard, faster thinks little', async () => {
    for (const [mode, thinking] of [['quality', 'high'], ['fast', 'low']] as const) {
      const { c, reqs } = setup({ screenshotMode: mode })
      await c.analyzeImage(Buffer.from('png'), 'screen')
      expect(reqs[0].thinking).toBe(thinking)
    }
  })
})
