/**
 * DS study (dev only): fetches, once, the real place under the « Survivre à l'IA » series map
 * (/ds/series-survivre) and writes it as light static files. Run it after editing the place:
 *
 *   1. edit `src/components/ds/series/place.json` (name, one line, lat, lon, span in km);
 *   2. `pnpm ds:place`.
 *
 * It writes:
 * - `src/components/ds/series/relief.svg`: contour lines of the ground, IGN RGE ALTI
 *   (layer ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES), one path per level, in a 1000 × 1000
 *   square, every fifth level an index contour;
 * - `src/components/ds/series/relief.meta.json`: the interval and the heights, for the legend;
 * - `src/components/ds/series/relief.grid.json`: the ground's heights on a coarse grid, read
 *   at build time to set the stops on the terrain (`route.ts`), never sent to the reader;
 * - `public/ds/series-survivre/ortho.webp`: the aerial photo of the same square, IGN BD ORTHO
 *   (layer ORTHOIMAGERY.ORTHOPHOTOS).
 *
 * Data © IGN, Licence Ouverte Etalab 2.0, through the Géoplateforme WMS (no API key). The page
 * calls no map service: it reads these files.
 */
import { Buffer } from 'node:buffer'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.resolve('astro'))
const sharp = require('sharp')

const PLACE = new URL('../src/components/ds/series/place.json', import.meta.url)
const SVG_OUT = new URL('../src/components/ds/series/relief.svg', import.meta.url)
const META_OUT = new URL('../src/components/ds/series/relief.meta.json', import.meta.url)
const GRID_OUT = new URL('../src/components/ds/series/relief.grid.json', import.meta.url)
const ORTHO_OUT = new URL('../public/ds/series-survivre/ortho.webp', import.meta.url)

const WMS = 'https://data.geopf.fr/wms-r/wms'
const DEM_N = 400
const ORTHO_N = 1600
const SIZE = 1000
/** aim for about this many contour levels, on a round interval */
const TARGET_LEVELS = 22
const INTERVALS = [0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100]

const place = JSON.parse(readFileSync(PLACE, 'utf8'))

// a square of `spanKm` on the ground, in Web Mercator (EPSG:3857), centred on the place
const R = 6378137
const rad = d => d * Math.PI / 180
const cx = R * rad(place.lon)
const cy = R * Math.log(Math.tan(Math.PI / 4 + rad(place.lat) / 2))
const half = place.spanKm * 1000 / Math.cos(rad(place.lat)) / 2
const bbox = [cx - half, cy - half, cx + half, cy + half].join(',')

function getMap(layer, format, n) {
  const q = new URLSearchParams({ SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', LAYERS: layer, STYLES: '', FORMAT: format, CRS: 'EPSG:3857', BBOX: bbox, WIDTH: String(n), HEIGHT: String(n) })
  return fetch(`${WMS}?${q}`).then(async (r) => {
    if (!r.ok)
      throw new Error(`${layer}: HTTP ${r.status}`)
    return Buffer.from(await r.arrayBuffer())
  })
}

// ---- the ground ----
const raw = await getMap('ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES', 'image/x-bil;bits=32', DEM_N)
let z = new Float32Array(DEM_N * DEM_N)
for (let i = 0; i < z.length; i++) z[i] = raw.readFloatLE(i * 4)

// a soft blur: the town's embankments and noise go, the lie of the land stays
function blur(src, n, passes) {
  let a = src
  for (let p = 0; p < passes; p++) {
    const b = new Float32Array(a.length)
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        let s = 0
        let c = 0
        for (let d = -2; d <= 2; d++) {
          const xx = x + d
          if (xx >= 0 && xx < n) {
            s += a[y * n + xx]
            c++
          }
        }
        b[y * n + x] = s / c
      }
    }
    const out = new Float32Array(a.length)
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        let s = 0
        let c = 0
        for (let d = -2; d <= 2; d++) {
          const yy = y + d
          if (yy >= 0 && yy < n) {
            s += b[yy * n + x]
            c++
          }
        }
        out[y * n + x] = s / c
      }
    }
    a = out
  }
  return a
}
z = blur(z, DEM_N, 3)

let lo = Infinity
let hi = -Infinity
for (const v of z) {
  lo = Math.min(lo, v)
  hi = Math.max(hi, v)
}
const interval = INTERVALS.find(i => (hi - lo) / i <= TARGET_LEVELS) ?? 100

// marching squares, then the segments chained into lines and simplified
const cell = SIZE / (DEM_N - 1)
const key = (x, y) => `${Math.round(x * 100)},${Math.round(y * 100)}`

