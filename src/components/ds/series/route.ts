/**
 * DS study (dev only): the walk of the « Survivre à l'IA » series map, read from the ground
 * itself (`relief.grid.json`, written by `pnpm ds:place`), at build time. Nothing here is
 * placed by hand, so it holds when the place changes:
 *
 * - Hauteur stands on the highest summit the sheet shows;
 * - the walk starts on the lowest ground (by the river, at Châteauroux) and comes down on low
 *   ground at the other end of the sheet;
 * - between them the trail is the easiest way on foot: a least-cost path on the grid where a
 *   slope costs more than a distance, so the trail goes round the hills along the contours, as
 *   a real path does; the way down avoids the way up;
 * - the stops fall at equal distances along the trail;
 * - each name goes where it covers no other name, no mark, no trail and not the pin, measured
 *   at the narrowest the sheet is drawn.
 */
import grid from './relief.grid.json'
import { STOPS } from './stops'

export type Sheet = 'land' | 'port'
export type XAnchor = 'start' | 'center' | 'end'
export type YAnchor = 'above' | 'middle' | 'below'

export interface Spot {
  u: number
  v: number
  x: XAnchor
  y: YAnchor
  /** the spot height, in metres, written by the top stop as on a survey map */
  alt?: number
}

export const SIZE: Record<Sheet, [number, number]> = { land: [1200, 800], port: [600, 800] }

/** the part of the square each sheet shows (the photo and the contours are cropped alike) */
const CROP: Record<Sheet, [number, number, number, number]> = {
  land: [0, 1 / 6, 1, 5 / 6],
  port: [1 / 8, 0, 7 / 8, 1],
}
/** the narrowest each sheet is drawn, in CSS px: names are measured there, where they weigh most */
const NARROWEST: Record<Sheet, number> = { land: 660, port: 296 }
/** what a name weighs, in CSS px (Space Mono, see the CSS of `SeriesMap`) */
const CHAR: Record<Sheet, number> = { land: 11 * (0.612 + 0.06), port: 11 * (0.612 + 0.02) }
const MICRO = 9 * (0.612 + 0.18)
const NUM_W = 2 * MICRO
const SLIP_H = 20
const GAP = 12
/** the pin's corner, kept clear: 44px button, 12px from the edges */
const PIN = 62

/** a slope costs this much more than flat ground (per unit of slope) */
const CLIMB = 220
/** how hard the way down avoids the way up, and how near counts, in cells */
const AVOID = 8
const AVOID_R = 11
/** the share of the sheet that counts as low ground, where the walk starts */
const LOW = 0.1
/** a summit has no higher ground within this many cells */
const SUMMIT_R = 5
/** the share of the sheet where the walk may come down, the lower half */
const LOWER = 0.5
/** and stands at least this share of the sheet's shorter side away from the way up */
const ASIDE = 0.3

const N = grid.n
const Z = grid.z
const CELL_M = grid.spanKm * 1000 / (N - 1)

function shortest(from: number, to: number, allowed: Uint8Array, extra: Float32Array): number[] {
  const dist = new Float64Array(N * N).fill(Infinity)
  const prev = new Int32Array(N * N).fill(-1)
  const heap: [number, number][] = []
  const push = (d: number, k: number): void => {
    heap.push([d, k])
    let i = heap.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heap[p][0] <= heap[i][0])
        break;
      [heap[p], heap[i]] = [heap[i], heap[p]]
      i = p
    }
  }
  const pop = (): [number, number] => {
    const top = heap[0]
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < heap.length && heap[l][0] < heap[m][0])
          m = l
        if (r < heap.length && heap[r][0] < heap[m][0])
          m = r
        if (m === i)
          break;
        [heap[m], heap[i]] = [heap[i], heap[m]]
        i = m
      }
    }
    return top
  }
  dist[from] = 0
  push(0, from)
  while (heap.length) {
    const [d, k] = pop()
    if (d > dist[k])
      continue
    if (k === to)
      break
    const i = k % N
    const j = Math.floor(k / N)
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const ii = i + di
        const jj = j + dj
        if ((di || dj) && ii >= 0 && jj >= 0 && ii < N && jj < N && allowed[jj * N + ii]) {
          const q = jj * N + ii
          const len = Math.hypot(di, dj)
          const slope = Math.abs(Z[q] - Z[k]) / (len * CELL_M)
          const nd = d + len * (1 + CLIMB * slope) + extra[q]
          if (nd < dist[q]) {
            dist[q] = nd
            prev[q] = k
            push(nd, q)
          }
        }
      }
    }
  }
  const path: number[] = []
  for (let k = to; k !== -1; k = prev[k]) path.unshift(k)
  return path
}

