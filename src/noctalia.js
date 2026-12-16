/** Locate Noctalia files and run the commands that resolve its active palette. */

import { execFile } from 'node:child_process'
import { access, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** Built-in palettes shipped by Noctalia v5.6.0, mapped to bundled data files. */
export const BUILTIN_PALETTES = Object.freeze({
  Ayu: 'ayu.json',
  Catppuccin: 'catppuccin.json',
  Dracula: 'dracula.json',
  Eldritch: 'eldritch.json',
  Gruvbox: 'gruvbox.json',
  Kanagawa: 'kanagawa.json',
  Noctalia: 'noctalia.json',
  Nord: 'nord.json',
  'Rosé Pine': 'rose-pine.json',
  'Tokyo-Night': 'tokyo-night.json',
})

export const NOCTALIA_CONFIG_VAR = 'NOCTALIA_CONFIG_HOME'
export const NOCTALIA_STATE_VAR = 'NOCTALIA_STATE_HOME'
export const NOCTALIA_CACHE_VAR = 'NOCTALIA_CACHE_HOME'

function xdgDir(env, appVariable, xdgVariable, homeFallback) {
  const home = env.HOME || homedir()
  const appOverride = env[appVariable]
  if (typeof appOverride === 'string' && appOverride.length > 0) return path.join(appOverride, 'noctalia')
  const xdgOverride = env[xdgVariable]
  if (typeof xdgOverride === 'string' && xdgOverride.length > 0) return path.join(xdgOverride, 'noctalia')
  return path.join(home, homeFallback, 'noctalia')
}

/**
 * Resolve Noctalia's directories the same way it does:
 * `<NOCTALIA_*_HOME>/noctalia`, then the matching XDG variable, then HOME.
 */
export function resolveNoctaliaPaths(env = process.env) {
  return {
    configDir: xdgDir(env, NOCTALIA_CONFIG_VAR, 'XDG_CONFIG_HOME', '.config'),
    stateDir: xdgDir(env, NOCTALIA_STATE_VAR, 'XDG_STATE_HOME', path.join('.local', 'state')),
    cacheDir: xdgDir(env, NOCTALIA_CACHE_VAR, 'XDG_CACHE_HOME', '.cache'),
  }
}

/** Match Noctalia's URL encoding for cached community palette file names. */
export function encodePaletteName(name) {
  return encodeURIComponent(name).replace(/[!'()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
}

function withJsonExtension(name) {
  return name.toLowerCase().endsWith('.json') ? name : `${name}.json`
}

export function customPalettePath(configDir, name) {
  return path.join(configDir, 'palettes', withJsonExtension(name))
}

export function communityPalettePath(stateDir, name) {
  return path.join(stateDir, 'community-palettes', `${encodePaletteName(name)}.json`)
}

export function builtinPalettePath(name) {
  const file = BUILTIN_PALETTES[name] ?? BUILTIN_PALETTES.Noctalia
  return fileURLToPath(new URL(`../assets/palettes/${file}`, import.meta.url))
}

async function exists(file) {
  try {
    await access(file)
    return true
  } catch {
    return false
  }
}

async function findPaletteFile(directory, name) {
  const expectedName = withJsonExtension(name)
  const exact = path.join(directory, expectedName)
  if (await exists(exact)) return exact
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return undefined
  }
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue
    let decoded = entry.name
    try {
      decoded = decodeURIComponent(entry.name)
    } catch {
      // Keep the literal name when it is not valid percent-encoding.
    }
    if (decoded === expectedName) return path.join(directory, entry.name)
  }
  return undefined
}

/** Plain-string parsing shared by CLI replies. */
export function stripScalar(raw) {
  const line = String(raw).split(/\r?\n/).map(part => part.trim()).filter(part => part.length > 0).at(-1) ?? ''
  if (line.startsWith('"') && line.endsWith('"')) {
    try {
      return JSON.parse(line)
    } catch {
      return line.slice(1, -1)
    }
  }
  if (line.startsWith("'") && line.endsWith("'")) return line.slice(1, -1)
  return line
}

/** Parse `noctalia msg color-scheme-get`: `<source> <name>`. */
export function parseColorScheme(raw) {
  for (const line of String(raw).split(/\r?\n/).map(part => part.trim())) {
    const match = /^(builtin|wallpaper|community|custom)\s+(.+)$/.exec(line)
    if (match !== null) {
      const name = match[2].trim()
      if (name.length > 0) return { source: match[1], name }
    }
  }
  throw new Error(`unexpected color scheme reply: ${JSON.stringify(String(raw).trim())}`)
}

/** Parse Noctalia's `--both` JSON output. */
export function parseThemeOutput(raw) {
  const text = String(raw).trim()
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start < 0 || end <= start) throw new Error('Noctalia returned no JSON palette')
    parsed = JSON.parse(text.slice(start, end + 1))
  }
  if (parsed === null || typeof parsed !== 'object' || parsed.dark === null || parsed.light === null
    || typeof parsed.dark !== 'object' || typeof parsed.light !== 'object') {
    throw new Error('Noctalia palette is missing dark or light variants')
  }
  return { dark: parsed.dark, light: parsed.light }
}

