import { app, BrowserWindow, desktopCapturer, dialog, globalShortcut, ipcMain, screen, session, shell, type NativeImage } from 'electron'
import { join } from 'path'
import { promises as fs } from 'fs'
import { clearApiKey, getApiKey, loadDotEnv, loadSettings, saveSettings, setApiKey } from './settings'
import { SessionStore } from './sessionStore'
import { GeminiLLM, GeminiTranscription } from './providers/gemini'
import { SessionController } from './services/sessionController'
import { captureDisplayOf, SnipController } from './services/capture'
import { extractResumeText } from './services/resume'
import { sessionToMarkdown, sessionToText } from '../shared/markdown'
import type { Settings, ShortcutAction, ShortcutResult, SnipRect, Speaker } from '../shared/types'

loadDotEnv(process.cwd())
// test hook: isolate profile data (used by the self-test)
if (process.env.SPEAKY_USERDATA) app.setPath('userData', process.env.SPEAKY_USERDATA)

const isDev = !app.isPackaged && !!process.env['ELECTRON_RENDERER_URL']
const PRELOAD = join(__dirname, '../preload/index.js')
const EXPANDED_MIN = { width: 360, height: 420 }
const PILL = { width: 252, height: 52 }

let win: BrowserWindow | null = null
let collapsed = false
let expandedBounds: Electron.Rectangle | null = null
let shortcutStatus: ShortcutResult[] = []
let pendingSnip: NativeImage | null = null

const store = new SessionStore(join(app.getPath('userData'), 'sessions'))
const llm = new GeminiLLM(getApiKey)
const stt = new GeminiTranscription(getApiKey, () => loadSettings().models.live)

