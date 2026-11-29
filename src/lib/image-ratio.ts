/**
 * The width / height ratio of a JPEG or PNG under `public/`, read at build time from its
 * header (a few hundred bytes, no image library). A framed cover needs it: its frames are
 * cut in the image's own rectangle, which must keep the image's ratio before it loads.
 *
 * Returns `null` for an unknown format or an unreadable file: the caller falls back.
 */
import type { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'

export function imageRatio(publicPath: string): number | null {
  let b: Buffer
  try {
    b = readFileSync(join(process.cwd(), 'public', publicPath))
  }
  catch {
    return null
  }
  // PNG: the IHDR chunk holds width and height at bytes 16..24
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504E47)
    return b.readUInt32BE(16) / b.readUInt32BE(20)
  // JPEG: walk the segments to the first start-of-frame (SOF0..SOF15, minus DHT/JPG/DAC)
  if (b.length > 4 && b[0] === 0xFF && b[1] === 0xD8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xFF) {
        i++
        continue
      }
      const marker = b[i + 1]
      if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC)
        return b.readUInt16BE(i + 7) / b.readUInt16BE(i + 5)
      i += 2 + b.readUInt16BE(i + 2)
    }
  }
  return null
}
