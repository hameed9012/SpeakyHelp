import { SILENCE_MS } from './config'

const QUESTION_STARTERS = [
  'what', 'why', 'how', 'when', 'where', 'who', 'which', 'whom', 'whose',
  'can', 'could', 'would', 'will', 'should', 'do', 'does', 'did', 'is', 'are',
  'was', 'were', 'have', 'has', 'had', 'tell', 'walk', 'describe', 'explain',
  'talk', 'give', 'share', 'imagine', 'suppose', 'say', 'name', 'list', 'design', 'implement', 'write'
]

const PROMPT_PHRASES = [
  'tell me', 'walk me through', 'talk me through', 'describe', 'explain', 'give me an example',
  'talk about', 'share an example', 'share a time', 'how would you', 'what would you',
  'why do you', 'why should we', 'can you', 'could you', 'would you', 'have you ever', 'i would like to hear',
  "i'd like to hear", 'i want to hear', 'how do you', 'what are your', "what's your", 'what is your'
]

const SMALL_TALK: RegExp[] = [
  /^(hi|hello|hey|good (morning|afternoon|evening))\b/,
  /\bhow are you( doing)?( today)?\b/,
  /\bcan you hear me\b/,
  /\bcan you see my screen\b/,
  /\bnice to (meet|see) you\b/,
  /\bhow('?s| is) (it going|your day|everything)\b/,
  /\b(are you|is everyone) ready\b/,
  /\bshall we (start|begin|get started)\b/,
  /\b(is|was) the (audio|sound|connection) ok(ay)?\b/,
  /\bdid you find (us|the link)\b/,
  /\bcan you (unmute|mute)\b/,
  /\bis my (audio|video|mic)\b/
]

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function words(text: string): string[] {
  return normalize(text).split(' ').filter(Boolean)
}

/** Split into sentences, keeping the terminating punctuation. */
export function sentences(text: string): string[] {
  return (text.match(/[^.!?]+[.!?]*/g) ?? []).map((s) => s.trim()).filter(Boolean)
}

/** True if the whole chunk is just small talk / logistics, not an interview question. */
export function isSmallTalk(text: string): boolean {
  const n = normalize(text)
  const w = n.split(' ').filter(Boolean)
  if (w.length === 0) return true
  const hit = SMALL_TALK.some((r) => r.test(n))
  // Long chunks that also contain small talk usually contain a real question too.
  return hit && w.length <= 12
}

function sentenceIsQuestion(s: string): boolean {
  const n = normalize(s)
  const w = n.split(' ').filter(Boolean)
  if (w.length < 3) return false
  if (isSmallTalk(s)) return false
  if (s.trim().endsWith('?')) return true
  if (QUESTION_STARTERS.includes(w[0])) {
    // "So what..." handled below; bare statements like "Is fine." are too short anyway.
    return true
  }
  return PROMPT_PHRASES.some((p) => n.includes(p))
}

/** Does this interviewer text contain a real interview question / prompt? */
export function isLikelyQuestion(text: string): boolean {
  if (!text || words(text).length < 3) return false
  if (isSmallTalk(text)) return false
  const parts = sentences(text)
  return parts.some((s) => sentenceIsQuestion(s.replace(/^(so|okay|ok|alright|right|and|now|great|cool|well)[,\s]+/i, '')))
}

/** Pull the question itself out of a longer chunk (from the first question sentence onwards). */
export function extractQuestion(text: string): string {
  const parts = sentences(text)
  const idx = parts.findIndex((s) => sentenceIsQuestion(s.replace(/^(so|okay|ok|alright|right|and|now|great|cool|well)[,\s]+/i, '')))
  if (idx < 0) return text.trim()
  // keep one sentence of lead-in context if there is one ("Let's talk about X. What did you...")
  return parts.slice(Math.max(0, idx - 1)).join(' ').trim()
}

const STOP = new Set(['the', 'a', 'an', 'you', 'your', 'me', 'to', 'of', 'and', 'in', 'on', 'for', 'about', 'so', 'is', 'are', 'do', 'that', 'it', 'can', 'could', 'would', 'i'])

export function similarity(a: string, b: string): number {
  const A = new Set(words(a).filter((w) => !STOP.has(w)))
  const B = new Set(words(b).filter((w) => !STOP.has(w)))
  if (A.size === 0 || B.size === 0) return 0
  let inter = 0
  for (const w of A) if (B.has(w)) inter++
  return inter / (A.size + B.size - inter)
}

export function isDuplicate(question: string, previous: string[], threshold = 0.7): boolean {
  return previous.some((p) => similarity(question, p) >= threshold)
}

/**
 * Auto Mode question detector. Feed it interviewer transcript text and voice activity,
 * call tick() regularly; it returns a question once the interviewer has been quiet for SILENCE_MS.
 */
export class QuestionDetector {
  private pending = ''
  private lastActivity = 0
  private answered: string[] = []

  constructor(private silenceMs = SILENCE_MS) {}

  addText(text: string, now: number): void {
    if (!text) return
    this.pending = (this.pending + ' ' + text).replace(/\s+/g, ' ').trim()
    this.lastActivity = now
  }

  voice(now: number): void {
    this.lastActivity = now
  }

  get pendingText(): string {
    return this.pending
  }

  /** Returns a question to answer, or null. Clears pending text once silence is reached. */
  tick(now: number): string | null {
    if (!this.pending) return null
    if (now - this.lastActivity < this.silenceMs) return null
    const text = this.pending
    this.pending = ''
    if (!isLikelyQuestion(text)) return null
    const q = extractQuestion(text)
    if (isDuplicate(q, this.answered)) return null
    this.answered.push(q)
    return q
  }

  /** Manual trigger: take whatever is pending (or the fallback) and mark it answered. */
  takeForManual(fallback: string): string {
    const text = (this.pending || fallback).trim()
    this.pending = ''
    if (text) this.answered.push(extractQuestion(text))
    return text ? extractQuestion(text) : ''
  }

  reset(): void {
    this.pending = ''
    this.answered = []
    this.lastActivity = 0
  }
}
