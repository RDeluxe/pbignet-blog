// @ts-check
/**
 * cover-save — the "Save" button of the cover editor (`/ds/hero-pop-color`) and of the cover
 * tool on a post (`/writing/<slug>/cover/`), dev server only.
 *
 * An Astro integration whose only hook is `astro:server:setup`: the endpoint exists in
 * `astro dev` and nowhere else, never in a build. It writes the recipe the editor sends
 * (the same one "Copy recipe" prints) into the `cover:` block of a post's frontmatter,
 * and of its translation when asked. Fields the recipe does not carry (`kind`, `alt`,
 * `kicker`, `place`, `method`, `vcap`) are kept as they are; the rest of the file is not
 * touched.
 *
 * A second route, `/__cover-media`, takes the image or video dropped on the cover tool and
 * stores it in `public/` (images in `photos/source/`, videos in `video/`), never over another
 * file; the tool then saves it as the post's media (`saveCover({ media })`).
 */
import { Buffer } from 'node:buffer'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { parse } from 'yaml'

const ROUTE = '/__cover-save'
const MEDIA_ROUTE = '/__cover-media'
/** where a dropped file goes, by its extension; never `photos/` itself, whose PNGs are dithered */
const MEDIA_DIRS = [
  { ext: /^(?:jpe?g|png|webp|avif)$/, dir: 'photos/source/' },
  { ext: /^(?:mp4|webm)$/, dir: 'video/' },
]
const MEDIA_MAX = 300 * 1024 * 1024
const WRITING = new URL('../src/content/writing/', import.meta.url)
const PUBLIC = new URL('../public/', import.meta.url)

/** the recipe fields, in the order the block is written; `src` and `alt` come from the request or the file */
const KEPT = ['kicker', 'place', 'method', 'vcap']

/** the `spot` fields the editor sets; any other one in the file (e.g. `fps`) is kept as it is */
const MODELLED = ['keepColor', 'ink', 'paper', 'cell', 'contrast', 'brightness', 'boil', 'hueMode', 'hueTol', 'hueSoft', 'satMin', 'satSoft', 'hueLo', 'hueSpan', 'satBoost', 'invert', 'pop', 'keepSharp', 'ground', 'groundMix', 'groundSat', 'groundLift', 'masks']

/**
 * The editor reads only a plain `<n>%` titleX and a plain `<n>vh` height; anything else (unset,
 * `var(--gutter)`, `min(92vh, 880px)`) comes back as its fallback, `4%` or `100vh`. That
 * fallback, unedited, must not replace what the file says.
 * @param {unknown} old @param {unknown} sent @param {RegExp} plain @param {string} fallback
 */
function unread(old, sent, plain, fallback) {
  return sent === fallback && !(typeof old === 'string' && plain.test(old.trim())) ? old : sent
}

/** @param {string} slug */
function postFile(slug) {
  if (!/^[\w-]+$/.test(slug))
    return null
  for (const ext of ['mdoc', 'md']) {
    const url = new URL(`${slug}.${ext}`, WRITING)
    if (existsSync(url))
      return url
  }
  return null
}

/**
 * A file of the site: a plain path, nothing climbing out, that exists in `public/` with one
 * of these extensions.
 * @param {unknown} src @param {RegExp} ext
 */
export function repoFile(src, ext) {
  return typeof src === 'string'
    && /^\/[\w./-]+$/.test(src)
    && !src.includes('..')
    && ext.test(src)
    && existsSync(new URL(`.${src}`, PUBLIC))
    && statSync(new URL(`.${src}`, PUBLIC)).isFile()
}

/** a photo of the repo: a path under `/photos/source/` that exists in `public/` */
/** @param {unknown} src */
export function repoPhoto(src) {
  return typeof src === 'string'
    && /^\/photos\/source\/[\w.-]+$/.test(src)
    && !src.includes('..')
    && existsSync(new URL(`.${src}`, PUBLIC))
    && statSync(new URL(`.${src}`, PUBLIC)).isFile()
}

/* ---- YAML, in the hand-written style of the existing cover blocks ---- */

/** invisible characters (soft hyphen, zero-width, controls) stay visible in the file as escapes */
// eslint-disable-next-line no-control-regex -- control characters are exactly what it looks for
const INVISIBLE = /[\u0000-\u001F\u007F\u00AD\u200B-\u200F\u2060\uFEFF]/g

