import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLUGIN_NAME = '@local/noctalia-theme'

async function loadClient(bootSnapshot) {
  const code = await readFile(path.join(ROOT, 'client.js'), 'utf8')
  let registered
  let intervalCallback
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
    __DSH_NOCTALIA_THEME__: bootSnapshot,
    document,
    setInterval(fn) {
      intervalCallback = fn
      return 1
    },
    clearInterval() {},
    fetch: async () => {
      throw new Error('poll should not run while hidden')
    },
    AbortController,
    console,
  })
  vm.runInContext(code, context, { filename: 'client.js' })
  return {
    definition: registered,
    context,
    document,
    triggerInterval: () => intervalCallback(),
  }
}

test('Client registers a localized plugin status badge when UI services exist', async () => {
  const boot = {
    revision: 1,
    fingerprint: 'boot',
    tokens: { '--dsw-alias-bg-base': { light: '#ffffff', dark: '#000000' } },
    status: { state: 'ready' },
  }
  const loaded = await loadClient(boot)
  const React = {
    createElement(type, props, ...children) {
      return { type, props: { ...props, children: children.length === 1 ? children[0] : children } }
    },
    useSyncExternalStore(_subscribe, getSnapshot) {
      return getSnapshot()
    },
  }
  const plugin = loaded.definition.factory(name => {
    assert.equal(name, 'react')
    return React
  })
  loaded.context.fetch = async () => ({
    status: 200,
    ok: true,
    async json() {
      return boot
    },
  })

  const calls = []
  const mainCleanups = []
  const scopeCleanups = []
  let localeRegistration
  let slotRegistration
  let injectedServices
  let injectedSlot
  const scope = {
    effect(fn) {
      const cleanup = fn()
      scopeCleanups.push(cleanup)
      return cleanup
    },
    locale: {
      register(namespace, dictionaries) {
        localeRegistration = { namespace, dictionaries }
        return () => {}
      },
    },
    slots: {
      inject(name, callback) {
        injectedSlot = name
        return callback()
      },
      register(options, component) {
        slotRegistration = { options, component }
        return () => {}
      },
    },
  }
  plugin.apply({
    theme: {
      overrideTokens(source, tokens) {
        calls.push({ source, tokens })
        return () => {}
      },
    },
    effect(fn) {
      const cleanup = fn()
      mainCleanups.push(cleanup)
      return cleanup
    },
    inject(services, callback) {
      injectedServices = services
      callback(scope)
    },
  })
  await new Promise(resolve => setTimeout(resolve, 0))

  assert.deepEqual([...injectedServices], ['slots', 'locale'])
  assert.equal(injectedSlot, 'plugins.detail.badge')
  assert.equal(slotRegistration.options.name, 'plugins.detail.badge')
  assert.equal(slotRegistration.options.id, 'noctalia-theme.sync-status')
  assert.equal(slotRegistration.options.locale, 'noctaliaTheme.status')
  assert.ok(localeRegistration.dictionaries.en['status.synced'])
  assert.ok(localeRegistration.dictionaries.ru['status.synced'])
  assert.equal(calls.length, 1)

  const t = key => `t:${key}`
  const ownSubject = { kind: 'bundle', pkg: { name: PLUGIN_NAME, enabled: true } }
  const render = subject => slotRegistration.component({ subject, t })

  const synced = render(ownSubject)
  assert.equal(synced.type, 'span')
  assert.equal(synced.props.children, 't:status.synced')
  assert.match(synced.props.title, /^t:hint\.synced/)
  assert.equal(synced.props['data-noctalia-theme-status'], 'synced')

  assert.equal(render({ kind: 'bundle', pkg: { name: '@example/other', enabled: true } }), null)
  assert.equal(render({ kind: 'bundle', pkg: { name: PLUGIN_NAME, enabled: false } }), null)
  assert.equal(render({ kind: 'item', id: PLUGIN_NAME }), null)

  loaded.document.visibilityState = 'visible'
  loaded.context.fetch = async () => ({
    status: 503,
    ok: false,
    async json() {
      return {
        error: 'palette-not-ready',
        status: { state: 'stale', detail: 'command not found: noctalia' },
      }
    },
  })
  loaded.triggerInterval()
  await new Promise(resolve => setTimeout(resolve, 0))
  const waiting = render(ownSubject)
  assert.equal(waiting.props.children, 't:status.waiting')
  assert.equal(waiting.props['data-noctalia-theme-status'], 'waiting')
  assert.match(waiting.props.title, /^t:hint\.waiting: command not found: noctalia$/)
  assert.equal(calls.length, 1)

  for (const cleanup of [...scopeCleanups, ...mainCleanups]) {
    if (typeof cleanup === 'function') cleanup()
  }
})
