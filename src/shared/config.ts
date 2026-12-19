/**
 * Model names live here (and can be overridden in Settings → Advanced).
 * Checked against the Gemini docs on 2026-12-16:
 *  - Live API (v1beta only): gemini-transcribe-live-1, the dedicated transcription model (text, interim results).
 *    gemini-4-live also works (audio output only; transcription via inputAudioTranscription) but is ~8x slower to first text.
 *  - Text + vision: gemini-3.5-flash-lite. Measured 2026-12-17: ~0.6 s to first words, while gemini-3.8-flash,
 *    3.5-flash and 3.6-flash were returning 503s or taking 17-20 s. Bigger models can be picked in Settings;
 *    the backups below race in automatically if the chosen one is slow.
 */
export const DEFAULT_MODELS = {
  live: 'gemini-transcribe-live-1',
  text: 'gemini-3.5-flash-lite',
  vision: 'gemini-3.5-flash-lite'
} as const

/**
 * Backups, in order, raced against the chosen text/vision model when it is slow or overloaded, so answers
 * still arrive mid-interview. (gemini-2.5-flash-lite was retired: 404.)
 */
export const FALLBACK_TEXT_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'] as const

/** Live API input audio format. */
export const LIVE_SAMPLE_RATE = 16000
export const LIVE_AUDIO_MIME = `audio/pcm;rate=${LIVE_SAMPLE_RATE}`

/** Auto Mode: how long the interviewer must be silent before we treat the question as finished. */
export const SILENCE_MS = 1100
/** RMS level (0..1) above which an audio chunk counts as speech. */
export const VOICE_RMS = 0.012

/** languages offered for "AI answer language" */
export const ANSWER_LANGUAGES = [
  'English', 'Spanish', 'French', 'German', 'Portuguese', 'Italian', 'Dutch', 'Polish', 'Turkish', 'Russian', 'Ukrainian',
  'Arabic', 'Urdu', 'Hindi', 'Bengali', 'Indonesian', 'Malay', 'Vietnamese', 'Thai', 'Chinese (Simplified)',
  'Chinese (Traditional)', 'Japanese', 'Korean'
] as const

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
