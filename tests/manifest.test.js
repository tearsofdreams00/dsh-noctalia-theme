import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

async function packageManifest() {
  return JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'))
}

test('manifest declares a DSH bundle, web client, and exported resources', async () => {
  const pkg = await packageManifest()
  assert.equal(pkg.name, '@local/noctalia-theme')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.private, true)
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.client.immediately, true)
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-theme'))
  assert.equal(pkg.exports['.'], './index.js')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.exports['./icon'], './icon.svg')
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.2')

  for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'README.md',
    'THIRD_PARTY_NOTICES.md', 'LICENSE', 'locale/en.json', 'locale/ru.json']) {
    assert.ok(existsSync(path.join(ROOT, file)), `missing ${file}`)
  }
  for (const entry of pkg.files) {
    if (!entry.includes('*')) assert.ok(existsSync(path.join(ROOT, entry)), `files entry missing: ${entry}`)
  }
  assert.ok(pkg.files.includes('icon.svg'))
  assert.ok(pkg.files.includes('THIRD_PARTY_NOTICES.md'))
})

test('Host and Client entries expose the expected registration shape', async () => {
  const host = await import('../index.js')
  assert.equal(typeof host.apply, 'function')
  assert.deepEqual(host.inject, ['webServer'])
  assert.equal(host.ROUTE_PATH, '/noctalia-theme/state')
  assert.equal(host.GLOBAL_KEY, '__DSH_NOCTALIA_THEME__')

  const clientCode = await readFile(path.join(ROOT, 'client.js'), 'utf8')
  assert.doesNotMatch(clientCode, /@deepseek-ai\/dsh-client-ui-/)
  let registered
  const context = vm.createContext({
    window: {
      __ModuleLoader__: {
        load(definition) {
          registered = definition
        },
      },
    },
  })
  vm.runInContext(clientCode, context, { filename: 'client.js' })
  assert.ok(registered)
  assert.equal(registered.id, '@local/noctalia-theme')
  const plugin = registered.factory()
  assert.deepEqual([...plugin.inject], ['theme'])
  assert.equal(typeof plugin.apply, 'function')
})

test('localized metadata is complete and the icon is self-contained', async () => {
  for (const language of ['en', 'ru']) {
    const locale = JSON.parse(await readFile(path.join(ROOT, 'locale', `${language}.json`), 'utf8'))
    assert.ok(locale.meta.title.length > 0)
    assert.ok(locale.meta.description.length > 0)
    assert.equal(locale.meta.detail, undefined)
  }

  const icon = await readFile(path.join(ROOT, 'icon.svg'))
  assert.ok(icon.length < 256 * 1024)
  const svg = icon.toString('utf8')
  assert.match(svg, /<svg[^>]*\bwidth="36"/)
  assert.match(svg, /<svg[^>]*\bheight="36"/)
  assert.match(svg, /<svg[^>]*\bviewBox="0 0 36 36"/)
  assert.doesNotMatch(svg, /<(?:script|style|text|image|foreignObject)\b/i)
  assert.doesNotMatch(svg, /\bon\w+\s*=/i)
})

test('Client applies the boot snapshot and removes it on teardown', async () => {
  const clientCode = await readFile(path.join(ROOT, 'client.js'), 'utf8')
  const snapshot = {
    revision: 1,
    fingerprint: 'boot-fingerprint',
    tokens: { '--dsw-alias-bg-base': { light: '#ffffff', dark: '#000000' } },
  }
  let registered
  const context = vm.createContext({
    window: {
      __ModuleLoader__: {
        load(definition) {
          registered = definition
        },
      },
    },
    __DSH_NOCTALIA_THEME__: snapshot,
    document: {
      visibilityState: 'hidden',
      addEventListener() {},
      removeEventListener() {},
    },
    setInterval,
    clearInterval,
    AbortController,
    console,
  })
  vm.runInContext(clientCode, context, { filename: 'client.js' })
  const plugin = registered.factory()
  const calls = []
  let disposed = 0
  let cleanup
  const ctx = {
    theme: {
      overrideTokens(source, tokens) {
        calls.push({ source, tokens })
        return () => { disposed += 1 }
      },
    },
    effect(fn) {
      cleanup = fn()
      return cleanup
    },
  }
  plugin.apply(ctx)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].source, '@local/noctalia-theme')
  assert.equal(JSON.stringify(calls[0].tokens), JSON.stringify(snapshot.tokens))
  assert.equal(typeof cleanup, 'function')
  cleanup()
  assert.equal(disposed, 1)
})