/** @param {string} s */
function str(s) {
  if (INVISIBLE.test(s)) {
    INVISIBLE.lastIndex = 0
    return `"${s.replace(/["\\]/g, c => `\\${c}`).replace(INVISIBLE, c => c === '\n' ? '\\n' : `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)}"`
  }
  INVISIBLE.lastIndex = 0
  // plain when YAML reads it back as this very string, quoted otherwise
  const plain = s.trim() === s && s !== '' && !/^[-?:,[\]{}#&*!|>'"%@`]/.test(s) && !/: | #|[\n\t]/.test(s) && !s.endsWith(':')
  if (plain) {
    try {
      if (parse(`k: ${s}`)?.k === s)
        return s
    }
    catch {}
  }
  return `'${s.replace(/'/g, '\'\'')}'`
}

/** @param {unknown} v @returns {string} the value, in flow style */
function scalar(v) {
  if (typeof v === 'string')
    return str(v)
  if (Array.isArray(v))
    return `[${v.map(scalar).join(', ')}]`
  if (v && typeof v === 'object')
    return `{ ${Object.entries(v).filter(([, x]) => x != null).map(([k, x]) => `${k}: ${scalar(x)}`).join(', ')} }`
  return String(v)
}

/**
 * @param {Record<string, any>} m
 * @param {string} pad
 */
function maskLines(m, pad) {
  const order = ['mode', 'ink', 'paper', 'contrast', 'brightness', 'cell', 'curve', 'pts']
  const keys = [...order, ...Object.keys(m).filter(k => !order.includes(k))].filter(k => m[k] != null)
  return keys.map((k, i) => `${pad}${i ? '  ' : '- '}${k}: ${scalar(m[k])}`)
}

/**
 * The `cover:` block.
 * @param {Record<string, any>} cover
 */
export function coverBlock(cover) {
  return ['cover:', ...fieldLines(cover, '  ')].join('\n')
}

/**
 * A cover's fields, or a width's (`widths`: each width's own, nested the same way).
 * @param {Record<string, any>} fields
 * @param {string} pad
 * @returns {string[]} the lines
 */
function fieldLines(fields, pad) {
  const lines = []
  for (const [k, v] of Object.entries(fields)) {
    if (v == null)
      continue
    if (k === 'focal') {
      lines.push(`${pad}focal: ${scalar(v)}`)
    }
    else if (k === 'frames') {
      lines.push(`${pad}frames:`)
      for (const f of v)
        lines.push(`${pad}  - ${scalar(f)}`)
    }
    else if (k === 'spot') {
      lines.push(`${pad}spot:`)
      for (const [sk, sv] of Object.entries(v)) {
        if (sk === 'masks') {
          lines.push(`${pad}  masks:`)
          for (const m of sv)
            lines.push(...maskLines(m, `${pad}    `))
        }
        else {
          lines.push(`${pad}  ${sk}: ${scalar(sv)}`)
        }
      }
    }
    else if (k === 'widths') {
      lines.push(`${pad}widths:`)
      for (const [w, own] of Object.entries(v)) {
        lines.push(`${pad}  ${str(w)}:`)
        lines.push(...fieldLines(own, `${pad}    `))
      }
    }
    else {
      lines.push(`${pad}${k}: ${scalar(v)}`)
    }
  }
  return lines
}

/**
 * The same value with its keys sorted and its empty entries dropped: two covers compare by it.
 * @param {unknown} v
 * @returns {unknown} the canonical value
 */
function canonical(v) {
  if (Array.isArray(v))
    return v.map(canonical)
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x != null).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canonical(x)]))
  return v
}

/**
 * The block, refused unless YAML reads it back as this very cover: a key or a value that
 * would write anything else into the frontmatter (a line break, an object where a number
 * goes, a field the block does not know) stops the save.
 * @param {Record<string, any>} cover
 */
function safeBlock(cover) {
  const block = coverBlock(cover)
  let back
  try {
    back = parse(block)?.cover
  }
  catch {}
  if (JSON.stringify(canonical(back)) !== JSON.stringify(canonical(cover)))
    throw new Error('the recipe does not write back as itself: refused')
  return block
}

