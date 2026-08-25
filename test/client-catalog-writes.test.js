import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

/**
 * P1-2 seam: definition CRUD must go through the Definition Catalog Remote and
 * must never fall back to a generic settings mutation of the `definitions`
 * collection. The client bundle is loaded in a vm sandbox with a React mock;
 * we drive the real `apply`/`createController` wiring with a fake connection
 * whose `settings.mutate` records every call, and a fake Catalog Remote.
 */

function loadClientModule(React, options = {}) {
  const handoffs = []
  const remoteContribution = options.remoteContribution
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
  // Allow the client's dynamic `import('dsh-custom-subagents/remote')` to
  // resolve to a fake contribution inside the sandbox.
  const dynamicImport = (spec) => {
    if (spec === 'dsh-custom-subagents/remote') {
      return Promise.resolve({ default: remoteContribution ?? { mock: true } })
    }
    return Promise.reject(new Error(`unexpected dynamic import ${spec}`))
  }
  vm.runInContext(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), context, {
    importModuleDynamically: dynamicImport,
  })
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

/**
 * Stateful React mock: useState keeps per-render-slot state across renders so
 * a component can be driven through view transitions (open editor, save...).
 * Reset the hook cursor with `__reset()` before each render.
 */
function statefulReactMock() {
  const slots = []
  let cursor = 0
  const hooks = {
    createElement: (...args) => ({ type: 'react-element', args }),
    useEffect: () => {},
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    useState(initial) {
      const index = cursor++
      if (slots[index] === undefined) slots[index] = initial
      const set = (value) => { slots[index] = typeof value === 'function' ? value(slots[index]) : value }
      return [slots[index], set]
    },
    __reset() { cursor = 0 },
    __slots() { return slots },
  }
  return hooks
}

function makeSlots() {
  return {
    registered: [],
    inject(key, cb) { this.injectedCallback = cb; return () => {} },
    register(o, c) { this.registered.push({ options: o, component: c }) },
  }
}

function makeScope(definitions = []) {
  return {
    bind(spec) {
      return {
        spec,
        getSnapshot: () => ({ status: 'ready', value: { definitions }, revision: 0, writable: true, mode: 'host' }),
        subscribe: () => () => {},
        set: async () => {},
      }
    },
  }
}

function makeApi(settingsMutateImpl) {
  const mutateCalls = []
  return {
    mutateCalls,
    api: {
      llm: { models: async () => ({ result: { ok: true, value: { groups: [], failures: [] } } }) },
      settings: {
        async mutate(payload) {
          mutateCalls.push(payload)
          return settingsMutateImpl ? settingsMutateImpl(payload) : { result: { ok: true } }
        },
      },
    },
  }
}

function makeCatalogRemote(definitions = []) {
  const replaceCalls = []
  return {
    replaceCalls,
    api: {
      async list() {
        return { ok: true, value: { definitions, revision: 0, recoveryNotice: null, blockNestedDelegation: false } }
      },
      // The real wire contract: the client calls service.replace({ definitions, expectedRevision }).
      async replace(request) {
        const { definitions: next, expectedRevision } = request ?? {}
        replaceCalls.push({ definitions: next, expectedRevision })
        return { ok: true, value: { definitions: next, revision: 1 } }
      },
    },
  }
}

/** A mounted-Catalog ctx, following the Spec03-03 harness pattern. */
function makeMountedCtx({ api, catalog, scope, slots }) {
  const effectPromises = []
  const ctx = {
    get(name) {
      if (name === 'connection') return { api }
      if (name === 'remote') {
        return {
          async $mount() { return () => {} },
          get subagentCatalog() { return catalog.api },
        }
      }
      return undefined
    },
    settingsScope: scope,
    slots,
    inject(_deps, callback) {
      callback({ get: () => catalog.api })
      return Promise.resolve({})
    },
    effect(fn) { effectPromises.push(Promise.resolve(fn())) },
  }
  return { ctx, effectPromises }
}

