import test from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import { apply as applyDelegate } from '../lib/delegate.js'

/**
 * Spec 04-02 seam: per-agent eligibility for `delegate_agent`.
 *
 * The unified rule is `canCreate(depth, policy) = depth === 0 ||
 * (!blockNestedDelegation && depth < HARD_MAX_DEPTH)`. This file mounts the
 * real Delegate plugin (with fake DSH services and a policy-mutable fake
 * catalog) and drives `agent/created` / catalog changes on the root context,
 * observing which agents actually get a scoped `delegate_agent`.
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

function makeCatalog(initialPolicy = false) {
  let policy = initialPolicy
  let current = [definition()]
  let listener
  const catalog = {
    get blockNestedDelegation() {
      return policy
    },
    list: () => current,
    get(id) {
      return current.find((entry) => entry.id === id)
    },
    watch(fn) {
      listener = fn
      fn()
      return () => { listener = undefined }
    },
  }
  return {
    catalog,
    setPolicy(next) {
      policy = next
      listener?.()
    },
    rename(name) {
      current = [{ ...current[0], name }]
      listener?.()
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
    start() { throw new Error('not used in eligibility tests') },
    startContinuable() { throw new Error('not used in eligibility tests') },
  })
  ctx.provide('llm', {
    async resolveModelInfo() { return {} },
  })
  ctx.provide('agents', {
    list() { return [] },
    roots() { return [] },
  })
}

function makeAgentContext(rootCtx, id, depth = 0) {
  const registered = []
  const agentCtx = rootCtx.isolate('tools')
  agentCtx.visible = ['read', 'web_search']
  agentCtx.provide('tools', {
    register(def) {
      registered.push(def)
      let done = false
      return () => {
        if (!done) {
          const index = registered.indexOf(def)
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

const delegatePlugin = { apply: applyDelegate }

test('04-02: policy off — depths 0/1/2 register delegate_agent, depth 3 does not', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  const { catalog } = makeCatalog(false)
  ctx.provide('subagentDefinitions', catalog)
  await ctx.plugin(delegatePlugin)

  for (const [depth, expected] of [[0, true], [1, true], [2, true], [3, false]]) {
    const { agent, registered } = makeAgentContext(ctx, `agent-${depth}`, depth)
    ctx.emit('agent/created', { agent })
    assert.deepEqual(registered.map((entry) => entry.name), expected ? ['delegate_agent'] : [], `depth ${depth}`)
  }
})

test('04-02: policy on — only the root agent registers delegate_agent', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  const { catalog } = makeCatalog(true)
  ctx.provide('subagentDefinitions', catalog)
  await ctx.plugin(delegatePlugin)

  for (const [depth, expected] of [[0, true], [1, false], [2, false], [3, false]]) {
    const { agent, registered } = makeAgentContext(ctx, `agent-${depth}`, depth)
    ctx.emit('agent/created', { agent })
    assert.deepEqual(registered.map((entry) => entry.name), expected ? ['delegate_agent'] : [], `depth ${depth}`)
  }
})

test('04-02: switching policy off→on removes the tool from an online depth-1 agent', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  const { catalog, setPolicy } = makeCatalog(false)
  ctx.provide('subagentDefinitions', catalog)
  await ctx.plugin(delegatePlugin)

  const { agent, registered } = makeAgentContext(ctx, 'agent-1', 1)
  ctx.emit('agent/created', { agent })
  assert.deepEqual(registered.map((entry) => entry.name), ['delegate_agent'])

  setPolicy(true)
  assert.deepEqual(registered.map((entry) => entry.name), [])
})

test('04-02: switching policy on→off adds the tool to an online depth-1 agent', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  const { catalog, setPolicy } = makeCatalog(true)
  ctx.provide('subagentDefinitions', catalog)
  await ctx.plugin(delegatePlugin)

  const { agent, registered } = makeAgentContext(ctx, 'agent-1', 1)
  ctx.emit('agent/created', { agent })
  assert.deepEqual(registered.map((entry) => entry.name), [])

  setPolicy(false)
  assert.deepEqual(registered.map((entry) => entry.name), ['delegate_agent'])
})

test('04-02: a catalog change replaces the registered schema (signature covers all facts)', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  installBaseServices(ctx)
  const { catalog, rename } = makeCatalog(false)
  ctx.provide('subagentDefinitions', catalog)
  await ctx.plugin(delegatePlugin)

  const { agent, registered } = makeAgentContext(ctx, 'agent-0', 0)
  ctx.emit('agent/created', { agent })
  assert.equal(registered.length, 1)
  assert.match(registered[0].description, /Researcher/)

  rename('Fact Checker')
  assert.equal(registered.length, 1, 'exactly one registration survives the refresh')
  assert.match(registered[0].description, /Fact Checker/, 'the refreshed schema reflects the new name')
})
