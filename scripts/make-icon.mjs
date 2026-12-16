// Generates build/icon.png (512x512): graphite rounded square with an amber speech mark. No dependencies.
import { writeFileSync, mkdirSync } from 'fs'
import { deflateSync } from 'zlib'

const S = 512
const px = Buffer.alloc(S * S * 4)
const inRound = (x, y, x0, y0, w, h, r) => {
  const cx = Math.min(Math.max(x, x0 + r), x0 + w - r)
  const cy = Math.min(Math.max(y, y0 + r), y0 + h - r)
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
}
for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4
    let c = [0, 0, 0, 0]
    if (inRound(x, y, 16, 16, 480, 480, 112)) c = [22, 23, 26, 255]
    // speech bubble
    const bubble = inRound(x, y, 110, 130, 292, 210, 70)
    const tail = y >= 320 && y <= 400 && x >= 150 && x <= 230 && x - 150 <= (400 - y) * 0.9
    if (bubble || tail) c = [233, 176, 74, 255]
    // three bars (voice) cut out of the bubble
    for (const [bx, h] of [[190, 70], [246, 110], [302, 70]]) {
      if (x >= bx && x < bx + 22 && Math.abs(y - 235) < h / 2) c = [22, 23, 26, 255]
    }
    c.forEach((v, k) => (px[i + k] = v))
  }
}
const raw = Buffer.alloc((S * 4 + 1) * S)
for (let y = 0; y < S; y++) px.copy(raw, y * (S * 4 + 1) + 1, y * S * 4, (y + 1) * S * 4)
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (b) => {
  let c = 0xffffffff
  for (const v of b) c = crcTable[(c ^ v) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const c = Buffer.alloc(4)
  c.writeUInt32BE(crc(td))
  return Buffer.concat([len, td, c])
}
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(S, 0)
ihdr.writeUInt32BE(S, 4)
ihdr[8] = 8
ihdr[9] = 6
mkdirSync('build', { recursive: true })
writeFileSync('build/icon.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))
console.log('build/icon.png written')
