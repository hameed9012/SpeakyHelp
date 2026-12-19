import { useSyncExternalStore } from 'react'
import type { AnswerEvent, AnswerKind, RecordingStatus, Settings, ShortcutResult, TranscriptEntry } from '../../shared/types'

export type FullSettings = Settings & { hasApiKey: boolean; shortcutStatus: ShortcutResult[] }
export type Panel = null | 'settings' | 'history' | 'practice'

export interface UiAnswer {
  id: string
  kind: AnswerKind
  question: string
  text: string
  ts: number
  done: boolean
  error?: string
  imageDataUrl?: string
}

export interface State {
  settings: FullSettings | null
  status: RecordingStatus
  transcript: TranscriptEntry[]
  answers: UiAnswer[]
  error: string | null
  panel: Panel
  collapsed: boolean
  snip: string | null
  consentOpen: boolean
  endedSessionId: string | null
  historyOpenId: string | null
  /** window lets clicks through to the app underneath (not saved: never start a launch stuck in it) */
  clickThrough: boolean
  /** which drop-down from the bar is open (the live overlay makes room for it) */
  menuOpen: boolean
  /** the resize button made the window large */
  large: boolean
}

let state: State = {
  settings: null,
  status: { recording: false, sessionId: null, startedAt: null, mode: null, streams: { interviewer: 'off', me: 'off' }, aiHears: { interviewer: true, me: true } },
  transcript: [],
  answers: [],
  error: null,
  panel: null,
  collapsed: false,
  snip: null,
  consentOpen: false,
  endedSessionId: null,
  historyOpenId: null,
  clickThrough: false,
  menuOpen: false,
  large: false
}

const listeners = new Set<() => void>()

export function getState(): State {
  return state
}

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)): void {
  const p = typeof patch === 'function' ? patch(state) : patch
  // Moving to another panel dismisses an old error banner so it doesn't follow the user around.
  const leavingPanel = p.panel !== undefined && p.panel !== state.panel && p.error === undefined
  state = { ...state, ...p, ...(leavingPanel ? { error: null } : {}) }
  listeners.forEach((l) => l())
}

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => sel(state)
  )
}

let errorTimer: ReturnType<typeof setTimeout> | null = null
export function showError(message: string): void {
  setState({ error: message })
  if (errorTimer) clearTimeout(errorTimer)
  errorTimer = setTimeout(() => setState({ error: null }), 9000)
}

export function upsertTranscript(e: TranscriptEntry): void {
  setState((s) => {
    const i = s.transcript.findIndex((t) => t.id === e.id)
    if (i < 0) return { transcript: [...s.transcript, e] }
    const next = s.transcript.slice()
    next[i] = e
    return { transcript: next }
  })
}

export function applyAnswerEvent(e: AnswerEvent): void {
  setState((s) => {
    const i = s.answers.findIndex((a) => a.id === e.id)
    if (i < 0) {
      const a: UiAnswer = { id: e.id, kind: e.kind, question: e.question, text: e.delta ?? '', ts: e.ts, done: e.done, error: e.error, imageDataUrl: e.imageDataUrl }
      return { answers: [a, ...s.answers] }
    }
    const next = s.answers.slice()
    const cur = next[i]
    next[i] = { ...cur, text: cur.text + (e.delta ?? ''), done: e.done, error: e.error ?? cur.error, imageDataUrl: e.imageDataUrl ?? cur.imageDataUrl }
    return { answers: next }
  })
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  const s = await window.speaky.settings.set(patch)
  setState({ settings: s })
}

export async function reloadSettings(): Promise<void> {
  setState({ settings: await window.speaky.settings.get() })
}
