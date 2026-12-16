import type { SessionData } from './types'

function time(ts: number): string {
  const d = new Date(ts)
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

const LABEL = { interviewer: 'Interviewer', me: 'Me' } as const
const KIND = { auto: 'Auto answer', manual: 'Answer', screen: 'Screenshot', snip: 'Snip' } as const

export function sessionToMarkdown(s: SessionData): string {
  const out: string[] = []
  out.push(`# ${s.title}`, '')
  out.push(`Started ${new Date(s.startedAt).toLocaleString()}${s.endedAt ? `, ended ${new Date(s.endedAt).toLocaleString()}` : ''}`, '')
  if (s.practiceRole) out.push(`Practice interview for: ${s.practiceRole}`, '')
  if (s.summary) out.push('## Summary', '', s.summary.trim(), '')
  out.push('## Transcript', '')
  if (s.transcript.length === 0) out.push('_No transcript._', '')
  for (const t of s.transcript) out.push(`**[${time(t.ts)}] ${LABEL[t.speaker]}:** ${t.text}`, '')
  out.push('## AI suggestions', '')
  if (s.answers.length === 0) out.push('_None._', '')
  for (const a of s.answers) {
    out.push(`### ${KIND[a.kind]} · ${time(a.ts)}`, '')
    if (a.question) out.push(`> ${a.question.replace(/\n/g, '\n> ')}`, '')
    if (a.image) out.push(`![screenshot](screenshots/${a.image})`, '')
    out.push(a.text.trim() || (a.error ? `_Error: ${a.error}_` : '_Empty._'), '')
  }
  return out.join('\n')
}

export function sessionToText(s: SessionData): string {
  const out: string[] = []
  out.push(s.title, `Started ${new Date(s.startedAt).toLocaleString()}`, '')
  if (s.summary) out.push('SUMMARY', s.summary.trim(), '')
  out.push('TRANSCRIPT')
  for (const t of s.transcript) out.push(`[${time(t.ts)}] ${LABEL[t.speaker]}: ${t.text}`)
  out.push('', 'AI SUGGESTIONS')
  for (const a of s.answers) {
    out.push('', `--- ${KIND[a.kind]} (${time(a.ts)}) ---`)
    if (a.question) out.push(`Q: ${a.question}`)
    out.push(a.text.trim())
  }
  return out.join('\n')
}
