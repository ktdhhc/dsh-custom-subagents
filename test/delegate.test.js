import test from 'node:test'
import assert from 'node:assert/strict'
import { apply as applyDelegate } from '../lib/delegate.js'

const FULL_VISIBLE = [
  'read', 'glob', 'grep', 'write', 'edit', 'bash', 'web_search',
  'subagent', 'subagent_fork', 'list_agents', 'send_message', 'interrupt_agent',
]
// delegate_agent is intentionally NOT in the base visible set: it only ever
// appears through a scoped registration (ours, or a conflicting plugin's).

function makeAgent(id, visible = FULL_VISIBLE, depth = 0) {
  const scoped = { registered: [], disposed: [], restrictions: [] }
  const agent = {
    id,
    options: { provider: 'deepseek-official', model: 'deepseek-v4-pro', subagentDepth: depth },
    session: { header: { id, delegationDepth: depth } },
    visible,
    ctx: {
      tools: {
        register(definition) {
          scoped.registered.push(definition)
          let done = false
          return () => {
            if (!done) scoped.disposed.push(definition.name)
            done = true
          }
        },
        restrict(filter) {
          scoped.restrictions.push(filter)
          return () => {
            const index = scoped.restrictions.indexOf(filter)
            if (index >= 0) scoped.restrictions.splice(index, 1)
          }
        },
        schemas(agentScope) {
          return (agentScope?.visible ?? visible).map((name) => ({ name, description: name, parameters: {} }))
        },
      },
    },
  }
  return { agent, scoped }
}

function makeCatalog(definitions, options = {}) {
  const getFallback = options.getFallback
  return {
    list: () => definitions,
    get: (id) => definitions.find((entry) => entry.id === id) ?? getFallback?.(),
    blockNestedDelegation: options.blockNestedDelegation === true,
    watch(fn) { fn(); return () => {} },
  }
}

function makeCtx(options = {}) {
  const definitions = options.definitions ?? []
  const blockNestedDelegation = options.blockNestedDelegation === true
  const catalog = options.catalog ?? makeCatalog(definitions, { blockNestedDelegation })
  const restrictions = []
  const guards = []
  const providers = new Map(options.providers ?? [
    ['spawn', { name: 'spawn', inheritsParentContext: false, capabilities: { depthLimit: true, toolFilter: true, persona: true }, prepareContinuable() { return Promise.resolve({}) } }],
    ['fork', { name: 'fork', inheritsParentContext: true, capabilities: { depthLimit: true, toolFilter: true, persona: true }, prepareContinuable() { return Promise.resolve({}) } }],
  ])

  const subagents = {
    providers,
    registeredProviders: [],
    starts: [],
    continuableStarts: [],
    registerProvider(provider) {
      this.registeredProviders.push(provider)
      providers.set(provider.name, provider)
      return () => providers.delete(provider.name)
    },
    getProvider(name) { return providers.get(name) },
    async start(name, request) {
      this.starts.push({ name, request })
      let disposed = false
      return {
        id: 'run-1',
        result: Promise.resolve({ output: [{ type: 'text', text: 'done' }], stopReason: 'completed' }),
        async dispose() { disposed = true },
      }
    },
    async startContinuable(spec) {
      this.continuableStarts.push(spec)
      return { childId: 'child-1', messageId: 'message-1' }
    },
  }

  const llm = {
    invalid: options.invalidModels ?? new Map(),
    resolved: [],
    async resolveModelInfo(provider, model) {
      this.resolved.push([provider, model])
      if (this.invalid.has(`${provider}/${model}`)) throw new Error(`no model ${model}`)
      return { provider, model }
    },
  }

  const events = new Map()
  const ctx = {
    tools: {
      schemas(scope) {
        return (scope?.visible ?? scope?.agent?.visible ?? []).map((name) => ({ name, description: name, parameters: {} }))
      },
      guard(fn) {
        guards.push(fn)
        return () => {
          const index = guards.indexOf(fn)
          if (index >= 0) guards.splice(index, 1)
        }
      },
      restrict(filter) {
        restrictions.push(filter)
        return () => {
          const index = restrictions.indexOf(filter)
          if (index >= 0) restrictions.splice(index, 1)
        }
      },
    },
    subagents,
    llm,
    agents: options.agents ?? { list() { return [] }, roots() { return [] } },
    get(name) {
      if (name === 'subagentDefinitions') return catalog
      if (name === 'tools') return ctx.tools
      if (name === 'subagents') return subagents
      if (name === 'llm') return llm
      if (name === 'agents') return ctx.agents
      if (name === 'subagentDelegateStatus') return ctx.providedStatus
      return undefined
    },
    provide(name, value) {
      if (name === 'subagentDelegateStatus') ctx.providedStatus = value
      return () => { if (ctx.providedStatus === value) ctx.providedStatus = undefined }
    },
    root: null,
    logger: options.logger ?? { warn() {} },
    effect(fn) {
      const dispose = fn()
      ctx.teardown = dispose
      return dispose
    },
    on(name, handler) {
      events.set(name, handler)
      return () => events.delete(name)
    },
    inject(_deps, callback) {
      const result = callback(ctx)
      const dispose = typeof result === 'function' ? result : () => {}
      ctx.teardown = dispose
      return { then(resolve) { resolve({}); return Promise.resolve({}) }, dispose }
    },
  }
  ctx.root = ctx
  return { ctx, subagents, llm, events, catalog, guards, restrictions, emit(name, payload) { events.get(name)?.(payload) } }
}

