import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function snapshot(fingerprint, tokens) {
  return { revision: 1, fingerprint, tokens }
}

test('Client applies boot data, polls updates, ignores duplicates, and cleans up', async () => {
  const clientCode = await readFile(path.join(ROOT, 'client.js'), 'utf8')
  const boot = snapshot('boot', { '--dsw-alias-bg-base': { light: '#ffffff', dark: '#000000' } })
  let registered
  let intervalCallback
  let cleared = 0
  const document = {
    visibilityState: 'hidden',
    addEventListener() {},
    removeEventListener() {},
  }
  const context = vm.createContext({
    window: {
      __ModuleLoader__: {
        load(definition) {
          registered = definition
        },
      },
    },
    __DSH_NOCTALIA_THEME__: boot,
    document,
    setInterval(fn) {
      intervalCallback = fn
      return 1
    },
    clearInterval() {
      cleared += 1
    },
    fetch: async () => {
      throw new Error('poll should not run while hidden')
    },
    AbortController,
    console,
  })
  vm.runInContext(clientCode, context, { filename: 'client.js' })
  let fetchCount = 0
  context.fetch = async () => {
    fetchCount += 1
    return {
      status: 503,
      ok: false,
      async json() {
        return { error: 'palette-not-ready', status: { state: 'starting' } }
      },
    }
  }
  const plugin = registered.factory()
  const calls = []
  let disposed = 0
  let cleanup
  plugin.apply({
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
  })
  assert.equal(typeof intervalCallback, 'function')
  assert.equal(calls.length, 1)

  // Activation makes one request even in a background tab.
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(fetchCount, 1)

  document.visibilityState = 'visible'
  context.fetch = async () => ({
    status: 200,
    ok: true,
    async json() {
      return snapshot('update-1', { '--dsw-alias-bg-base': { light: '#fafafa', dark: '#111111' } })
    },
  })
  intervalCallback()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls.length, 2)
  assert.equal(JSON.stringify(calls[1].tokens), JSON.stringify({
    '--dsw-alias-bg-base': { light: '#fafafa', dark: '#111111' },
  }))

  // The same palette is not applied twice.
  intervalCallback()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls.length, 2)

  cleanup()
  assert.equal(cleared, 1)
  assert.equal(disposed, 2)
})