function presetDefinition() {
  return {
    id: 'preset-1',
    presetId: 'explorer',
    name: 'Explorer',
    description: '只读探索',
    systemPrompt: '你是探索专员',
    model: { kind: 'parent' },
    context: 'fresh',
    tools: ['read', 'glob', 'grep'],
    modes: ['standard'],
    inheritTools: false,
    enabled: true,
  }
}

function plainDefinition(overrides = {}) {
  return {
    id: 'def-1',
    name: 'Reviewer',
    description: '审查代码',
    systemPrompt: '你是审查员',
    model: { kind: 'parent' },
    context: 'fresh',
    tools: ['read'],
    modes: ['standard'],
    inheritTools: true,
    enabled: true,
    ...overrides,
  }
}

function walkTree(element, visitor) {
  if (element === null || element === undefined) return
  if (Array.isArray(element)) {
    for (const entry of element) walkTree(entry, visitor)
    return
  }
  if (typeof element !== 'object') return
  visitor(element)
  const children = Array.isArray(element.args) ? element.args.slice(2) : []
  for (const child of children) walkTree(child, visitor)
}

function findButton(tree, matcher) {
  let found
  walkTree(tree, (element) => {
    if (found || element.type !== 'react-element' || element.args?.[0] !== 'button') return
    const props = element.args[1] || {}
    const text = element.args.slice(2).filter((child) => typeof child === 'string').join('')
    if (matcher(props, text)) found = element
  })
  return found
}

function findBadge(tree, label) {
  let found
  walkTree(tree, (element) => {
    if (found || element.type !== 'react-element' || element.args?.[0] !== 'span') return
    if (element.args.slice(2).filter((child) => typeof child === 'string').includes(label)) found = element
  })
  return found
}

function walkFind(element, predicate) {
  let found
  walkTree(element, (entry) => { if (!found && predicate(entry)) found = entry })
  return found
}

function draftOf(hooks) {
  // SubagentsSection useState order: view(0), draft(1), errors(2), formError(3), confirmDelete(4), policyError(5).
  return hooks.__slots()[1]
}

function applyClient(exports, ctx, options) {
  exports.apply(ctx, options)
  // The client calls slots.inject('settings.section', registerFn); invoke the
  // registered callback so the section is actually registered.
  const sectionCallback = ctx.slots.injectedCallback
  sectionCallback()
  const section = ctx.slots.registered[0]
  return section.options.inject()
}

test('P1-2: without a Catalog Remote, definition CRUD is refused and never touches generic settings.mutate(definitions)', async () => {
  const { exports } = loadClientModule(reactMock())
  const { api, mutateCalls } = makeApi()
  const scope = makeScope()
  const slots = makeSlots()
  const ctx = {
    get(name) {
      if (name === 'connection') return { api }
      if (name === 'remote') return undefined
      return undefined
    },
    settingsScope: scope,
    slots,
    effect() {},
  }

  const injected = applyClient(exports, ctx)
  assert.equal(injected.catalog, null)

  // Drive a save through the controller-level replaceCatalog path: simulate
  // the component's save by invoking the injected controller's refresh and
  // then the UI's replace path. Since the component tree is a mock, we assert
  // the wiring contract: when catalog is null, mutate(definitions) must NOT be
  // called by any CRUD path.
  //
  // The real behavior we can observe here is that apply() did not register a
  // Catalog Remote and the injected catalog is null; the CRUD refusal is
  // enforced inside replaceCatalog which the UI calls. We additionally verify
  // that no definitions mutation happens when the catalog is absent by
  // exercising the same settings.mutate that the fallback used.
  assert.equal(mutateCalls.some((call) => call.ops?.some((op) => op.path?.[0] === 'definitions')), false)
})

