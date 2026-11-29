/**
 * A framed cover's frames, and the look each one carries: the cover's screen (no `look`), a
 * screen of its own (tone, cell, contrast), or the image in colour. The engine sees a frame
 * with a look as a zone (`SpotMask`) cut a little past the frame: the frame's clip path gives
 * the clean edge, so the zone's own edge, set at half a cell, never shows.
 */
import type { SpotMask } from './spot-hero'

export type Rgb = [number, number, number]

/** `'colour'`: the raw image (the video once it plays); an object: the frame's own screen */
export type FrameLook = 'colour' | { ink?: Rgb, cell?: number, contrast?: number }

/** a window cut in the image's rectangle, in percent of the image (0..100) */
export interface CoverFrame {
  x: number
  y: number
  w: number
  h: number
  look?: FrameLook
}

/**
 * The image pushed this far right (`framesX`) leaves the title the paper on its left, and no
 * more: the title's room, which caps its width (the title wraps in it; its size stays its own).
 */
export const ROOM_FROM = 0.75
export const TITLE_ROOM = 'calc((100cqw - 2 * var(--gutter) - var(--ph-stage-w)) * var(--phFramesX) - var(--gutter))'

/** how far a frame's zone runs past the frame, in percent of the image */
const BLEED = 1

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** a look that changes nothing (an empty screen) is no look */
export function hasLook(f: CoverFrame): boolean {
  return f.look === 'colour' || (typeof f.look === 'object' && Object.values(f.look).some(v => v != null))
}

/** the engine's zones for the frames that carry a look; the later frame wins where they meet */
export function frameMasks(frames: CoverFrame[]): SpotMask[] {
  return frames.filter(hasLook).map((f) => {
    const x0 = clamp01((f.x - BLEED) / 100)
    const y0 = clamp01((f.y - BLEED) / 100)
    const x1 = clamp01((f.x + f.w + BLEED) / 100)
    const y1 = clamp01((f.y + f.h + BLEED) / 100)
    const pts: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
    return f.look === 'colour' ? { mode: 'photo', pts } : { mode: 'dither', pts, ...(f.look as object) }
  })
}