const def = (overrides = {}) => ({
  id: 'def-1',
  name: 'Researcher',
  description: 'Finds and summarizes facts.',
  systemPrompt: 'You are a researcher.',
  model: { kind: 'parent' },
  context: 'fresh',
  tools: ['read', 'web_search'],
  modes: ['standard'],
  inheritTools: false,
  ...overrides,
})

test('registers one mode provider per context and supported preset mode', () => {
  const catalog = makeCatalog([def()])
  const { ctx, subagents } = makeCtx({ catalog })
  applyDelegate(ctx)
  const names = subagents.registeredProviders.map((provider) => provider.name).sort()
  assert.deepEqual(names, [
    'custom-fork-code',
    'custom-fork-cordis',
    'custom-fork-standard',
    'custom-spawn-code',
    'custom-spawn-cordis',
    'custom-spawn-standard',
  ])
})

test('registers one per-agent delegate_agent tool with a deterministic directory', () => {
  const catalog = makeCatalog([def()])
  const { ctx, events } = makeCtx({ catalog })
  applyDelegate(ctx)

  const { agent, scoped } = makeAgent('root')
  events.get('agent/created')({ agent })

  assert.equal(scoped.registered.length, 1)
  const tool = scoped.registered[0]
  assert.equal(tool.name, 'delegate_agent')
  assert.match(tool.description, /Researcher/)
  assert.match(tool.description, /def-1/)
  assert.deepEqual(tool.parameters.properties.definition_id.enum, ['def-1'])
})

test('unusable definitions are omitted from the directory but direct calls fail explicitly', async () => {
  const definition = def({ tools: ['write', 'edit', 'shell'] })
  const catalog = makeCatalog([definition])
  const { ctx, events } = makeCtx({ catalog })
  applyDelegate(ctx)

  const { agent, scoped } = makeAgent('root', ['read', 'web_search'])
  events.get('agent/created')({ agent })
  assert.equal(scoped.registered.length, 1)
  assert.doesNotMatch(scoped.registered[0].description, /Researcher/)
  assert.equal(scoped.registered[0].parameters.properties.definition_id.enum, undefined)

  const tool = scoped.registered[0]
  await assert.rejects(
    () => tool.execute({
      definition_id: 'def-1',
      description: 'check it',
      prompt: 'do it',
    }, { agent, signal: new AbortController().signal }),
    /requires tool "write"/)
})

