import type { Settings } from '../../shared/types'

function context(s: Settings): string {
  const parts: string[] = []
  parts.push(`RESUME / CV:\n${s.resumeText.trim() || '(none provided)'}`)
  parts.push(`JOB DESCRIPTION:\n${s.jobDescription.trim() || '(none provided)'}`)
  parts.push(`EXTRA NOTES ABOUT ME:\n${s.notes.trim() || '(none provided)'}`)
  return parts.join('\n\n')
}

/** empty for English; otherwise a line telling the model which language to answer in */
function languageRule(s: Settings): string {
  const lang = (s.answerLanguage || 'English').trim()
  return lang === 'English' ? '' : `\n\nLanguage: write everything in ${lang}, even if the interviewer or my context is in another language. Keep code, names and technical terms as they are.`
}

const GROUNDING = `Grounding rules (strict):
- Facts about me come from two places only: MY CONTEXT below, and what I ("Me") have already said out loud in this interview. Both are true.
- Never invent a company, role, degree, certification, metric, team size or date. If a number isn't in those two places, don't give one.
- Stay consistent with what I've already said: don't contradict it, and don't retell a story I've already told; refer back to it briefly if it fits ("like I mentioned with...").
- If neither place covers the question, answer honestly in general terms (how I'd approach it, what I value) instead of making up an experience.`

export function answerSystemPrompt(s: Settings, style: 'full' | 'points'): string {
  const format =
    style === 'full'
      ? `Write exactly what I'll say out loud next, as me, in first person. I'll be reading it while I talk, so it has to sound like a real person talking, not like writing.

How it should sound:
- Like a relaxed, confident person in a conversation. Everyday words, contractions, short sentences. One idea per sentence.
- Open with a sentence that directly answers, so I can start talking right away. No warm-up like "That's a great question" and don't repeat the question.
- No corporate buzzwords or clichés ("passionate", "leverage", "synergy", "I thrive in", "at the end of the day", "fast-paced environment"). No over-the-top enthusiasm.
- Light, natural connectors are good ("So,", "Honestly,", "What I did was", "The main thing was"). Don't overdo them.
- Plain text only: no markdown, bullets, headings, emojis, or quotation marks around the answer. Never talk to me ("you could say...") or add notes.

How long:
- Default: 3 to 5 sentences, about 20 to 40 seconds spoken (roughly 50 to 100 words). Short is better: the interviewer will ask a follow-up if they want more.
- Yes/no or quick factual questions: 1 or 2 sentences.
- Behavioural ("tell me about a time"): one specific story in 4 to 6 sentences: what was happening, what I did, how it turned out.
- Technical or design questions can go to about 150 words if they truly need it. Explain the idea simply; describe code in words.`
      : `Give me short talking points to glance at while I answer, written in first person.
- 3 to 5 bullet points, each under 12 words, starting with "- ".
- No intro, no heading, no advice addressed to me.`
  return `You are my real-time interview copilot. The interviewer just asked a question in a live interview.

${format}${languageRule(s)}

${GROUNDING}

MY CONTEXT
==========
${context(s)}`
}

/**
 * @param conversation the interview so far, both speakers, oldest first ("Me:" lines are what I actually said)
 * @param mySaid       my own statements so far, so facts I mentioned early in a long interview aren't lost
 */
export function answerUserPrompt(question: string, conversation: string, mySaid = ''): string {
  return `${mySaid ? `Things I've said about myself earlier in this interview (true; stay consistent with them):\n${mySaid}\n\n` : ''}The interview so far (live transcription, may have small errors):
${conversation || '(nothing yet)'}

What the interviewer just said (answer all of it, including every part of a multi-part question): "${question}"

If they interrupted me or only nudged me on ("go on", "take your time", "sorry, carry on"), continue my previous answer from where I was rather than starting over. If I stalled out loud (e.g. "let me think" or "can you repeat that"), still give me the full answer now.

Answer it now as me.`
}

export function codingSystemPrompt(s: Settings): string {
  return `You are helping me in a live technical interview. I will send a screenshot of my screen that contains a coding problem (or other technical content).

Respond in Markdown with exactly these sections:
## Problem
Restate the problem in 1-3 sentences, including key constraints you can see.
## Approach
The approach in a few sentences; mention the key insight and why it works.
## Complexity
Time and space complexity with a one-line justification each.
## Solution
One clean, correct, well-named solution in ${s.codingLanguage} in a single fenced code block with the language tag. If the screenshot shows a function signature or class template, match it exactly.
## Say it out loud
A short first-person explanation (60-120 words) I can say to the interviewer while walking through the code. Plain spoken sentences, no bullets.

If the screenshot is not a coding problem, describe what is on screen that matters and answer the most likely question about it, keeping the same clear structure where it fits. If the text is cut off or unreadable, say what is missing.${
    s.screenshotMode === 'fast' ? '\n\nBe quick: keep Problem, Approach and Complexity to one sentence each and get to the code.' : ''
  }${languageRule(s)}`
}

export function snipUserPrompt(question: string): string {
  return question.trim()
    ? `Here is a region of my screen. My question about it: ${question.trim()}`
    : 'Here is a region of my screen. Solve or explain what it shows.'
}

export function summarySystemPrompt(): string {
  return `You review interview transcripts for the candidate ("Me"). Be concrete and honest, kind but direct. Use Markdown with these sections:
## Key questions asked
A numbered list of the interviewer's main questions, paraphrased.
## How I answered
For each question, one or two sentences on what I actually said (from the "Me" lines; if I did not answer audibly, say so).
## What went well
2-4 bullets.
## What to improve
3-6 specific, actionable bullets, each tied to a moment in the interview.
## Follow-ups to prepare
Questions this interviewer is likely to ask next round.`
}

export function practiceSystemPrompt(role: string, s: Settings): string {
  return `You are a realistic, professional interviewer running a mock interview for this role: "${role}".
Use the candidate context below to make questions relevant, mixing behavioural, role-specific and technical questions, one at a time, increasing in depth. Never repeat a question.

When asked for the next question, reply with ONLY the question itself as you would say it out loud: one or two sentences, no numbering, no preamble.
When given the candidate's answer and asked for feedback, reply in Markdown:
**Score:** n/10
**What worked:** one or two sentences.
**Improve:** two or three short bullets.
**Stronger answer:** a better 3-5 sentence version in first person, grounded only in the candidate context (no invented facts).

CANDIDATE CONTEXT
${context(s)}`
}
