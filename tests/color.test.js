import test from 'node:test'
import assert from 'node:assert/strict'

import {
  bestInk,
  contrastRatio,
  ensureContrast,
  mix,
  over,
  parseHex,
  withAlpha,
} from '../src/color.js'

test('parses short, long, and alpha hex colors', () => {
  assert.deepEqual(parseHex('#abc'), { r: 170, g: 187, b: 204, a: 1 })
  assert.deepEqual(parseHex('#112233'), { r: 17, g: 34, b: 51, a: 1 })
  assert.equal(parseHex('#11223380').a, 128 / 255)
  assert.equal(parseHex('rgb(1 2 3)'), null)
})

test('mixes, adds alpha, and composites colors', () => {
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080')
  assert.equal(withAlpha('#112233', 0.5), '#11223380')
  assert.equal(over('#00000080', '#ffffff'), '#7f7f7f')
})

test('computes WCAG contrast', () => {
  assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 0.001)
  assert.ok(contrastRatio('#ffffff', '#ffffff') === 1)
})

test('ensureContrast moves only colors that need it', () => {
  assert.equal(ensureContrast('#000000', ['#ffffff'], 4.5, '#ffffff'), '#000000')
  const adjusted = ensureContrast('#777777', ['#ffffff'], 4.5, '#000000')
  assert.ok(contrastRatio(adjusted, '#ffffff') >= 4.5)
})

test('bestInk chooses the readable candidate', () => {
  assert.equal(bestInk(['#000000'], ['#ffffff', '#000000']), '#ffffff')
  assert.equal(bestInk(['#ffffff'], ['#ffffff', '#000000']), '#000000')
})