/**
 * The post's source with its `cover:` block replaced (or added at the end of the frontmatter).
 * @param {string} text the whole file
 * @param {{ src: string, alt?: string, recipe: Record<string, any> }} input
 */
export function withCover(text, { src, alt, recipe }) {
  const fm = text.match(/^---\n([\s\S]*?)\n---/)
  if (!fm)
    throw new Error('no frontmatter')
  const old = parse(fm[1])?.cover ?? {}
  const finalAlt = old.alt ?? alt
  if (!finalAlt)
    throw new Error('this post has no cover yet: give its alt text')
  const cover = {
    kind: old.kind ?? 'pop-color',
    src,
    alt: finalAlt,
    word: recipe.word,
    ...Object.fromEntries(KEPT.map(k => [k, old[k]])),
    titleX: old.titleX == null ? recipe.titleX : unread(old.titleX, recipe.titleX, /^-?[\d.]+%$/, '4%'),
    titleY: recipe.titleY,
    titleYMobile: recipe.titleYMobile,
    titleInk: recipe.titleInk,
    titleScale: recipe.titleScale,
    height: unread(old.height, recipe.height, /^[\d.]+vh$/, '100vh'),
    focal: recipe.focal,
    // what this editor does not know of: a video, frames, the settings of each width
    ...Object.fromEntries(['video', 'frames', 'framesX', 'framesY', 'widths'].filter(k => old[k] != null).map(k => [k, old[k]])),
    spot: {
      ...Object.fromEntries(Object.entries(old.spot ?? {}).filter(([k]) => !MODELLED.includes(k))),
      // no boil sent (an editor under reduced motion shows it at 0): the file's stays
      ...(recipe.spot.boil == null && old.spot?.boil != null ? { boil: old.spot.boil } : {}),
      ...recipe.spot,
    },
  }

  return replaceCover(text, fm, safeBlock(cover))
}

/** the cover kinds a block can carry (content.config.ts) */
const KINDS = ['pop-color', 'video-dither']

/**
 * The cover tool's Save (CoverTool, on a post): the post's whole `cover:` block as the tool
 * writes it, put in place of the file's. Only a `cover:` block of a known kind, whose still
 * (and video) are files of the site; the fields the tool does not set (`kicker`, `place`,
 * `method`, `vcap`, and the alt, which may be a translation's) are kept from the file.
 * @param {string} text the whole file
 * @param {string} sent the block
 * @param {boolean} [other] the post's translation: it keeps its own words, as its alt
 */
export function withBlock(text, sent, other = false) {
  const fm = text.match(/^---\n([\s\S]*?)\n---/)
  if (!fm)
    throw new Error('no frontmatter')
  let parsed
  try {
    parsed = parse(sent)
  }
  catch {
    throw new Error('the block is not YAML')
  }
  if (!parsed || typeof parsed !== 'object' || Object.keys(parsed).join() !== 'cover' || !parsed.cover || typeof parsed.cover !== 'object')
    throw new Error('the block must be one `cover:` block')
  const sentCover = parsed.cover
  if (!KINDS.includes(sentCover.kind))
    throw new Error(`unknown cover kind ${sentCover.kind}`)
  if (!repoFile(sentCover.src, /\.(?:jpe?g|png|webp|avif)$/i))
    throw new Error(`${sentCover.src} is not an image of the site (public/)`)
  if (sentCover.kind === 'video-dither' ? !repoFile(sentCover.video, /\.(?:mp4|webm)$/i) : sentCover.video != null)
    throw new Error(`${sentCover.video} is not a video of the site (public/), or not for this kind`)
  const old = parse(fm[1])?.cover ?? {}
  // the file's fields the tool does not set come right after the word, where they were; a
  // translation keeps its own alt
  /** @type {Record<string, any>} */
  const cover = {}
  for (const [k, v] of Object.entries(sentCover)) {
    if (!KEPT.includes(k))
      cover[k] = k === 'alt' ? (old.alt ?? v) : v
    if (k === 'word')
      KEPT.forEach(kk => old[kk] != null && (cover[kk] = old[kk]))
  }
  KEPT.forEach(k => old[k] != null && cover[k] == null && (cover[k] = old[k]))
  // what the panel shows without reading it is not written over the file's (see withCover)
  if (cover.titleX != null)
    cover.titleX = unread(old.titleX, cover.titleX, /^-?[\d.]+%$/, '4%')
  if (cover.height != null)
    cover.height = unread(old.height, cover.height, /^[\d.]+vh$/, '100vh')
  if (cover.spot && cover.spot.boil == null && old.spot?.boil != null)
    cover.spot.boil = old.spot.boil
  // a translation's title is its own, at each width: a width without one takes the one above
  if (other) {
    if (old.word != null)
      cover.word = old.word
    for (const [w, own] of Object.entries(cover.widths ?? {})) {
      if (!own || typeof own !== 'object')
        continue
      if (old.widths?.[w]?.word != null)
        own.word = old.widths[w].word
      else
        delete own.word
    }
  }
  return replaceCover(text, fm, safeBlock(cover))
}