function chain(segs) {
  const ends = new Map()
  const add = (k, i) => (ends.get(k) ?? ends.set(k, []).get(k)).push(i)
  segs.forEach(([p, q], i) => {
    add(key(...p), i)
    add(key(...q), i)
  })
  const used = new Uint8Array(segs.length)
  const lines = []
  for (let i = 0; i < segs.length; i++) {
    if (used[i])
      continue
    used[i] = 1
    const line = [segs[i][0], segs[i][1]]
    for (const dir of [1, 0]) {
      for (;;) {
        const tip = dir ? line.at(-1) : line[0]
        const next = (ends.get(key(...tip)) ?? []).find(j => !used[j])
        if (next === undefined)
          break
        used[next] = 1
        const [p, q] = segs[next]
        const pt = key(...p) === key(...tip) ? q : p
        dir ? line.push(pt) : line.unshift(pt)
      }
    }
    lines.push(line)
  }
  return lines
}

function simplify(pts, tol) {
  if (pts.length < 3)
    return pts
  const [ax, ay] = pts[0]
  const [bx, by] = pts.at(-1)
  const len = Math.hypot(bx - ax, by - ay) || 1
  let far = 0
  let at = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len
    if (d > far) {
      far = d
      at = i
    }
  }
  if (far <= tol)
    return [pts[0], pts.at(-1)]
  return [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)]
}

const f = n => (Math.round(n * 10) / 10).toString()
const paths = []
for (let t = Math.ceil(lo / interval) * interval; t < hi; t += interval) {
  const segs = []
  for (let j = 0; j < DEM_N - 1; j++) {
    for (let i = 0; i < DEM_N - 1; i++) {
      const a = z[j * DEM_N + i]
      const b = z[j * DEM_N + i + 1]
      const c = z[(j + 1) * DEM_N + i + 1]
      const d = z[(j + 1) * DEM_N + i]
      const idx = (a > t ? 8 : 0) | (b > t ? 4 : 0) | (c > t ? 2 : 0) | (d > t ? 1 : 0)
      if (idx === 0 || idx === 15)
        continue
      const x0 = i * cell
      const y0 = j * cell
      const l = (p, q) => (t - p) / (q - p)
      const top = [x0 + cell * l(a, b), y0]
      const right = [x0 + cell, y0 + cell * l(b, c)]
      const bottom = [x0 + cell * l(d, c), y0 + cell]
      const left = [x0, y0 + cell * l(a, d)]
      const table = { 1: [[left, bottom]], 2: [[bottom, right]], 3: [[left, right]], 4: [[top, right]], 5: [[left, top], [bottom, right]], 6: [[top, bottom]], 7: [[left, top]], 8: [[left, top]], 9: [[top, bottom]], 10: [[left, bottom], [top, right]], 11: [[top, right]], 12: [[left, right]], 13: [[bottom, right]], 14: [[left, bottom]] }
      segs.push(...table[idx])
    }
  }
  const d = chain(segs)
    .map(line => simplify(line, 0.8))
    .filter(line => line.length > 2 || Math.hypot(line[0][0] - line.at(-1)[0], line[0][1] - line.at(-1)[1]) > 6)
    .map(line => `M${line.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`)
    .join('')
  const index = Math.abs(t / (interval * 5) - Math.round(t / (interval * 5))) < 1e-6
  paths.push(`<path class="iso${index ? ' idx' : ''}" data-z="${t}" d="${d}"/>`)
}

writeFileSync(SVG_OUT, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" fill="none" stroke="currentColor">\n<!-- ${place.name}, ${place.spanKm} km. Relief © IGN (RGE ALTI), Licence Ouverte Etalab 2.0. Generated by scripts/ds-place.mjs -->\n${paths.join('\n')}\n</svg>\n`)
// a coarse grid of the same blurred ground, for the route (n × n, row by row, north first)
const GRID_N = 128
const grid = []
for (let j = 0; j < GRID_N; j++) {
  for (let i = 0; i < GRID_N; i++)
    grid.push(Math.round(z[Math.round(j * (DEM_N - 1) / (GRID_N - 1)) * DEM_N + Math.round(i * (DEM_N - 1) / (GRID_N - 1))] * 10) / 10)
}
writeFileSync(GRID_OUT, `${JSON.stringify({ n: GRID_N, spanKm: place.spanKm, z: grid })}\n`)
writeFileSync(META_OUT, `${JSON.stringify({ interval, min: Math.round(lo), max: Math.round(hi), levels: paths.length }, null, 2)}\n`)

// ---- the photo ----
const jpeg = await getMap('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg', ORTHO_N)
await sharp(jpeg).webp({ quality: 68 }).toFile(fileURLToPath(ORTHO_OUT))

console.log(`${place.name}: ${Math.round(lo)}–${Math.round(hi)} m, every ${interval} m, ${paths.length} levels`)
