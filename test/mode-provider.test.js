import test from 'node:test'
import assert from 'node:assert/strict'
import { startModeRun, registerModeProviders } from '../lib/mode-provider.js'

function makeChild() {
  const records = { restrict: null, context: null, persona: null }
  const child = {
    id: 'child-id',
    options: { subagentDepth: 1 },
    session: {
      header: { id: 'child-id', delegationDepth: 1 },
      events: [],
      append(type, data) { this.events.push({ type, data, seq: this.events.length }) },
    },
    cancel() {},
    async whenIdle() {},
    followup(message) { records.followup = message },
  }
  const childCtx = {
    agent: child,
    get(name) { return name === 'agentPresets' ? this.agentPresets : undefined },
    agentPresets: {
      mounted: [],
      composed: [],
      async mount(ctx, id) { this.mounted.push([ctx, id]) },
      composeFrom(ctx, parentCtx) { this.composed.push([ctx, parentCtx]) },
    },
    systemPrompt: {
      context(value) { records.context = value },
      section(value) { records.persona = value },
    },
    tools: {
      restrict(filter) { records.restrict = filter },
      registered: [],
      register(definition) { this.registered.push(definition) },
    },
    on() { return () => {} },
  }
  return { child, childCtx, records }
}

function makeParent(options = {}) {
  const { child, childCtx, records } = makeChild()
  const created = []
  const parent = {
    id: 'parent-id',
    options: { provider: 'deepseek-official', model: 'deepseek-v4-pro' },
    session: {
      header: { id: 'parent-id', cwd: '/tmp', delegationDepth: 0 },
      events: [],
    },
    ctx: {
      get() { return undefined },
      tools: {
        schemas(scope) {
          return (options.visible ?? []).map((name) => ({ name }))
        },
        get(name) {
          return options.visible?.includes(name) ? { name, __fromParent: true } : undefined
        },
      },
      agents: {
        async create(input) {
          created.push(input)
          if (input.setup) await input.setup(childCtx)
          return { agent: child, async dispose() {} }
        },
      },
    },
  }
  return { parent, child, childCtx, records, created }
}

const baseRequest = (overrides = {}) => ({
  label: 'Specialist: task',
  prompt: [{ type: 'text', text: 'go' }],
  parent: null,
  signal: new AbortController().signal,
  persona: 'You are a specialist.',
  toolFilter: { allow: ['read'] },
  maxDepth: 3,
  agentPreset: 'standard',
  inheritTools: false,
  descriptor: { version: 2, mode: 'one-shot', provider: 'custom-spawn-code', label: 'x' },
  ...overrides,
})

test('inheritTools true mounts the selected mode and copies only ordinary parent tools', async () => {
  const env = makeParent({
    visible: ['read', 'bash', 'subagent', 'subagent_fork', 'delegate_agent', 'run_code'],
  })
  const request = baseRequest({
    parent: env.parent,
    inheritTools: true,
    toolFilter: { deny: ['subagent', 'subagent_fork', 'delegate_agent'] },
    agentPreset: 'code',
  })
  const run = await startModeRun(request)
  assert.equal(run.localAgent.id, 'child-id')
  assert.equal(env.records.restrict, null)
  assert.deepEqual(env.childCtx.tools.registered.map((definition) => definition.name), ['read', 'bash'])
})

test('inheritTools false mounts the selected mode, records it in meta, and restricts tools', async () => {
  const env = makeParent()
  const request = baseRequest({ parent: env.parent, agentPreset: 'code' })
  const run = await startModeRun(request)
  assert.equal(run.localAgent.id, 'child-id')
  assert.equal(env.childCtx.agentPresets.composed.length, 0)
  assert.equal(env.childCtx.agentPresets.mounted[0][1], 'code')
  assert.deepEqual(env.records.restrict, { allow: ['read'] })
  assert.equal(env.created[0].meta.agentPreset, 'code')
})

test('fork mode provider seeds completed parent turns', async () => {
  const env = makeParent()
  env.parent.session.events = [
    { type: 'turn/start', seq: 0 },
    { type: 'turn/end', seq: 1 },
  ]
  const registered = new Map()
  const dispose = registerModeProviders({
    subagents: {
      registerProvider(provider) { registered.set(provider.name, provider); return () => {} },
      getProvider(name) { return registered.get(name) },
    },
  })
  const provider = registered.get('custom-fork-cordis')
  assert.ok(provider)
  assert.equal(typeof dispose, 'function', 'registerModeProviders must return a disposer')
  const request = baseRequest({ parent: env.parent, agentPreset: 'cordis', inheritTools: false })
  const run = await provider.start(request)
  assert.equal(run.localAgent.id, 'child-id')
  assert.equal(env.created[0].seed.length, 2)
  assert.equal(env.created[0].meta.agentPreset, 'cordis')
})