/**
 * A file dropped on the cover tool, stored in `public/` under a plain name taken from its own:
 * the path the site serves it at. The same bytes under the same name are the same file; a
 * different file of that name takes a number (`-2`), nothing is written over.
 * @param {string} name the dropped file's name @param {Buffer} bytes
 */
export function storeMedia(name, bytes) {
  const m = String(name).toLowerCase().match(/^(.*?)\.([a-z\d]+)$/)
  const ext = m?.[2] === 'jpeg' ? 'jpg' : m?.[2]
  const where = ext && MEDIA_DIRS.find(d => d.ext.test(ext))
  if (!m || !ext || !where)
    throw new Error(`${name}: only an image (jpg, png, webp, avif) or a video (mp4, webm)`)
  if (!bytes.length || bytes.length > MEDIA_MAX)
    throw new Error(`${name}: empty, or over ${MEDIA_MAX / 1024 / 1024} MB`)
  const base = m[1].normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z\d]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'cover'
  const dir = new URL(where.dir, PUBLIC)
  mkdirSync(dir, { recursive: true })
  for (let n = 1; n < 100; n++) {
    const file = `${base}${n > 1 ? `-${n}` : ''}.${ext}`
    const url = new URL(file, dir)
    if (!existsSync(url)) {
      writeFileSync(url, bytes, { flag: 'wx' })
      return `/${where.dir}${file}`
    }
    if (readFileSync(url).equals(bytes))
      return `/${where.dir}${file}`
  }
  throw new Error(`${name}: too many files of that name`)
}

/**
 * The post's cover with new media, everything else as it is: an image makes it an image
 * cover (no video), a video and its poster make it a video cover. The alt stays the file's.
 * @param {string} text the whole file
 * @param {{ src?: unknown, video?: unknown }} media
 */
export function withMedia(text, { src, video }) {
  const fm = text.match(/^---\n([\s\S]*?)\n---/)
  if (!fm)
    throw new Error('no frontmatter')
  if (!repoFile(src, /\.(?:jpe?g|png|webp|avif)$/i))
    throw new Error(`${src} is not an image of the site (public/)`)
  if (video != null && !repoFile(video, /\.(?:mp4|webm)$/i))
    throw new Error(`${video} is not a video of the site (public/)`)
  const old = parse(fm[1])?.cover
  if (!old || typeof old !== 'object')
    throw new Error('the post has no cover')
  const { kind: _kind, video: _video, src: _src, ...rest } = old
  /** @type {Record<string, any>} */
  const cover = video != null
    ? { kind: 'video-dither', video, src, ...rest }
    : { kind: 'pop-color', src, ...rest }
  // a still has no rate; and a video cover's own default, nothing pops, is written down
  if (video == null && cover.spot && typeof cover.spot === 'object') {
    const { fps: _fps, speed: _speed, ...spot } = cover.spot
    cover.spot = old.kind === 'video-dither' && spot.pop == null ? { ...spot, pop: false } : spot
  }
  return replaceCover(text, fm, safeBlock(cover))
}

/**
 * The file with its frontmatter's `cover:` block replaced, or added at its end.
 * @param {string} text @param {RegExpMatchArray} fm @param {string} block
 */
function replaceCover(text, fm, block) {
  const lines = fm[1].split('\n')
  const start = lines.findIndex(l => l.startsWith('cover:'))
  let end = start
  if (start >= 0) {
    end = start + 1
    while (end < lines.length && !/^\S/.test(lines[end]))
      end++
  }
  const blockLines = block.split('\n')
  if (start >= 0)
    lines.splice(start, end - start, ...blockLines)
  else
    lines.push(...blockLines)
  return text.replace(fm[0], () => `---\n${lines.join('\n')}\n---`)
}

