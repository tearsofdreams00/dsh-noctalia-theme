import test from 'node:test'
import assert from 'node:assert/strict'
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { GLOBAL_KEY, ROUTE_PATH, apply } from '../index.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PALETTE = path.join(ROOT, 'assets/palettes/noctalia.json')

async function fakeNoctalia(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'noctalia-host-'))
  const script = path.join(root, 'fake-noctalia.mjs')
  await writeFile(script, `#!/usr/bin/env node
import { readFileSync } from 'node:fs'
if (process.env.FAKE_NOCTALIA_FAIL === '1') {
  console.error('fake noctalia: unavailable')
  process.exit(1)
}
const args = process.argv.slice(2)
if (args[0] === 'msg' && args[1] === 'color-scheme-get') {
  console.log('builtin Noctalia')
  process.exit(0)
}
if (args[0] === 'msg' && args[1] === 'config-get') {
  console.log(args[2] === 'theme.pure_black_dark' ? 'false' : "'palette'")
  process.exit(0)
}
if (args[0] === 'theme') {
  const palette = JSON.parse(readFileSync(process.env.FAKE_PALETTE_PATH, 'utf8'))
  console.log(JSON.stringify({ dark: palette.dark, light: palette.light }))
  process.exit(0)
}
console.error('fake noctalia: unexpected arguments ' + args.join(' '))
process.exit(2)
`)
  await chmod(script, 0o755)
  t.after(() => rm(root, { recursive: true, force: true }))
  return { root, script }
}

function installEnvironment(t, root, script, fail) {
  const saved = {}
  const values = {
    NOCTALIA_BIN: script,
    NOCTALIA_CONFIG_HOME: path.join(root, 'config-home'),
    NOCTALIA_STATE_HOME: path.join(root, 'state-home'),
    NOCTALIA_CACHE_HOME: path.join(root, 'cache-home'),
    FAKE_PALETTE_PATH: PALETTE,
    FAKE_NOCTALIA_FAIL: fail ? '1' : undefined,
  }
  for (const [key, value] of Object.entries(values)) {
    saved[key] = process.env[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
}

function createHost() {
  const cleanups = []
  const listeners = new Map()
  let route
  const ctx = {
    logger: { warn() {}, info() {}, debug() {} },
    webServer: {
      register(candidate) {
        route = candidate
        return () => { route = undefined }
      },
    },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') cleanups.push(dispose)
      return dispose
    },
    on(event, fn) {
      listeners.set(event, fn)
      const dispose = () => { listeners.delete(event) }
      cleanups.push(dispose)
      return dispose
    },
  }
  apply(ctx)
  return {
    getRoute: () => route,
    emitIndex: () => {
      const table = []
      listeners.get('webserver/index-inject')?.(table)
      return table
    },
    cleanup: () => {
      for (const dispose of cleanups.reverse()) dispose()
    },
  }
}

async function waitForRoute(route, predicate, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs
  let status
  let body
  while (Date.now() < deadline) {
    const response = await route.resource()
    status = response.status
    body = await response.json()
    if (predicate(status, body)) return { status, body }
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error(`route did not reach the expected state; last response ${status} ${JSON.stringify(body)}`)
}

test('Host publishes a ready palette, its boot payload, and status', async t => {
  const fake = await fakeNoctalia(t)
  installEnvironment(t, fake.root, fake.script, false)
  const host = createHost()
  t.after(() => host.cleanup())

  const route = host.getRoute()
  assert.equal(route.kind, 'exact')
  assert.equal(route.path, ROUTE_PATH)
  assert.equal(route.auth, 'required')

  const { status, body } = await waitForRoute(route, code => code === 200)
  assert.equal(status, 200)
  assert.equal(body.status.state, 'ready')
  assert.equal(Object.keys(body.tokens).length, 140)

  const table = host.emitIndex()
  assert.equal(table.length, 1)
  assert.equal(table[0].kind, 'global')
  assert.equal(table[0].name, GLOBAL_KEY)
  assert.equal(table[0].value.status.state, 'ready')
  assert.equal(table[0].value.fingerprint, body.fingerprint)
})

test('Host exposes a stale status and no boot palette when Noctalia fails', async t => {
  const fake = await fakeNoctalia(t)
  installEnvironment(t, fake.root, fake.script, true)
  const host = createHost()
  t.after(() => host.cleanup())

  const route = host.getRoute()
  const { status, body } = await waitForRoute(
    route,
    (code, value) => code === 503 && value.status?.state === 'stale',
  )
  assert.equal(status, 503)
  assert.equal(body.error, 'palette-not-ready')
  assert.match(body.status.detail, /fake noctalia: unavailable/)
  assert.equal(host.emitIndex().length, 0)
})
