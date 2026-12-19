import { app, BrowserWindow, desktopCapturer, dialog, globalShortcut, ipcMain, screen, session, shell, type NativeImage } from 'electron'
import { join } from 'path'
import { promises as fs } from 'fs'
import { clearApiKey, getApiKey, loadDotEnv, loadSettings, saveSettings, setApiKey } from './settings'
import { SessionStore } from './sessionStore'
import { GeminiLLM, GeminiTranscription, KEY_REJECTED, MODEL_NOT_FOUND } from './providers/gemini'
import { SessionController } from './services/sessionController'
import { captureDisplayOf, SnipController } from './services/capture'
import { extractResumeText } from './services/resume'
import { sessionToMarkdown, sessionToText } from '../shared/markdown'
import type { Settings, ShortcutAction, ShortcutResult, SnipRect, Speaker } from '../shared/types'
import tls from 'tls'

// Trust the Windows certificate store too, not just Node's bundled CA list. Antivirus HTTPS
// scanning (Avast/AVG Web Shield, Kaspersky, ESET), corporate proxies and some VPNs re-sign
// traffic with a root that only Windows knows; without this every Gemini call fails with
// "unable to verify the first certificate".
try {
  const system = tls.getCACertificates('system')
  if (system.length) tls.setDefaultCACertificates([...new Set([...tls.getCACertificates('default'), ...system])])
} catch (err) {
  console.warn('[tls] could not load Windows certificates:', (err as Error).message)
}

loadDotEnv(process.cwd())
// test hook: isolate profile data (used by the self-test)
if (process.env.SPEAKY_USERDATA) app.setPath('userData', process.env.SPEAKY_USERDATA)

const isDev = !app.isPackaged && !!process.env['ELECTRON_RENDERER_URL']
const PRELOAD = join(__dirname, '../preload/index.js')
const EXPANDED_MIN = { width: 520, height: 300 }
const DEFAULT_SIZE = { width: 940, height: 600 }
const PILL = { width: 300, height: 52 }
/** live overlay: just the command bar when nothing has been said yet */
const LIVE_MIN_HEIGHT = 64