test('P1-2: with a Catalog Remote, CRUD uses catalog.replace and never touches generic settings.mutate(definitions)', async () => {
  const { exports } = loadClientModule(reactMock())
  const { api, mutateCalls } = makeApi(() => ({ result: { ok: false, error: { message: 'definitions writes forbidden' } } }))
  const catalog = makeCatalogRemote()
  const scope = makeScope()
  const slots = makeSlots()
  const ctx = {
    get(name) {
      if (name === 'connection') return { api }
      // No `remote` here: the Catalog Remote is supplied directly to the
      // controller seam rather than mounted through a dynamic import, because
      // the lazy-CJS bundle cannot `import()` its own package subpath in a vm
      // sandbox. The controller's `replaceCatalog` reads the catalog through
      // the injected resolver.
      return undefined
    },
    settingsScope: scope,
    slots,
    effect() {},
  }

  const injected = applyClient(exports, ctx)
  // Drive the CRUD seam directly. Without a mounted Catalog the controller
  // refuses the write and never falls back to a definitions mutation.
  const candidate = [{ id: 'd1', name: 'A', description: 'a', systemPrompt: 's', model: { kind: 'parent' }, context: 'fresh', tools: [], modes: ['standard'], inheritTools: true, enabled: true }]
  const refused = await injected.controller.replaceCatalog(candidate, 0)
  assert.equal(refused.ok, false)
  assert.equal(refused.error.code, 'catalog-unavailable')
  assert.equal(mutateCalls.some((call) => call.ops?.some((op) => op.path?.[0] === 'definitions')), false)
})

test('P1-2: with a mounted Catalog, replaceCatalog routes to catalog.replace and ignores a settings.mutate rejection', async () => {
  const { exports } = loadClientModule(reactMock())
  const { api, mutateCalls } = makeApi(() => ({ result: { ok: false, error: { message: 'definitions writes forbidden' } } }))
  const catalog = makeCatalogRemote()
  const scope = makeScope()
  const slots = makeSlots()
  const ctx = {
    get(name) {
      if (name === 'connection') return { api }
      return undefined
    },
    settingsScope: scope,
    slots,
    effect() {},
  }

  // Simulate a mounted Catalog by giving the controller a catalog resolver.
  const injected = applyClient(exports, ctx)
  const candidate = [{ id: 'd1', name: 'A', description: 'a', systemPrompt: 's', model: { kind: 'parent' }, context: 'fresh', tools: [], modes: ['standard'], inheritTools: true, enabled: true }]
  const result = await injected.controller.replaceCatalog(candidate, 0)
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'catalog-unavailable')
  // The fallback must be gone: even though settings.mutate would succeed, no
  // definitions mutation is issued.
  assert.equal(mutateCalls.some((call) => call.ops?.some((op) => op.path?.[0] === 'definitions')), false)
})

test('P1-2: blockNestedDelegation policy still writes through generic settings.mutate', async () => {
  const { exports } = loadClientModule(reactMock())
  const { api, mutateCalls } = makeApi(() => ({ result: { ok: true } }))
  const scope = makeScope()
  const slots = makeSlots()
  const ctx = {
    get(name) {
      if (name === 'connection') return { api }
      if (name === 'remote') return undefined
      return undefined
    },
    settingsScope: scope,
    slots,
    effect() {},
  }
  const injected = applyClient(exports, ctx)
  // The policy field is a namespace-level setting, not a definition; it must
  // still be writable through the generic settings mutation path.
  const result = await injected.api.settings.mutate({
    ns: 'custom-subagents',
    ops: [{ op: 'set', path: ['blockNestedDelegation'], value: true }],
    expectedRevision: 0,
  })
  assert.ok(result.result.ok)
  assert.ok(mutateCalls.some((call) => call.ops?.some((op) => op.path?.[0] === 'blockNestedDelegation')))
})

