import { describe, expect, it, vi } from 'vitest'
import { GeminiLLM, KEY_REJECTED } from '../src/main/providers/gemini'
import { answerUserPrompt } from '../src/main/services/prompts'

vi.spyOn(console, 'warn').mockImplementation(() => {})

type Behaviour = { delayMs?: number; error?: string; chunks?: string[] }

/** A fake Gemini client: each model streams its chunks after a delay, or fails. Honours abortSignal. */
function fakeLLM(models: Record<string, Behaviour>) {
  const calls: string[] = []
  const ai = {
    models: {
      generateContentStream: async ({ model, config }: { model: string; config: { abortSignal?: AbortSignal } }) => {
        calls.push(model)
        const b = models[model] ?? { error: '{"error":{"code":404,"message":"model not found"}}' }
        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(resolve, b.delayMs ?? 0)
          config.abortSignal?.addEventListener('abort', () => {
            clearTimeout(t)
            reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }))
          })
        })
        if (b.error) throw new Error(b.error)
        return (async function* () {
          for (const text of b.chunks ?? []) yield { text }
        })()
      }
    }
  }
  const llm = new GeminiLLM(() => 'test-key')
  ;(llm as unknown as { client: () => unknown }).client = () => ai
  return { llm, calls }
}

const req = (model: string) => ({ model, system: 's', messages: [{ role: 'user' as const, text: 'q' }] })

describe('hedged streaming', () => {
  it('uses the chosen model when it is fast', async () => {
    const { llm, calls } = fakeLLM({ 'main-model': { chunks: ['Hello', ' there'] } })
    const out: string[] = []
    expect(await llm.streamText(req('main-model'), (d) => out.push(d))).toBe('Hello there')
    expect(out.join('')).toBe('Hello there')
    expect(calls).toEqual(['main-model'])
  })

  it('switches to a backup straight away when the chosen model is overloaded (503)', async () => {
    const { llm, calls } = fakeLLM({
      'main-model': { error: '{"error":{"code":503,"status":"UNAVAILABLE","message":"high demand"}}' },
      'gemini-3.5-flash-lite': { chunks: ['Backup answer'] }
    })
    const t0 = Date.now()
    expect(await llm.streamText(req('main-model'), () => {})).toBe('Backup answer')
    expect(Date.now() - t0).toBeLessThan(1000) // no waiting for the hedge timer
    expect(calls).toEqual(['main-model', 'gemini-3.5-flash-lite'])
  })

  it('races a backup when the chosen model is slow, and only the winner streams', async () => {
    const { llm } = fakeLLM({
      'main-model': { delayMs: 8000, chunks: ['SLOW'] },
      'gemini-3.5-flash-lite': { delayMs: 100, chunks: ['Fast', ' one'] }
    })
    const out: string[] = []
    const t0 = Date.now()
    expect(await llm.streamText(req('main-model'), (d) => out.push(d))).toBe('Fast one')
    expect(out.join('')).toBe('Fast one') // nothing from the slow model leaks in
    expect(Date.now() - t0).toBeLessThan(4000)
  }, 10000)

  it('stops immediately on a rejected key instead of trying other models', async () => {
    const { llm, calls } = fakeLLM({ 'main-model': { error: '{"error":{"code":400,"message":"API key not valid."}}' } })
    await expect(llm.streamText(req('main-model'), () => {})).rejects.toThrow(KEY_REJECTED)
    expect(calls).toEqual(['main-model'])
  })

  it('cancels cleanly when the caller aborts (a newer question came in)', async () => {
    const { llm } = fakeLLM({ 'main-model': { delayMs: 3000, chunks: ['late'] } })
    const ctrl = new AbortController()
    const p = llm.streamText({ ...req('main-model'), signal: ctrl.signal }, () => {})
    setTimeout(() => ctrl.abort(), 50)
    await expect(p).rejects.toThrow()
  })
})

describe('answer prompt context', () => {
  it('includes what I said earlier and the full conversation', () => {
    const p = answerUserPrompt('Why this company?', 'Interviewer: Why this company?', '- I built a payments API at Foo Corp')
    expect(p).toContain('payments API at Foo Corp')
    expect(p).toContain('Interviewer: Why this company?')
  })
})
