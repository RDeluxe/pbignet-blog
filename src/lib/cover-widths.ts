/**
 * A cover's seven widths: 1440 (the cover's own fields), 3840, 2560, 1920, 1080, 720 and mobile, each
 * with its whole setting, frames and their looks included. A width not set takes the one
 * next to it on 1440's side, 3840 taking 2560, 2560 taking 1920 and 1920 taking 1440 as the narrower ones do:
 * its fields in the post are only what differs (`cover.widths`, content.config.ts).
 *
 * The ranges follow the cover's own breakpoints: the title's mobile placement at 700px, and
 * the framed cover stacking at 860px (inside 720). The big screens': 1920 from 1700px, 2560
 * from 2240px, 3840 from 3200px.
 */
import type { CoverFrame } from './frame-looks'

/** 1440 first, the cover itself; then each width after the one it takes */
export const WIDTHS = ['1440', '1920', '2560', '3840', '1080', '720', 'mobile'] as const
export type Width = typeof WIDTHS[number]

/** the widths from the widest down, as the cover tool shows them */
export const BY_SIZE: readonly Width[] = ['3840', '2560', '1920', '1440', '1080', '720', 'mobile']

/** the width a width takes when it is not set */
export const ABOVE: Record<Width, Width | null> = { 1440: null, 1920: '1440', 2560: '1920', 3840: '2560', 1080: '1440', 720: '1080', mobile: '720' }

/**
 * The media query of each width but 1440, in WIDTHS' order, the furthest from 1440 last on
 * each side: the cascade the CSS follows too. An object's number keys run in their own order, so this one is a list.
 */
export const MEDIA: readonly (readonly [Exclude<Width, '1440'>, string])[] = [
  ['1920', '(min-width: 1700px)'],
  ['2560', '(min-width: 2240px)'],
  ['3840', '(min-width: 3200px)'],
  ['1080', '(max-width: 1260px)'],
  ['720', '(max-width: 900px)'],
  ['mobile', '(max-width: 700px)'],
]

/** the viewport each width is seen at in the cover tool */
export const VIEWPORT: Record<Width, { w: number, h: number }> = {
  3840: { w: 3840, h: 2160 },
  2560: { w: 2560, h: 1440 },
  1920: { w: 1920, h: 1080 },
  1440: { w: 1440, h: 900 },
  1080: { w: 1080, h: 760 },
  720: { w: 720, h: 1000 },
  mobile: { w: 390, h: 844 },
}

export const LABEL: Record<Width, string> = { 3840: '3840', 2560: '2560', 1920: '1920', 1440: '1440', 1080: '1080', 720: '720', mobile: 'Mobile' }

/** the width a viewport this wide shows */
export function widthAt(px: number): Width {
  if (px <= 700)
    return 'mobile'
  if (px <= 900)
    return '720'
  if (px <= 1260)
    return '1080'
  if (px >= 3200)
    return '3840'
  if (px >= 2240)
    return '2560'
  return px >= 1700 ? '1920' : '1440'
}

/** what a width can set: everything of the cover but its media and its words under the title */
export interface WidthOverride {
  word?: string
  titleX?: string
  titleY?: string
  titleInk?: 'light' | 'dark'
  titleScale?: number
  /** a framed cover only: the title placed by hand when stacked, not set in the column */
  titleFree?: boolean
  height?: string
  focal?: { x?: number, y?: number }
  frames?: CoverFrame[]
  framesX?: number
  framesY?: number
  spot?: Record<string, unknown>
}

/** the cover fields the widths read */
export type WidthBase = WidthOverride & { titleYMobile?: string }

/** one width over the one above: the spot and the focal key by key, the rest whole */
export function overlay(above: WidthOverride, own: WidthOverride | undefined): WidthOverride {
  if (!own)
    return above
  const defined = Object.fromEntries(Object.entries(own).filter(([, v]) => v !== undefined)) as WidthOverride
  return {
    ...above,
    ...defined,
    ...(own.spot && { spot: { ...above.spot, ...own.spot } }),
    ...(own.focal && { focal: { ...above.focal, ...own.focal } }),
  }
}

/**
 * The post's own setting of each width but 1440, as the file has it. A cover written before
 * the widths keeps its mobile title (`titleYMobile`): it is mobile's title Y, and a framed
 * cover with it has its title placed by hand when stacked.
 */
