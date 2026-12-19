import { GoogleGenAI, Modality, ThinkingLevel, type LiveServerMessage, type Session } from '@google/genai'
import type {
  LLMProvider,
  ModelInfo,
  StreamTextRequest,
  TranscriptionCallbacks,
  TranscriptionProvider,
  TranscriptionStream
} from './types'
import { FALLBACK_TEXT_MODELS, LIVE_AUDIO_MIME } from '../../shared/config'

export const BUSY_MESSAGE = 'Gemini is overloaded right now. Try again in a moment, or pick a lighter model in Settings → Advanced.'
export const KEY_REJECTED = 'Gemini rejected the API key.'
export const MODEL_NOT_FOUND = 'The configured Gemini model was not found.'

/** No text from a model after this long: also start the next model and use whichever answers first. */
const HEDGE_MS = 800
/** A model that has sent no text after this long is given up on. */
const FIRST_CHUNK_TIMEOUT_MS = 12_000
/** Key check: per model tried. */
const TEST_TIMEOUT_MS = 12_000
/** Hard cap for any single request, including a long streamed answer. */
const BACKSTOP_TIMEOUT_MS = 120_000

/** True for an aborted fetch (our own timeout or a cancel). */
function isAbort(err: unknown): boolean {
  const e = err as { name?: string; message?: string } | null
  return e?.name === 'AbortError' || e?.name === 'TimeoutError' || /aborted/i.test(e?.message ?? '')
}

/** Turn SDK / network errors into something a person can act on. Never includes the key. */
export function friendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  const cause = err instanceof Error && err.cause ? ` (cause: ${String((err.cause as Error).message ?? err.cause)})` : ''
  // Log the real error (key redacted) so mislabelled failures can be diagnosed from the terminal.
  console.warn('[gemini] error:', (raw + cause).replace(/key=[^&\s]+/gi, 'key=***').replace(/AIza[\w-]{20,}/g, 'AIza***').slice(0, 1000))
  const msg = (raw + cause).toLowerCase()
  if (/certificate|self[- ]signed|unable to get local issuer/.test(msg))
    return 'Could not verify Gemini\'s secure connection. Antivirus HTTPS scanning (e.g. Avast Web Shield) or a proxy may be intercepting it. Add an exception for generativelanguage.googleapis.com.'
  if (msg.includes('api key not valid') || msg.includes('api_key_invalid') || msg.includes('invalid api key') || msg.includes('permission_denied') || /\b(401|403)\b/.test(msg))
    return `${KEY_REJECTED} Check it in Settings.`
  if (/\b(500|503|504)\b/.test(msg) || msg.includes('deadline_exceeded') || msg.includes('unavailable') || msg.includes('high demand') || msg.includes('overloaded') || msg.includes('internal error'))
    return BUSY_MESSAGE
  if (msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('quota') || msg.includes('rate limit'))
    return 'Gemini rate limit hit. Wait a few seconds and try again.'
  if (msg.includes('not found') && msg.includes('model'))
    return `${MODEL_NOT_FOUND} Check model names in Settings → Advanced.`
  if (msg.includes('fetch failed') || msg.includes('enotfound') || msg.includes('econnreset') || msg.includes('network') || msg.includes('etimedout') || msg.includes('eai_again'))
    return 'Network problem reaching Gemini. Check your internet connection.'
  if (msg.includes('safety') || msg.includes('blocked')) return 'Gemini blocked this response.'
  return raw.replace(/key=[^&\s]+/gi, 'key=***').slice(0, 300)
}

export class GeminiLLM implements LLMProvider {
  constructor(private getKey: () => string | null) {}

  /** `timeout` bounds each HTTP request (the SDK has none by default, so an overloaded model could hang forever). */
  private client(timeout = BACKSTOP_TIMEOUT_MS): GoogleGenAI {
    const apiKey = this.getKey()
    if (!apiKey) throw new Error('No Gemini API key set. Add one in Settings.')
    return new GoogleGenAI({ apiKey, httpOptions: { timeout } })
  }

