import test from 'node:test'
import assert from 'node:assert/strict'
import { apply as applyCatalog } from '../lib/index.js'
import { createDefinition } from '../lib/domain.js'

function makeSettings(initial = { definitions: [] }) {
  let current = initial
  let watcher
  const registrations = []
  const settings = {
    register(ns, schema, options) {
      let value = current
      try {
        value = schema(current)
        options?.validate?.(value)
      } catch (error) {
        value = { definitions: [] }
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
      }
      registrations.push({ ns, schema, options, scope })
      return scope
    },
    get() {},
  }
  return { settings, registrations, publish(next) { const found = registrations[0]; found && found.options?.validate?.(found.schema(next)); } }
}

function makeCtx(settings) {
  const provided = {}
  const ctx = {
    get(name) { return name === 'settings' ? settings : undefined },
    provide(name, value) { provided[name] = value },
    effect(fn) { ctx.dispose = fn() },
    logger: { warn() {} },
  }
  return { ctx, provided }
}

test('registers a versioned settings namespace and provides the shared catalog', () => {
  const { settings, registrations } = makeSettings()
  const { ctx, provided } = makeCtx(settings)
  applyCatalog(ctx)

  assert.equal(registrations.length, 1)
  assert.equal(String(registrations[0].ns), 'custom-subagents')
  assert.ok(provided.subagentDefinitions)
  assert.deepEqual(provided.subagentDefinitions.list(), [])
})

test('catalog reflects validated definitions and preserves stable ids', () => {
  const first = createDefinition({ name: 'A', description: 'a', systemPrompt: 'a' })
  const settings = makeSettings({ definitions: [first] })
  const { ctx, provided } = makeCtx(settings.settings)
  applyCatalog(ctx)
  assert.equal(provided.subagentDefinitions.list().length, 1)
  assert.equal(provided.subagentDefinitions.get(first.id).id, first.id)
})

test('duplicate visible names are rejected by the settings validator', () => {
  const first = createDefinition({ name: 'Reviewer', description: 'a', systemPrompt: 'a' })
  const second = createDefinition({ name: 'reviewer', description: 'b', systemPrompt: 'b' })
  const { settings, registrations } = makeSettings()
  const { ctx } = makeCtx(settings)
  applyCatalog(ctx)
  const { schema, options } = registrations[0]
  assert.throws(() => options.validate(schema({ definitions: [first, second] })))
})

test('catalog watchers receive subsequent catalog commits', () => {
  const first = createDefinition({ name: 'A', description: 'a', systemPrompt: 'a' })
  const { settings, registrations } = makeSettings()
  const { ctx, provided } = makeCtx(settings)
  applyCatalog(ctx)
  const seen = []
  provided.subagentDefinitions.watch((definitions) => seen.push(definitions.map((d) => d.name)))
  assert.deepEqual(seen, [[]])

  const scope = registrations[0].scope
  scope.commit({ definitions: [first] })
  assert.deepEqual(seen, [[], ['A']])
})

test('teardown closes the catalog and removes the watcher', () => {
  const { settings } = makeSettings()
  const { ctx, provided } = makeCtx(settings)
  applyCatalog(ctx)
  ctx.dispose()
  assert.throws(() => provided.subagentDefinitions.watch(() => {}))
})
