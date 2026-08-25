import test from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { apply as applyDelegate } from '../lib/delegate.js'

/**
 * Real Cordis lifecycle seam for the delegate plugin.
 *
 * `delegate.apply` declares its DSH services and the Definition Catalog as
 * Cordis `ctx.inject` dependencies, so loading the plugin before the Catalog
 * exists must wait (not throw), and providing / removing / re-providing the
 * Catalog must drive activation and teardown. These tests run the real Cordis
 * root context and real `ctx.plugin`/`ctx.inject`/`ctx.provide` wiring, with
 * fake DSH services and a fake agent tools scope. Each agent gets its own
 * isolated `tools` scope so registering `delegate_agent` on it does not
 * collide with the root's tools service.
 */

function definition() {
  return {
    id: 'def-1',
    name: 'Researcher',
    description: 'Finds and summarizes facts.',
    systemPrompt: 'You are a researcher.',
    model: { kind: 'parent' },
    context: 'fresh',
    tools: ['read', 'web_search'],
    modes: ['standard'],
    inheritTools: true,
    enabled: true,
  }
}

function makeFakeCatalog() {
  return {
    blockNestedDelegation: false,
    list: () => [definition()],
    get: (id) => (id === 'def-1' ? definition() : undefined),
    watch(fn) {
      fn()
      return () => {}
    },
  }
}

function installBaseServices(ctx) {
  ctx.provide('tools', {
    guard() { return () => {} },
    restrict() { return () => {} },
    schemas() { return [] },
  })
  ctx.provide('subagents', {
    registerProvider() { return () => {} },
    getProvider() {},
    start() { throw new Error('not used in lifecycle tests') },
    startContinuable() { throw new Error('not used in lifecycle tests') },
  })
  ctx.provide('llm', {
    async resolveModelInfo() { return {} },
  })
  ctx.provide('agents', {
    list() { return [] },
    roots() { return [] },
  })
}

function makeAgentContext(rootCtx, id) {
  const registered = []
  const agentCtx = rootCtx.isolate('tools')
  agentCtx.visible = ['read', 'web_search']
  agentCtx.provide('tools', {
    register(def) {
      registered.push(def.name)
      let done = false
      return () => {
        if (!done) {
          const index = registered.indexOf(def.name)
          if (index >= 0) registered.splice(index, 1)
        }
        done = true
      }
    },
    restrict() { return () => {} },
    schemas(scope) {
      return (scope?.visible ?? agentCtx.visible).map((name) => ({ name, description: name, parameters: {} }))
    },
  })
  const agent = {
    id,
    options: { provider: 'deepseek-official', model: 'deepseek-v4-pro', subagentDepth: 0 },
    session: { header: { id, delegationDepth: 0 } },
    ctx: agentCtx,
  }
  return { agent, registered }
}

test('P1-1: delegate applies and registers the tool when the catalog is already provided', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  const catalog = makeFakeCatalog()
  ctx.provide('subagentDefinitions', catalog)

  const { agent, registered } = makeAgentContext(ctx, 'agent-1')
  await ctx.plugin({ apply: applyDelegate })
  ctx.emit('agent/created', { agent })

  assert.equal(registered.length, 1)
  assert.equal(registered[0], 'delegate_agent')
})

test('P1-1: delegate waits for the catalog to be provided instead of failing at load', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  const catalog = makeFakeCatalog()

  // Loading the delegate BEFORE the catalog exists must NOT throw. The
  // returned fiber only settles once every declared dependency is available,
  // so we must not await it here — awaiting would block until the catalog is
  // provided later in this test.
  const fiber = ctx.plugin({ apply: applyDelegate })
  assert.ok(fiber)

  // No catalog yet: even an agent creation must not register tools.
  const { agent, registered } = makeAgentContext(ctx, 'agent-1')
  ctx.emit('agent/created', { agent })
  assert.equal(registered.length, 0)

  // Providing the catalog must make the delegate activate and register tools.
  ctx.provide('subagentDefinitions', catalog)
  await fiber
  await Promise.resolve()
  const { agent: agent2, registered: registered2 } = makeAgentContext(ctx, 'agent-2')
  ctx.emit('agent/created', { agent: agent2 })
  assert.equal(registered2.length, 1)
})

test('P1-1: removing the catalog unloads the delegate and its registrations', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  const catalog = makeFakeCatalog()
  const disposer = ctx.provide('subagentDefinitions', catalog)

  const { agent, registered } = makeAgentContext(ctx, 'agent-1')
  const fiber = await ctx.plugin({ apply: applyDelegate })
  ctx.emit('agent/created', { agent })
  assert.equal(registered.length, 1)

  disposer()
  await fiber
  await Promise.resolve()
  ctx.emit('agent/disposed', { agent })
  assert.equal(registered.length, 0)
})

test('P1-1: re-providing the catalog does not duplicate the tool registration', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  const catalog = makeFakeCatalog()
  const firstDisposer = ctx.provide('subagentDefinitions', catalog)

  const { agent, registered } = makeAgentContext(ctx, 'agent-1')
  const fiber = await ctx.plugin({ apply: applyDelegate })
  ctx.emit('agent/created', { agent })
  assert.equal(registered.length, 1)

  // Tear down the first provision and re-provide the same catalog. The
  // `ctx.inject` body re-runs on dependency change; `await fiber` alone cannot
  // observe that re-run (the fiber already settled), so flush microtasks and
  // the next tick before emitting the new agent.
  firstDisposer()
  await fiber
  await new Promise((resolve) => setTimeout(resolve, 0))
  ctx.provide('subagentDefinitions', catalog)
  await new Promise((resolve) => setTimeout(resolve, 0))

  const { agent: agent2, registered: registered2 } = makeAgentContext(ctx, 'agent-2')
  ctx.emit('agent/created', { agent: agent2 })
  assert.equal(registered2.length, 1)
  assert.equal(registered2[0], 'delegate_agent')
})