test('inherit-parent specialists pass an agent-control deny filter to native spawn', async () => {
  const inherited = def({
    inheritTools: true,
    tools: [],
  })
  const catalog = makeCatalog([inherited])
  const { ctx, subagents, events } = makeCtx({ catalog })
  applyDelegate(ctx)
  const { agent, scoped } = makeAgent('root', FULL_VISIBLE)
  events.get('agent/created')({ agent })
  const tool = scoped.registered[0]

  await tool.execute({
    definition_id: 'def-1',
    description: 'inherit smoke',
    prompt: 'go',
  }, { agent, signal: new AbortController().signal })

  assert.equal(subagents.starts[0].name, 'spawn')
  assert.deepEqual([...subagents.starts[0].request.toolFilter.deny].sort(), [
    'delegate_agent', 'list_agents', 'send_message', 'interrupt_agent', 'subagent', 'subagent_fork',
  ].sort())
})

test('restricted specialists never gain native agent tools from a definition', async () => {
  const recursive = def({
    tools: ['read'],
  })
  const catalog = makeCatalog([recursive])
  const { ctx, subagents, events } = makeCtx({ catalog })
  applyDelegate(ctx)
  const { agent, scoped } = makeAgent('root', FULL_VISIBLE)
  events.get('agent/created')({ agent })
  await scoped.registered[0].execute({
    definition_id: 'def-1', description: 'delegate', prompt: 'go',
  }, { agent, signal: new AbortController().signal })
  assert.deepEqual(subagents.starts[0].request.toolFilter.allow, ['read'])
})

test('fresh context uses spawn, inherit uses fork, and parent model sends no override', async () => {
  const catalog = makeCatalog([def()])
  const { ctx, subagents, events } = makeCtx({ catalog })
  applyDelegate(ctx)
  const { agent, scoped } = makeAgent('root')
  events.get('agent/created')({ agent })
  const tool = scoped.registered[0]

  await tool.execute({
    definition_id: 'def-1',
    description: 'research',
    prompt: 'summarize X',
  }, { agent, signal: new AbortController().signal })
  assert.equal(subagents.starts[0].name, 'custom-spawn-standard')
  assert.equal(subagents.starts[0].request.agentOptions, undefined)
  assert.equal(subagents.starts[0].request.persona, 'You are a researcher.')
  assert.deepEqual(subagents.starts[0].request.toolFilter.allow, ['read', 'web_search'])
  assert.equal(subagents.starts[0].request.maxDepth, 3)

  const inherited = def({ id: 'def-fork', context: 'inherit' })
  const catalog2 = makeCatalog([inherited])
  const forkEnv = makeCtx({ catalog: catalog2 })
  applyDelegate(forkEnv.ctx)
  const forkPair = makeAgent('root-fork')
  const forkAgent = forkPair.agent
  const forkScoped = forkPair.scoped
  forkEnv.events.get('agent/created')({ agent: forkAgent })
  await forkScoped.registered[0].execute({
    definition_id: 'def-fork', description: 'review', prompt: 'review it',
  }, { agent: forkAgent, signal: new AbortController().signal })
  assert.equal(forkEnv.subagents.starts.at(-1).name, 'custom-fork-standard')
})

test('concrete models are validated and supplied as child options', async () => {
  const concrete = def({
    model: { kind: 'concrete', provider: 'deepseek-official', model: 'deepseek-v4-pro' },
  })
  const catalog = makeCatalog([concrete])
  const { ctx, subagents, events } = makeCtx({ catalog })
  applyDelegate(ctx)
  const { agent, scoped } = makeAgent('root')
  events.get('agent/created')({ agent })
  await scoped.registered[0].execute({
    definition_id: 'def-1', description: 'work', prompt: 'go',
  }, { agent, signal: new AbortController().signal })
  assert.deepEqual(subagents.starts[0].request.agentOptions, {
    provider: 'deepseek-official',
    model: 'deepseek-v4-pro',
  })
})