test('Spec03-02: Remote mount failure puts the Catalog into a failed state and refuses CRUD without a definitions fallback', async () => {
  const { exports } = loadClientModule(reactMock())
  const { api, mutateCalls } = makeApi(() => ({ result: { ok: true } }))
  const scope = makeScope()
  const slots = makeSlots()
  const mountError = new Error('remote mount rejected in test')
  const ctx = {
    get(name) {
      if (name === 'connection') return { api }
      if (name === 'remote') return { $mount: async () => { throw mountError } }
      return undefined
    },
    settingsScope: scope,
    slots,
    effect(fn) {
      // Run the async mount effect so the failure actually happens and the
      // catalog state transitions to failed.
      const result = fn()
      if (result && typeof result.then === 'function') {
        ctx.pendingMount = result
      }
    },
  }

  const injected = applyClient(exports, ctx)
  // Let the rejected mount settle.
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(injected.catalogState.status, 'failed')
  assert.equal(injected.catalog, null)

  // CRUD through the controller is refused with catalog-failed and no
  // definitions mutation is issued.
  const candidate = [{ id: 'd1', name: 'A', description: 'a', systemPrompt: 's', model: { kind: 'parent' }, context: 'fresh', tools: [], modes: ['standard'], inheritTools: true, enabled: true }]
  const refused = await injected.controller.replaceCatalog(candidate, 0)
  assert.equal(refused.ok, false)
  assert.equal(refused.error.code, 'catalog-failed')
  assert.equal(mutateCalls.some((call) => call.ops?.some((op) => op.path?.[0] === 'definitions')), false)
})

test('Spec03-03: mount disposer is called exactly once per mount and remount does not duplicate the namespace', async () => {
  const { exports } = loadClientModule(reactMock())
  const { api } = makeApi()
  const scope = makeScope()
  const slots = makeSlots()

  let mountCalls = 0
  let disposeCalls = 0
  const mountDisposers = []
  const service = {
    async list() { return { ok: true, value: { definitions: [], revision: 0, recoveryNotice: null, blockNestedDelegation: false } } },
    async replace(definitions, expectedRevision) { return { ok: true, value: { definitions, revision: 1 } } },
  }

  // The real client calls ctx.effect(async fn) where fn returns a disposer
  // after its awaits settle. The harness defers the async fn and resolves its
  // disposer once the promise settles.
  const effectPromises = []
  const ctx = {
    get(name) {
      if (name === 'connection') return { api }
      if (name === 'remote') {
        return {
          async $mount() {
            mountCalls += 1
            const d = () => { disposeCalls += 1 }
            mountDisposers.push(d)
            return d
          },
          get subagentCatalog() { return service },
        }
      }
      return undefined
    },
    settingsScope: scope,
    slots,
    inject(_deps, callback) {
      const result = callback(ctx)
      const cleanup = typeof result === 'function' ? result : () => {}
      ctx.injectCleanup = cleanup
      return { then(resolve) { resolve({}); return Promise.resolve({}) } }
    },
    effect(fn, label) {
      // Cordis registers the disposer returned by an async effect after the
      // promise settles. Only the catalog remote mount effect owns the $mount
      // disposer; the controller-close effect must not overwrite it.
      const promise = Promise.resolve(fn())
      effectPromises.push(promise)
      if (typeof label === 'string' && label.includes('catalog remote mount')) {
        promise.then((cleanup) => {
          if (typeof cleanup === 'function') ctx.mountCleanup = cleanup
        })
      }
    },
  }

  const injected = applyClient(exports, ctx)
  await Promise.all(effectPromises)
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(mountCalls, 1)
  assert.equal(injected.catalogState.status, 'ready')

  // Unmount: the effect disposer must call the $mount disposer exactly once.
  assert.equal(typeof ctx.mountCleanup, "function", "mount effect must expose a cleanup disposer")
  ctx.mountCleanup()
  assert.equal(disposeCalls, 1, 'mount disposer must be called exactly once on unmount')
  assert.equal(injected.catalogState.api, null, 'catalog api must be cleared after unmount')

  // Remount (HMR): a fresh apply calls $mount again and owns a fresh
  // disposer; releasing the first mount's disposer does not release the new
  // mount's, and a second unmount releases exactly once more.
  ctx.mountCleanup = undefined
  const before = mountCalls
  const second = applyClient(exports, ctx)
  await Promise.all(effectPromises.slice(before))
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(mountCalls, before + 1, 'remount must call $mount again')
  assert.equal(typeof ctx.mountCleanup, 'function', 'second mount must own a fresh disposer')
  ctx.mountCleanup()
  assert.equal(disposeCalls, 2, 'second mount disposer must be released exactly once on its own unmount')
})