function send(channel: string, payload?: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

const controller = new SessionController(llm, stt, store, loadSettings, {
  transcript: (e) => send('ev:transcript', e),
  answer: (e) => send('ev:answer', e),
  status: (s) => {
    send('ev:status', s)
    registerShortcuts()
  },
  error: (m) => send('ev:error', m),
  stream: (streamId, delta, done, error) => send('ev:stream', { streamId, delta, done, error })
})

/* ---------------------------------------------------------------- windows */

function loadRenderer(w: BrowserWindow, page: 'index' | 'snip', query: Record<string, string> = {}): void {
  const qs = new URLSearchParams(query).toString()
  if (isDev) void w.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/${page}.html${qs ? `?${qs}` : ''}`)
  else void w.loadFile(join(__dirname, `../renderer/${page}.html`), { query })
}

function createWindow(): void {
  const s = loadSettings()
  const wa = screen.getPrimaryDisplay().workArea
  const width = 460
  const height = 680
  win = new BrowserWindow({
    width,
    height,
    x: wa.x + wa.width - width - 24,
    y: wa.y + 24,
    minWidth: PILL.width,
    minHeight: PILL.height,
    frame: false,
    transparent: true,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    show: false,
    title: 'SpeakyHelp',
    backgroundColor: '#00000000',
    icon: join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  // NOTE: deliberately a normal, capturable window. No content protection of any kind.
  win.setAlwaysOnTop(true, 'floating')
  win.setOpacity(s.opacity)
  win.once('ready-to-show', () => win?.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('console-message', (e) => {
    if (isDev || process.env.SPEAKY_SELFTEST) console.log(`[renderer:${e.level}] ${e.message}`)
  })
  win.on('closed', () => (win = null))
  loadRenderer(win, 'index')

  if (process.env.SPEAKY_SELFTEST) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        if (process.env.SPEAKY_SELFTEST_PROBE) await runProbe()
        const img = await win!.webContents.capturePage()
        await fs.writeFile(process.env.SPEAKY_SELFTEST!, img.toPNG())
        console.log('[selftest] screenshot written')
        app.quit()
      }, Number(process.env.SPEAKY_SELFTEST_DELAY ?? 3000))
    })
  }
}

/** Self-test only: checks loopback + mic capture and real-display crop, logs results. */
async function runProbe(): Promise<void> {
  const out = process.env.SPEAKY_SELFTEST_PROBE!
  const audio = await win!.webContents.executeJavaScript(
    `(async () => {
      const r = {}
      try { const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }); r.loopbackAudioTracks = s.getAudioTracks().length; r.loopbackLabel = s.getAudioTracks()[0]?.label; s.getTracks().forEach(t => t.stop()) } catch (e) { r.loopbackError = String(e) }
      try { const m = await navigator.mediaDevices.getUserMedia({ audio: true }); r.micTracks = m.getAudioTracks().length; r.micLabel = m.getAudioTracks()[0]?.label; m.getTracks().forEach(t => t.stop()) } catch (e) { r.micError = String(e) }
      try { const ctx = new AudioContext({ sampleRate: 16000 }); await ctx.audioWorklet.addModule(new URL('./pcm-worklet.js', document.baseURI).href); r.workletOk = true; r.ctxRate = ctx.sampleRate; ctx.close() } catch (e) { r.workletError = String(e) }
      return r
    })()`,
    true
  )
  console.log('[probe] audio', JSON.stringify(audio))
  const { captureDisplays } = await import('./services/capture')
  const { selectionToCrop } = await import('../shared/crop')
  const caps = await captureDisplays()
  for (const [id, { display, image }] of caps) {
    const sel = { x: display.bounds.width / 4, y: display.bounds.height / 4, width: display.bounds.width / 2, height: display.bounds.height / 2 }
    const crop = selectionToCrop(sel, display.bounds, image.getSize())
    console.log(`[probe] display ${id} bounds=${display.bounds.width}x${display.bounds.height} scale=${display.scaleFactor} image=${image.getSize().width}x${image.getSize().height} crop=${JSON.stringify(crop)}`)
    await fs.writeFile(`${out}-display-${id}-crop.png`, image.crop(crop).toPNG())
  }
}

function setCollapsed(next: boolean): boolean {
  if (!win) return collapsed
  if (next === collapsed) return collapsed
  collapsed = next
  if (collapsed) {
    expandedBounds = win.getBounds()
    win.setMinimumSize(PILL.width, PILL.height)
    win.setBounds({ x: expandedBounds.x + expandedBounds.width - PILL.width, y: expandedBounds.y, ...PILL })
    win.setResizable(false)
  } else {
    win.setResizable(true)
    const b = expandedBounds ?? { ...win.getBounds(), width: 460, height: 680 }
    const cur = win.getBounds()
    win.setBounds({ x: cur.x + cur.width - b.width, y: cur.y, width: b.width, height: b.height })
    win.setMinimumSize(EXPANDED_MIN.width, EXPANDED_MIN.height)
  }
  send('ev:collapsed', collapsed)
  return collapsed
}

function showExpanded(tab?: 'transcript' | 'answers' | 'screen'): void {
  if (!win) return
  setCollapsed(false)
  if (!win.isVisible()) win.showInactive()
  if (tab) send('ev:focusTab', tab)
}

/* ---------------------------------------------------------------- shortcuts */

const actions: Record<ShortcutAction, () => void> = {
  toggle: () => {
    if (!win) return
    if (!win.isVisible()) {
      win.show()
      setCollapsed(false)
    } else setCollapsed(!collapsed)
  },
  answer: () => {
    showExpanded('answers')
    void controller.answerNow()
  },
  screenshot: () => void takeScreenshot(),
  snip: () => void startSnip()
}

function registerShortcuts(): void {
  globalShortcut.unregisterAll()
  const sc = loadSettings().shortcuts
  const recording = !!controller.current
  shortcutStatus = (Object.keys(actions) as ShortcutAction[]).map((action) => {
    const accelerator = sc[action]
    // Ctrl+Enter is only grabbed while a session runs, so it doesn't break other apps the rest of the time.
    if (action === 'answer' && !recording) return { action, accelerator, ok: true }
    if (!accelerator) return { action, accelerator, ok: false }
    let ok = false
    try {
      ok = globalShortcut.register(accelerator, actions[action])
    } catch {
      ok = false
    }
    return { action, accelerator, ok }
  })
}

/* ---------------------------------------------------------------- screen capture */

async function withWindowHidden<T>(fn: () => Promise<T>): Promise<T> {
  // Hide our panel so it doesn't cover the problem in the screenshot, then bring it back.
  const wasVisible = !!win?.isVisible()
  if (wasVisible) win!.hide()
  await new Promise((r) => setTimeout(r, 180))
  try {
    return await fn()
  } finally {
    if (wasVisible && win) win.showInactive()
  }
}

async function takeScreenshot(): Promise<void> {
  if (!win) return
  try {
    const img = await withWindowHidden(() => captureDisplayOf(win!))
    showExpanded('screen')
    await controller.analyzeImage(img.toPNG(), 'screen')
  } catch (err) {
    send('ev:error', `Screenshot failed: ${(err as Error).message}`)
  }
}

const snip = new SnipController(PRELOAD, (w, displayId, scale) =>
  loadRenderer(w, 'snip', { displayId: String(displayId), scale: String(scale) })
)

async function startSnip(): Promise<void> {
  if (!win || snip.active) return
  const wasVisible = win.isVisible()
  try {
    if (wasVisible) win.hide()
    await new Promise((r) => setTimeout(r, 180))
    const img = await snip.start()
    if (wasVisible) win.showInactive()
    if (!img) return
    pendingSnip = img
    showExpanded('screen')
    send('ev:snipReady', img.toDataURL())
    win.focus()
  } catch (err) {
    if (wasVisible) win?.showInactive()
    send('ev:error', `Snip failed: ${(err as Error).message}`)
  }
}

/* ---------------------------------------------------------------- IPC */

function settingsPayload(s: Settings = loadSettings()): Settings & { hasApiKey: boolean; shortcutStatus: ShortcutResult[] } {
  return { ...s, hasApiKey: !!getApiKey(), shortcutStatus }
}

function registerIpc(): void {
  ipcMain.handle('settings:get', () => settingsPayload())
  ipcMain.handle('settings:set', async (_e, patch: Partial<Settings>) => {
    const s = await saveSettings(patch)
    if (patch.opacity !== undefined) win?.setOpacity(Math.min(1, Math.max(0.3, patch.opacity)))
    if (patch.shortcuts) registerShortcuts()
    return settingsPayload(s)
  })
  ipcMain.handle('settings:setApiKey', async (_e, key: string) => {
    try {
      await setApiKey(key)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
  ipcMain.handle('settings:testApiKey', async (_e, key?: string) => {
    try {
      const probe = key ? new GeminiLLM(() => key) : llm
      await probe.test(loadSettings().models.text)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
  ipcMain.handle('settings:clearApiKey', () => clearApiKey())
  ipcMain.handle('settings:importResume', async () => {
    const res = await dialog.showOpenDialog(win!, {
      title: 'Choose your resume',
      properties: ['openFile'],
      filters: [{ name: 'Resume', extensions: ['pdf', 'docx', 'txt', 'md'] }]
    })
    if (res.canceled || !res.filePaths[0]) return { ok: false }
    try {
      const { text, fileName } = await extractResumeText(res.filePaths[0])
      await saveSettings({ resumeText: text, resumeFileName: fileName })
      return { ok: true, text, fileName }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })

  ipcMain.handle('session:start', async (_e, mode: 'interview' | 'practice', role?: string) => {
    if (!getApiKey()) return { ok: false, error: 'Add your Gemini API key in Settings first.' }
    if (!controller.current) {
      // fail fast with a clear message on a bad key instead of a silent transcript
      try {
        await llm.test(loadSettings().models.text)
      } catch (err) {
        const m = (err as Error).message
        if (m.includes('API key') || m.includes('model')) return { ok: false, error: m }
      }
    }
    const s = controller.start(mode, role)
    return { ok: true, id: s.id }
  })
  ipcMain.handle('session:stop', async () => ({ id: await controller.stop() }))
  ipcMain.on('session:audio', (_e, speaker: Speaker, pcm: ArrayBuffer, rms: number) => {
    if (speaker !== 'interviewer' && speaker !== 'me') return
    controller.audio(speaker, Buffer.from(pcm), rms)
  })
  ipcMain.handle('session:answerNow', () => controller.answerNow())
  ipcMain.on('session:reportError', (_e, m: string) => console.error('[renderer error]', m))

  ipcMain.handle('screen:capture', () => takeScreenshot())
  ipcMain.handle('screen:startSnip', () => startSnip())
  ipcMain.handle('screen:analyzeSnip', async (_e, question: string) => {
    const img = pendingSnip
    pendingSnip = null
    if (img) await controller.analyzeImage(img.toPNG(), 'snip', question)
  })
  ipcMain.handle('screen:discardSnip', () => {
    pendingSnip = null
  })
  ipcMain.on('snip:done', (_e, rect: SnipRect) => snip.finish(rect))
  ipcMain.on('snip:cancel', () => snip.finish(null))

  ipcMain.handle('history:list', (_e, q?: string) => store.list(q ?? ''))
  ipcMain.handle('history:get', async (_e, id: string) => {
    const session = await store.load(id)
    if (!session) return null
    const images: Record<string, string> = {}
    for (const name of session.screenshots) {
      const buf = await store.readScreenshot(id, name)
      if (buf) images[name] = `data:image/png;base64,${buf.toString('base64')}`
    }
    return { session, images }
  })
  ipcMain.handle('history:remove', (_e, id: string) => store.remove(id))
  ipcMain.handle('history:export', async (_e, id: string, format: 'md' | 'txt') => {
    const s = await store.load(id)
    if (!s) return { ok: false }
    const res = await dialog.showSaveDialog(win!, {
      defaultPath: join(app.getPath('documents'), `${s.title.replace(/[^\w\- ]+/g, '').trim() || 'session'}.${format}`),
      filters: [{ name: format === 'md' ? 'Markdown' : 'Text', extensions: [format] }]
    })
    if (res.canceled || !res.filePath) return { ok: false }
    await fs.writeFile(res.filePath, format === 'md' ? sessionToMarkdown(s) : sessionToText(s), 'utf8')
    return { ok: true, path: res.filePath }
  })
  ipcMain.handle('history:summarize', (_e, id: string) => controller.summarize(id))

  ipcMain.handle('practice:next', () => controller.practiceQuestion())
  ipcMain.handle('practice:feedback', (_e, answer: string) => controller.practiceFeedback(answer))

  ipcMain.handle('win:toggleCollapse', () => setCollapsed(!collapsed))
  ipcMain.on('win:setOpacity', (_e, v: number) => win?.setOpacity(Math.min(1, Math.max(0.3, v))))
  ipcMain.on('win:resizeTo', (_e, w: number, h: number) => {
    if (!win || collapsed) return
    win.setSize(Math.max(EXPANDED_MIN.width, Math.round(w)), Math.max(EXPANDED_MIN.height, Math.round(h)))
  })
  ipcMain.handle('win:getSize', () => {
    const [width, height] = win?.getSize() ?? [0, 0]
    return { width, height }
  })
  ipcMain.on('win:close', () => app.quit())
  ipcMain.on('win:devtools', () => win?.webContents.openDevTools({ mode: 'detach' }))
}

/* ---------------------------------------------------------------- app */

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win) {
      win.show()
      setCollapsed(false)
      win.focus()
    }
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('app.speakyhelp.desktop')
    const ses = session.defaultSession
    ses.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'media' || permission === 'display-capture'))
    ses.setPermissionCheckHandler((_wc, permission) => permission === 'media' || permission === 'display-capture')
    // System audio: Windows loopback through getDisplayMedia. The video track is dropped in the renderer.
    ses.setDisplayMediaRequestHandler(
      (_req, cb) => {
        desktopCapturer
          .getSources({ types: ['screen'] })
          .then((sources) => cb(sources[0] ? { video: sources[0], audio: 'loopback' } : {}))
          .catch(() => cb({}))
      },
      { useSystemPicker: false }
    )
    registerIpc()
    createWindow()
    registerShortcuts()
  })

  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    void controller.stop()
  })
  app.on('window-all-closed', () => app.quit())
}
