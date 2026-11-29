// @ts-check
/**
 * media-clean — what a dropped photo or video says about where it was taken, removed before
 * it is stored in `public/` (scripts/cover-save.mjs). No tool, no re-encoding: the image and
 * video data are copied byte for byte, only the metadata goes.
 *
 * - JPEG: every APPn segment but JFIF, the ICC profile and Adobe's colour transform goes (EXIF
 *   with its GPS, XMP, IPTC, comments), and what follows the image (a phone's depth or gain
 *   maps); the EXIF orientation alone comes back, in an EXIF of its own, so a phone photo
 *   still stands up.
 * - PNG: the eXIf and text chunks go.
 * - WebP: the EXIF and XMP chunks go (the orientation with them, rare in a WebP).
 * - MP4: the `udta` and `meta` boxes of the movie and of its tracks, where a phone writes the
 *   place, are turned into `free` boxes of the same size, zeroed: no offset moves.
 */
import { Buffer } from 'node:buffer'

/**
 * @param {string} ext the file's extension, lower case @param {Buffer} bytes
 * @returns {Buffer} the same media without its metadata
 */
export function cleanMedia(ext, bytes) {
  if (ext === 'jpg')
    return cleanJpeg(bytes)
  if (ext === 'png')
    return cleanPng(bytes)
  if (ext === 'webp')
    return cleanWebp(bytes)
  if (ext === 'mp4')
    return cleanMp4(bytes)
  return bytes
}

/* ---- JPEG ---- */

/** @param {Buffer} b */
function cleanJpeg(b) {
  if (b[0] !== 0xFF || b[1] !== 0xD8)
    throw new Error('not a JPEG')
  /** @type {Buffer[]} */
  const out = [b.subarray(0, 2)]
  let orientation = 0
  let i = 2
  while (i + 1 < b.length) {
    if (b[i] !== 0xFF)
      throw new Error('a JPEG this tool cannot read')
    const marker = b[i + 1]
    if (marker === 0xFF) {
      i++
      continue
    }
    if (marker === 0xD9) {
      // the end of the image: what follows (a phone's extra images) is dropped
      out.push(b.subarray(i, i + 2))
      return withOrientation(out, orientation)
    }
    if ((marker >= 0xD0 && marker <= 0xD7) || marker === 0x01) {
      out.push(b.subarray(i, i + 2))
      i += 2
      continue
    }
    if (i + 4 > b.length)
      break
    const end = i + 2 + b.readUInt16BE(i + 2)
    if (end > b.length)
      throw new Error('a truncated JPEG')
    const payload = b.subarray(i + 4, end)
    const keep = marker === 0xE0 // JFIF
      || (marker === 0xE2 && payload.subarray(0, 12).toString('latin1') === 'ICC_PROFILE\0')
      || marker === 0xEE // Adobe: the colour transform
      || ((marker < 0xE0 || marker > 0xEF) && marker !== 0xFE) // tables, frame, scan; not comments
    if (marker === 0xE1 && payload.subarray(0, 6).toString('latin1') === 'Exif\0\0')
      orientation ||= readOrientation(payload.subarray(6))
    if (keep)
      out.push(b.subarray(i, end))
    i = end
    if (marker === 0xDA) {
      // the scan's data, up to the next marker that is not a stuffed byte or a restart
      let j = i
      while (j + 1 < b.length && !(b[j] === 0xFF && b[j + 1] !== 0x00 && !(b[j + 1] >= 0xD0 && b[j + 1] <= 0xD7)))
        j++
      out.push(b.subarray(i, j))
      i = j
    }
  }
  throw new Error('a JPEG without an end')
}

/**
 * The orientation tag of an EXIF's first IFD, or 0.
 * @param {Buffer} tiff
 */
function readOrientation(tiff) {
  try {
    const le = tiff.subarray(0, 2).toString('latin1') === 'II'
    const u16 = (/** @type {number} */ o) => le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o)
    const u32 = (/** @type {number} */ o) => le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o)
    const ifd = u32(4)
    const n = u16(ifd)
    for (let k = 0; k < n; k++) {
      const e = ifd + 2 + k * 12
      if (u16(e) === 0x0112) {
        const o = u16(e + 8)
        return o >= 2 && o <= 8 ? o : 0
      }
    }
  }
  catch {}
  return 0
}