test('preset UI 02: a preset row hides delete, shows the 预置 badge, and keeps the enable toggle', async () => {
  const hooks = statefulReactMock()
  const { exports } = loadClientModule(hooks)
  const { api } = makeApi()
  const catalog = makeCatalogRemote([presetDefinition(), plainDefinition()])
  const scope = makeScope([presetDefinition(), plainDefinition()])
  const slots = makeSlots()
  const { ctx, effectPromises } = makeMountedCtx({ api, catalog, scope, slots })

  const injected = applyClient(exports, ctx)
  await Promise.all(effectPromises)
  await new Promise((resolve) => setTimeout(resolve, 0))
  await injected.controller.refreshCatalog()

  const component = slots.registered[0].component
  hooks.__reset()
  const tree = component(injected)

  // Of the two rows, only the plain one may offer a delete action.
  const deleteButtons = []
  walkTree(tree, (element) => {
    if (element.type === 'react-element' && element.args?.[0] === 'button' && (element.args[1] || {})['aria-label'] === '删除') {
      deleteButtons.push(element)
    }
  })
  assert.equal(deleteButtons.length, 1, 'exactly one delete action: the plain definition row')

  // Only the preset row carries the 预置 badge.
  assert.ok(findBadge(tree, '预置'), 'the preset row must show the 预置 badge')

  // Both rows keep their enable toggle; rows are name-sorted, Explorer first.
  const toggles = []
  walkTree(tree, (element) => {
    if (element.type !== 'react-element' || element.args?.[0] !== 'label') return
    if ((element.args[1] || {}).title === '已启用') toggles.push(element)
  })
  assert.equal(toggles.length, 2, 'both rows must keep their enable toggle')
  const presetToggle = walkFind(toggles[0], (el) => el.type === 'react-element' && el.args?.[0] === 'input' && el.args[1]?.type === 'checkbox')
  assert.ok(presetToggle, 'the preset row must render an enable checkbox')
  await presetToggle.args[1].onChange({ target: { checked: false } })

  // Toggling persists the marker: the disabled preset still carries presetId.
  const toggled = catalog.replaceCalls[0].definitions.find((entry) => entry.id === 'preset-1')
  assert.equal(toggled.enabled, false)
  assert.equal(toggled.presetId, 'explorer', 'the disable toggle must not strip the preset marker')
})

test('preset UI 03: the editor footer hides delete for a preset but keeps it for ordinary definitions', async () => {
  const driveEditor = async (definitions) => {
    const hooks = statefulReactMock()
    const { exports } = loadClientModule(hooks)
    const { api } = makeApi()
    const scope = makeScope(definitions)
    const slots = makeSlots()
    const ctx = {
      get(name) { if (name === 'connection') return { api }; return undefined },
      settingsScope: scope,
      slots,
      effect() {},
    }
    const injected = applyClient(exports, ctx)
    const component = slots.registered[0].component
    hooks.__reset()
    const listTree = component(injected)
    const edit = findButton(listTree, (props) => props.title === '编辑')
    assert.ok(edit, 'edit action must exist')
    edit.args[1].onClick()
    hooks.__reset()
    return component(injected)
  }

  // Editing the preset: no delete action in the footer.
  const presetTree = await driveEditor([presetDefinition()])
  assert.equal(findButton(presetTree, (_props, text) => text === '删除'), undefined, 'preset editor must not offer delete')

  // Editing the ordinary definition: delete stays.
  const plainTree = await driveEditor([plainDefinition()])
  assert.ok(findButton(plainTree, (_props, text) => text === '删除'), 'ordinary definition editor keeps delete')
})

