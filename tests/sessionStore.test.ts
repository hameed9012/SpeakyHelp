import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { SessionStore } from '../src/main/sessionStore'
import { sessionToMarkdown, sessionToText } from '../src/shared/markdown'
import type { SessionData } from '../src/shared/types'

const dir = mkdtempSync(join(tmpdir(), 'speaky-test-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function sample(id: string, startedAt: number, text = 'Tell me about yourself.'): SessionData {
  return {
    id,
    title: `Interview ${id}`,
    startedAt,
    endedAt: startedAt + 60_000,
    mode: 'interview',
    transcript: [
      { id: 't1', speaker: 'interviewer', text, ts: startedAt + 1000 },
      { id: 't2', speaker: 'me', text: 'Sure, I am a backend developer.', ts: startedAt + 5000 }
    ],
    answers: [{ id: 'a1', kind: 'auto', question: text, text: "I'm a backend developer who loves distributed systems.", ts: startedAt + 3000, done: true }],
    screenshots: []
  }
}

describe('SessionStore', () => {
  const store = new SessionStore(dir)

  it('saves and loads a session round-trip, with markdown alongside', async () => {
    const s = sample('20260101-100000-abcd', 1_700_000_000_000)
    await store.save(s)
    expect(await store.load(s.id)).toEqual(s)
    const md = join(dir, s.id, 'session.md')
    expect(existsSync(md)).toBe(true)
    expect(readFileSync(md, 'utf8')).toContain('**Interviewer:**'.replace('**Interviewer:**', 'Interviewer:'))
  })

  it('stores and reads screenshots', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47])
    await store.saveScreenshot('20260101-100000-abcd', 'screen-1.png', png)
    expect(await store.readScreenshot('20260101-100000-abcd', 'screen-1.png')).toEqual(png)
    expect(await store.readScreenshot('20260101-100000-abcd', '../evil.png')).toBeNull()
  })

  it('lists newest first and searches text', async () => {
    await store.save(sample('20260102-100000-efgh', 1_700_000_100_000, 'How do you handle conflict?'))
    const all = await store.list()
    expect(all.map((x) => x.id)).toEqual(['20260102-100000-efgh', '20260101-100000-abcd'])
    const hits = await store.list('conflict')
    expect(hits.map((x) => x.id)).toEqual(['20260102-100000-efgh'])
  })

  it('deletes', async () => {
    await store.remove('20260102-100000-efgh')
    expect(await store.load('20260102-100000-efgh')).toBeNull()
  })

  it('rejects path-traversal ids', () => {
    expect(() => store.dir('../../etc')).toThrow()
  })
})

describe('export', () => {
  it('renders markdown and text', () => {
    const s = sample('x', 1_700_000_000_000)
    const md = sessionToMarkdown(s)
    expect(md).toContain('# Interview x')
    expect(md).toContain('Interviewer:** Tell me about yourself.')
    expect(md).toContain('Me:** Sure, I am a backend developer.')
    expect(md).toContain('### Auto answer')
    const txt = sessionToText(s)
    expect(txt).toContain('Interviewer: Tell me about yourself.')
    expect(txt).toContain('AI SUGGESTIONS')
  })
})