/** Chaikin's corners cut, twice: the grid's steps become a path */
function soften(p: [number, number][]): [number, number][] {
  let out = p
  for (let r = 0; r < 2; r++) {
    const next: [number, number][] = [out[0]]
    for (let i = 0; i < out.length - 1; i++) {
      const [a, b] = [out[i], out[i + 1]]
      next.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]])
    }
    next.push(out.at(-1)!)
    out = next
  }
  return out
}

/** points at equal distances along a line, both ends included */
function along(p: [number, number][], count: number): [number, number][] {
  const cum = [0]
  for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
  const total = cum.at(-1)!
  return Array.from({ length: count }, (_, s) => {
    const at = total * s / (count - 1)
    const i = Math.max(1, cum.findIndex(c => c >= at))
    const t = (at - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1)
    return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t]
  })
}

interface Box { l: number, t: number, r: number, b: number }
const meets = (a: Box, b: Box): boolean => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b

export function walk(kind: Sheet): { spots: Spot[], d: string } {
  const [W, H] = SIZE[kind]
  const [x0, y0, x1, y1] = CROP[kind]
  const unit = W / NARROWEST[kind]
  const toSheet = (k: number): [number, number] => [((k % N) / (N - 1) - x0) / (x1 - x0) * W, (Math.floor(k / N) / (N - 1) - y0) / (y1 - y0) * H]

  // where a stop may stand: inside the sheet, clear of its edges and of the pin's corner
  const edge = 34 * unit
  const pin = (PIN + 30) * unit
  const allowed = new Uint8Array(N * N)
  const stand = new Uint8Array(N * N)
  for (let k = 0; k < N * N; k++) {
    const [x, y] = toSheet(k)
    allowed[k] = x >= 0 && y >= 0 && x <= W && y <= H ? 1 : 0
    stand[k] = x >= edge && y >= edge && x <= W - edge && y <= H - edge && !(x > W - pin && y > H - pin) ? 1 : 0
  }
  const cells = [...stand.keys()].filter(k => stand[k])
  const far = (a: number, b: number): number => Math.hypot(toSheet(a)[0] - toSheet(b)[0], toSheet(a)[1] - toSheet(b)[1])

  // the top: the highest summit the sheet shows (no higher ground within SUMMIT_R cells), not
  // the edge of a slope that goes on rising out of the frame
  const summit = (k: number): boolean => {
    const i = k % N
    const j = Math.floor(k / N)
    for (let dj = -SUMMIT_R; dj <= SUMMIT_R; dj++) {
      for (let di = -SUMMIT_R; di <= SUMMIT_R; di++) {
        const ii = i + di
        const jj = j + dj
        if (ii >= 0 && jj >= 0 && ii < N && jj < N && Z[jj * N + ii] > Z[k])
          return false
      }
    }
    return true
  }
  const tops = cells.filter(summit)
  const high = (tops.length ? tops : cells).reduce((a, b) => (Z[b] > Z[a] ? b : a))
  // the walk starts by the river, on the lowest tenth of the sheet, as far from the top as
  // it can
  const byZ = [...cells].sort((a, b) => Z[a] - Z[b])
  const lows = byZ.slice(0, Math.max(2, Math.round(byZ.length * LOW)))
  const start = lows.reduce((a, b) => (far(b, high) > far(a, high) ? b : a))
  const none = new Float32Array(N * N)
  const up = shortest(start, high, allowed, none)
  // it comes down on the lower half of the sheet, far from the top and from the start (both
  // legs long, the stops do not crowd: the shorter leg is what counts), and away from the way up
  const lower = byZ.slice(0, Math.round(byZ.length * LOWER))
  const aside = (k: number): number => Math.min(...up.map(q => far(k, q)))
  // if no low cell stands that far from the way up, the one that stands farthest will do
  let end = lower[0]
  let score = -Infinity
  for (let j = 0; j < lower.length; j += 3) {
    const e = lower[j]
    const off = aside(e)
    const sc = off >= ASIDE * Math.min(W, H) ? Math.min(far(e, high), far(start, high)) + 0.7 * far(e, start) : off - 1e6
    if (sc > score) {
      score = sc
      end = e
    }
  }
  const avoid = new Float32Array(N * N)
  for (const k of up) {
    const i = k % N
    const j = Math.floor(k / N)
    for (let dj = -AVOID_R; dj <= AVOID_R; dj++) {
      for (let di = -AVOID_R; di <= AVOID_R; di++) {
        const ii = i + di
        const jj = j + dj
        if (ii >= 0 && jj >= 0 && ii < N && jj < N && Math.hypot(di, dj) <= AVOID_R)
          avoid[jj * N + ii] = AVOID
      }
    }
  }
  avoid[high] = 0
  const down = shortest(high, end, allowed, avoid)

  const top = STOPS.findIndex(s => s.slug === 'hauteur')
  const upLine = soften(up.map(toSheet))
  const downLine = soften(down.map(toSheet))
  const marks = [...along(upLine, top + 1), ...along(downLine, STOPS.length - top).slice(1)]
  const line = [...upLine, ...downLine.slice(1)]

  // the names, one by one, each where it covers the least
  const trail: [number, number][] = []
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (4 * unit))
    for (let s = 0; s < steps; s++) trail.push([a[0] + (b[0] - a[0]) * s / steps, a[1] + (b[1] - a[1]) * s / steps])
  }
  const markBox = ([x, y]: [number, number]): Box => ({ l: x - 10 * unit, t: y - 10 * unit, r: x + 10 * unit, b: y + 10 * unit })
  const pinBox: Box = { l: W - PIN * unit, t: H - PIN * unit, r: W, b: H }
  const placed: Box[] = []
  const CANDIDATES: [XAnchor, YAnchor][] = [['start', 'middle'], ['end', 'middle'], ['center', 'above'], ['center', 'below'], ['start', 'above'], ['start', 'below'], ['end', 'above'], ['end', 'below']]
  const spots = marks.map(([x, y], i) => {
    const alt = i === top ? `${Math.round(Z[high])} m` : ''
    const w = (NUM_W + 6 + CHAR[kind] * STOPS[i].title.length + (alt ? 6 + MICRO * alt.length : 0) + 12) * unit
    const h = SLIP_H * unit
    const g = GAP * unit
    let best: { score: number, x: XAnchor, y: YAnchor, box: Box } | null = null
    CANDIDATES.forEach(([ax, ay], rank) => {
      const l = ax === 'start' ? x + g : ax === 'end' ? x - g - w : x - w / 2
      const t = ay === 'above' ? y - g + 2 * unit - h : ay === 'below' ? y + g - 2 * unit : y - h / 2
      const box = { l, t, r: l + w, b: t + h }
      const pad = { l: box.l - 3 * unit, t: box.t - 3 * unit, r: box.r + 3 * unit, b: box.b + 3 * unit }
      let score = rank
      if (box.l < 2 * unit || box.t < 2 * unit || box.r > W - 2 * unit || box.b > H - 2 * unit)
        score += 1000
      if (meets(box, pinBox))
        score += 1000
      score += 1000 * placed.filter(p => meets(pad, p)).length
      score += 1000 * marks.filter((m, j) => j !== i && meets(box, markBox(m))).length
      score += 12 * trail.filter(([px, py]) => px > pad.l && px < pad.r && py > pad.t && py < pad.b).length
      if (!best || score < best.score)
        best = { score, x: ax, y: ay, box }
    })
    placed.push(best!.box)
    return { u: x / W, v: y / H, x: best!.x, y: best!.y, ...(i === top ? { alt: Math.round(Z[high]) } : {}) }
  })

  const f = (n: number): string => n.toFixed(1)
  const d = `M${line.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`
  return { spots, d }
}