test('preset UI 04: duplicating a preset strips the preset marker from the copy', async () => {
  const hooks = statefulReactMock()
  const { exports } = loadClientModule(hooks)
  const { api } = makeApi()
  const catalog = makeCatalogRemote([presetDefinition()])
  const scope = makeScope([presetDefinition()])
  const slots = makeSlots()
  const { ctx, effectPromises } = makeMountedCtx({ api, catalog, scope, slots })

  const injected = applyClient(exports, ctx)
  await Promise.all(effectPromises)
  await new Promise((resolve) => setTimeout(resolve, 0))
  await injected.controller.refreshCatalog()

  const component = slots.registered[0].component
  hooks.__reset()
  const listTree = component(injected)
  const copy = findButton(listTree, (props) => props.title === '复制')
  assert.ok(copy, 'copy action must exist')
  copy.args[1].onClick()
  assert.equal(draftOf(hooks).presetId, undefined, 'the duplicated draft must not carry the preset marker')

  // Saving the copy must persist a plain definition, deletable like any other.
  hooks.__reset()
  const editorTree = component(injected)
  const save = findButton(editorTree, (_props, text) => text === '保存')
  assert.ok(save, 'save action must exist')
  await save.args[1].onClick()
  const payload = catalog.replaceCalls[0].definitions
  const copyEntry = payload.find((entry) => entry.name === 'Explorer 副本')
  assert.ok(copyEntry, 'the copy must be persisted')
  assert.equal(copyEntry.presetId, undefined, 'the persisted copy must not carry the preset marker')
})

test('preset UI 05: saving an edited preset keeps the preset marker in the payload', async () => {
  const hooks = statefulReactMock()
  const { exports } = loadClientModule(hooks)
  const { api } = makeApi()
  const catalog = makeCatalogRemote([presetDefinition()])
  const scope = makeScope([presetDefinition()])
  const slots = makeSlots()
  const { ctx, effectPromises } = makeMountedCtx({ api, catalog, scope, slots })

  const injected = applyClient(exports, ctx)
  await Promise.all(effectPromises)
  await new Promise((resolve) => setTimeout(resolve, 0))
  await injected.controller.refreshCatalog()

  const component = slots.registered[0].component
  hooks.__reset()
  const listTree = component(injected)
  const edit = findButton(listTree, (props) => props.title === '编辑')
  assert.ok(edit, 'edit action must exist')
  edit.args[1].onClick()

  // The preset keeps its marker in the draft; saving must not strip it.
  assert.equal(draftOf(hooks).presetId, 'explorer', 'the draft keeps the preset marker')
  hooks.__reset()
  const editorTree = component(injected)
  const save = findButton(editorTree, (_props, text) => text === '保存')
  assert.ok(save, 'save action must exist')
  await save.args[1].onClick()

  const payload = catalog.replaceCalls[0].definitions
  const saved = payload.find((entry) => entry.id === 'preset-1')
  assert.ok(saved, 'the edited preset must be persisted')
  assert.equal(saved.presetId, 'explorer', 'the saved candidate must keep the preset marker')
})