  async streamText(req: StreamTextRequest, onDelta: (d: string) => void): Promise<string> {
    const ai = this.client()
    const contents = req.messages.map((m) => ({
      role: m.role,
      parts: [
        ...(m.images ?? []).map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.base64 } })),
        { text: m.text }
      ]
    }))
    const models = [...new Set([req.model, ...FALLBACK_TEXT_MODELS])]
    // one full race, then (only if every model was busy) up to three more after short pauses
    for (let round = 0; ; round++) {
      try {
        return await this.race(ai, models, contents, req, onDelta)
      } catch (err) {
        const msg = (err as Error).message
        const transient = msg === BUSY_MESSAGE || msg.includes('rate limit') || msg.includes('Network')
        if (!transient || round >= 3 || req.signal?.aborted) throw err
        await new Promise((r) => setTimeout(r, 1000 + 500 * round))
      }
    }
  }

  /**
   * Hedged request: start the first model; if it hasn't produced any text after HEDGE_MS (or fails),
   * start the next one as well. The first model to stream text wins and the others are cancelled.
   * An overloaded model therefore costs at most a second or two instead of an error mid-interview.
   */
  private race(
    ai: GoogleGenAI,
    models: string[],
    contents: { role: 'user' | 'model'; parts: object[] }[],
    req: StreamTextRequest,
    onDelta: (d: string) => void
  ): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      let winner: number | null = null
      let next = 0
      let running = 0
      let settled = false
      let lastErr: Error | null = null
      let hedgeTimer: ReturnType<typeof setTimeout> | undefined
      const ctrls: AbortController[] = []

      const finish = (err: Error | null, text = ''): void => {
        if (settled) return
        settled = true
        clearTimeout(hedgeTimer)
        req.signal?.removeEventListener('abort', onCallerAbort)
        ctrls.forEach((c, i) => i !== winner && c.abort())
        if (err) reject(err)
        else resolve(text)
      }
      const onCallerAbort = (): void => {
        ctrls.forEach((c) => c.abort())
        finish(new Error('Cancelled.'))
      }
      req.signal?.addEventListener('abort', onCallerAbort)

      const launch = (): boolean => {
        if (settled || winner !== null || next >= models.length) return false
        const i = next++
        const model = models[i]
        const ctrl = new AbortController()
        ctrls[i] = ctrl
        running++
        let timedOut = false
        const firstChunkTimer = setTimeout(() => {
          timedOut = true
          ctrl.abort()
        }, FIRST_CHUNK_TIMEOUT_MS)
        void (async () => {
          let mine = ''
          try {
            const stream = await ai.models.generateContentStream({
              model,
              contents,
              config: {
                systemInstruction: req.system,
                temperature: req.temperature ?? 0.6,
                abortSignal: ctrl.signal,
                ...(req.thinking ? { thinkingConfig: { thinkingLevel: req.thinking === 'high' ? ThinkingLevel.HIGH : ThinkingLevel.MINIMAL } } : {})
              }
            })
            for await (const chunk of stream) {
              const t = chunk.text
              if (!t) continue
              if (winner === null) {
                winner = i
                clearTimeout(firstChunkTimer)
                clearTimeout(hedgeTimer)
                ctrls.forEach((c, j) => j !== i && c.abort())
                if (i > 0) console.warn(`[gemini] answered by ${model} (${models.slice(0, i).join(', ')} too slow or busy)`)
              }
              if (winner !== i) return
              mine += t
              onDelta(t)
            }
            clearTimeout(firstChunkTimer)
            if (winner === i) return finish(null, mine)
            if (winner === null) lastErr = new Error('Gemini returned an empty answer.')
          } catch (err) {
            clearTimeout(firstChunkTimer)
            if (winner === i) return finish(new Error(friendlyError(err))) // failed mid-answer
            if (winner !== null || settled) return
            const ownAbort = ctrl.signal.aborted && !req.signal?.aborted
            lastErr = new Error(timedOut || (ownAbort && isAbort(err)) ? BUSY_MESSAGE : friendlyError(err))
            if (lastErr.message.startsWith(KEY_REJECTED)) return finish(lastErr) // no model will help
          } finally {
            running--
          }
          // this model failed without winning: bring in the next one now
          if (!launch() && running === 0 && winner === null) finish(lastErr ?? new Error(BUSY_MESSAGE))
        })()
        return true
      }

      launch()
      const hedge = (): void => {
        if (winner === null && !settled && launch()) hedgeTimer = setTimeout(hedge, HEDGE_MS)
      }
      hedgeTimer = setTimeout(hedge, HEDGE_MS)
    })
  }

  /**
   * Checks the key. An overloaded or unresponsive model is not a key problem, so it counts as a
   * pass (Google rejects a bad key straight away, before any capacity check).
   */
  async listModels(): Promise<ModelInfo[]> {
    const apiKey = this.getKey()
    if (!apiKey) throw new Error('No Gemini API key set. Add one in Settings.')
    // v1beta: the Live models are only listed there
    const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: TEST_TIMEOUT_MS, apiVersion: 'v1beta' } })
    const out: ModelInfo[] = []
    try {
      const pager = await ai.models.list({ config: { pageSize: 100 } })
      for await (const m of pager) {
        const id = (m.name ?? '').replace(/^models\//, '')
        if (!id.startsWith('gemini')) continue
        out.push({ id, displayName: m.displayName ?? id, actions: m.supportedActions ?? [] })
      }
    } catch (err) {
      throw new Error(friendlyError(err))
    }
    return out
  }

  async test(model: string): Promise<void> {
    const ai = this.client(TEST_TIMEOUT_MS)
    const chain = [...new Set([model, ...FALLBACK_TEXT_MODELS])]
    for (const m of chain) {
      try {
        const res = await ai.models.generateContent({ model: m, contents: 'Reply with OK.', config: { maxOutputTokens: 5 } })
        void res.text
        return
      } catch (err) {
        const friendly = isAbort(err) ? BUSY_MESSAGE : friendlyError(err)
        if (friendly !== BUSY_MESSAGE) throw new Error(friendly)
        console.warn(`[gemini] key check: ${m} busy or slow${m === chain[chain.length - 1] ? ', counting the key as valid' : ', trying the next model'}`)
      }
    }
  }
}

