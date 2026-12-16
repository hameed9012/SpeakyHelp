import { describe, expect, it } from 'vitest'
import { displayAt, physicalSize, selectionToCrop } from '../src/shared/crop'

describe('selectionToCrop', () => {
  it('is 1:1 at 100% scaling', () => {
    expect(selectionToCrop({ x: 10, y: 20, width: 300, height: 200 }, { width: 1920, height: 1080 }, { width: 1920, height: 1080 })).toEqual({ x: 10, y: 20, width: 300, height: 200 })
  })

  it('scales to physical pixels at 125%', () => {
    // 1536x864 DIP display = 1920x1080 physical
    expect(selectionToCrop({ x: 100, y: 100, width: 400, height: 200 }, { width: 1536, height: 864 }, { width: 1920, height: 1080 })).toEqual({ x: 125, y: 125, width: 500, height: 250 })
  })

  it('scales at 150% and covers fractional edges', () => {
    // 2560x1440 physical at 150% = 1706.67 x 960 DIP
    const crop = selectionToCrop({ x: 10.5, y: 3, width: 101, height: 33.3 }, { width: 2560 / 1.5, height: 960 }, { width: 2560, height: 1440 })
    expect(crop.x).toBe(15) // floor(15.75)
    expect(crop.y).toBe(4) // floor(4.5)
    expect(crop.x + crop.width).toBe(Math.ceil(111.5 * 1.5))
    expect(crop.y + crop.height).toBe(Math.ceil(36.3 * 1.5))
  })

  it('normalises drags made right-to-left / bottom-to-top', () => {
    expect(selectionToCrop({ x: 500, y: 400, width: -200, height: -100 }, { width: 1000, height: 1000 }, { width: 2000, height: 2000 })).toEqual({ x: 600, y: 600, width: 400, height: 200 })
  })

  it('clamps selections that run off the display', () => {
    expect(selectionToCrop({ x: -50, y: 900, width: 200, height: 400 }, { width: 1000, height: 1000 }, { width: 1000, height: 1000 })).toEqual({ x: 0, y: 900, width: 150, height: 100 })
  })

  it('handles a down-scaled capture (thumbnail smaller than physical)', () => {
    expect(selectionToCrop({ x: 100, y: 100, width: 100, height: 100 }, { width: 2000, height: 1000 }, { width: 1000, height: 500 })).toEqual({ x: 50, y: 50, width: 50, height: 50 })
  })
})

describe('physicalSize', () => {
  it('reports pixel size for the overlay label', () => {
    expect(physicalSize({ x: 0, y: 0, width: 200, height: 100 }, 1.5)).toEqual({ width: 300, height: 150 })
    expect(physicalSize({ x: 0, y: 0, width: -200, height: 100 }, 1.25)).toEqual({ width: 250, height: 125 })
  })
})

describe('displayAt (multi-monitor)', () => {
  const displays = [
    { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
    { id: 2, bounds: { x: 1920, y: -200, width: 1536, height: 864 } },
    { id: 3, bounds: { x: -1280, y: 0, width: 1280, height: 1024 } }
  ]
  it('finds the display under a global point, including negative coordinates', () => {
    expect(displayAt(displays, 100, 100)?.id).toBe(1)
    expect(displayAt(displays, 2000, -100)?.id).toBe(2)
    expect(displayAt(displays, -10, 500)?.id).toBe(3)
    expect(displayAt(displays, 5000, 5000)).toBeUndefined()
  })
})
