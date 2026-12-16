import { BrowserWindow, desktopCapturer, screen, type Display, type NativeImage } from 'electron'
import { join } from 'path'
import { selectionToCrop } from '../../shared/crop'
import type { SnipRect } from '../../shared/types'

/** Capture every display at native resolution, keyed by display id. */
export async function captureDisplays(): Promise<Map<number, { display: Display; image: NativeImage }>> {
  const displays = screen.getAllDisplays()
  const maxW = Math.max(...displays.map((d) => Math.round(d.bounds.width * d.scaleFactor)))
  const maxH = Math.max(...displays.map((d) => Math.round(d.bounds.height * d.scaleFactor)))
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: maxW, height: maxH } })
  const out = new Map<number, { display: Display; image: NativeImage }>()
  displays.forEach((display, i) => {
    const src = sources.find((s) => s.display_id === String(display.id)) ?? sources[i]
    if (!src) return
    let image = src.thumbnail
    // thumbnails are aspect-fit into maxW x maxH; resize to the display's exact physical size
    const w = Math.round(display.bounds.width * display.scaleFactor)
    const h = Math.round(display.bounds.height * display.scaleFactor)
    const size = image.getSize()
    if (size.width !== w || size.height !== h) image = image.resize({ width: w, height: h, quality: 'best' })
    out.set(display.id, { display, image })
  })
  return out
}

/** Full screenshot of the display the app window is on. */
export async function captureDisplayOf(win: BrowserWindow): Promise<NativeImage> {
  const display = screen.getDisplayMatching(win.getBounds())
  const all = await captureDisplays()
  const hit = all.get(display.id) ?? all.values().next().value
  if (!hit) throw new Error('Could not capture the screen.')
  return hit.image
}

/** Snip tool: one transparent dimmed overlay per display. Resolves with a cropped PNG, or null if cancelled. */
export class SnipController {
  private overlays: BrowserWindow[] = []
  private captures: Awaited<ReturnType<typeof captureDisplays>> | null = null
  private resolve: ((img: NativeImage | null) => void) | null = null

  constructor(
    private preload: string,
    private loadOverlay: (win: BrowserWindow, displayId: number, scale: number) => void
  ) {}

  get active(): boolean {
    return this.overlays.length > 0
  }

  async start(): Promise<NativeImage | null> {
    if (this.active) return null
    this.captures = await captureDisplays()
    return new Promise((resolve) => {
      this.resolve = resolve
      for (const d of screen.getAllDisplays()) {
        const win = new BrowserWindow({
          x: d.bounds.x,
          y: d.bounds.y,
          width: d.bounds.width,
          height: d.bounds.height,
          frame: false,
          transparent: true,
          resizable: false,
          movable: false,
          skipTaskbar: true,
          alwaysOnTop: true,
          fullscreenable: false,
          hasShadow: false,
          focusable: true,
          show: false,
          webPreferences: { preload: this.preload, contextIsolation: true, nodeIntegration: false, sandbox: true }
        })
        win.setAlwaysOnTop(true, 'screen-saver')
        // mixed-DPI setups: re-apply bounds once the window lives on its display
        win.setBounds(d.bounds)
        this.loadOverlay(win, d.id, d.scaleFactor)
        win.once('ready-to-show', () => {
          win.setBounds(d.bounds)
          win.show()
          if (d.id === screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id) win.focus()
        })
        this.overlays.push(win)
      }
    })
  }

  finish(rect: SnipRect | null): void {
    let result: NativeImage | null = null
    if (rect && this.captures) {
      const cap = this.captures.get(rect.displayId)
      if (cap) {
        const crop = selectionToCrop(rect, cap.display.bounds, cap.image.getSize())
        if (crop.width >= 4 && crop.height >= 4) result = cap.image.crop(crop)
      }
    }
    for (const w of this.overlays) if (!w.isDestroyed()) w.close()
    this.overlays = []
    this.captures = null
    const r = this.resolve
    this.resolve = null
    r?.(result)
  }
}

export const snipHtmlPath = (rendererDir: string): string => join(rendererDir, 'snip.html')