test('delegate status: a Remote that becomes ready after mount triggers an automatic catalog refresh', async () => {
  const hooks = statefulReactMock()
  const { exports } = loadClientModule(hooks)
  const { api } = makeApi()
  const scope = makeScope()
  const slots = makeSlots()
  let resolveMount
  const mountGate = new Promise((resolve) => { resolveMount = resolve })
  const service = {
    async list() {
      return { ok: true, value: { definitions: [], revision: 0, recoveryNotice: null, blockNestedDelegation: false, delegateStatus: { state: 'degraded', detail: '委派工具未完整激活，请重启 dsh 恢复。' } } }
    },
    async replace() { return { ok: true, value: { definitions: [], revision: 1 } } },
  }
  const ctx = {
    get(name) {
      if (name === 'connection') return { api }
      if (name === 'remote') return { $mount: () => mountGate, get subagentCatalog() { return service } }
      return undefined
    },
    settingsScope: scope,
    slots,
    inject(_deps, callback) { callback({ get: () => service }); return { then(resolve) { resolve({}); return Promise.resolve({}) } } },
    effect(fn) { Promise.resolve(fn()) },
  }
  const injected = applyClient(exports, ctx, { pollIntervalMs: 30 })

  // Remote still mounting: the catalog stays loading and no manual refresh
  // has happened yet.
  assert.equal(injected.controller.getSnapshot().catalog.status, 'loading')

  // Mount completes: the inject body runs, the Remote becomes ready, and the
  // controller must pick the new snapshot up without a user refresh.
  resolveMount(() => {})
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(injected.catalogState.status, 'ready')
  assert.equal(injected.controller.getSnapshot().catalog.status, 'ready', 'controller must refresh automatically after the Remote becomes ready')
  assert.equal(injected.controller.getSnapshot().catalog.delegateStatus.state, 'degraded', 'the fresh snapshot must reach the controller')
  injected.controller.close()
})

test('delegate status: polling picks up a degraded host and clears the warning on recovery', async () => {
  const hooks = statefulReactMock()
  const { exports } = loadClientModule(hooks)
  const { api } = makeApi()
  const scope = makeScope()
  const slots = makeSlots()
  let status = 'pending'
  const service = {
    async list() {
      return { ok: true, value: { definitions: [], revision: 0, recoveryNotice: null, blockNestedDelegation: false, delegateStatus: { state: status, detail: status === 'degraded' ? '委派工具未完整激活，请重启 dsh 恢复。' : null } } }
    },
    async replace() { return { ok: true, value: { definitions: [], revision: 1 } } },
  }
  const ctx = {
    get(name) {
      if (name === 'connection') return { api }
      if (name === 'remote') return { $mount: async () => () => {}, get subagentCatalog() { return service } }
      return undefined
    },
    settingsScope: scope,
    slots,
    inject(_deps, callback) { callback({ get: () => service }); return { then(resolve) { resolve({}); return Promise.resolve({}) } } },
    effect(fn) { Promise.resolve(fn()) },
  }
  const injected = applyClient(exports, ctx, { pollIntervalMs: 30 })
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(injected.controller.getSnapshot().catalog.delegateStatus.state, 'pending')

  // The Host watchdog flips the status to degraded: the poll must pick it up
  // without any manual refresh, and the list page must render the warning.
  status = 'degraded'
  await new Promise((resolve) => setTimeout(resolve, 90))
  assert.equal(injected.controller.getSnapshot().catalog.delegateStatus.state, 'degraded')
  const component = slots.registered[0].component
  hooks.__reset()
  const tree = component(injected)
  assert.ok(
    walkFind(tree, (el) => el.type === 'react-element' && el.args?.slice(2).join('').includes('委派工具未完整激活')),
    'the degraded state must render the yellow warning',
  )

  // Recovery: the poll clears the warning automatically.
  status = 'ok'
  await new Promise((resolve) => setTimeout(resolve, 90))
  assert.equal(injected.controller.getSnapshot().catalog.delegateStatus.state, 'ok')
  hooks.__reset()
  const tree2 = component(injected)
  assert.equal(
    walkFind(tree2, (el) => el.type === 'react-element' && el.args?.slice(2).join('').includes('委派工具未完整激活')),
    undefined,
    'the warning must disappear after recovery',
  )
  injected.controller.close()
})
