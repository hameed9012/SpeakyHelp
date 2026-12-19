import type { DEFAULT_SHORTCUTS } from './config'

export type Speaker = 'interviewer' | 'me'

export interface TranscriptEntry {
  id: string
  speaker: Speaker
  text: string
  /** epoch ms when this utterance started */
  ts: number
  /** said while that side was switched off for the AI: kept in the saved transcript and summary, never sent with answers */
  offAi?: boolean
}

export type AnswerKind = 'auto' | 'manual' | 'screen' | 'snip'

export interface AnswerItem {
  id: string
  kind: AnswerKind
  question: string
  text: string
  ts: number
  done: boolean
  error?: string
  /** screenshot file name inside the session folder (screen/snip answers) */
  image?: string
}

export type Shortcuts = typeof DEFAULT_SHORTCUTS
export type ShortcutAction = keyof Shortcuts

export interface ModelSettings {
  live: string
  text: string
  vision: string
}

export interface Settings {
  autoMode: boolean
  manualStyle: 'full' | 'points'
  /** shape of Auto Mode answers: spoken paragraphs or bullet points */
  autoStyle: 'full' | 'points'
  /** language the AI answers in (code stays code) */
  answerLanguage: string
  /** screenshot and snip answers: think harder, or answer faster */
  screenshotMode: 'quality' | 'fast'
  /** ignore filler words and transcription noise: no answers to "um", fillers left out of prompts */
  skipNoise: boolean
  resumeText: string
  resumeFileName: string
  jobDescription: string
  notes: string
  codingLanguage: string
  micDeviceId: string
  shortcuts: Shortcuts
  theme: 'dark' | 'light'
  fontSize: number
  opacity: number
  /** keep the window above other apps */
  alwaysOnTop: boolean
  onboarded: boolean
  models: ModelSettings
  /** set once the user picks a live model by hand, so migrations leave it alone */
  liveModelChosen?: boolean
}

export interface SessionMeta {
  id: string
  title: string
  startedAt: number
  endedAt?: number
  mode: 'interview' | 'practice'
}

export interface SessionData extends SessionMeta {
  transcript: TranscriptEntry[]
  answers: AnswerItem[]
  screenshots: string[]
  summary?: string
  practiceRole?: string
}

export interface SessionListItem extends SessionMeta {
  questionCount: number
  preview: string
}

export type StreamState = 'off' | 'connecting' | 'live' | 'reconnecting' | 'error'

export interface RecordingStatus {
  recording: boolean
  sessionId: string | null
  startedAt: number | null
  mode: 'interview' | 'practice' | null
  streams: Record<Speaker, StreamState>
  /** per side: does the AI get this side's words? (always transcribed and saved either way) */
  aiHears: Record<Speaker, boolean>
}

export interface AnswerEvent {
  id: string
  kind: AnswerKind
  question: string
  ts: number
  delta?: string
  done: boolean
  error?: string
  image?: string
  imageDataUrl?: string
}

export interface StreamEvent {
  streamId: string
  delta?: string
  done: boolean
  error?: string
}

export interface SnipRect {
  displayId: number
  x: number
  y: number
  width: number
  height: number
}

export interface ShortcutResult {
  action: ShortcutAction
  accelerator: string
  ok: boolean
}

export interface HistoryDetail {
  session: SessionData
  images: Record<string, string>
}

/** The API exposed to the renderer through the preload bridge. */
export interface SpeakyApi {
  settings: {
    get(): Promise<Settings & { hasApiKey: boolean; shortcutStatus: ShortcutResult[] }>
    set(patch: Partial<Settings>): Promise<Settings & { hasApiKey: boolean; shortcutStatus: ShortcutResult[] }>
    setApiKey(key: string): Promise<{ ok: boolean; error?: string }>
    testApiKey(key?: string): Promise<{ ok: boolean; error?: string }>
    /** models this key can use, for the dropdowns */
    listModels(): Promise<{ ok: boolean; models?: { id: string; displayName: string; actions: string[] }[]; error?: string }>
    clearApiKey(): Promise<void>
    importResume(): Promise<{ ok: boolean; text?: string; fileName?: string; error?: string }>
  }
  session: {
    start(mode: 'interview' | 'practice', practiceRole?: string): Promise<{ ok: boolean; id?: string; error?: string }>
    stop(): Promise<{ id: string | null }>
    sendAudio(speaker: Speaker, pcm: ArrayBuffer, rms: number): void
    answerNow(): Promise<void>
    /** answer a question I typed (works with or without a session) */
    ask(text: string): Promise<void>
    /** keep transcribing a side but stop (or resume) sending it to the AI */
    setAiHears(speaker: Speaker, on: boolean): void
    reportError(message: string): void
  }
  screen: {
    capture(): Promise<void>
    startSnip(): Promise<void>
    analyzeSnip(question: string): Promise<void>
    discardSnip(): Promise<void>
  }
  history: {
    list(query?: string): Promise<SessionListItem[]>
    get(id: string): Promise<HistoryDetail | null>
    remove(id: string): Promise<void>
    exportAs(id: string, format: 'md' | 'txt'): Promise<{ ok: boolean; path?: string }>
    summarize(id: string): Promise<string>
  }
  practice: {
    nextQuestion(): Promise<string>
    feedback(answer: string): Promise<string>
  }
  win: {
    toggleCollapse(): Promise<boolean>
    /** resize button: large window on/off; resolves to whether it is now large */
    toggleLarge(): Promise<boolean>
    setOpacity(value: number): void
    /** clicks pass through to the app underneath, except over the command bar */
    setClickThrough(on: boolean): void
    /** while click-through is on: capture the mouse over the bar, let it pass elsewhere */
    ignoreMouse(ignore: boolean): void
    resizeTo(width: number, height: number): void
    getSize(): Promise<{ width: number; height: number }>
    /** 'live' makes the window see-through and sized to its content (fitHeight) */
    setLayout(layout: 'setup' | 'live'): void
    fitHeight(height: number): void
    close(): void
    openDevTools(): void
  }
  on: {
    transcript(cb: (e: TranscriptEntry) => void): () => void
    answer(cb: (e: AnswerEvent) => void): () => void
    stream(cb: (e: StreamEvent) => void): () => void
    status(cb: (s: RecordingStatus) => void): () => void
    error(cb: (message: string) => void): () => void
    collapsed(cb: (collapsed: boolean) => void): () => void
    large(cb: (large: boolean) => void): () => void
    snipReady(cb: (dataUrl: string) => void): () => void
    focusTab(cb: (tab: 'transcript' | 'answers' | 'screen') => void): () => void
    requestStart(cb: () => void): () => void
  }
}

export interface SnipApi {
  info(): Promise<{ displayId: number; scaleFactor: number }>
  done(rect: SnipRect): void
  cancel(): void
}
