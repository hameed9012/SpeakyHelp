import type { StreamState } from '../../shared/types'

/** Swappable AI backends. The UI never talks to a provider directly. */

export interface ChatImage {
  mimeType: string
  base64: string
}

export interface ChatMessage {
  role: 'user' | 'model'
  text: string
  images?: ChatImage[]
}

export interface StreamTextRequest {
  model: string
  system: string
  messages: ChatMessage[]
  temperature?: number
  signal?: AbortSignal
}

export interface LLMProvider {
  /** Streams text; calls onDelta for every chunk, resolves with the full text. */
  streamText(req: StreamTextRequest, onDelta: (delta: string) => void): Promise<string>
  /** Throws a readable error if the key or model is not usable. */
  test(model: string): Promise<void>
}

export interface TranscriptionCallbacks {
  /** A piece of recognised text. `turnEnd` marks the end of an utterance. */
  onText(text: string): void
  onTurnEnd(): void
  onState(state: StreamState, detail?: string): void
}

export interface TranscriptionStream {
  /** 16 kHz mono 16-bit little-endian PCM */
  send(pcm: Buffer): void
  close(): void
}

export interface TranscriptionProvider {
  createStream(label: string, callbacks: TranscriptionCallbacks): TranscriptionStream
}