test('invalid models fail before child publication', async () => {
  const concrete = def({ model: { kind: 'concrete', provider: 'bad', model: 'missing' } })
  const catalog = makeCatalog([concrete])
  const { ctx, subagents, events } = makeCtx({
    catalog,
    invalidModels: new Map([['bad/missing', true]]),
  })
  applyDelegate(ctx)
  const { agent, scoped } = makeAgent('root')
  events.get('agent/created')({ agent })
  await assert.rejects(
    () => scoped.registered[0].execute({
      definition_id: 'def-1', description: 'work', prompt: 'go',
    }, { agent, signal: new AbortController().signal }),
    /unavailable or invalid/)
  assert.equal(subagents.starts.length, 0)
})

test('background execution uses the native continuable seam', async () => {
  const catalog = makeCatalog([def()])
  const { ctx, subagents, events } = makeCtx({ catalog })
  applyDelegate(ctx)
  const { agent, scoped } = makeAgent('root')
  events.get('agent/created')({ agent })
  const value = await scoped.registered[0].execute({
    definition_id: 'def-1',
    description: 'work',
    prompt: 'go',
    run_in_background: true,
  }, { agent, signal: new AbortController().signal })
  assert.deepEqual(value, { kind: 'background', subagentId: 'child-1' })
  assert.equal(subagents.continuableStarts.length, 1)
  assert.equal(subagents.continuableStarts[0].provider, 'spawn')
  assert.equal(subagents.continuableStarts[0].label, 'Researcher: work')
})

test('foreground execution returns output and disposes the run', async () => {
  const catalog = makeCatalog([def()])
  const { ctx, events } = makeCtx({ catalog })
  applyDelegate(ctx)
  const { agent, scoped } = makeAgent('root')
  events.get('agent/created')({ agent })
  const value = await scoped.registered[0].execute({
    definition_id: 'def-1', description: 'work', prompt: 'go',
  }, { agent, signal: new AbortController().signal })
  assert.equal(value.kind, 'foreground')
  assert.deepEqual(value.output, [{ type: 'text', text: 'done' }])
})

test('simultaneous root agents share the catalog without duplicate registrations', () => {
  const catalog = makeCatalog([def()])
  const { ctx, events } = makeCtx({ catalog })
  applyDelegate(ctx)
  const first = makeAgent('root-a')
  const second = makeAgent('root-b')
  events.get('agent/created')({ agent: first.agent })
  events.get('agent/created')({ agent: second.agent })
  assert.equal(first.scoped.registered.length, 1)
  assert.equal(second.scoped.registered.length, 1)
  assert.notEqual(first.scoped.registered[0], second.scoped.registered[0])
  events.get('agent/disposed')({ agent: first.agent })
  assert.equal(first.scoped.disposed.length, 1)
})

test('nested delegation eligibility follows the unified policy (Spec 04-02)', () => {
  const catalog = makeCatalog([def({ id: 'def-create', tools: ['read'] })], { getFallback: () => def() })
  const { ctx, events } = makeCtx({ catalog })
  applyDelegate(ctx)

  // Policy off (default): a depth-1 child below the hard limit is eligible
  // and receives the tool — the Spec 04 intentional capability expansion.
  const child = makeAgent('child', ['subagent', 'subagent_fork'], 1)
  events.get('agent/created')({ agent: child.agent })
  assert.equal(child.scoped.registered.length, 1)

  // Policy on: the same child is not eligible and receives nothing.
  const catalogBlocked = makeCatalog([def({ id: 'def-create', tools: ['read'] })], { getFallback: () => def(), blockNestedDelegation: true })
  const { ctx: ctxBlocked, events: eventsBlocked } = makeCtx({ catalog: catalogBlocked })
  applyDelegate(ctxBlocked)
  const childBlocked = makeAgent('child-blocked', ['subagent', 'subagent_fork'], 1)
  eventsBlocked.get('agent/created')({ agent: childBlocked.agent })
  assert.equal(childBlocked.scoped.registered.length, 0)
})

