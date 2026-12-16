/**
 * Model names live here (and can be overridden in Settings → Advanced).
 * Checked against the Gemini docs on 2026-12-16:
 *  - Live API: gemini-4-live (audio output only; input transcription via inputAudioTranscription)
 *  - Text + vision: gemini-3.8-flash (stable). gemini-3.5-flash-lite is the cheaper/faster option.
 */
export const DEFAULT_MODELS = {
  live: 'gemini-4-live',
  text: 'gemini-3.8-flash',
  vision: 'gemini-3.8-flash'
} as const

/** Live API input audio format. */
export const LIVE_SAMPLE_RATE = 16000
export const LIVE_AUDIO_MIME = `audio/pcm;rate=${LIVE_SAMPLE_RATE}`

/** Auto Mode: how long the interviewer must be silent before we treat the question as finished. */
export const SILENCE_MS = 1500
/** RMS level (0..1) above which an audio chunk counts as speech. */
export const VOICE_RMS = 0.012

export const CODING_LANGUAGES = [
  'Python',
  'JavaScript',
  'TypeScript',
  'Java',
  'C++',
  'C#',
  'Go',
  'Rust',
  'Kotlin',
  'Swift',
  'SQL'
] as const

export const DEFAULT_SHORTCUTS = {
  toggle: 'Ctrl+Shift+Space',
  answer: 'Ctrl+Enter',
  screenshot: 'Ctrl+Shift+U',
  snip: 'Ctrl+Shift+S'
}