/**
 * One Gemini Live session per audio source, used purely for input transcription.
 * Handles GoAway / ~10-minute connection limits / network loss by reconnecting with the
 * session-resumption handle, buffering audio meanwhile. Transcript text lives in the app,
 * so a reconnect never loses anything already shown.
 */
class GeminiLiveStream implements TranscriptionStream {
  private session: Session | null = null
  private open = false
  private closed = false
  private connecting = false
  private handle: string | undefined
  private backlog: Buffer[] = []
  private retry = 0
  private retryTimer: NodeJS.Timeout | null = null
  private fatal = false

  constructor(
    private getKey: () => string | null,
    private getModel: () => string,
    private label: string,
    private cb: TranscriptionCallbacks
  ) {
    void this.connect()
  }

  private async connect(): Promise<void> {
    if (this.closed || this.connecting || this.fatal) return
    this.connecting = true
    const key = this.getKey()
    if (!key) {
      this.fatal = true
      this.cb.onState('error', 'No Gemini API key set. Add one in Settings.')
      this.connecting = false
      return
    }
    this.cb.onState(this.retry > 0 || this.handle ? 'reconnecting' : 'connecting')
    try {
      // The Live API only exists on v1beta; SDK 3.x defaults to v1, where every Live handshake is a 404.
      const ai = new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion: 'v1beta' } })
      const model = this.getModel()
      const resumption = this.handle ? { handle: this.handle } : {}
      const session = await ai.live.connect({
        model,
        config: /transcribe/i.test(model)
          ? // dedicated transcription model: text only, sends fast interim results
            { responseModalities: [Modality.TEXT], inputAudioTranscription: {}, sessionResumption: resumption }
          : // general Live voice model, used only for its input transcription
            {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              contextWindowCompression: { slidingWindow: {} },
              sessionResumption: resumption,
              systemInstruction:
                'You are a silent transcription relay for a live conversation. Never answer, comment or speak. If a reply is required, reply with silence.'
            },
        callbacks: {
          onopen: () => {},
          onmessage: (m: LiveServerMessage) => this.onMessage(m),
          onerror: (e: ErrorEvent) => {
            const m = String(e?.message ?? '')
            // a 4xx on the WebSocket handshake = bad key or unknown model: retrying won't help
            if (/unexpected server response: 4\d\d/i.test(m)) {
              this.fatal = true
              this.cb.onState('error', `Gemini Live refused the connection (${m.replace(/^.*response:\s*/i, 'HTTP ')}). Check your API key and the live model name in Settings → Advanced.`)
              return
            }
            this.cb.onState('reconnecting', friendlyError(m || 'Live connection error'))
          },
          onclose: (e: CloseEvent) => this.onClose(e)
        }
      })
      if (this.closed) {
        session.close()
        return
      }
      this.session = session
      this.open = true
      this.retry = 0
      this.cb.onState('live')
      // flush audio captured while we were reconnecting
      const pending = this.backlog
      this.backlog = []
      for (const b of pending) this.sendNow(b)
    } catch (err) {
      const friendly = friendlyError(err)
      if (this.fatal) return
      if (friendly.includes('API key') || friendly.includes('model was not found') || /unexpected server response: 4\d\d/i.test(friendly)) {
        this.fatal = true
        this.cb.onState('error', friendly)
      } else {
        this.scheduleReconnect(friendly)
      }
    } finally {
      this.connecting = false
    }
  }

  private onMessage(m: LiveServerMessage): void {
    const sc = m.serverContent
    const text = sc?.inputTranscription?.text
    if (text) this.cb.onText(text)
    const interim = (sc as { interimInputTranscription?: { text?: string } } | undefined)?.interimInputTranscription?.text
    if (interim && !text) this.cb.onInterim?.(interim)
    if (sc?.inputTranscription?.finished || sc?.turnComplete) this.cb.onTurnEnd()
    const upd = m.sessionResumptionUpdate
    if (upd?.resumable && upd.newHandle) this.handle = upd.newHandle
    if (m.goAway) {
      // server is about to end this connection: reconnect proactively with the resume handle
      this.reconnectNow()
    }
  }

  private onClose(e: CloseEvent): void {
    const wasOpen = this.open
    this.open = false
    this.session = null
    if (this.closed) return
    const reason = (e?.reason || '').toLowerCase()
    if (reason.includes('api key') || reason.includes('permission') || reason.includes('not found') || reason.includes('not supported')) {
      this.fatal = true
      this.cb.onState('error', friendlyError(e.reason))
      return
    }
    // stale resume handles are rejected: start a fresh session next time
    if (reason.includes('handle') || reason.includes('resum')) this.handle = undefined
    this.scheduleReconnect(wasOpen ? undefined : e?.reason)
  }

  private reconnectNow(): void {
    const old = this.session
    this.session = null
    this.open = false
    try {
      old?.close()
    } catch {
      /* ignore */
    }
  }

  private scheduleReconnect(detail?: string): void {
    if (this.closed || this.fatal || this.retryTimer) return
    this.retry++
    const delay = Math.min(15000, 500 * 2 ** Math.min(this.retry, 5))
    this.cb.onState('reconnecting', detail)
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      void this.connect()
    }, delay)
  }

  private sendNow(pcm: Buffer): void {
    try {
      this.session?.sendRealtimeInput({ audio: { data: pcm.toString('base64'), mimeType: LIVE_AUDIO_MIME } })
    } catch {
      this.backlog.push(pcm)
    }
  }

  send(pcm: Buffer): void {
    if (this.closed || this.fatal) return
    if (this.open && this.session) {
      this.sendNow(pcm)
      return
    }
    this.backlog.push(pcm)
    // keep at most ~20 s of audio while offline (100 ms chunks)
    if (this.backlog.length > 200) this.backlog.splice(0, this.backlog.length - 200)
    if (!this.connecting && !this.retryTimer && !this.open) void this.connect()
  }

  close(): void {
    this.closed = true
    if (this.retryTimer) clearTimeout(this.retryTimer)
    try {
      this.session?.close()
    } catch {
      /* ignore */
    }
    this.session = null
    this.cb.onState('off')
    void this.label
  }
}

export class GeminiTranscription implements TranscriptionProvider {
  constructor(
    private getKey: () => string | null,
    private getModel: () => string
  ) {}

  createStream(label: string, cb: TranscriptionCallbacks): TranscriptionStream {
    return new GeminiLiveStream(this.getKey, this.getModel, label, cb)
  }
}
