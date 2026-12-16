export interface Size {
  width: number
  height: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Convert a selection drawn in a display's DIP space (CSS pixels of the overlay window that
 * covers exactly that display) into a pixel crop rect inside that display's captured image.
 * The scale comes from the real image size, so it is exact at any Windows scaling (100/125/150/175%)
 * even when the capture was down-scaled.
 */
export function selectionToCrop(selection: Rect, displaySize: Size, imageSize: Size): Rect {
  const sx = imageSize.width / displaySize.width
  const sy = imageSize.height / displaySize.height
  // normalise drags made in any direction
  const x0 = Math.min(selection.x, selection.x + selection.width)
  const y0 = Math.min(selection.y, selection.y + selection.height)
  const x1 = Math.max(selection.x, selection.x + selection.width)
  const y1 = Math.max(selection.y, selection.y + selection.height)
  const left = clamp(Math.floor(x0 * sx), 0, imageSize.width)
  const top = clamp(Math.floor(y0 * sy), 0, imageSize.height)
  const right = clamp(Math.ceil(x1 * sx), 0, imageSize.width)
  const bottom = clamp(Math.ceil(y1 * sy), 0, imageSize.height)
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) }
}

/** Selection size in physical pixels, shown in the snip overlay while dragging. */
export function physicalSize(selection: Rect, scaleFactor: number): Size {
  return {
    width: Math.round(Math.abs(selection.width) * scaleFactor),
    height: Math.round(Math.abs(selection.height) * scaleFactor)
  }
}

/** Point in a global DIP coordinate space → which display (by bounds) contains it. */
export function displayAt<T extends { bounds: Rect }>(displays: T[], x: number, y: number): T | undefined {
  return displays.find(
    (d) => x >= d.bounds.x && x < d.bounds.x + d.bounds.width && y >= d.bounds.y && y < d.bounds.y + d.bounds.height
  )
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}
