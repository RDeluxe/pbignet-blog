/**
 * La trame : the boiling ordered dither of « la vague » (LangSwitch, as Pierrick tuned it on
 * 2026-11-05), shared by what appears or goes in it: the language switch, the takeaways.
 *
 * A Bayer 4×4 threshold per dot of `cell` px, a little noise on it drawn again `boil` times a
 * second: where the threshold is under a level, the dot shows. A level that grows over time
 * makes things come in dot by dot, top first when it grows faster at the top (`front`).
 *
 * Reduced motion is handled here: `boil` draws its last frame at once.
 */
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

export const TRAME = {
  cell: 2, // px per dither dot
  boil: 10, // trame steps per second
  jitter: 0.08, // noise on the Bayer threshold: the boil's grain
} as const

/** the level at a row `y` of a box `h` high: a dot shows where its threshold is under it */
export type Level = (y: number, h: number) => number

export const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

/** a dot's threshold, in [0, 1] */
export const threshold = (x: number, y: number): number => (BAYER4[(y % 4) * 4 + (x % 4)] + 0.5) / 16

export function noiseOf(n: number, jitter: number = TRAME.jitter): Float32Array {
  return new Float32Array(n).map(() => (Math.random() - 0.5) * jitter)
}

/** the front coming down over `p` in [0, 1]: top first, its ramp `soft` of the height deep */
export const front = (p: number, soft = 0.6): Level => (y, h) => p * (1 + soft) - (y / h) * soft

const canvases = new WeakMap<HTMLElement, HTMLCanvasElement>()

/** masks `el` with the trame at `level`; the same `noise` keeps the grain still between calls */
export function mask(el: HTMLElement, level: Level, noise?: Float32Array): void {
  const { cell } = TRAME
  const W = Math.ceil(el.offsetWidth / cell)
  const H = Math.ceil(el.offsetHeight / cell)
  if (!W || !H)
    return
  const canvas = canvases.get(el) ?? document.createElement('canvas')
  canvases.set(el, canvas)
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')!
  const n = noise && noise.length === W * H ? noise : noiseOf(W * H)
  const img = g.createImageData(W, H)
  for (let y = 0; y < H; y++) {
    const lv = level((y + 0.5) * cell, H * cell)
    for (let x = 0; x < W; x++)
      img.data[(y * W + x) * 4 + 3] = threshold(x, y) + n[y * W + x] < lv ? 255 : 0
  }
  g.putImageData(img, 0, 0)
  Object.assign(el.style, {
    maskRepeat: 'no-repeat',
    maskSize: `${W * cell}px ${H * cell}px`,
    maskPosition: '0 0',
    maskImage: `url(${canvas.toDataURL()})`,
  })
}

/** the mask off: `el` shows whole */
export function unmask(el: HTMLElement): void {
  Object.assign(el.style, { maskImage: '', maskSize: '', maskRepeat: '', maskPosition: '' })
}

/** `el` masked by the trame boiling over `dur` ms, its level at each moment `at(p)` */
export function boil(el: HTMLElement, dur: number, at: (p: number) => Level): Promise<void> {
  if (still()) {
    mask(el, at(1))
    return Promise.resolve()
  }
  const t0 = performance.now()
  let seed = -1
  let noise: Float32Array | undefined
  return new Promise((done) => {
    const tick = (now: number): void => {
      const p = Math.min(1, (now - t0) / dur)
      const step = Math.floor(((now - t0) / 1000) * TRAME.boil)
      if (step !== seed) {
        seed = step
        noise = undefined
      }
      noise ??= noiseOf(Math.ceil(el.offsetWidth / TRAME.cell) * Math.ceil(el.offsetHeight / TRAME.cell))
      mask(el, at(p), noise)
      if (p < 1)
        requestAnimationFrame(tick)
      else
        done()
    }
    requestAnimationFrame(tick)
  })
}

/**
 * `frames` tiles of the trame `size` px square, flat at `level`, in `ink` at `alpha`: a fill
 * that boils when they follow each other (a hover). `ink` is a literal colour (PIPELINE §4.6).
 */
export function tiles(ink: string, { frames = 3, size = 24, level = 0.16, alpha = 0.5 } = {}): string[] {
  return Array.from({ length: frames }, () => {
    const c = document.createElement('canvas')
    c.width = size
    c.height = size
    const g = c.getContext('2d')!
    g.fillStyle = ink
    g.globalAlpha = alpha
    const n = noiseOf(size * size, TRAME.jitter * 2)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (threshold(x, y) + n[y * size + x] < level)
          g.fillRect(x, y, 1, 1)
      }
    }
    return c.toDataURL()
  })
}