test('async model validation omits stale concrete models from the directory', async () => {
  const concrete = def({ model: { kind: 'concrete', provider: 'gone', model: 'missing' } })
  const catalog = makeCatalog([concrete])
  const { ctx, events, llm } = makeCtx({
    catalog,
    invalidModels: new Map([['gone/missing', true]]),
  })
  applyDelegate(ctx)
  const { agent, scoped } = makeAgent('root')
  events.get('agent/created')({ agent })
  await new Promise((resolvePromise) => setImmediate(resolvePromise))
  await new Promise((resolvePromise) => setImmediate(resolvePromise))
  assert.equal(llm.resolved.length, 1)
  assert.equal(scoped.registered.length, 2)
  assert.doesNotMatch(scoped.registered[1].description, /Researcher/)
  assert.equal(scoped.registered[1].parameters.properties.definition_id.enum, undefined)
})

test('04-03: the unified guard denies all three creation tools with distinct reasons (Spec 04-03)', () => {
  const catalog = makeCatalog([], { blockNestedDelegation: true })
  const { ctx, guards } = makeCtx({ catalog })
  applyDelegate(ctx)
  assert.equal(guards.length, 1)
  const guard = guards[0]

  const root = makeAgent('root', FULL_VISIBLE, 0)
  const child = makeAgent('child', FULL_VISIBLE, 1)
  const deep = makeAgent('deep', FULL_VISIBLE, 3)

  for (const name of ['delegate_agent', 'subagent', 'subagent_fork']) {
    assert.equal(guard({ agent: root.agent, name }), undefined, `root may use ${name}`)
    assert.match(guard({ agent: child.agent, name }), /disabled in Settings/, `policy denial for ${name}`)
    // Depth 3 with the policy ON is refused by the hard budget, not the
    // policy — the reason must be the depth limit (review 10 attribution).
    assert.match(guard({ agent: deep.agent, name }), /hard depth limit/, `depth-limit denial for ${name} even with policy on`)
  }
  // Control tools always pass the guard.
  for (const name of ['list_agents', 'send_message', 'interrupt_agent']) {
    assert.equal(guard({ agent: child.agent, name }), undefined, `control tool ${name} passes`)
  }
  // The hard depth limit denies even with the policy off, and the reason is distinct.
  const catalogOff = makeCatalog([])
  const { ctx: ctxOff, guards: guardsOff } = makeCtx({ catalog: catalogOff })
  applyDelegate(ctxOff)
  const guardOff = guardsOff[0]
  assert.match(guardOff({ agent: deep.agent, name: 'subagent' }), /hard depth limit/, 'depth limit reason')
  assert.equal(guardOff({ agent: root.agent, name: 'delegate_agent' }), undefined)
  assert.equal(guardOff({ agent: makeAgent('mid', FULL_VISIBLE, 2).agent, name: 'delegate_agent' }), undefined, 'policy-off depth 2 may create')
})

test('04-03: a configured tool name joins the guarded creation set', () => {
  const catalog = makeCatalog([], { blockNestedDelegation: true })
  const { ctx, guards } = makeCtx({ catalog })
  applyDelegate(ctx, { toolName: 'delegate_v2' })
  const child = makeAgent('child', FULL_VISIBLE, 1)
  assert.match(guards[0]({ agent: child.agent, name: 'delegate_v2' }), /disabled in Settings/)
  assert.equal(guards[0]({ agent: child.agent, name: 'delegate_agent' }), undefined, 'the retired default name is not guarded')
})

