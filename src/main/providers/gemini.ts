import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai'
import type {
  LLMProvider,
  StreamTextRequest,
  TranscriptionCallbacks,
  TranscriptionProvider,
  TranscriptionStream
} from './types'
import { LIVE_AUDIO_MIME } from '../../shared/config'

/** Turn SDK / network errors into something a person can act on. Never includes the key. */
export function friendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  const msg = raw.toLowerCase()
  if (msg.includes('api key not valid') || msg.includes('api_key_invalid') || msg.includes('invalid api key') || msg.includes('permission_denied') || /\b(401|403)\b/.test(msg))
    return 'Gemini rejected the API key. Check it in Settings.'
  if (msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('quota') || msg.includes('rate limit'))
    return 'Gemini rate limit hit. Wait a few seconds and try again.'
  if (msg.includes('not found') && msg.includes('model'))
    return 'The configured Gemini model was not found. Check model names in Settings → Advanced.'
  if (msg.includes('fetch failed') || msg.includes('enotfound') || msg.includes('econnreset') || msg.includes('network') || msg.includes('etimedout') || msg.includes('eai_again'))
    return 'Network problem reaching Gemini. Check your internet connection.'
  if (msg.includes('safety') || msg.includes('blocked')) return 'Gemini blocked this response.'
  return raw.replace(/key=[^&\s]+/gi, 'key=***').slice(0, 300)
}

export class GeminiLLM implements LLMProvider {
  constructor(private getKey: () => string | null) {}

  private client(): GoogleGenAI {
    const apiKey = this.getKey()
    if (!apiKey) throw new Error('No Gemini API key set. Add one in Settings.')
    return new GoogleGenAI({ apiKey })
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
    let full = ''
    let attempt = 0
    for (;;) {
      try {
        const stream = await ai.models.generateContentStream({
          model: req.model,
          contents,
          config: {
            systemInstruction: req.system,
            temperature: req.temperature ?? 0.6,
            abortSignal: req.signal
          }
        })
        for await (const chunk of stream) {
          const t = chunk.text
          if (t) {
            full += t
            onDelta(t)
          }
        }
        return full
      } catch (err) {
        const friendly = friendlyError(err)
        // retry rate limits / transient network once or twice, but only if nothing was streamed yet
        const retryable = (friendly.includes('rate limit') || friendly.includes('Network')) && full === '' && attempt < 2 && !req.signal?.aborted
        if (!retryable) throw new Error(friendly)
        attempt++
        await new Promise((r) => setTimeout(r, 1500 * attempt))
      }
    }
  }

  async test(model: string): Promise<void> {
    const ai = this.client()
    try {
      const res = await ai.models.generateContent({ model, contents: 'Reply with OK.', config: { maxOutputTokens: 5 } })
      void res.text
    } catch (err) {
      throw new Error(friendlyError(err))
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
      const ai = new GoogleGenAI({ apiKey: key })
      const session = await ai.live.connect({
        model: this.getModel(),
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          contextWindowCompression: { slidingWindow: {} },
          sessionResumption: this.handle ? { handle: this.handle } : {},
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
