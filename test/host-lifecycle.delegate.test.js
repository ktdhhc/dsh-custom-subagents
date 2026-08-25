import test from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { apply as applyHost, Config as HostConfig, name as hostName } from '../lib/index.js'
import { apply as applyDelegate, Config as DelegateConfig, name as delegateName, getDelegateStatus } from '../lib/delegate.js'
import SubagentCatalogGateway from '../lib/catalog-gateway.js'

/**
 * Spec 04-01 seam: the Host plugin mounts the Delegate.
 *
 * The official bundle patch activates only the Host row, so the per-agent
 * `delegate_agent` must come from the Host mounting the Delegate plugin —
 * not from a dedicated Agent Preset row. These tests run the real Cordis root
 * context and mount the REAL Host `apply` (Catalog provision, Typert Gateway,
 * Delegate mount) with fake DSH services and fake agent tool scopes, then
 * drive `agent/created` / `agent/disposed` on the root and observe the
 * scoped registrations.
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

function makeSettings(initial = { definitions: [], blockNestedDelegation: false }) {
  let current = { schemaVersion: 1, ...initial }
  let revision = 0
  let watcher
  const registrations = []
  const settings = {
    register(ns, schema, options) {
      let value = current
      try {
        value = schema(current)
        options?.validate?.(value)
      } catch {
        value = { schemaVersion: 1, definitions: [], blockNestedDelegation: false }
      }
      const scope = {
        get: () => value,
        watch(fn) {
          watcher = fn
          return () => { watcher = undefined }
        },
        commit(next) {
          current = next
          value = schema(next)
          options?.validate?.(value)
          watcher?.(value)
        },
        update: async () => {},
        replace: async () => {},
      }
      registrations.push({ ns, schema, options, scope })
      return scope
    },
    async update(ns, patch, expectedRevision) {
      current = registrations[0].schema({ ...current, ...patch })
      revision += 1
      registrations[0].scope.commit(current)
    },
    revision: () => revision,
    describe() {
      return [{ ns: registrations[0]?.ns ?? 'custom-subagents', revision, value: current }]
    },
    get() {},
  }
  return settings
}

function installBaseServices(ctx) {
  ctx.provide('tools', {
    guard() { return () => {} },
    restrict() { return () => {} },
    schemas(agent) { return (agent?.ctx?.visible ?? []).map((name) => ({ name, description: name, parameters: {} })) },
  })
  ctx.provide('subagents', {
    registerProvider() { return () => {} },
    getProvider() {},
    start() { throw new Error('not used in host lifecycle tests') },
    startContinuable() { throw new Error('not used in host lifecycle tests') },
  })
  ctx.provide('llm', {
    async resolveModelInfo() { return {} },
  })
  ctx.provide('agents', {
    list() { return [] },
    roots() { return [] },
  })
}

function makeAgentContext(rootCtx, id, depth = 0, visible = ['read', 'web_search']) {
  const registered = []
  const agentCtx = rootCtx.isolate('tools')
  agentCtx.visible = visible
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
    options: { provider: 'deepseek-official', model: 'deepseek-v4-pro', subagentDepth: depth },
    session: { header: { id, delegationDepth: depth } },
    ctx: agentCtx,
  }
  return { agent, registered }
}

const hostPlugin = { name: hostName, apply: applyHost, Config: HostConfig }

test('04-01: the Host mounts the Delegate and registers exactly one delegate_agent for a root agent', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', makeSettings())

  await ctx.plugin(hostPlugin)

  const { agent, registered } = makeAgentContext(ctx, 'agent-1')
  ctx.emit('agent/created', { agent })
  assert.deepEqual(registered, ['delegate_agent'])

  // A second creation event for the same agent must not duplicate the tool.
  ctx.emit('agent/created', { agent })
  assert.deepEqual(registered, ['delegate_agent'])
})

test('04-01: the Host path registers the tool for a root agent but not for a nested agent when the policy blocks nesting', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', makeSettings({ definitions: [], blockNestedDelegation: true }))

  await ctx.plugin(hostPlugin)

  const { agent, registered } = makeAgentContext(ctx, 'agent-root', 0)
  ctx.emit('agent/created', { agent })
  assert.deepEqual(registered, ['delegate_agent'])

  const { agent: child, registered: childRegistered } = makeAgentContext(ctx, 'agent-child', 1)
  ctx.emit('agent/created', { agent: child })
  assert.deepEqual(childRegistered, [])
})

test('04-01: the Host waits for the tool/subagent/LLM registries before the Delegate activates', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  ctx.provide('settings', makeSettings())

  // Mount the Host without tools/subagents/llm: the Catalog and Gateway are
  // active, but the Delegate part of the Host pends until the registries are
  // provided. Awaiting here would block until they arrive.
  const fiber = ctx.plugin(hostPlugin)
  assert.ok(fiber)

  // No registries yet: an agent created now must not get the tool.
  const { agent, registered } = makeAgentContext(ctx, 'agent-1')
  ctx.emit('agent/created', { agent })
  assert.deepEqual(registered, [])

  installBaseServices(ctx)
  await fiber
  await Promise.resolve()

  const { agent: agent2, registered: registered2 } = makeAgentContext(ctx, 'agent-2')
  ctx.emit('agent/created', { agent: agent2 })
  assert.deepEqual(registered2, ['delegate_agent'])
})

test('04-01: disposing an agent removes its scoped registration and a fresh agent registers again', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', makeSettings())

  await ctx.plugin(hostPlugin)

  const { agent, registered } = makeAgentContext(ctx, 'agent-1')
  ctx.emit('agent/created', { agent })
  assert.deepEqual(registered, ['delegate_agent'])

  ctx.emit('agent/disposed', { agent })
  assert.deepEqual(registered, [])

  const { agent: agent2, registered: registered2 } = makeAgentContext(ctx, 'agent-2')
  ctx.emit('agent/created', { agent: agent2 })
  assert.deepEqual(registered2, ['delegate_agent'])
})

test('04-01: unloading the Host cleans every scoped registration and a remount registers without duplicates', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', makeSettings())

  const hostCtx = ctx.isolate('custom-subagents-host')
  const hostFiber = await hostCtx.plugin(hostPlugin)

  const { agent, registered } = makeAgentContext(ctx, 'agent-1')
  ctx.emit('agent/created', { agent })
  assert.deepEqual(registered, ['delegate_agent'])

  // Host teardown must dispose every agent registration even without an
  // agent/disposed event. `registry.delete` is Cordis' per-plugin unload API:
  // it disposes every fiber of the Host, the Typert Gateway and the Delegate
  // runtime, running the Delegate's inject disposer and all agent disposers.
  hostCtx.registry.delete(hostPlugin)
  hostCtx.registry.delete(SubagentCatalogGateway)
  hostCtx.registry.delete({ name: delegateName, apply: applyDelegate, Config: DelegateConfig })
  // Fiber teardown runs through Cordis' async inertia chain; give it a tick.
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.deepEqual(registered, [])

  // Remount on a fresh context: no duplicate providers, listeners or tools.
  const hostCtx2 = ctx.isolate('custom-subagents-host-2')
  await hostCtx2.plugin(hostPlugin)

  const { agent: agent2, registered: registered2 } = makeAgentContext(ctx, 'agent-2')
  ctx.emit('agent/created', { agent: agent2 })
  assert.deepEqual(registered2, ['delegate_agent'])
})

test('04-04: a missing policy field normalizes to false, and the value survives a restart', async () => {
  // Fresh settings without the policy field: defaults to false.
  const settings = makeSettings({ definitions: [] })
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', settings)
  await ctx.plugin(hostPlugin)
  assert.equal(ctx.get('subagentDefinitions').blockNestedDelegation, false)

  // Simulate the UI toggle: a generic settings write, hot-refreshed live.
  await settings.update('custom-subagents', { blockNestedDelegation: true })
  assert.equal(ctx.get('subagentDefinitions').blockNestedDelegation, true)

  // Restart #1: a fresh Host over the persisted value restores true.
  const restarted1 = makeSettings({ ...settings.describe()[0].value })
  const ctx2 = new Context()
  await ctx2.plugin(() => {})
  installBaseServices(ctx2)
  ctx2.provide('settings', restarted1)
  await ctx2.plugin(hostPlugin)
  assert.equal(ctx2.get('subagentDefinitions').blockNestedDelegation, true, 'restart restores true')

  // Flip off, restart #2: restores false.
  await restarted1.update('custom-subagents', { blockNestedDelegation: false })
  const restarted2 = makeSettings({ ...restarted1.describe()[0].value })
  const ctx3 = new Context()
  await ctx3.plugin(() => {})
  installBaseServices(ctx3)
  ctx3.provide('settings', restarted2)
  await ctx3.plugin(hostPlugin)
  assert.equal(ctx3.get('subagentDefinitions').blockNestedDelegation, false, 'restart restores false')
})

test('04-04: an online depth-1 child hot-updates when the policy flips, without touching instances', async () => {
  const settings = makeSettings({ definitions: [], blockNestedDelegation: false })
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', settings)
  await ctx.plugin(hostPlugin)

  const { agent, registered } = makeAgentContext(ctx, 'agent-1', 1)
  ctx.emit('agent/created', { agent })
  assert.deepEqual(registered, ['delegate_agent'])
  const definitionsBefore = ctx.get('subagentDefinitions').list()

  await settings.update('custom-subagents', { blockNestedDelegation: true })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.deepEqual(registered, [], 'delegate_agent removed from the online child after the flip')

  await settings.update('custom-subagents', { blockNestedDelegation: false })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.deepEqual(registered, ['delegate_agent'], 'delegate_agent restored after the flip back')

  // The flips never disposed or re-created any subagent instance: the catalog
  // still holds exactly the seeded Explorer, untouched.
  assert.deepEqual(ctx.get('subagentDefinitions').list(), definitionsBefore)
})

test('preset 01: a fresh Host seeds exactly one Explorer preset definition', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', makeSettings())

  await ctx.plugin(hostPlugin)

  const definitions = ctx.get('subagentDefinitions').list()
  assert.equal(definitions.length, 1)
  const explorer = definitions[0]
  assert.equal(explorer.presetId, 'explorer')
  assert.equal(explorer.name, 'Explorer')
  assert.deepEqual(explorer.tools, ['read', 'glob', 'grep'])
  assert.deepEqual(explorer.model, { kind: 'parent' })
  assert.equal(explorer.context, 'fresh')
  assert.deepEqual(explorer.modes, ['standard'])
  assert.equal(explorer.inheritTools, false)
  assert.equal(explorer.enabled, true)
})

test('preset 02: restarting over the seeded value does not duplicate the preset', async () => {
  const settings = makeSettings()
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', settings)
  await ctx.plugin(hostPlugin)
  assert.equal(ctx.get('subagentDefinitions').list().length, 1)

  // Restart over the persisted value: seeding must not re-add the Explorer.
  const restarted = makeSettings({ ...settings.describe()[0].value })
  const ctx2 = new Context()
  await ctx2.plugin(() => {})
  installBaseServices(ctx2)
  ctx2.provide('settings', restarted)
  await ctx2.plugin(hostPlugin)
  assert.equal(ctx2.get('subagentDefinitions').list().length, 1)
})

test('preset 03: a manually removed preset is restored on the next start', async () => {
  // Storage was tampered with: the seeded Explorer is gone. A fresh Host over
  // this value must re-seed it.
  const restarted = makeSettings({ schemaVersion: 1, definitions: [], blockNestedDelegation: false })
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', restarted)
  await ctx.plugin(hostPlugin)

  const definitions = ctx.get('subagentDefinitions').list()
  assert.equal(definitions.length, 1)
  assert.equal(definitions[0].presetId, 'explorer')
})

test('preset 04: user edits and a disabled state on a preset survive a restart untouched', async () => {
  const customized = {
    id: 'cached-explorer-id',
    presetId: 'explorer',
    name: 'Explorer',
    description: '用户改过的描述',
    systemPrompt: '用户改过的系统提示',
    model: { kind: 'parent' },
    context: 'fresh',
    tools: ['read'],
    modes: ['standard'],
    inheritTools: false,
    enabled: false,
  }
  const restarted = makeSettings({ schemaVersion: 1, definitions: [customized], blockNestedDelegation: false })
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', restarted)
  await ctx.plugin(hostPlugin)

  const definitions = ctx.get('subagentDefinitions').list()
  assert.equal(definitions.length, 1)
  assert.equal(definitions[0].id, 'cached-explorer-id')
  assert.equal(definitions[0].systemPrompt, '用户改过的系统提示')
  assert.deepEqual(definitions[0].tools, ['read'])
  assert.equal(definitions[0].enabled, false, 'seeding must not re-enable a disabled preset')
})

test('delegate status: a fully activated Host reports ok', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', makeSettings())
  await ctx.plugin(hostPlugin)
  assert.equal(getDelegateStatus(ctx).state, 'ok')
  assert.equal(getDelegateStatus(ctx).detail, null)
})

test('delegate status: the catalog gateway exposes the activation status', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', makeSettings())
  await ctx.plugin(hostPlugin)
  const gateway = ctx.get('subagentCatalog')
  const result = gateway.list()
  assert.equal(result.delegateStatus.state, 'ok')
  assert.equal(result.delegateStatus.detail, null)
})

test('delegate status: a watchdog degrades when injection never completes, then heals on activation', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  ctx.provide('settings', makeSettings())

  // Mount the Delegate directly without tools/subagents/llm/catalog: the
  // injection pends forever. A short activation timeout must flip the status
  // to degraded so the settings page can surface the restart hint.
  const fiber = ctx.plugin(
    { name: delegateName, apply: applyDelegate, Config: DelegateConfig },
    { activationTimeoutMs: 25 },
  )
  assert.ok(fiber)
  await new Promise((resolve) => setTimeout(resolve, 60))
  assert.equal(getDelegateStatus(ctx).state, 'degraded')
  assert.equal(getDelegateStatus(ctx).detail, '委派工具未完整激活，请重启 dsh 恢复。')

  // Provide the missing services: the pending injection resolves, activation
  // completes, and the timeout verdict is cleared.
  installBaseServices(ctx)
  ctx.provide('subagentDefinitions', {
    list: () => [],
    get: () => undefined,
    watch: () => () => {},
    blockNestedDelegation: false,
    replace: async () => {},
    close: () => {},
  })
  await fiber
  await Promise.resolve()
  assert.equal(getDelegateStatus(ctx).state, 'ok')
})

test('delegate status: a tool-name conflict degrades and heals when the conflict clears', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', makeSettings())
  await ctx.plugin(hostPlugin)
  assert.equal(getDelegateStatus(ctx).state, 'ok')

  // Another plugin already owns `delegate_agent` for this agent: the Delegate
  // must keep the agent without the tool and surface the degraded state.
  const { agent, registered } = makeAgentContext(ctx, 'agent-conflict', 0, ['delegate_agent'])
  ctx.emit('agent/created', { agent })
  assert.deepEqual(registered, [])
  assert.equal(getDelegateStatus(ctx).state, 'degraded')
  assert.match(getDelegateStatus(ctx).detail, /重启/)

  // Agent disposed: the conflict is gone, so the status heals.
  ctx.emit('agent/disposed', { agent })
  assert.equal(getDelegateStatus(ctx).state, 'ok')
})

test('delegate status: unloading the Host resets the status to pending', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', makeSettings())

  const hostCtx = ctx.isolate('custom-subagents-host')
  await hostCtx.plugin(hostPlugin)
  assert.equal(getDelegateStatus(ctx).state, 'ok')

  hostCtx.registry.delete(hostPlugin)
  hostCtx.registry.delete(SubagentCatalogGateway)
  hostCtx.registry.delete({ name: delegateName, apply: applyDelegate, Config: DelegateConfig })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(getDelegateStatus(ctx).state, 'pending')
})

test('delegate status: parallel Hosts keep independent statuses (a healthy one cannot mask a degraded one)', async () => {
  // Context A's Delegate never gets its DSH services: its activation watchdog
  // must degrade it. Context B's Delegate activates normally. The two stores
  // must not interfere.
  const ctxA = new Context()
  await ctxA.plugin(() => {})
  ctxA.provide('settings', makeSettings())
  ctxA.plugin(
    { name: delegateName, apply: applyDelegate, Config: DelegateConfig },
    { activationTimeoutMs: 25 },
  )
  await new Promise((resolve) => setTimeout(resolve, 60))
  assert.equal(getDelegateStatus(ctxA).state, 'degraded')

  const ctxB = new Context()
  await ctxB.plugin(() => {})
  installBaseServices(ctxB)
  ctxB.provide('settings', makeSettings())
  ctxB.provide('subagentDefinitions', { list: () => [], get: () => undefined, watch: () => () => {}, blockNestedDelegation: false })
  await ctxB.plugin(
    { name: delegateName, apply: applyDelegate, Config: DelegateConfig },
    { activationTimeoutMs: 25 },
  )
  assert.equal(getDelegateStatus(ctxB).state, 'ok')

  assert.equal(getDelegateStatus(ctxA).state, 'degraded', 'healthy instance B must not mask degraded instance A')
  assert.equal(getDelegateStatus(ctxB).state, 'ok', 'degraded instance A must not poison healthy instance B')
})

test('delegate status: a dependency removed after a successful activation restarts the epoch watchdog', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  ctx.provide('settings', makeSettings())
  const catalog = {
    list: () => [],
    get: () => undefined,
    watch: () => () => {},
    blockNestedDelegation: false,
    replace: async () => {},
    close: () => {},
  }
  const offCatalog = ctx.provide('subagentDefinitions', catalog)
  await ctx.plugin(
    { name: delegateName, apply: applyDelegate, Config: DelegateConfig },
    { activationTimeoutMs: 25 },
  )
  assert.equal(getDelegateStatus(ctx).state, 'ok')

  // Remove the Catalog: the Delegate epoch tears down and must start a fresh
  // watchdog for the new pending epoch.
  offCatalog()
  await new Promise((resolve) => setTimeout(resolve, 60))
  assert.equal(getDelegateStatus(ctx).state, 'degraded', 'a re-pending epoch must degrade on timeout')

  // Re-provide the Catalog: the epoch activates and heals.
  ctx.provide('subagentDefinitions', catalog)
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(getDelegateStatus(ctx).state, 'ok')
})

test('delegate status: an activation failure inside the inject body is not reported as ok', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  ctx.provide('tools', { guard() { return () => {} }, restrict() { return () => {} }, schemas() { return [] } })
  ctx.provide('subagents', {
    registerProvider() { throw new Error('provider contract mismatch') },
    getProvider() {},
  })
  ctx.provide('llm', { async resolveModelInfo() { return {} } })
  ctx.provide('agents', { list() { return [] }, roots() { return [] } })
  ctx.provide('settings', makeSettings())
  ctx.provide('subagentDefinitions', { list: () => [], get: () => undefined, watch: () => () => {}, blockNestedDelegation: false })

  const fiber = ctx.plugin(
    { name: delegateName, apply: applyDelegate, Config: DelegateConfig },
    { activationTimeoutMs: 25 },
  )
  await fiber
  assert.notEqual(getDelegateStatus(ctx).state, 'ok', 'a failed activation must never report ok')
  await new Promise((resolve) => setTimeout(resolve, 60))
  assert.equal(getDelegateStatus(ctx).state, 'degraded', 'a failed activation must degrade on timeout')
})

test('delegate status: activation backfills agents that already exist in the registry', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  ctx.provide('tools', { guard() { return () => {} }, restrict() { return () => {} }, schemas() { return [] } })
  ctx.provide('subagents', { registerProvider() { return () => {} }, getProvider() {} })
  ctx.provide('llm', { async resolveModelInfo() { return {} } })
  ctx.provide('settings', makeSettings())
  ctx.provide('subagentDefinitions', { list: () => [], get: () => undefined, watch: () => () => {}, blockNestedDelegation: false })

  // The root agent is published BEFORE the Delegate activates: it must still
  // receive exactly one delegate_agent through the activation backfill.
  const { agent, registered } = makeAgentContext(ctx, 'agent-early')
  ctx.provide('agents', { list: () => [agent], roots: () => [agent] })
  await ctx.plugin(
    { name: delegateName, apply: applyDelegate, Config: DelegateConfig },
    { activationTimeoutMs: 25 },
  )
  await Promise.resolve()
  assert.deepEqual(registered, ['delegate_agent'])
  assert.equal(getDelegateStatus(ctx).state, 'ok')
})
