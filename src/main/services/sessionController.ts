import { randomUUID } from 'crypto'
import type {
  AnswerEvent,
  AnswerItem,
  AnswerKind,
  RecordingStatus,
  SessionData,
  Settings,
  Speaker,
  StreamState,
  TranscriptEntry
} from '../../shared/types'
import { QuestionDetector, type InterviewerTurn } from '../../shared/questionDetect'
import { isNoise, stripFillers } from '../../shared/noise'
import type { ChatMessage, LLMProvider, TranscriptionProvider, TranscriptionStream } from '../providers/types'
import type { SessionStore } from '../sessionStore'
import { answerSystemPrompt, answerUserPrompt, codingSystemPrompt, practiceSystemPrompt, snipUserPrompt, summarySystemPrompt } from './prompts'

export interface ControllerEvents {
  transcript(e: TranscriptEntry): void
  answer(e: AnswerEvent): void
  status(s: RecordingStatus): void
  error(message: string): void
  stream(streamId: string, delta: string | undefined, done: boolean, error?: string): void
}

const LABEL: Record<Speaker, string> = { interviewer: 'Interviewer', me: 'Me' }
/** a new transcript line starts after this much quiet from the same speaker */
const LINE_GAP_MS = 2500
/** Transcript lines (both speakers) sent with every answer request. */
const RECENT_LINES = 40
/** Cap for my older statements carried forward from earlier in the interview. */
const MY_SAID_MAX_CHARS = 4000

