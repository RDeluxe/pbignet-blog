/**
 * DS study (dev only): the terrain of the « La carte » direction, computed at build time.
 * A height field is the sum of one summit per term (a gaussian) and a little value noise;
 * marching squares turn it into contour lines, one SVG path per level. No JS on the page.
 */

export interface Summit {
  slug: string
  /** position in [0, 1] of the sheet's width and height */
  u: number
  v: number
  /** height of the summit, and its spread in units of the sheet's short side */
  a: number
  s: number
}

export interface Contour {
  d: string
  /** every fourth line is drawn heavier, as an index contour */
  index: boolean
}

function hash(x: number, y: number, seed: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453
  return s - Math.floor(s)
}
const smooth = (t: number): number => t * t * (3 - 2 * t)
function vnoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = smooth(x - xi)
  const yf = smooth(y - yi)
  const a = hash(xi, yi, seed)
  const b = hash(xi + 1, yi, seed)
  const c = hash(xi, yi + 1, seed)
  const d = hash(xi + 1, yi + 1, seed)
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf
}

/** contour lines of a `w` × `h` sheet, sampled every `cell` units */
export function contours(summits: Summit[], { w, h, cell = 8, levels = 18, seed = 7 }: { w: number, h: number, cell?: number, levels?: number, seed?: number }): Contour[] {
  const nx = Math.ceil(w / cell) + 1
  const ny = Math.ceil(h / cell) + 1
  const short = Math.min(w, h)
  const field = new Float32Array(nx * ny)
  let max = 0
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = i * cell
      const y = j * cell
      let z = 0
      for (const p of summits) {
        const dx = (x - p.u * w) / short
        const dy = (y - p.v * h) / short
        z += p.a * Math.exp(-(dx * dx + dy * dy) / (2 * p.s * p.s))
      }
      const n = vnoise(x / short * 3, y / short * 3, seed) * 0.7 + vnoise(x / short * 8, y / short * 8, seed + 1) * 0.3
      z += 0.16 * n
      field[j * nx + i] = z
      max = Math.max(max, z)
    }
  }

  const out: Contour[] = []
  const lo = 0.1
  const f = (v: number): string => (Math.round(v * 10) / 10).toString()
  for (let k = 0; k < levels; k++) {
    const t = lo + (max - lo) * (k / levels)
    const parts: string[] = []
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = field[j * nx + i]
        const b = field[j * nx + i + 1]
        const c = field[(j + 1) * nx + i + 1]
        const d = field[(j + 1) * nx + i]
        const idx = (a > t ? 8 : 0) | (b > t ? 4 : 0) | (c > t ? 2 : 0) | (d > t ? 1 : 0)
        if (idx === 0 || idx === 15)
          continue
        const x0 = i * cell
        const y0 = j * cell
        const lerp = (p: number, q: number): number => (t - p) / (q - p)
        const top = (): [number, number] => [x0 + cell * lerp(a, b), y0]
        const right = (): [number, number] => [x0 + cell, y0 + cell * lerp(b, c)]
        const bottom = (): [number, number] => [x0 + cell * lerp(d, c), y0 + cell]
        const left = (): [number, number] => [x0, y0 + cell * lerp(a, d)]
        const segs: [() => [number, number], () => [number, number]][] = ({
          1: [[left, bottom]],
          2: [[bottom, right]],
          3: [[left, right]],
          4: [[top, right]],
          5: [[left, top], [bottom, right]],
          6: [[top, bottom]],
          7: [[left, top]],
          8: [[left, top]],
          9: [[top, bottom]],
          10: [[left, bottom], [top, right]],
          11: [[top, right]],
          12: [[left, right]],
          13: [[bottom, right]],
          14: [[left, bottom]],
        } as Record<number, [() => [number, number], () => [number, number]][]>)[idx]
        for (const [p, q] of segs) {
          const [px, py] = p()
          const [qx, qy] = q()
          parts.push(`M${f(px)} ${f(py)}L${f(qx)} ${f(qy)}`)
        }
      }
    }
    out.push({ d: parts.join(''), index: k % 4 === 0 })
  }
  return out
}

/**
 * a dotted trail between two summits. Names run to the right of their mark, centred on it, so
 * a trail leaves and reaches each summit `drop` units below its mark and sags downwards:
 * it passes under the names, never through them.
 */
const TRIM = 0.14

export function trail(p: Summit, q: Summit, w: number, h: number, drop = 0): string {
  const x1 = p.u * w
  const y1 = p.v * h + drop
  const x2 = q.u * w
  const y2 = q.v * h + drop
  const mx = (x1 + x2) / 2
  const my = (y1 + y2) / 2
  const bow = 0.16
  const dx = x2 - x1
  const dy = y2 - y1
  // the normal that points down; between two summits of one column, the one that points left
  const nx = dx === 0 ? -Math.abs(dy) : dx > 0 ? -dy : dy
  const ny = Math.abs(dx)
  const cx = mx + nx * bow
  const cy = my + ny * bow
  // the trail stops short of both summits, so it never runs under a name
  const at = (t: number): [number, number] => [
    (1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2,
    (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t * t * y2,
  ]
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
  const [t0, t1] = [TRIM, 1 - TRIM]
  const [sx, sy] = at(t0)
  const [ex, ey] = at(t1)
  // the control point of the sub-curve [t0, t1] (de Casteljau)
  const qx = lerp(lerp(x1, cx, t0), lerp(cx, x2, t0), t1)
  const qy = lerp(lerp(y1, cy, t0), lerp(cy, y2, t0), t1)
  const f = (n: number): string => n.toFixed(1)
  return `M${f(sx)} ${f(sy)}Q${f(qx)} ${f(qy)} ${f(ex)} ${f(ey)}`
}