test('04-03: ineligible agents get a deny restriction for native creation tools only, intersected with visible tools', () => {
  const catalog = makeCatalog([], { blockNestedDelegation: true })
  const { ctx, events } = makeCtx({ catalog })
  applyDelegate(ctx)

  const child = makeAgent('child', ['read', 'subagent'], 1)
  events.get('agent/created')({ agent: child.agent })
  assert.deepEqual(child.scoped.restrictions, [{ deny: ['subagent'] }], 'deny is the intersection with visible tools')
  assert.deepEqual(child.scoped.registered, [], 'delegate_agent visibility is registration-based, never a deny')

  const deep = makeAgent('deep', ['subagent', 'subagent_fork', 'list_agents'], 3)
  events.get('agent/created')({ agent: deep.agent })
  assert.deepEqual(deep.scoped.restrictions, [{ deny: ['subagent', 'subagent_fork'] }], 'control tools and delegate_agent never enter the deny')
  assert.deepEqual(deep.scoped.registered, [], 'depth 3 has no registration even with the policy off')
})

test('04-06: another plugin owning delegate_agent in an agent scope is not overwritten and recovers when released', () => {
  const catalog = makeCatalog([def()])
  const warns = []
  const { ctx, events } = makeCtx({ catalog, logger: { warn(message) { warns.push(message) } } })
  // The root tools view must reflect per-agent scope registrations, like the
  // real registry's layer merge.
  const scopedByName = new Map()
  ctx.tools.schemas = (scope) => {
    const names = new Set(scope?.visible ?? [])
    for (const definition of scopedByName.get(scope) ?? []) names.add(definition.name)
    return [...names].map((name) => ({ name, description: name, parameters: {} }))
  }
  applyDelegate(ctx)

  // A conflicting plugin already registered delegate_agent in this scope: the
  // agent's visible set carries the name before we ever register.
  const foreign = { name: 'delegate_agent', description: 'foreign registration', parameters: {} }
  const { agent: child, scoped } = makeAgent('child', ['read', 'glob', 'grep', 'subagent', 'subagent_fork'], 1)
  scoped.registered.push(foreign)
  scopedByName.set(child, scoped.registered)

  events.get('agent/created')({ agent: child })
  assert.equal(scoped.registered.length, 1, 'the foreign registration is not overwritten')
  assert.equal(scoped.registered[0], foreign)
  assert.equal(warns.length, 1, 'one actionable diagnostic')
  assert.match(warns[0], /another plugin already registered/, 'diagnostic names the conflict')

  // The conflict is per-agent: another agent without it registers normally.
  const { agent: other, scoped: otherScoped } = makeAgent('other', FULL_VISIBLE, 1)
  events.get('agent/created')({ agent: other })
  assert.deepEqual(otherScoped.registered.map((d) => d.name), ['delegate_agent'])

  // Recovery: when the conflicting plugin releases the name, the next
  // tools/change re-evaluates and registers the tool.
  const foreignIndex = scoped.registered.indexOf(foreign)
  scoped.registered.splice(foreignIndex, 1)
  events.get('tools/change')()
  assert.deepEqual(scoped.registered.map((d) => d.name), ['delegate_agent'], 'registration recovers after the conflict is released')
})

