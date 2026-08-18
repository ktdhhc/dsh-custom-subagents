import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

function loadClientModule(React) {
  const handoffs = []
  const context = vm.createContext({
    window: {
      __ModuleLoader__: {
        load(handoff) { handoffs.push(handoff) },
      },
    },
    console,
    setTimeout,
    clearTimeout,
  })
  vm.runInContext(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), context)
  const module = handoffs[0]
  const require = (spec) => {
    if (spec === 'react') return React
    throw new Error(`unexpected require ${spec}`)
  }
  return { exports: module.factory(require), module }
}

function reactMock() {
  return {
    createElement: (...args) => ({ type: 'react-element', args }),
    useState: (initial) => [initial, () => {}],
    useEffect: () => {},
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  }
}

test('client bundle registers a module and exports the plugin face', () => {
  const { exports, module } = loadClientModule(reactMock())
  assert.equal(module.id, 'dsh-custom-subagents')
  assert.equal(typeof exports.apply, 'function')
  assert.deepEqual(Array.from(exports.inject), ['slots', 'settingsScope', 'connection', 'remote'])
  assert.equal(exports.SETTINGS_NS, 'custom-subagents')
})

test('client apply binds its settings scope and contributes one settings section', () => {
  const { exports } = loadClientModule(reactMock())
  const ctx = {
    get(name) {
      if (name === 'connection') return { api: { llm: { models: async () => ({ result: { ok: true, value: { groups: [], failures: [] } } }) } } }
      if (name === 'remote') return undefined
      return undefined
    },
    settingsScope: {
      bind(spec) {
        return {
          spec,
          getSnapshot: () => ({ status: 'ready', value: { definitions: [] }, revision: 0, writable: true, mode: 'host' }),
          subscribe: () => () => {},
          set: async () => {},
        }
      },
    },
    slots: {
      registered: [],
      inject(key, callback) {
        this.injectedKey = key
        this.injectedCallback = callback
        return () => {}
      },
      register(options, component) {
        this.registered.push({ options, component })
      },
    },
    effect() {},
  }
  exports.apply(ctx)
  assert.equal(ctx.slots.injectedKey, 'settings.section')
  ctx.slots.injectedCallback()
  assert.equal(ctx.slots.registered.length, 1)
  assert.equal(ctx.slots.registered[0].options.id, 'subagents')
  assert.equal(ctx.slots.registered[0].options.label(), '子 Agent')
  assert.equal(typeof ctx.slots.registered[0].component, 'function')
  const injected = ctx.slots.registered[0].options.inject()
  assert.equal(typeof injected.controller, 'object')
  assert.equal(typeof injected.scope, 'object')
  assert.equal(injected.catalog, null)
})
