import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import {
  BUILTIN_PALETTES,
  builtinPalettePath,
  communityPalettePath,
  customPalettePath,
  encodePaletteName,
  parseColorScheme,
  parseThemeOutput,
  resolveNoctaliaPaths,
  resolvePaletteFile,
  stripScalar,
  themeArguments,
} from '../src/noctalia.js'

test('resolves Noctalia directories with app overrides first', () => {
  assert.deepEqual(resolveNoctaliaPaths({
    HOME: '/home/tester',
    XDG_CONFIG_HOME: '/home/tester/xconfig',
    XDG_STATE_HOME: '/home/tester/xstate',
    XDG_CACHE_HOME: '/home/tester/xcache',
  }), {
    configDir: '/home/tester/xconfig/noctalia',
    stateDir: '/home/tester/xstate/noctalia',
    cacheDir: '/home/tester/xcache/noctalia',
  })
  assert.deepEqual(resolveNoctaliaPaths({
    HOME: '/home/tester',
    NOCTALIA_CONFIG_HOME: '/opt/noctalia-config',
    NOCTALIA_STATE_HOME: '/opt/noctalia-state',
    NOCTALIA_CACHE_HOME: '/opt/noctalia-cache',
  }), {
    configDir: '/opt/noctalia-config/noctalia',
    stateDir: '/opt/noctalia-state/noctalia',
    cacheDir: '/opt/noctalia-cache/noctalia',
  })
})

test('matches Noctalia palette file names and URL encoding', () => {
  assert.equal(encodePaletteName('Catppuccin Mocha Blue'), 'Catppuccin%20Mocha%20Blue')
  assert.equal(encodePaletteName("a!b'c(d)e*f"), 'a%21b%27c%28d%29e%2Af')
  assert.equal(customPalettePath('/config', 'My Palette'), '/config/palettes/My Palette.json')
  assert.equal(communityPalettePath('/state', 'My Palette'), '/state/community-palettes/My%20Palette.json')
})

test('bundles ten Noctalia v5.6.0 built-in palettes', async () => {
  assert.equal(Object.keys(BUILTIN_PALETTES).length, 10)
  for (const name of Object.keys(BUILTIN_PALETTES)) {
    const file = builtinPalettePath(name)
    const parsed = JSON.parse(await (await import('node:fs/promises')).readFile(file, 'utf8'))
    assert.equal(parsed.version, 2)
    assert.ok(parsed.dark.primary)
    assert.ok(parsed.light.primary)
  }
  assert.equal(builtinPalettePath('unknown future palette'), builtinPalettePath('Noctalia'))
})

test('reads scalar replies after leading log lines', () => {
  assert.equal(stripScalar('info: loading\n"palette"\n'), 'palette')
  assert.equal(stripScalar("'standard'"), 'standard')
  assert.equal(stripScalar('false'), 'false')
})

test('parses color scheme replies and theme JSON', () => {
  assert.deepEqual(parseColorScheme('log line\nwallpaper m3-content\n'), { source: 'wallpaper', name: 'm3-content' })
  assert.deepEqual(parseColorScheme('community Catppuccin Mocha Blue'), {
    source: 'community',
    name: 'Catppuccin Mocha Blue',
  })
  assert.throws(() => parseColorScheme('unknown palette'), /unexpected color scheme/)

  const parsed = parseThemeOutput('log: starting\n{"dark":{"primary":"#111111"},"light":{"primary":"#eeeeee"}}\n')
  assert.equal(parsed.dark.primary, '#111111')
  assert.equal(parsed.light.primary, '#eeeeee')
  assert.throws(() => parseThemeOutput('{"dark": {}}'), /missing dark or light/)
})

test('builds theme arguments for every palette source', () => {
  assert.deepEqual(themeArguments({
    source: 'wallpaper',
    name: 'm3-content',
    wallpaperPath: '/home/tester/wall.png',
    terminalColors: 'standard',
    pureBlackDark: true,
  }), ['theme', '/home/tester/wall.png', '--scheme', 'm3-content', '--both', '--terminal-colors', 'standard', '--pure-black'])

  assert.deepEqual(themeArguments({
    source: 'builtin',
    name: 'Catppuccin',
    paletteFile: '/plugin/assets/palettes/catppuccin.json',
  }), ['theme', '--theme-json', '/plugin/assets/palettes/catppuccin.json', '--both'])

  assert.throws(() => themeArguments({ source: 'wallpaper', name: 'm3-content' }), /wallpaper path/)
  assert.throws(() => themeArguments({ source: 'builtin', name: 'Catppuccin' }), /palette file/)
})

test('resolves custom and community palette files from their caches', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'noctalia-theme-test-'))
  t.after(async () => {
    const { rm } = await import('node:fs/promises')
    await rm(root, { recursive: true, force: true })
  })
  const configDir = path.join(root, 'config')
  const stateDir = path.join(root, 'state')
  await mkdir(path.join(configDir, 'palettes'), { recursive: true })
  await mkdir(path.join(stateDir, 'community-palettes'), { recursive: true })
  const custom = path.join(configDir, 'palettes', 'My Palette.json')
  const community = path.join(stateDir, 'community-palettes', 'Catppuccin%20Mocha%20Blue.json')
  await writeFile(custom, '{}')
  await writeFile(community, '{}')
  const paths = { configDir, stateDir, cacheDir: path.join(root, 'cache') }

  assert.deepEqual(await resolvePaletteFile({ source: 'custom', name: 'My Palette', paths }), {
    file: custom,
    builtinFallback: false,
  })
  assert.deepEqual(await resolvePaletteFile({ source: 'community', name: 'Catppuccin Mocha Blue', paths }), {
    file: community,
    builtinFallback: false,
  })
  const unknown = await resolvePaletteFile({ source: 'builtin', name: 'Future Palette', paths })
  assert.equal(unknown.builtinFallback, true)
  await assert.rejects(resolvePaletteFile({ source: 'custom', name: 'Missing', paths }), /was not found/)
  await assert.rejects(resolvePaletteFile({ source: 'community', name: 'Missing', paths }), /was not found/)
})
