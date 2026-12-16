import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { contrastRatio, over, parseHex } from '../src/color.js'
import { BUILTIN_PALETTES, generatePalette } from '../src/noctalia.js'
import { buildTokenOverrides } from '../src/tokens.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PALETTE_DIR = path.resolve(HERE, '../assets/palettes')
const HAS_NOCTALIA = spawnSync('noctalia', ['--version'], { encoding: 'utf8' }).status === 0
const DUMMY_PATHS = { configDir: '/nonexistent', stateDir: '/nonexistent', cacheDir: '/nonexistent' }

const OFFICIAL_TOKENS = [
  '--dsw-alias-bg-base',
  '--dsw-alias-bg-layer-1',
  '--dsw-alias-bg-layer-2',
  '--dsw-alias-bg-overlay',
  '--dsw-alias-border-l1',
  '--dsw-alias-border-l2',
  '--dsw-alias-brand-primary',
  '--dsw-alias-label-primary',
  '--dsw-alias-label-secondary',
  '--dsw-alias-state-error-primary',
  '--dsw-alias-state-idle-primary',
  '--dsw-alias-state-success-primary',
  '--dsw-alias-state-warn-primary',
  '--dsw-specific-sidebar-fill',
]

test('bundled palette files fill every mapped role without the CLI', async () => {
  const files = (await readdir(PALETTE_DIR)).filter(name => name.endsWith('.json')).sort()
  assert.equal(files.length, 10)
  for (const file of files) {
    const palette = JSON.parse(await readFile(path.join(PALETTE_DIR, file), 'utf8'))
    const overrides = buildTokenOverrides(palette)
    for (const token of OFFICIAL_TOKENS) assert.ok(overrides[token], `${file}: missing ${token}`)
    for (const mode of ['light', 'dark']) {
      for (const [token, pair] of Object.entries(overrides)) {
        assert.notEqual(parseHex(pair[mode]), null, `${file} ${mode}: invalid ${token}=${pair[mode]}`)
      }
    }
  }
})