test('04-03: the guard denial is monotonic across real dsh-tools guard composition', async () => {
  const catalog = makeCatalog([], { blockNestedDelegation: true })
  const { Context } = await import('@deepseek-ai/cordis')
  const { ToolRuntime } = await import('@deepseek-ai/dsh-tools')
  const ctx = new Context()
  await ctx.plugin(() => {})
  ctx.provide('systemPrompt', { tools() {}, section() {} })
  const runtime = new ToolRuntime(ctx, {})
  ctx.provide('subagents', { registerProvider() { return () => {} }, getProvider() {}, start() { throw new Error('x') }, startContinuable() { throw new Error('x') } })
  ctx.provide('llm', { async resolveModelInfo() { return {} } })

  // Our plugin registers its guard on the real runtime via a scoped tools
  // provision; a permissive guard is registered FIRST. dsh-tools' guardReason
  // walks registrations in order and returns the first non-undefined reason,
  // so the permissive guard cannot re-allow what ours denies.
  runtime.guard(() => undefined)
  const iso = ctx.isolate('delegate-host')
  ctx.provide('agents', { list() { return [] }, roots() { return [] } })
  const fiber = iso.plugin({
    inject: ['tools', 'subagents', 'llm', 'subagentDefinitions', 'agents'],
    apply(injected) {
      // applyDelegate returns an inject disposer; a plugin body must not ALSO
      // return it as an effect, so call it for the guard registration only.
      applyDelegate(injected)
    },
  })
  ctx.provide('subagentDefinitions', catalog)
  await fiber
  const child = makeAgent('child', FULL_VISIBLE, 1)

  const exec = (name) => ({ agent: child.agent, name })
  assert.match(runtime.guardReason(exec('subagent')), /disabled in Settings/)
  assert.match(runtime.guardReason(exec('subagent_fork')), /disabled in Settings/)
  assert.match(runtime.guardReason(exec('delegate_agent')), /disabled in Settings/)
  assert.equal(runtime.guardReason(exec('list_agents')), undefined, 'control tools stay unguarded')
  assert.equal(runtime.guardReason(exec('send_message')), undefined)
  assert.equal(runtime.guardReason(exec('interrupt_agent')), undefined)
})

test('04-04: flipping the policy hot-updates guard, registration and visibility for an online child', () => {
  let policy = false
  let listener
  const catalog = {
    list: () => [],
    get: () => undefined,
    get blockNestedDelegation() { return policy },
    watch(fn) { listener = fn; fn(); return () => { listener = undefined } },
  }
  const { ctx, events, guards, subagents } = makeCtx({ catalog })
  applyDelegate(ctx)

  const child = makeAgent('child', FULL_VISIBLE, 1)
  events.get('agent/created')({ agent: child.agent })
  assert.equal(child.scoped.registered.length, 1)
  assert.equal(child.scoped.restrictions.length, 0)

  // Flip on: the guard reads the policy live, so denial is immediate even
  // before any refresh; registration and visibility catch up on the watch.
  policy = true
  assert.match(guards[0]({ agent: child.agent, name: 'subagent' }), /disabled in Settings/, 'guard denies immediately after the flip')
  assert.match(guards[0]({ agent: child.agent, name: 'delegate_agent' }), /disabled in Settings/)
  listener()
  assert.equal(child.scoped.disposed.length, 1, 'the online child tool registration is disposed')
  assert.deepEqual(child.scoped.restrictions, [{ deny: ['subagent', 'subagent_fork'] }], 'native creation tools hidden')

  // Flip off: the same online child regains the tool, the restriction drops,
  // and the guard allows again.
  policy = false
  assert.equal(guards[0]({ agent: child.agent, name: 'subagent' }), undefined, 'guard allows immediately after the flip back')
  listener()
  assert.equal(child.scoped.registered.length, 2, 'delegate_agent registered again for the online child')
  assert.equal(child.scoped.restrictions.length, 0)

  // The flips never started, disposed or re-created any subagent instance.
  assert.equal(subagents.starts.length, 0)
  assert.equal(subagents.continuableStarts.length, 0)
})

test('04-03: the depth-limit restriction applies with the policy off at depth 3', () => {
  const catalog = makeCatalog([])
  const { ctx, events } = makeCtx({ catalog })
  applyDelegate(ctx)

  const deep = makeAgent('deep', ['subagent', 'subagent_fork'], 3)
  events.get('agent/created')({ agent: deep.agent })
  assert.deepEqual(deep.scoped.restrictions, [{ deny: ['subagent', 'subagent_fork'] }])
})

