/**
 * The width / height ratio of a JPEG or PNG under `public/`, read at build time from its
 * header (a few hundred bytes, no image library). A framed cover needs it: its frames are
 * cut in the image's own rectangle, which must keep the image's ratio before it loads.
 *
 * A JPEG turned by its EXIF orientation (a phone photo stored landscape, seen portrait) gives
 * the ratio the browser draws it at. Only the file's head is read: the frame header and the
 * EXIF come before the image data.
 *
 * Returns `null` for an unknown format or an unreadable file: the caller falls back.
 */
import { Buffer } from 'node:buffer'
import { closeSync, openSync, readSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'

/** the head read: a JPEG's EXIF is at most 64 KB, its frame header comes after */
const HEAD = 128 * 1024

export function imageRatio(publicPath: string): number | null {
  let b: Buffer
  try {
    const fd = openSync(join(process.cwd(), 'public', publicPath), 'r')
    try {
      const head = Buffer.alloc(HEAD)
      b = head.subarray(0, readSync(fd, head, 0, HEAD, 0))
    }
    finally {
      closeSync(fd)
    }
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
    let turned = false
    while (i + 9 < b.length) {
      if (b[i] !== 0xFF) {
        i++
        continue
      }
      const marker = b[i + 1]
      if (marker === 0xE1)
        turned ||= quarterTurned(b, i + 4, i + 2 + b.readUInt16BE(i + 2))
      if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
        const r = b.readUInt16BE(i + 7) / b.readUInt16BE(i + 5)
        return turned ? 1 / r : r
      }
      i += 2 + b.readUInt16BE(i + 2)
    }
  }
  return null
}

/** an EXIF segment (`start` .. `end`) whose orientation turns the image a quarter (5 to 8) */
function quarterTurned(b: Buffer, start: number, end: number): boolean {
  if (end > b.length || b.toString('latin1', start, start + 6) !== 'Exif\0\0')
    return false
  const t = start + 6
  const le = b.toString('latin1', t, t + 2) === 'II'
  const u16 = (at: number): number => le ? b.readUInt16LE(at) : b.readUInt16BE(at)
  const u32 = (at: number): number => le ? b.readUInt32LE(at) : b.readUInt32BE(at)
  const ifd = t + u32(t + 4)
  if (ifd + 2 > end)
    return false
  for (let n = u16(ifd), e = ifd + 2; n > 0 && e + 12 <= end; n--, e += 12) {
    if (u16(e) === 0x0112)
      return u16(e + 8) >= 5 && u16(e + 8) <= 8
  }
  return false
}
