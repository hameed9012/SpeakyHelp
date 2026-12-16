import type { Settings } from '../../shared/types'

function context(s: Settings): string {
  const parts: string[] = []
  parts.push(`RESUME / CV:\n${s.resumeText.trim() || '(none provided)'}`)
  parts.push(`JOB DESCRIPTION:\n${s.jobDescription.trim() || '(none provided)'}`)
  parts.push(`EXTRA NOTES ABOUT ME:\n${s.notes.trim() || '(none provided)'}`)
  return parts.join('\n\n')
}

const GROUNDING = `Grounding rules (strict):
- Only state facts about me that appear in MY CONTEXT below: employers, job titles, projects, degrees, schools, dates, tools and numbers.
- Never invent a company, role, degree, certification, metric, team size or date. If a number is not in my context, do not give one.
- If the question asks about something my context does not cover, answer honestly and in general terms (how I would approach it, what I value, what I'd want to learn) instead of making up an experience.`

export function answerSystemPrompt(s: Settings, style: 'full' | 'points'): string {
  const format =
    style === 'full'
      ? `Write exactly what I will say out loud, in first person, as me, the candidate.
- Natural spoken sentences, the way a confident, friendly professional actually talks. Contractions are fine.
- No bullet points, no headings, no markdown, no lists, no quotation marks around the answer.
- No meta commentary: never write "you could mention", "a good answer would", "tip:", or address me as "you".
- Start answering immediately; do not repeat the question back.
- Length: about 30 to 90 seconds spoken (roughly 80 to 220 words). Go longer only if the question truly needs it (for example a system design question).
- For behavioural questions, tell one concrete story from my context with situation, what I did, and the result, flowing as normal speech.
- For technical questions, explain clearly and correctly in spoken form; mention code only in words.`
      : `Give me short talking points to glance at while I answer, written in first person.
- 3 to 6 bullet points, each under 15 words, starting with "- ".
- No intro, no heading, no advice addressed to me.`
  return `You are my real-time interview copilot. The interviewer just asked a question in a live interview.

${format}

${GROUNDING}

MY CONTEXT
==========
${context(s)}`
}

export function answerUserPrompt(question: string, recentTranscript: string): string {
  return `Recent conversation (for context, may include transcription errors):
${recentTranscript || '(none)'}

The interviewer's question: "${question}"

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

If the screenshot is not a coding problem, describe what is on screen that matters and answer the most likely question about it, keeping the same clear structure where it fits. If the text is cut off or unreadable, say what is missing.`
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
