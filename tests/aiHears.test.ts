import { describe, expect, it, vi } from 'vitest'
import { SessionController } from '../src/main/services/sessionController'
import type { LLMProvider, StreamTextRequest, TranscriptionCallbacks, TranscriptionProvider } from '../src/main/providers/types'
import type { SessionData, Settings } from '../src/shared/types'
import { DEFAULT_MODELS, DEFAULT_SHORTCUTS } from '../src/shared/config'

const settings = {
  autoMode: false,
  manualStyle: 'full',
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
} as Settings

function setup() {
  const prompts: string[] = []
  const llm: LLMProvider = {
    async streamText(req: StreamTextRequest, onDelta) {
      prompts.push(req.messages.map((m) => m.text).join('\n'))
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
  const saved: SessionData[] = []
  const store = {
    save: async (s: SessionData) => void saved.push(structuredClone(s)),
    load: async () => saved[saved.length - 1] ?? null,
    saveScreenshot: async () => {}
  }
  const c = new SessionController(llm, stt, store as never, () => settings, {
    transcript() {},
    answer() {},
    status() {},
    error() {},
    stream() {}
  })
  const say = (who: 'interviewer' | 'me', text: string) => {
    c.audio(who, Buffer.alloc(2), 0)
    const cb = cbs[who === 'me' ? 'Me' : 'Interviewer']
    cb.onText(text)
    cb.onTurnEnd()
  }
  return { c, say, prompts, saved }
}

describe('turning a side off for the AI', () => {
  it('keeps the words in the transcript but out of the answer prompt', async () => {
    vi.useFakeTimers()
    const { c, say, prompts } = setup()
    c.start('interview')
    say('me', 'I worked at Acme for three years.')
    c.setAiHears('me', false)
    say('me', 'my private aside about salary')
    c.setAiHears('me', true)
    say('interviewer', 'What did you build there?')
    await c.answerNow()
    const t = c.current!.transcript
    expect(t.map((x) => x.text)).toContain('my private aside about salary')
    expect(t.find((x) => x.text.includes('private'))?.offAi).toBe(true)
    expect(prompts[0]).toContain('Acme')
    expect(prompts[0]).not.toContain('private aside')
    await c.stop()
    vi.useRealTimers()
  })

  it('does not answer the interviewer while they are off, and the saved session still has both sides', async () => {
    vi.useFakeTimers()
    const { c, say, prompts, saved } = setup()
    c.start('interview')
    c.setAiHears('interviewer', false)
    say('interviewer', 'Off the record, how is the weather?')
    say('me', 'Sunny here.')
    expect(c.status().aiHears).toEqual({ interviewer: false, me: true })
    await c.answerNow()
    expect(prompts).toHaveLength(0)
    await c.stop()
    const last = saved[saved.length - 1]
    expect(last.transcript.map((x) => x.speaker)).toEqual(['interviewer', 'me'])
    expect(last.transcript[0].offAi).toBe(true)
    vi.useRealTimers()
  })
})