export function newSessionId(now = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}-${randomUUID().slice(0, 4)}`
}

export class SessionController {
  private session: SessionData | null = null
  private streams: Partial<Record<Speaker, TranscriptionStream>> = {}
  private streamState: Record<Speaker, StreamState> = { interviewer: 'off', me: 'off' }
  private openLine: Partial<Record<Speaker, { entry: TranscriptEntry; last: number; final: string }>> = {}
  private detector = new QuestionDetector()
  private ticker: NodeJS.Timeout | null = null
  private saveTimer: NodeJS.Timeout | null = null
  private history: ChatMessage[] = []
  private practiceHistory: ChatMessage[] = []
  /** answers still streaming; each finishes on its own (a newer question never cancels an older answer) */
  private answering = new Set<AbortController>()
  private inflightQuestions = new Set<string>()
  private lastErrorAt: Record<string, number> = {}
  /** per side: are its words sent to the AI? Transcription and saving carry on either way. */
  private aiHears: Record<Speaker, boolean> = { interviewer: true, me: true }

  constructor(
    private llm: LLMProvider,
    private stt: TranscriptionProvider,
    private store: SessionStore,
    private settings: () => Settings,
    private ev: ControllerEvents
  ) {}

  get current(): SessionData | null {
    return this.session
  }

  status(): RecordingStatus {
    return {
      recording: !!this.session,
      sessionId: this.session?.id ?? null,
      startedAt: this.session?.startedAt ?? null,
      mode: this.session?.mode ?? null,
      streams: { ...this.streamState },
      aiHears: { ...this.aiHears }
    }
  }

  start(mode: 'interview' | 'practice', practiceRole?: string): SessionData {
    if (this.session) return this.session
    const now = Date.now()
    this.session = {
      id: newSessionId(),
      title:
        mode === 'practice'
          ? `Practice: ${practiceRole || 'Interview'}`
          : `Interview ${new Date(now).toLocaleDateString()} ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      startedAt: now,
      mode,
      transcript: [],
      answers: [],
      screenshots: [],
      practiceRole
    }
    this.detector.reset()
    this.history = []
    this.practiceHistory = []
    this.openLine = {}
    this.aiHears = { interviewer: true, me: true }
    this.ticker = setInterval(() => this.tick(), 250)
    this.emitStatus()
    this.scheduleSave()
    return this.session
  }

  async stop(): Promise<string | null> {
    const s = this.session
    if (!s) return null
    if (this.ticker) clearInterval(this.ticker)
    this.ticker = null
    for (const sp of Object.keys(this.streams) as Speaker[]) this.streams[sp]?.close()
    this.streams = {}
    this.answering.forEach((c) => c.abort())
    this.streamState = { interviewer: 'off', me: 'off' }
    s.endedAt = Date.now()
    this.session = null
    if (this.saveTimer) clearTimeout(this.saveTimer)
    await this.store.save(s)
    this.emitStatus()
    return s.id
  }

  /**
   * Stop (or resume) giving the AI one side of the conversation. The words are still transcribed,
   * shown and saved, so the final transcript and summary have everything.
   */
  setAiHears(speaker: Speaker, on: boolean): void {
    if (this.aiHears[speaker] === on) return
    this.aiHears[speaker] = on
    // the next words start a new line carrying the new state
    this.closeLine(speaker)
    if (speaker === 'interviewer' && !on) this.detector.reset()
    this.emitStatus()
  }

  /* ---------------- audio + transcription ---------------- */

  audio(speaker: Speaker, pcm: Buffer, rms: number): void {
    if (!this.session) return
    let stream = this.streams[speaker]
    if (!stream) {
      stream = this.stt.createStream(LABEL[speaker], {
        onText: (t) => this.onText(speaker, t),
        onInterim: (t) => this.onInterim(speaker, t),
        onTurnEnd: () => this.closeLine(speaker),
        onState: (st, detail) => {
          this.streamState[speaker] = st
          this.emitStatus()
          if (st === 'error' && detail) this.error(`${LABEL[speaker]} transcription: ${detail}`)
        }
      })
      this.streams[speaker] = stream
    }
    stream.send(pcm)
  }

  private lineFor(speaker: Speaker, now: number): { entry: TranscriptEntry; last: number; final: string } {
    let line = this.openLine[speaker]
    if (line && now - line.last > LINE_GAP_MS) {
      this.closeLine(speaker)
      line = undefined
    }
    if (!line) {
      const entry: TranscriptEntry = { id: randomUUID(), speaker, text: '', ts: now, ...(this.aiHears[speaker] ? {} : { offAi: true }) }
      this.session!.transcript.push(entry)
      line = { entry, last: now, final: '' }
      this.openLine[speaker] = line
    }
    return line
  }

  private onText(speaker: Speaker, text: string): void {
    if (!this.session) return
    const now = Date.now()
    const line = this.lineFor(speaker, now)
    // Live API sends word pieces with their own leading spaces; join carefully
    line.final = (line.final + text).replace(/\s+/g, ' ').trimStart()
    line.entry.text = line.final
    line.last = now
    this.ev.transcript({ ...line.entry })
    if (speaker === 'interviewer' && !line.entry.offAi) this.detector.addText(text, now)
    this.scheduleSave()
  }

  /** Partial text shown while someone is still talking. Not fed to question detection; the final text replaces it. */
  private onInterim(speaker: Speaker, text: string): void {
    if (!this.session || !text.trim()) return
    const now = Date.now()
    const line = this.lineFor(speaker, now)
    line.entry.text = `${line.final} ${text}`.replace(/\s+/g, ' ').trim()
    line.last = now
    this.ev.transcript({ ...line.entry })
    // still talking: holds Auto Mode back until the words stop changing
    if (speaker === 'interviewer' && !line.entry.offAi) this.detector.setInterim(text, now)
  }

  private closeLine(speaker: Speaker): void {
    const line = this.openLine[speaker]
    // drop an unconfirmed partial tail; its final text will start the next line
    if (line && line.final && line.entry.text !== line.final) {
      line.entry.text = line.final
      this.ev.transcript({ ...line.entry })
    }
    delete this.openLine[speaker]
  }

  private tick(): void {
    if (!this.session || this.session.mode !== 'interview') return
    if (!this.settings().autoMode) return
    const turn = this.detector.tick(Date.now())
    // "um", "[noise]" and the like: nothing to answer
    if (turn && this.settings().skipNoise && isNoise(turn.question)) return
    if (turn) void this.answer(turn, 'auto')
  }

  /* ---------------- answers ---------------- */

  /** The last `limit` transcript lines, both speakers, oldest first. */
  private recentTranscript(limit = RECENT_LINES): string {
    if (!this.session) return ''
    return this.session.transcript
      .slice(-limit)
      .filter((t) => t.text.trim() && !t.offAi)
      .map((t) => `${LABEL[t.speaker]}: ${this.clean(t.text)}`)
      .filter((l) => !l.endsWith(': '))
      .join('\n')
  }

  /**
   * Everything I said before the recent window, so facts I mentioned early in a long interview
   * (my projects, numbers, why I want the job) still shape later answers. Newest kept if too long.
   */
  private earlierMySaid(limit = RECENT_LINES): string {
    if (!this.session) return ''
    const older = this.session.transcript.slice(0, -limit).filter((t) => t.speaker === 'me' && t.text.trim() && !t.offAi)
    let text = older.map((t) => `- ${t.text.trim()}`).join('\n')
    if (text.length > MY_SAID_MAX_CHARS) text = '…' + text.slice(-MY_SAID_MAX_CHARS)
    return text
  }

  /** transcript text as the AI sees it: fillers out when "Skip noise" is on (the saved transcript keeps them) */
  private clean(text: string): string {
    return this.settings().skipNoise ? stripFillers(text) : text
  }

  /** Ctrl+Enter / "Answer now". */
  async answerNow(): Promise<void> {
    if (!this.session) {
      this.error('Start a session first, then press Answer now.')
      return
    }
    const lastInterviewer = [...this.session.transcript].reverse().find((t) => t.speaker === 'interviewer' && !t.offAi)?.text ?? ''
    const turn = this.detector.takeForManual(lastInterviewer)
    if (!turn) {
      this.error('No interviewer question in the transcript yet.')
      return
    }
    // already being answered: don't start a duplicate (the card is on screen)
    if (this.inflightQuestions.has(turn.question)) return
    await this.answer(turn, 'manual')
  }

  /** A question I typed. Works outside a session too (answered from my resume; not saved). */
  async askTyped(text: string): Promise<void> {
    const q = text.trim()
    if (!q) return
    await this.answer({ turn: q, question: q }, 'manual', true)
  }

  private async answer({ turn, question }: InterviewerTurn, kind: AnswerKind, typed = false): Promise<void> {
    const session = this.session
    if (!session && !typed) return
    const s = this.settings()
    const style = kind === 'auto' ? s.autoStyle : s.manualStyle
    const ctrl = new AbortController()
    this.answering.add(ctrl)
    this.inflightQuestions.add(question)
    const item: AnswerItem = { id: randomUUID(), kind, question, text: '', ts: Date.now(), done: false }
    session?.answers.push(item)
    this.ev.answer({ id: item.id, kind, question, ts: item.ts, done: false })
    // earlier suggestions (so it doesn't repeat itself) + the real conversation, including what I actually said
    const messages: ChatMessage[] = [
      ...this.history.slice(-6),
      { role: 'user', text: answerUserPrompt(this.clean(turn) || turn, this.recentTranscript(), this.earlierMySaid()) }
    ]
    try {
      const full = await this.llm.streamText(
        { model: s.models.text, system: answerSystemPrompt(s, style), messages, temperature: 0.7, signal: ctrl.signal },
        (delta) => {
          item.text += delta
          this.ev.answer({ id: item.id, kind, question, ts: item.ts, delta, done: false })
        }
      )
      item.text = full
      item.done = true
      this.history.push({ role: 'user', text: `Interviewer asked: ${question}` }, { role: 'model', text: full })
      this.ev.answer({ id: item.id, kind, question, ts: item.ts, done: true })
    } catch (err) {
      item.done = true
      item.error = ctrl.signal.aborted ? 'Stopped.' : `${(err as Error).message} Press Ctrl+Enter to try again.`
      this.ev.answer({ id: item.id, kind, question, ts: item.ts, done: true, error: item.error })
    } finally {
      this.answering.delete(ctrl)
      this.inflightQuestions.delete(question)
      this.scheduleSave()
    }
  }

  /** Screenshot / snip analysis. Works with or without an active session. */
  async analyzeImage(png: Buffer, kind: 'screen' | 'snip', question = ''): Promise<void> {
    const s = this.settings()
    const id = randomUUID()
    const ts = Date.now()
    const imageName = `${kind}-${ts}.png`
    const label = kind === 'screen' ? 'Full screen capture' : question.trim() || 'Screen snip'
    const item: AnswerItem = { id, kind, question: label, text: '', ts, done: false, image: imageName }
    const session = this.session
    if (session) {
      session.answers.push(item)
      session.screenshots.push(imageName)
      await this.store.saveScreenshot(session.id, imageName, png)
    }
    const imageDataUrl = `data:image/png;base64,${png.toString('base64')}`
    this.ev.answer({ id, kind, question: label, ts, done: false, image: imageName, imageDataUrl })
    try {
      const text = kind === 'screen' ? 'Here is my screen. Solve the problem shown.' : snipUserPrompt(question)
      await this.llm.streamText(
        {
          model: s.models.vision,
          system: codingSystemPrompt(s),
          messages: [{ role: 'user', text, images: [{ mimeType: 'image/png', base64: png.toString('base64') }] }],
          temperature: 0.3,
          thinking: s.screenshotMode === 'fast' ? 'low' : 'high'
        },
        (delta) => {
          item.text += delta
          this.ev.answer({ id, kind, question: label, ts, delta, done: false })
        }
      )
      item.done = true
      this.ev.answer({ id, kind, question: label, ts, done: true })
    } catch (err) {
      item.done = true
      item.error = (err as Error).message
      this.ev.answer({ id, kind, question: label, ts, done: true, error: item.error })
    }
    this.scheduleSave()
  }

  /* ---------------- summary ---------------- */

  async summarize(sessionId: string): Promise<string> {
    const data = await this.store.load(sessionId)
    if (!data) throw new Error('Session not found.')
    const transcript = data.transcript.map((t) => `${LABEL[t.speaker]}: ${t.text}`).join('\n')
    const suggestions = data.answers.map((a) => `Q: ${a.question}\nSuggested: ${a.text.slice(0, 600)}`).join('\n\n')
    const streamId = `summary:${sessionId}`
    let full = ''
    try {
      full = await this.llm.streamText(
        {
          model: this.settings().models.text,
          system: summarySystemPrompt(),
          messages: [{ role: 'user', text: `TRANSCRIPT\n${transcript || '(empty)'}\n\nAI SUGGESTIONS SHOWN DURING THE INTERVIEW\n${suggestions || '(none)'}` }],
          temperature: 0.4
        },
        (d) => this.ev.stream(streamId, d, false)
      )
      this.ev.stream(streamId, undefined, true)
    } catch (err) {
      this.ev.stream(streamId, undefined, true, (err as Error).message)
      throw err
    }
    data.summary = full
    await this.store.save(data)
    return full
  }

  /* ---------------- practice mode ---------------- */

  async practiceQuestion(): Promise<string> {
    const s = this.settings()
    const role = this.session?.practiceRole || 'the role'
    this.practiceHistory.push({ role: 'user', text: 'Ask me the next interview question.' })
    const streamId = 'practice'
    try {
      const q = await this.llm.streamText(
        { model: s.models.text, system: practiceSystemPrompt(role, s), messages: this.practiceHistory.slice(-20), temperature: 0.9 },
        (d) => this.ev.stream(streamId, d, false)
      )
      this.ev.stream(streamId, undefined, true)
      this.practiceHistory.push({ role: 'model', text: q })
      if (this.session) {
        const entry: TranscriptEntry = { id: randomUUID(), speaker: 'interviewer', text: q.trim(), ts: Date.now() }
        this.session.transcript.push(entry)
        this.ev.transcript(entry)
        this.closeLine('me')
        this.scheduleSave()
      }
      return q.trim()
    } catch (err) {
      this.practiceHistory.pop()
      this.ev.stream(streamId, undefined, true, (err as Error).message)
      throw err
    }
  }

  async practiceFeedback(answer: string): Promise<string> {
    const s = this.settings()
    const role = this.session?.practiceRole || 'the role'
    this.closeLine('me')
    this.practiceHistory.push({ role: 'user', text: `My answer: ${answer || '(I did not say anything)'}\n\nGive me feedback on that answer.` })
    const streamId = 'practice-feedback'
    try {
      const fb = await this.llm.streamText(
        { model: s.models.text, system: practiceSystemPrompt(role, s), messages: this.practiceHistory.slice(-20), temperature: 0.5 },
        (d) => this.ev.stream(streamId, d, false)
      )
      this.ev.stream(streamId, undefined, true)
      this.practiceHistory.push({ role: 'model', text: fb })
      if (this.session) {
        const lastQ = [...this.session.transcript].reverse().find((t) => t.speaker === 'interviewer')?.text ?? ''
        this.session.answers.push({ id: randomUUID(), kind: 'manual', question: `Feedback: ${lastQ}`, text: fb, ts: Date.now(), done: true })
        this.scheduleSave()
      }
      return fb
    } catch (err) {
      this.practiceHistory.pop()
      this.ev.stream(streamId, undefined, true, (err as Error).message)
      throw err
    }
  }

  /* ---------------- misc ---------------- */

  private error(message: string): void {
    const now = Date.now()
    if (now - (this.lastErrorAt[message] ?? 0) < 5000) return
    this.lastErrorAt[message] = now
    this.ev.error(message)
  }

  private emitStatus(): void {
    this.ev.status(this.status())
  }

  private scheduleSave(): void {
    if (this.saveTimer || !this.session) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      const s = this.session
      if (s) this.store.save(s).catch((e) => this.error(`Could not save session: ${(e as Error).message}`))
    }, 1500)
  }
}
