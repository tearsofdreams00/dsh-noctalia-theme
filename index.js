/**
 * Host half of Noctalia theme sync.
 *
 * Resolves the active Noctalia palette, turns it into DSH alias-token
 * overrides, serves the current snapshot, and puts it into each new page's
 * boot payload so the Client half can apply it without an extra request. The
 * Client half consumes the snapshot and polls for later changes.
 */

import { createHash } from 'node:crypto'
import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'

import {
  generatePalette,
  getActiveColorScheme,
  getNoctaliaConfigValue,
  getWallpaperPath,
  resolveNoctaliaPaths,
} from './src/noctalia.js'
import { buildTokenOverrides } from './src/tokens.js'

export const inject = ['webServer']

/** Exact path used by the browser half to read the current snapshot. */
export const ROUTE_PATH = '/noctalia-theme/state'
/** Boot-payload global read synchronously by the browser half. */
export const GLOBAL_KEY = '__DSH_NOCTALIA_THEME__'

const POLL_INTERVAL_MS = 1500
const FULL_REFRESH_MS = 30_000
const RETRY_DELAY_MS = 10_000

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

async function collectTomlFiles(directory, depth = 2) {
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return []
  }
  const files = []
  for (const entry of entries) {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      if (depth > 0) files.push(...await collectTomlFiles(full, depth - 1))
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.toml')) {
      files.push(full)
    }
  }
  return files
}

async function buildSignature(paths, activeFile) {
  const files = [path.join(paths.stateDir, 'settings.toml'), ...await collectTomlFiles(paths.configDir)]
  if (activeFile !== undefined) files.push(activeFile)
  const unique = [...new Set(files)].sort()
  const parts = await Promise.all(unique.map(async file => {
    try {
      const info = await stat(file)
      return `${file}:${info.mtimeMs}:${info.size}`
    } catch {
      return `${file}:missing`
    }
  }))
  return parts.join('\n')
}

function fingerprint(tokens) {
  return createHash('sha256').update(JSON.stringify(tokens)).digest('hex').slice(0, 20)
}

async function readPalette(command, paths) {
  const { source, name } = await getActiveColorScheme(command)
  const pureBlackRaw = await getNoctaliaConfigValue(command, 'theme.pure_black_dark').catch(() => 'false')
  const pureBlackDark = String(pureBlackRaw).trim().toLowerCase() === 'true'
  let wallpaperPath
  let terminalColors = 'palette'
  if (source === 'wallpaper') {
    ;[wallpaperPath, terminalColors] = await Promise.all([
      getWallpaperPath(command),
      getNoctaliaConfigValue(command, 'theme.terminal_colors').catch(() => 'palette'),
    ])
  }
  const generated = await generatePalette({
    command,
    source,
    name,
    wallpaperPath,
    terminalColors,
    pureBlackDark,
    paths,
  })
  return {
    tokens: buildTokenOverrides(generated.palette),
    sourceFile: generated.sourceFile,
    source,
    name,
    builtinFallback: generated.builtinFallback,
  }
}

/**
 * @param ctx - Host Cordis context carrying `webServer`.
 */
export function apply(ctx) {
  const command = process.env.NOCTALIA_BIN || 'noctalia'
  const paths = resolveNoctaliaPaths()
  let snapshot
  let activeFile
  let lastSignature = ''
  let lastRefreshAt = 0
  let nextAttemptAt = 0
  let lastFailure = ''
  let lastNotice = ''
  let disposed = false
  let running = false
  let timer

  async function publish(result) {
    const nextFingerprint = fingerprint(result.tokens)
    if (snapshot !== undefined && snapshot.fingerprint === nextFingerprint) return
    snapshot = {
      revision: (snapshot?.revision ?? 0) + 1,
      fingerprint: nextFingerprint,
      tokens: result.tokens,
    }
    activeFile = result.sourceFile
  }

  async function refreshOnce() {
    const result = await readPalette(command, paths)
    await publish(result)
    activeFile = result.sourceFile
    lastSignature = await buildSignature(paths, activeFile)
    lastRefreshAt = Date.now()
    nextAttemptAt = 0
    lastFailure = ''
    const notice = result.builtinFallback
      ? `Noctalia built-in palette "${result.name}" is not known to this plugin; using the Noctalia fallback palette`
      : ''
    if (notice !== lastNotice) {
      if (notice.length > 0) ctx.logger?.warn?.(`noctalia-theme: ${notice}`)
      lastNotice = notice
    }
  }

  async function tick() {
    if (disposed || running) return
    const now = Date.now()
    const signature = await buildSignature(paths, activeFile)
    const canAttempt = now >= nextAttemptAt
    const due = snapshot === undefined
      ? canAttempt
      : (signature !== lastSignature || now - lastRefreshAt >= FULL_REFRESH_MS) && canAttempt
    if (!due) return
    running = true
    try {
      await refreshOnce()
    } catch (error) {
      lastRefreshAt = Date.now()
      nextAttemptAt = Date.now() + RETRY_DELAY_MS
      const message = error instanceof Error ? error.message : String(error)
      if (message !== lastFailure) {
        ctx.logger?.warn?.(`noctalia-theme: ${message}`)
        lastFailure = message
      }
    } finally {
      running = false
    }
  }

  const statusNow = () => {
    if (lastFailure !== '') return { state: 'stale', detail: lastFailure }
    return { state: snapshot === undefined ? 'starting' : 'ready' }
  }

  const publishedSnapshot = () => snapshot === undefined
    ? undefined
    : { ...snapshot, status: statusNow() }

  ctx.effect(
    () => ctx.webServer.register({
      kind: 'exact',
      path: ROUTE_PATH,
      auth: 'required',
      resource: async () => snapshot === undefined
        ? jsonResponse(503, { error: 'palette-not-ready', status: statusNow() })
        : jsonResponse(200, publishedSnapshot()),
    }),
    'noctalia-theme: palette state route',
  )

  ctx.on('webserver/index-inject', (table) => {
    const value = publishedSnapshot()
    if (value !== undefined) table.push({ kind: 'global', name: GLOBAL_KEY, value })
  })

  ctx.effect(() => {
    void tick()
    timer = setInterval(() => { void tick() }, POLL_INTERVAL_MS)
    return () => {
      disposed = true
      if (timer !== undefined) clearInterval(timer)
    }
  }, 'noctalia-theme: palette watcher')
}
