import { promises as fs } from 'fs'
import { join } from 'path'
import type { SessionData, SessionListItem } from '../shared/types'
import { sessionToMarkdown } from '../shared/markdown'

/** Saves each session under <baseDir>/<id>/ as session.json + session.md + screenshots/*.png */
export class SessionStore {
  constructor(private baseDir: string) {}

  dir(id: string): string {
    if (!/^[\w-]+$/.test(id)) throw new Error('Bad session id')
    return join(this.baseDir, id)
  }

  async save(session: SessionData): Promise<void> {
    const dir = this.dir(session.id)
    await fs.mkdir(join(dir, 'screenshots'), { recursive: true })
    const json = JSON.stringify(session, null, 2)
    // write-then-rename so a crash never leaves a half-written file
    await fs.writeFile(join(dir, 'session.json.tmp'), json, 'utf8')
    await fs.rename(join(dir, 'session.json.tmp'), join(dir, 'session.json'))
    await fs.writeFile(join(dir, 'session.md'), sessionToMarkdown(session), 'utf8')
  }

  async saveScreenshot(id: string, name: string, png: Buffer): Promise<void> {
    const dir = join(this.dir(id), 'screenshots')
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(join(dir, name), png)
  }

  async readScreenshot(id: string, name: string): Promise<Buffer | null> {
    if (!/^[\w.-]+$/.test(name)) return null
    try {
      return await fs.readFile(join(this.dir(id), 'screenshots', name))
    } catch {
      return null
    }
  }

  async load(id: string): Promise<SessionData | null> {
    try {
      const raw = await fs.readFile(join(this.dir(id), 'session.json'), 'utf8')
      return JSON.parse(raw) as SessionData
    } catch {
      return null
    }
  }

  async list(query = ''): Promise<SessionListItem[]> {
    let ids: string[] = []
    try {
      ids = await fs.readdir(this.baseDir)
    } catch {
      return []
    }
    const q = query.trim().toLowerCase()
    const items: SessionListItem[] = []
    for (const id of ids) {
      const s = await this.load(id)
      if (!s) continue
      if (q) {
        const hay = [s.title, s.summary ?? '', ...s.transcript.map((t) => t.text), ...s.answers.map((a) => a.question + ' ' + a.text)]
          .join('\n')
          .toLowerCase()
        if (!hay.includes(q)) continue
      }
      const firstQ = s.answers.find((a) => a.question)?.question ?? s.transcript[0]?.text ?? ''
      items.push({
        id: s.id,
        title: s.title,
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        mode: s.mode,
        questionCount: s.answers.length,
        preview: firstQ.slice(0, 140)
      })
    }
    return items.sort((a, b) => b.startedAt - a.startedAt)
  }

  async remove(id: string): Promise<void> {
    await fs.rm(this.dir(id), { recursive: true, force: true })
  }
}