/** @param {import('node:http').IncomingMessage} req */
async function body(req) {
  let raw = ''
  for await (const chunk of req)
    raw += chunk
  return JSON.parse(raw)
}

/**
 * Either the zone editor's recipe (`src`, `alt`, `recipe`), the cover tool's whole block, or
 * the media dropped on the tool.
 * @param {{ slug: string, translation?: boolean, src?: string, alt?: string, recipe?: Record<string, any>, block?: string, media?: { src?: unknown, video?: unknown } }} input
 * @returns {string[]} the files written, relative to the repo
 */
export function saveCover({ slug, translation, src, alt, recipe, block, media }) {
  /** @type {(text: string, other: boolean) => string} */
  let rewrite
  if (typeof block === 'string') {
    rewrite = (text, other) => withBlock(text, block, other)
  }
  else if (media && typeof media === 'object') {
    rewrite = text => withMedia(text, media)
  }
  else {
    if (!repoPhoto(src))
      throw new Error(`${src} is not a photo of the repo (public/photos/source/)`)
    if (!recipe || typeof recipe !== 'object' || !recipe.spot)
      throw new Error('no recipe')
    rewrite = text => withCover(text, { src: /** @type {string} */ (src), alt, recipe })
  }
  const file = postFile(slug)
  if (!file)
    throw new Error(`no post ${slug}`)
  const files = [file]
  if (translation) {
    const other = parse(readFileSync(file, 'utf8').match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '')?.translation
    const otherFile = other && postFile(other)
    if (otherFile)
      files.push(otherFile)
  }
  // every file is rendered before any is written: a refusal leaves both untouched
  const next = files.map((f, i) => rewrite(readFileSync(f, 'utf8'), i > 0))
  files.forEach((f, i) => writeFileSync(f, next[i]))
  return files.map(f => `src/content/writing/${f.pathname.split('/').pop()}`)
}

/** @returns {import('astro').AstroIntegration} the integration, which only hooks the dev server */
export default function coverSave() {
  return {
    name: 'cover-save',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use(ROUTE, async (req, res) => {
          const reply = (/** @type {number} */ code, /** @type {unknown} */ data) => {
            res.statusCode = code
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify(data))
          }
          if (req.method !== 'POST')
            return reply(405, { error: 'POST only' })
          // only the editor's own page: a JSON request from this very origin, which another
          // site cannot send without a preflight the dev server does not answer
          if (!req.headers['content-type']?.startsWith('application/json'))
            return reply(415, { error: 'JSON only' })
          const origin = req.headers.origin
          if (!origin || origin !== `http://${req.headers.host}`)
            return reply(403, { error: 'same origin only' })
          try {
            reply(200, { files: saveCover(await body(req)) })
          }
          catch (e) {
            reply(400, { error: e instanceof Error ? e.message : String(e) })
          }
        })
        // the dropped file's bytes, its name in a header: an octet-stream body is not one a
        // form can send, so another site needs the preflight this server does not answer
        server.middlewares.use(MEDIA_ROUTE, async (req, res) => {
          const reply = (/** @type {number} */ code, /** @type {unknown} */ data) => {
            res.statusCode = code
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify(data))
          }
          if (req.method !== 'POST')
            return reply(405, { error: 'POST only' })
          if (req.headers['content-type'] !== 'application/octet-stream')
            return reply(415, { error: 'bytes only' })
          const origin = req.headers.origin
          if (!origin || origin !== `http://${req.headers.host}`)
            return reply(403, { error: 'same origin only' })
          try {
            /** @type {Buffer[]} */
            const chunks = []
            let size = 0
            for await (const chunk of req) {
              size += chunk.length
              if (size > MEDIA_MAX)
                throw new Error(`over ${MEDIA_MAX / 1024 / 1024} MB`)
              chunks.push(chunk)
            }
            reply(200, { path: storeMedia(decodeURIComponent(String(req.headers['x-name'] ?? '')), Buffer.concat(chunks)) })
          }
          catch (e) {
            reply(400, { error: e instanceof Error ? e.message : String(e) })
          }
        })
      },
    },
  }
}