/**
 * The cleaned JPEG, with an EXIF that says only its orientation, right after JFIF.
 * @param {Buffer[]} parts @param {number} orientation
 */
function withOrientation(parts, orientation) {
  if (orientation) {
    // APP1 "Exif\0\0", a big-endian TIFF, one IFD, one entry: 0x0112, SHORT, 1, orientation
    const tiff = Buffer.from([0x4D, 0x4D, 0x00, 0x2A, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0])
    const app1 = Buffer.concat([Buffer.from([0xFF, 0xE1, 0, 2 + 6 + tiff.length]), Buffer.from('Exif\0\0', 'latin1'), tiff])
    const at = parts[1]?.[1] === 0xE0 ? 2 : 1
    parts.splice(at, 0, app1)
  }
  return Buffer.concat(parts)
}

/* ---- PNG ---- */

const PNG_DROPPED = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'])

/** @param {Buffer} b */
function cleanPng(b) {
  if (b.subarray(0, 8).toString('latin1') !== '\x89PNG\r\n\x1A\n')
    throw new Error('not a PNG')
  /** @type {Buffer[]} */
  const out = [b.subarray(0, 8)]
  let i = 8
  while (i + 12 <= b.length) {
    const end = i + 12 + b.readUInt32BE(i)
    const type = b.subarray(i + 4, i + 8).toString('latin1')
    if (end > b.length)
      throw new Error('a truncated PNG')
    if (!PNG_DROPPED.has(type))
      out.push(b.subarray(i, end))
    i = end
    if (type === 'IEND')
      return Buffer.concat(out)
  }
  throw new Error('a PNG without an end')
}

/* ---- WebP ---- */

/** @param {Buffer} b */
function cleanWebp(b) {
  if (b.subarray(0, 4).toString('latin1') !== 'RIFF' || b.subarray(8, 12).toString('latin1') !== 'WEBP')
    throw new Error('not a WebP')
  /** @type {Buffer[]} */
  const chunks = []
  let i = 12
  while (i + 8 <= b.length) {
    const type = b.subarray(i, i + 4).toString('latin1')
    const size = b.readUInt32LE(i + 4)
    const end = i + 8 + size + (size % 2)
    if (end > b.length + (size % 2))
      throw new Error('a truncated WebP')
    if (type !== 'EXIF' && type !== 'XMP ') {
      const chunk = Buffer.from(b.subarray(i, Math.min(end, b.length)))
      if (type === 'VP8X')
        chunk[8] &= ~0x0C // the flags: no EXIF, no XMP any more
      chunks.push(chunk)
    }
    i = end
  }
  const body = Buffer.concat(chunks)
  const head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1')
  head.writeUInt32LE(4 + body.length, 4)
  return Buffer.concat([head, body])
}

/* ---- MP4 ---- */

/** @param {Buffer} src */
function cleanMp4(src) {
  const b = Buffer.from(src)
  /**
   * The boxes between two offsets: wipe `udta` and `meta`, go into `moov` and `trak`.
   * @param {number} from @param {number} to
   */
  const walk = (from, to) => {
    let i = from
    while (i + 8 <= to) {
      let size = b.readUInt32BE(i)
      let head = 8
      if (size === 1) {
        size = Number(b.readBigUInt64BE(i + 8))
        head = 16
      }
      else if (size === 0) {
        size = to - i
      }
      if (size < head || i + size > to)
        throw new Error('an MP4 this tool cannot read')
      const type = b.subarray(i + 4, i + 8).toString('latin1')
      if (type === 'udta' || type === 'meta') {
        b.write('free', i + 4, 'latin1')
        b.fill(0, i + head, i + size)
      }
      else if (type === 'moov' || type === 'trak') {
        walk(i + head, i + size)
      }
      i += size
    }
  }
  walk(0, b.length)
  return b
}
