import { app, safeStorage } from 'electron'
import { promises as fs, existsSync, readFileSync } from 'fs'
import { join } from 'path'
import type { Settings } from '../shared/types'
import { DEFAULT_MODELS, DEFAULT_SHORTCUTS } from '../shared/config'

export const DEFAULT_SETTINGS: Settings = {
  autoMode: true,
  manualStyle: 'full',
  autoStyle: 'full',
  answerLanguage: 'English',
  screenshotMode: 'quality',
  skipNoise: true,
  resumeText: '',
  resumeFileName: '',
  jobDescription: '',
  notes: '',
  codingLanguage: 'Python',
  micDeviceId: 'default',
  shortcuts: { ...DEFAULT_SHORTCUTS },
  theme: 'dark',
  fontSize: 19,
  opacity: 0.96,
  alwaysOnTop: true,
  onboarded: false,
  models: { ...DEFAULT_MODELS }
}

const settingsPath = (): string => join(app.getPath('userData'), 'settings.json')
const keyPath = (): string => join(app.getPath('userData'), 'gemini.key')

let cache: Settings | null = null

export function loadSettings(): Settings {
  if (cache) return cache
  let stored: Partial<Settings> = {}
  try {
    if (existsSync(settingsPath())) stored = JSON.parse(readFileSync(settingsPath(), 'utf8'))
  } catch {
    stored = {}
  }
  cache = {
    ...DEFAULT_SETTINGS,
    ...stored,
    shortcuts: { ...DEFAULT_SHORTCUTS, ...(stored.shortcuts ?? {}) },
    models: { ...DEFAULT_MODELS, ...(stored.models ?? {}) }
  }
  // 1.0.0 saved gemini-4-live as the live model, which never connected (SDK defaulted to the v1 API).
  // Move those installs to the faster dedicated transcription model; a deliberate choice made later is kept.
  if (cache.models.live === 'gemini-4-live' && !stored.liveModelChosen) cache.models = { ...cache.models, live: DEFAULT_MODELS.live }
  return cache
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = loadSettings()
  cache = {
    ...current,
    ...patch,
    shortcuts: { ...current.shortcuts, ...(patch.shortcuts ?? {}) },
    models: { ...current.models, ...(patch.models ?? {}) }
  }
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  await fs.writeFile(settingsPath(), JSON.stringify(cache, null, 2), 'utf8')
  return cache
}

/* ---------- API key: encrypted at rest with safeStorage (DPAPI on Windows). Never logged. ---------- */

let keyCache: string | null = null

export function getApiKey(): string | null {
  if (keyCache) return keyCache
  try {
    if (existsSync(keyPath()) && safeStorage.isEncryptionAvailable()) {
      keyCache = safeStorage.decryptString(readFileSync(keyPath()))
      return keyCache
    }
  } catch {
    /* fall through to env */
  }
  // Developer convenience: GEMINI_API_KEY from the environment / .env file
  const env = process.env.GEMINI_API_KEY?.trim()
  return env ? env : null
}

export async function setApiKey(key: string): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows encryption (DPAPI) is not available, cannot store the key safely.')
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  await fs.writeFile(keyPath(), safeStorage.encryptString(key.trim()))
  keyCache = key.trim()
}

export async function clearApiKey(): Promise<void> {
  keyCache = null
  await fs.rm(keyPath(), { force: true })
}

/** Minimal .env loader (dev only): KEY=value lines, no logging. */
export function loadDotEnv(dir: string): void {
  const p = join(dir, '.env')
  if (!existsSync(p)) return
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
