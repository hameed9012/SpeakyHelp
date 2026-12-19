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

/** What the interviewer said in one turn, and the question in it (for display and de-duplication). */
export interface InterviewerTurn {
  /** everything they said since the last answer was triggered, so asides and multi-part questions keep their context */
  turn: string
  /** the question part, shown as the answer card's title */
  question: string
}

/**
 * Auto Mode question detector.
 *
 * "Silence" is measured from the transcription, not from audio volume: while the interviewer is
 * talking, live (interim) text keeps changing; once it stops changing for `silenceMs` they are done.
 * Background noise on a call (line hiss, music, a fan) produces no words, so it can never hold an
 * answer back the way a volume threshold did.
 */
export class QuestionDetector {
  /** finalized interviewer text since the last trigger */
  private finals = ''
  /** current partial segment, replaced on every update */
  private interim = ''
  private lastActivity = 0
  private answered: string[] = []
  private lastTurn: InterviewerTurn | null = null

  constructor(private silenceMs = SILENCE_MS) {}

  /** A finalized piece of interviewer speech. */
  addText(text: string, now: number): void {
    if (!text.trim()) return
    this.finals = (this.finals + ' ' + text).replace(/\s+/g, ' ').trim()
    this.interim = ''
    this.lastActivity = now
  }

  /** A partial hypothesis for the segment being spoken right now: they are still talking. */
  setInterim(text: string, now: number): void {
    const t = text.replace(/\s+/g, ' ').trim()
    if (t === this.interim) return
    this.interim = t
    this.lastActivity = now
  }

  get pendingText(): string {
    return `${this.finals} ${this.interim}`.trim()
  }

  /** Returns the interviewer's turn once they've been quiet long enough and it contains a question. */
  tick(now: number): InterviewerTurn | null {
    const quiet = now - this.lastActivity
    if (quiet < this.silenceMs) return null
    // normally the final text is in by now; if it is late, use the partial text rather than keep waiting
    const useInterim = this.interim !== '' && (this.finals === '' || quiet >= this.silenceMs + INTERIM_GRACE_MS)
    if (this.interim && !useInterim && quiet < this.silenceMs + INTERIM_GRACE_MS) return null
    const text = useInterim ? this.pendingText : this.finals
    if (!text) return null
    this.finals = ''
    this.interim = ''
    if (!isLikelyQuestion(text)) return null
    const question = extractQuestion(text)
    if (isDuplicate(question, this.answered)) return null
    this.answered.push(question)
    this.lastTurn = { turn: text, question }
    return this.lastTurn
  }

  /**
   * Manual trigger (Ctrl+Enter): what the interviewer has said since the last answer, or, if
   * nothing new, the last question again, or failing that their last line.
   */
  takeForManual(fallbackLine: string): InterviewerTurn | null {
    const pending = this.pendingText
    if (pending) {
      this.finals = ''
      this.interim = ''
      // just a nudge or interruption ("go on", "sorry, carry on"): it's still about the last question
      if (this.lastTurn && !isLikelyQuestion(pending)) {
        this.lastTurn = { turn: `${this.lastTurn.turn} … ${pending}`, question: this.lastTurn.question }
        return this.lastTurn
      }
      const question = extractQuestion(pending)
      this.answered.push(question)
      this.lastTurn = { turn: pending, question }
      return this.lastTurn
    }
    if (this.lastTurn) return this.lastTurn
    const line = fallbackLine.trim()
    return line ? { turn: line, question: extractQuestion(line) } : null
  }

  reset(): void {
    this.finals = ''
    this.interim = ''
    this.answered = []
    this.lastActivity = 0
    this.lastTurn = null
  }
}

/** If the final text for a segment hasn't arrived this long after the partial stopped changing, use the partial. */
const INTERIM_GRACE_MS = 1200