test('built-in palettes expand through Noctalia and stay readable', { skip: !HAS_NOCTALIA }, async t => {
  for (const [name, file] of Object.entries(BUILTIN_PALETTES)) {
    await t.test(name, async () => {
      const { palette, sourceFile, builtinFallback } = await generatePalette({
        command: 'noctalia',
        source: 'builtin',
        name,
        paths: DUMMY_PATHS,
      })
      assert.equal(builtinFallback, false)
      assert.ok(sourceFile.endsWith(file))
      assert.ok(palette.dark.primary)
      assert.ok(palette.light.primary)

      const overrides = buildTokenOverrides(palette)
      for (const token of OFFICIAL_TOKENS) assert.ok(overrides[token], `${name}: missing ${token}`)

      for (const mode of ['dark', 'light']) {
        const tokens = Object.fromEntries(Object.entries(overrides).map(([token, pair]) => [token, pair[mode]]))
        const expect = (label, foreground, background, minimum) => {
          const fg = tokens[foreground]
          const bg = tokens[background]
          assert.ok(fg !== undefined && bg !== undefined, `${name} ${mode}: unknown ${label} (${foreground}/${background})`)
          const ratio = contrastRatio(fg, bg)
          assert.ok(ratio >= minimum - 1e-9,
            `${name} ${mode}: ${label} ${fg} on ${bg} = ${ratio.toFixed(2)}, expected >= ${minimum}`)
        }

        for (const background of [
          '--dsw-alias-bg-base',
          '--dsw-alias-bg-layer-1',
          '--dsw-alias-bg-layer-2',
          '--dsw-alias-bg-overlay',
          '--dsw-alias-state-success-tertiary',
          '--dsw-alias-state-warn-tertiary',
          '--dsw-alias-state-business-tertiary',
        ]) {
          expect('primary label', '--dsw-alias-label-primary', background, 4.5)
        }
        for (const background of [
          '--dsw-alias-bg-base',
          '--dsw-alias-bg-layer-1',
          '--dsw-specific-sidebar-fill',
          '--dsw-alias-card-fill',
        ]) {
          expect('secondary label', '--dsw-alias-label-secondary', background, 3)
          expect('tertiary label', '--dsw-alias-label-tertiary', background, 3)
        }

        expect('primary button', '--dsw-alias-label-primary-foreground', '--dsw-alias-brand-primary', 4.5)
        expect('primary button hover', '--dsw-alias-label-primary-foreground', '--dsw-alias-button-primary-hover', 4.5)
        for (const filledState of [
          '--dsw-alias-button-primary-fill',
          '--dsw-alias-button-info-fill',
          '--dsw-alias-state-success-primary',
          '--dsw-alias-state-error-primary',
          '--dsw-alias-state-warn-primary',
        ]) {
          expect('primary ink on filled state', '--dsw-alias-label-primary-foreground', filledState, 3)
        }
        expect('on-color primary', '--dsw-alias-label-on-color', '--dsw-alias-brand-primary', 4.5)
        expect('on-color error', '--dsw-alias-label-on-color', '--dsw-alias-state-error-primary', 4.5)
        expect('on-color info hover', '--dsw-alias-label-on-color', '--dsw-alias-button-info-hover', 4.5)
        expect('on-color done', '--dsw-alias-label-on-color', '--dsw-alias-state-done-primary', 3)
        expect('on-color business', '--dsw-alias-label-on-color', '--dsw-alias-state-business-primary', 3)
        expect('contrast button', '--dsw-alias-label-primary-inverted', '--dsw-alias-button-contrast-fill', 4.5)

        for (const accent of [
          '--dsw-alias-brand-primary',
          '--dsw-alias-state-error-primary',
          '--dsw-alias-state-success-primary',
          '--dsw-alias-state-warn-primary',
          '--dsw-alias-state-business-primary',
        ]) {
          expect('accent', accent, '--dsw-alias-bg-base', 3)
        }
        expect('primary container label', '--dsw-alias-label-primary-bluish', '--dsw-alias-state-business-tertiary', 3)
        expect('success on success tint', '--dsw-alias-state-success-primary', '--dsw-alias-state-success-tertiary', 3)
        expect('warning on warning tint', '--dsw-alias-state-warn-primary', '--dsw-alias-state-warn-tertiary', 3)
        expect('idle state', '--dsw-alias-state-idle-primary', '--dsw-alias-bg-base', 3)

        for (const background of ['--dsw-alias-bg-base', '--dsw-alias-bg-layer-1']) {
          for (const chart of ['--dsw-alias-chart-messages', '--dsw-alias-chart-system', '--dsw-alias-chart-tools']) {
            expect('chart swatch', chart, background, 3)
          }
        }
        for (const jsonToken of [
          '--dsw-alias-json-tree-keyword',
          '--dsw-alias-json-tree-number',
          '--dsw-alias-json-tree-property',
          '--dsw-alias-json-tree-punctuation',
          '--dsw-alias-json-tree-string',
        ]) {
          expect('JSON tree text', jsonToken, '--dsw-alias-bg-layer-1', 4.5)
        }
        expect('JSON tree icon', '--dsw-alias-json-tree-icon', '--dsw-alias-bg-layer-1', 3)

        expect('hovercard primary', '--dsw-alias-hovercard-label-primary', '--dsw-alias-hovercard-bg', 4.5)
        expect('hovercard secondary', '--dsw-alias-hovercard-label-secondary', '--dsw-alias-hovercard-bg', 3)
        expect('hovercard tertiary', '--dsw-alias-hovercard-label-tertiary', '--dsw-alias-hovercard-bg', 3)
        expect('hovercard error', '--dsw-alias-hovercard-state-error', '--dsw-alias-hovercard-bg', 3)
        expect('hovercard done', '--dsw-alias-hovercard-state-done', '--dsw-alias-hovercard-bg', 3)
        expect('toast label', '--dsw-alias-toast-label', '--dsw-alias-toast-bg', 4.5)
        expect('toast action', '--dsw-alias-toast-action', '--dsw-alias-toast-bg', 3)
        expect('tooltip label', '--dsw-alias-tooltip-label', '--dsw-alias-tooltip-bg', 4.5)
        expect('code block text', '--dsw-alias-label-primary', '--dsw-alias-markdown-code-block', 4.5)
        expect('chat bubble text', '--dsw-alias-label-primary', '--dsw-specific-bubble', 4.5)

        const menuSurface = over(tokens['--dsw-menu-surface-fill'], tokens['--dsw-alias-bg-base'])
        assert.ok(contrastRatio(tokens['--dsw-alias-label-primary'], menuSurface) >= 4.5,
          `${name} ${mode}: menu label is not readable on the translucent menu surface`)
      }
    })
  }
})