export function fileOverrides(cover: WidthBase & { widths?: Partial<Record<Width, WidthOverride>> }): Partial<Record<Width, WidthOverride>> {
  const framed = Boolean(cover.frames?.length)
  const legacy: Partial<Record<Width, WidthOverride>> = cover.titleYMobile == null
    ? {}
    : {
        ...(framed && { 720: { titleFree: true } }),
        mobile: {
          ...(cover.titleYMobile !== (cover.titleY ?? undefined) && { titleY: cover.titleYMobile }),
          ...(framed && { titleFree: true }),
        },
      }
  const out: Partial<Record<Width, WidthOverride>> = {}
  for (const w of WIDTHS.slice(1) as Width[]) {
    const own = overlay(legacy[w] ?? {}, cover.widths?.[w])
    if (Object.keys(own).length)
      out[w] = own
  }
  return out
}

/** each width's whole setting: 1440 is the cover's, each other one the one above with its own */
export function resolveWidths(cover: WidthBase & { widths?: Partial<Record<Width, WidthOverride>> }): Record<Width, WidthOverride> {
  const { titleYMobile: _m, ...base } = cover
  delete (base as { widths?: unknown }).widths
  const own = fileOverrides(cover)
  const out = { 1440: base } as Record<Width, WidthOverride>
  for (const w of WIDTHS.slice(1) as Width[])
    out[w] = overlay(out[ABOVE[w]!], own[w])
  return out
}

/**
 * The cover tool's work on a width, in localStorage: a width's own work under its key, a
 * width given back to the one above under the marker, and nothing for the file's say.
 */
export const INHERIT = 'inherit'

/** the key of a width's work, 1440's being the tool's own */
export function widthKey(key: string, w: Width): string {
  return w === '1440' ? key : `${key}.w.${w}`
}

/** the file's own setting of each width, as the cover tool reads it */
export type FileWidths = Partial<Record<Width, WidthOverride>>

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  }
  catch {
    return null
  }
}

/**
 * A tool's work at a width: 1440's is the tool's own (`top`); any other width is its own
 * work if stored, the one above if given back, or else the file's setting over the one above.
 */
export function workAt<T>(w: Width, key: string, file: FileWidths, top: () => T, parse: (raw: string) => T | null, fromFile: (above: T, own: WidthOverride) => T): T {
  if (w === '1440')
    return top()
  const above = workAt(ABOVE[w]!, key, file, top, parse, fromFile)
  const raw = stored(widthKey(key, w))
  if (raw === INHERIT)
    return above
  const own = raw ? parse(raw) : null
  if (own)
    return own
  return file[w] ? fromFile(above, file[w]!) : above
}

/** whether a width is set, by the tool's work or the file, for what `has` reads of the file */
export function ownAt(w: Width, key: string, file: FileWidths, has: (own: WidthOverride) => boolean): boolean {
  if (w === '1440')
    return true
  const raw = stored(widthKey(key, w))
  if (raw === INHERIT)
    return false
  return raw ? true : Boolean(file[w] && has(file[w]!))
}

/** a width's frames, the part of its setting the frame editor holds */
export const FRAME_KEYS = ['frames', 'framesX', 'framesY'] as const
export const hasFrames = (own: WidthOverride): boolean => FRAME_KEYS.some(k => own[k] != null)
export const hasSetting = (own: WidthOverride): boolean => Object.keys(own).some(k => !(FRAME_KEYS as readonly string[]).includes(k))

/** the width the tool's page is a view of (`?view=720`, in the strip's frames), or null */
export function viewWidth(): Width | null {
  const v = new URLSearchParams(location.search).get('view')
  return (WIDTHS as readonly string[]).includes(v ?? '') ? v as Width : null
}

/**
 * The width the cover tool sets on opening: a view's own, or else the one this window shows,
 * so that the cover on the page is the one this screen gets
 */
export function startWidth(): Width {
  return viewWidth() ?? widthAt(innerWidth)
}

/** the cover tool's events: the width being set, and a change of the work at a width */
export const WIDTH_EVENT = 'cover:width'
export const WORK_EVENT = 'cover:work'

/**
 * The page's content column (the masthead's, Section's: --maxw centred, --gutter inside) as
 * left and right in the document's px. The width views hide the masthead, so a cover's title
 * is set against this instead. A probe of inline styles: no component scope to match.
 */
export function contentColumn(doc: Document): [number, number] {
  const probe = doc.createElement('div')
  probe.style.cssText = 'position:absolute;top:0;left:0;right:0;height:0;visibility:hidden;max-width:var(--maxw);margin:0 auto;padding:0 var(--gutter);box-sizing:border-box'
  doc.body.append(probe)
  const b = probe.getBoundingClientRect()
  const s = getComputedStyle(probe)
  const edges: [number, number] = [b.left + Number.parseFloat(s.paddingLeft), b.right - Number.parseFloat(s.paddingRight)]
  probe.remove()
  return edges
}

/** where a title's words are, not its box: the box keeps its max width when the words wrap short */
export function inkBox(el: Element): DOMRect {
  const r = el.ownerDocument.createRange()
  r.selectNodeContents(el)
  return r.getBoundingClientRect()
}