test('catalog updates re-register the tool for already live agents', () => {
  const first = def()
  let current = [first]
  let listener
  const catalog = {
    list: () => current,
    get: (id) => current.find((entry) => entry.id === id),
    blockNestedDelegation: false,
    watch(fn) { listener = fn; fn(current); return () => { listener = undefined } },
  }
  const { ctx, events } = makeCtx({ catalog })
  applyDelegate(ctx)
  const { agent, scoped } = makeAgent('root')
  events.get('agent/created')({ agent })
  assert.equal(scoped.registered.length, 1)
  assert.equal(scoped.disposed.length, 0)

  const second = def({ id: 'def-2', name: 'Reviewer' })
  current = [first, second]
  listener(current)

  assert.equal(scoped.registered.length, 2)
  assert.equal(scoped.disposed.length, 1)
  assert.match(scoped.registered[1].description, /Reviewer/)
})

test('plugin teardown disposes catalog watch, event listeners, and scoped tools', () => {
  const catalog = makeCatalog([def()])
  const { ctx, events } = makeCtx({ catalog })
  applyDelegate(ctx)
  const { agent, scoped } = makeAgent('root')
  events.get('agent/created')({ agent })
  ctx.teardown()
  assert.equal(scoped.disposed.length, 1)
  assert.equal(events.has('agent/created'), false)
})

test('disabled definitions are omitted from the directory but direct calls fail explicitly', async () => {
  const disabled = def({ enabled: false })
  const catalog = makeCatalog([disabled])
  const { ctx, events } = makeCtx({ catalog })
  applyDelegate(ctx)
  const { agent, scoped } = makeAgent('root')
  events.get('agent/created')({ agent })
  assert.doesNotMatch(scoped.registered[0].description, /Researcher/)

  await assert.rejects(
    () => scoped.registered[0].execute({
      definition_id: 'def-1',
      description: 'check it',
      prompt: 'do it',
    }, { agent, signal: new AbortController().signal }),
    /disabled/)
})

test('nested delegation policy does not grant creation tools to delegated specialists', async () => {
  const recursive = def({ tools: ['read'] })
  const catalog = makeCatalog([recursive], { blockNestedDelegation: true })
  const { ctx, subagents, events } = makeCtx({ catalog })
  applyDelegate(ctx)
  const { agent, scoped } = makeAgent('root', FULL_VISIBLE)
  events.get('agent/created')({ agent })
  await scoped.registered[0].execute({
    definition_id: 'def-1', description: 'delegate', prompt: 'go',
  }, { agent, signal: new AbortController().signal })
  assert.deepEqual(subagents.starts[0].request.toolFilter.allow, ['read'])
})

test('nested delegation guard rejects creation tools for depth-greater-than-zero agents', () => {
  const catalog = makeCatalog([def()], { blockNestedDelegation: true })
  const { ctx, events, guards } = makeCtx({ catalog })
  applyDelegate(ctx)
  const child = makeAgent('child', FULL_VISIBLE, 1)
  events.get('agent/created')({ agent: child.agent })
  assert.equal(guards.length, 1)
  const reason = guards[0]({ name: 'subagent', agent: child.agent })
  assert.match(String(reason), /Nested subagent creation is disabled/)
  assert.equal(guards[0]({ name: 'list_agents', agent: child.agent }), undefined)
  assert.equal(guards[0]({ name: 'subagent', agent: makeAgent('root').agent }), undefined)
})

test('nested delegation policy hides creation tools from child agent surfaces', () => {
  const catalog = makeCatalog([def()], { blockNestedDelegation: true })
  const { ctx, events } = makeCtx({ catalog })
  applyDelegate(ctx)
  const child = makeAgent('child', FULL_VISIBLE, 1)
  events.get('agent/created')({ agent: child.agent })
  assert.deepEqual(child.scoped.restrictions, [{ deny: ['subagent', 'subagent_fork'] }])
})
