// @ts-check
/**
 * cover — `pnpm cover <slug>`: starts the dev server and prints the address of the cover tool
 * on that post (`/writing/<slug>/cover/`), ready to open.
 *
 * The server is detached, on a free port (never 4321, Pierrick's), bound to the machine's
 * tailnet address (`tailscale ip -4`, else 0.0.0.0), with its logs in `.cover-dev/<slug>.log`
 * (the folder carries its own `.gitignore`).
 * Without argument: help and the list of posts.
 */
import { execFileSync, spawn } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const postsDir = join(root, 'src/content/writing')
const PIERRICK_PORT = 4321

const slugs = readdirSync(postsDir)
  .filter(f => /\.(?:mdoc|md)$/.test(f))
  .map(f => f.replace(/\.(mdoc|md)$/, ''))
  .sort()

const list = () => slugs.map(s => `  ${s}`).join('\n')

const slug = process.argv[2]

if (!slug || slug === '--help' || slug === '-h') {
  console.log(`Usage: pnpm cover <slug>

Starts the dev server in the background and prints the address of the cover tool
on that post. Stop it with the command printed at the end.

Posts:
${list()}`)
  process.exit(slug ? 0 : 1)
}

if (!slugs.includes(slug)) {
  const near = slugs.filter(s => s.includes(slug) || slug.includes(s) || s.split('-').some(w => w.length > 3 && slug.includes(w)))
  console.error(`No post "${slug}" in src/content/writing/.`)
  console.error(near.length ? `Close slugs:\n${near.map(s => `  ${s}`).join('\n')}` : `Posts:\n${list()}`)
  process.exit(1)
}

// The tool only exists on a post that has a `cover:` block.
const file = readdirSync(postsDir).find(f => f.replace(/\.(mdoc|md)$/, '') === slug) ?? ''
const front = readFileSync(join(postsDir, file), 'utf8').split(/^---\s*$/m)[1] ?? ''
if (!/^cover:/m.test(front)) {
  console.error(`"${slug}" has no \`cover:\` block in its frontmatter: the tool has no page for it.`)
  console.error('Add a minimal block first (see the skill seance-covers, step 1).')
  process.exit(1)
}

/** The tailnet address of this machine, or 0.0.0.0 when tailscale is missing or silent. */
function tailnetHost() {
  try {
    const ip = execFileSync('tailscale', ['ip', '-4'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n')[0].trim()
    if (ip)
      return ip
  }
  catch {
    // no tailscale here
  }
  return '0.0.0.0'
}

/** @param {string} host */
function freePort(host) {
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const srv = createServer()
      srv.once('error', reject)
      srv.listen(0, host, () => {
        const { port } = /** @type {import('node:net').AddressInfo} */ (srv.address())
        srv.close(() => (port === PIERRICK_PORT ? tryOnce() : resolve(port)))
      })
    }
    tryOnce()
  })
}

const host = tailnetHost()
const port = /** @type {number} */ (await freePort(host))
const shown = host === '0.0.0.0' ? 'localhost' : host
const path = `/writing/${slug}/cover/`
const url = `http://${shown}:${port}${path}`

const logDir = join(root, '.cover-dev')
mkdirSync(logDir, { recursive: true })
if (!existsSync(join(logDir, '.gitignore')))
  writeFileSync(join(logDir, '.gitignore'), '*\n')
const logFile = join(logDir, `${slug}.log`)
const out = openSync(logFile, 'w')

const child = spawn(join(root, 'node_modules/.bin/astro'), ['dev', '--host', host, '--port', String(port), '--strictPort'], {
  cwd: root,
  detached: true,
  stdio: ['ignore', out, out],
})
child.unref()
closeSync(out)
const pid = child.pid
const state = { exited: false }
child.once('exit', () => {
  state.exited = true
})

if (host === '0.0.0.0')
  console.error('Warning: no tailnet address (tailscale ip -4), the server listens on every interface.')

const stopCmd = `kill -- -${pid}`

// Wait until the tool page answers 200 (the first request compiles the page: allow a while).
const deadline = Date.now() + 120_000
let ok = false
while (Date.now() < deadline && !state.exited) {
  try {
    const res = await fetch(`http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}${path}`)
    if (res.status === 200) {
      ok = true
      break
    }
  }
  catch {
    // not up yet
  }
  await new Promise(r => setTimeout(r, 500))
}

if (!ok) {
  console.error(state.exited ? 'The dev server stopped.' : `${path} did not answer 200 within 2 minutes.`)
  console.error(`Logs: ${logFile}`)
  console.error(readFileSync(logFile, 'utf8').split('\n').slice(-15).join('\n'))
  if (!state.exited) {
    try {
      process.kill(-(/** @type {number} */ (pid)), 'SIGTERM')
    }
    catch { /* already gone */ }
    console.error('Server stopped.')
  }
  process.exit(1)
}

console.log(`Cover tool for "${slug}":

  ${url}

PID   ${pid}
Logs  ${logFile}
Stop  ${stopCmd}`)