let win: BrowserWindow | null = null
let collapsed = false
let expandedBounds: Electron.Rectangle | null = null
/** the size before the resize button made the window large; null = normal size */
let normalBounds: Electron.Rectangle | null = null
let clickThrough = false
/** 'setup' = the full settings sheet; 'live' = bar + feed on a see-through window sized to its content */
let layout: 'setup' | 'live' = 'setup'
let setupHeight = DEFAULT_SIZE.height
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
  const width = Math.min(DEFAULT_SIZE.width, wa.width - 32)
  const height = Math.min(DEFAULT_SIZE.height, wa.height - 32)
  // a strip across the top middle of the screen: short eye movement from the camera to the answer
  win = new BrowserWindow({
    width,
    height,
    x: Math.round(wa.x + (wa.width - width) / 2),
    y: wa.y + 12,
    minWidth: PILL.width,
    minHeight: PILL.height,
    frame: false,
    transparent: true,
    resizable: true,
    alwaysOnTop: s.alwaysOnTop,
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
  win.setAlwaysOnTop(s.alwaysOnTop, 'floating')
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
    win.setBounds({ x: expandedBounds.x, y: expandedBounds.y, ...PILL })
    win.setResizable(false)
  } else {
    win.setResizable(true)
    const b = expandedBounds ?? { ...win.getBounds(), ...DEFAULT_SIZE }
    const cur = win.getBounds()
    win.setBounds({ x: cur.x, y: cur.y, width: b.width, height: b.height })
    win.setMinimumSize(EXPANDED_MIN.width, layout === 'live' ? LIVE_MIN_HEIGHT : EXPANDED_MIN.height)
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
    if (patch.alwaysOnTop !== undefined) win?.setAlwaysOnTop(patch.alwaysOnTop, 'floating')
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
  ipcMain.handle('settings:listModels', async () => {
    try {
      return { ok: true, models: await llm.listModels() }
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
      const msg = (err as Error).message
      // The user is looking at the key field already (onboarding or Settings), so don't send them to Settings.
      return { ok: false, error: msg.replace(' Check it in Settings.', ' Check that you copied the whole key.') }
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
        // never hold up the start for long: if the check is slow, start anyway
        await Promise.race([llm.test(loadSettings().models.text), new Promise((r) => setTimeout(r, 8000))])
      } catch (err) {
        // Only a bad key or a wrong model name should stop the session; anything temporary
        // (overload, rate limit, network blip) must not keep the user from starting.
        const m = (err as Error).message
        if (m.startsWith(KEY_REJECTED) || m.startsWith(MODEL_NOT_FOUND)) return { ok: false, error: m }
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
  ipcMain.handle('session:ask', (_e, text: string) => controller.askTyped(String(text ?? '')))
  ipcMain.on('session:setAiHears', (_e, speaker: Speaker, on: boolean) => {
    if (speaker === 'interviewer' || speaker === 'me') controller.setAiHears(speaker, !!on)
  })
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
  // the resize button: toggle between the size you had and a large window on the same display
  ipcMain.handle('win:toggleLarge', () => {
    if (!win || collapsed) return normalBounds !== null
    if (normalBounds) {
      const back = normalBounds
      normalBounds = null
      const cur = win.getBounds()
      win.setBounds({ ...back, height: layout === 'live' ? cur.height : back.height })
      send('ev:large', false)
      return false
    }
    const b = win.getBounds()
    normalBounds = b
    const wa = screen.getDisplayMatching(b).workArea
    const width = Math.min(wa.width - 16, Math.max(Math.round(b.width * 1.3), Math.round(wa.width * 0.7)))
    // the live overlay sizes its own height to the content; only the setup sheet gets taller
    const height = layout === 'live' ? b.height : Math.min(wa.height - 16, Math.max(b.height, Math.round(wa.height * 0.85)))
    const x = Math.min(Math.max(wa.x + 8, b.x), wa.x + wa.width - width - 8)
    const y = Math.min(Math.max(wa.y + 8, b.y), wa.y + wa.height - height - 8)
    win.setBounds({ x, y, width, height })
    send('ev:large', true)
    return true
  })
  ipcMain.on('win:setClickThrough', (_e, on: boolean) => {
    clickThrough = !!on
    // forward: the page still gets mouse moves, so it can switch capture back on over the bar
    win?.setIgnoreMouseEvents(clickThrough, { forward: true })
  })
  // the page decides: with click-through on, everything but the bar; in the live overlay, the
  // see-through gaps between bubbles. forward keeps mouse moves coming so it can switch back.
  ipcMain.on('win:ignoreMouse', (_e, ignore: boolean) => {
    win?.setIgnoreMouseEvents(!!ignore, { forward: true })
  })
  ipcMain.on('win:layout', (_e, next: 'setup' | 'live') => {
    if (!win || next === layout) return
    layout = next
    if (collapsed) {
      // back from the pill later: open at the setup size, not the short overlay height
      if (next === 'setup' && expandedBounds) expandedBounds = { ...expandedBounds, height: Math.max(EXPANDED_MIN.height, setupHeight) }
      return
    }
    const b = win.getBounds()
    if (next === 'live') {
      setupHeight = b.height
      win.setMinimumSize(EXPANDED_MIN.width, LIVE_MIN_HEIGHT)
    } else {
      win.setIgnoreMouseEvents(clickThrough, { forward: true })
      win.setMinimumSize(EXPANDED_MIN.width, EXPANDED_MIN.height)
      win.setBounds({ ...b, height: Math.max(EXPANDED_MIN.height, setupHeight) })
    }
  })
  ipcMain.on('win:fitHeight', (_e, h: number) => {
    if (!win || collapsed || layout !== 'live') return
    const b = win.getBounds()
    const wa = screen.getDisplayMatching(b).workArea
    const height = Math.max(LIVE_MIN_HEIGHT, Math.min(Math.ceil(h), wa.y + wa.height - b.y - 8))
    if (height !== b.height) win.setBounds({ ...b, height })
  })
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