async function run(command, args, timeoutMs) {
  try {
    return await execFileAsync(command, args, {
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      killSignal: 'SIGKILL',
      windowsHide: true,
    })
  } catch (error) {
    const stderr = typeof error?.stderr === 'string' ? error.stderr.trim() : ''
    const reason = error?.code === 'ENOENT'
      ? `command not found: ${command}`
      : error?.killed
        ? `command timed out: ${command} ${args.slice(0, 2).join(' ')}`
        : stderr || error?.message || String(error)
    throw new Error(`Noctalia command failed: ${reason}`)
  }
}

export async function getActiveColorScheme(command, timeoutMs = 8000) {
  const { stdout } = await run(command, ['msg', 'color-scheme-get'], timeoutMs)
  return parseColorScheme(stdout)
}

export async function getWallpaperPath(command, timeoutMs = 8000) {
  const { stdout } = await run(command, ['msg', 'wallpaper-get'], timeoutMs)
  const value = stripScalar(stdout)
  if (value.length === 0) throw new Error('Noctalia returned an empty wallpaper path')
  return value
}

export async function getNoctaliaConfigValue(command, key, timeoutMs = 8000) {
  const { stdout } = await run(command, ['msg', 'config-get', key], timeoutMs)
  return stripScalar(stdout)
}

/** Choose the palette file for non-wallpaper palette sources. */
export async function resolvePaletteFile({ source, name, paths }) {
  if (source === 'builtin') {
    const known = Object.hasOwn(BUILTIN_PALETTES, name)
    return {
      file: builtinPalettePath(name),
      builtinFallback: !known,
    }
  }
  if (source === 'custom') {
    const file = await findPaletteFile(path.join(paths.configDir, 'palettes'), name)
    if (file === undefined) throw new Error(`custom Noctalia palette "${name}" was not found in ${paths.configDir}/palettes`)
    return { file, builtinFallback: false }
  }
  if (source === 'community') {
    for (const stateDir of [paths.stateDir, paths.cacheDir]) {
      const file = await findPaletteFile(path.join(stateDir, 'community-palettes'), name)
      if (file !== undefined) return { file, builtinFallback: false }
    }
    throw new Error(`cached Noctalia community palette "${name}" was not found`)
  }
  throw new Error(`unsupported Noctalia palette source "${source}"`)
}

/**
 * Build the `noctalia theme` arguments. Exported so tests lock the flags that
 * decide palette mode, terminal colors, and pure-black behaviour.
 */
export function themeArguments({ source, name, wallpaperPath, paletteFile, terminalColors, pureBlackDark }) {
  let args
  if (source === 'wallpaper') {
    if (typeof wallpaperPath !== 'string' || wallpaperPath.length === 0) throw new Error('Noctalia wallpaper path is unknown')
    args = ['theme', wallpaperPath, '--scheme', name, '--both']
    if (terminalColors === 'standard') args.push('--terminal-colors', 'standard')
  } else {
    if (typeof paletteFile !== 'string' || paletteFile.length === 0) throw new Error('Noctalia palette file is unknown')
    args = ['theme', '--theme-json', paletteFile, '--both']
  }
  if (pureBlackDark) args.push('--pure-black')
  return args
}

/**
 * Resolve the active Noctalia palette and expand it to both variants.
 * @returns {{ palette: { dark: object, light: object }, sourceFile?: string, builtinFallback: boolean }}
 */
export async function generatePalette({
  command,
  source,
  name,
  wallpaperPath,
  terminalColors = 'palette',
  pureBlackDark = false,
  paths,
  timeoutMs = 15000,
}) {
  let paletteFile
  let builtinFallback = false
  let sourceFile
  if (source !== 'wallpaper') {
    const resolved = await resolvePaletteFile({ source, name, paths })
    paletteFile = resolved.file
    builtinFallback = resolved.builtinFallback
    sourceFile = paletteFile
  } else {
    sourceFile = wallpaperPath
  }
  const args = themeArguments({
    source,
    name,
    wallpaperPath,
    paletteFile,
    terminalColors,
    pureBlackDark,
  })
  const { stdout } = await run(command, args, timeoutMs)
  return { palette: parseThemeOutput(stdout), sourceFile, builtinFallback }
}
