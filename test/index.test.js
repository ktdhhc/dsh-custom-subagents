import test from 'node:test'
import assert from 'node:assert/strict'
import { SettingsConflictError } from '@deepseek-ai/dsh-settings'
import { apply as applyCatalog } from '../lib/index.js'
import { CatalogValidationError, createDefinition } from '../lib/domain.js'

function makeSettings(initial = { definitions: [] }) {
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
      } catch (error) {
        value = { schemaVersion: 1, definitions: [] }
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
      if (expectedRevision !== undefined && expectedRevision !== revision) {
        throw new SettingsConflictError(ns, expectedRevision, revision)
      }
      current = registrations[0].schema({ ...current, ...patch })
      revision += 1
      registrations[0].scope.commit(current)
    },
    revision: () => revision,
    describe() {
      return [{ ns: registrations[0]?.ns ?? 'custom-subagents', revision }]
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
    plugin: async () => {},
  }
  return { ctx, provided }
}

test('registers a versioned settings namespace and provides the shared catalog', async () => {
  const { settings, registrations } = makeSettings()
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)

  assert.equal(registrations.length, 1)
  assert.equal(String(registrations[0].ns), 'custom-subagents')
  assert.ok(provided.subagentDefinitions)
  assert.deepEqual(provided.subagentDefinitions.list(), [])
})

test('catalog reflects validated definitions and preserves stable ids', async () => {
  const first = createDefinition({ name: 'A', description: 'a', systemPrompt: 'a' })
  const settings = makeSettings({ definitions: [first] })
  const { ctx, provided } = makeCtx(settings.settings)
  await applyCatalog(ctx)
  assert.equal(provided.subagentDefinitions.list().length, 1)
  assert.equal(provided.subagentDefinitions.get(first.id).id, first.id)
})

test('catalog keeps valid definitions when a neighboring entry is malformed', async () => {
  const valid = createDefinition({ name: 'Reviewer', description: 'a', systemPrompt: 'a' })
  const { settings, registrations } = makeSettings({
    definitions: [valid, { id: 'bad', name: 'Broken' }],
  })
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  assert.equal(provided.subagentDefinitions.list().length, 1)
  assert.equal(provided.subagentDefinitions.get(valid.id)?.name, 'Reviewer')
})

test('catalog excludes all definitions that share a colliding display name', async () => {
  const first = createDefinition({ name: 'Reviewer', description: 'a', systemPrompt: 'a' })
  const second = createDefinition({ name: 'reviewer', description: 'b', systemPrompt: 'b' })
  const { settings } = makeSettings({ definitions: [first, second] })
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  assert.equal(provided.subagentDefinitions.list().length, 0)
})

test('settings registration accepts duplicate display names and lets the catalog isolate them', async () => {
  const first = createDefinition({ name: 'Reviewer', description: 'a', systemPrompt: 'a' })
  const second = createDefinition({ name: 'reviewer', description: 'b', systemPrompt: 'b' })
  const { settings, registrations } = makeSettings()
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  const { schema } = registrations[0]
  assert.doesNotThrow(() => schema({ definitions: [first, second] }))
  registrations[0].scope.commit({ definitions: [first, second] })
  assert.equal(provided.subagentDefinitions.list().length, 0)
})

test('catalog watchers receive subsequent catalog commits', async () => {
  const first = createDefinition({ name: 'A', description: 'a', systemPrompt: 'a' })
  const { settings, registrations } = makeSettings()
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  const seen = []
  provided.subagentDefinitions.watch((definitions) => seen.push(definitions.map((d) => d.name)))
  assert.deepEqual(seen, [[]])

  const scope = registrations[0].scope
  scope.commit({ definitions: [first] })
  assert.deepEqual(seen, [[], ['A']])
})

test('teardown closes the catalog and removes the watcher', async () => {
  const { settings } = makeSettings()
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  ctx.dispose()
  assert.throws(() => provided.subagentDefinitions.watch(() => {}))
})

test('catalog replace validates the whole candidate catalog before persistence', async () => {
  const valid = createDefinition({ name: 'Reviewer', description: 'a', systemPrompt: 'a' })
  const { settings } = makeSettings()
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  await assert.rejects(
    () => provided.subagentDefinitions.replace([valid, { id: 'bad', name: 'Broken' }], { expectedRevision: 0 }),
    CatalogValidationError,
  )
  assert.equal(provided.subagentDefinitions.list().length, 0)
})

test('catalog replace rejects duplicate display names and leaves the prior catalog unchanged', async () => {
  const first = createDefinition({ name: 'Reviewer', description: 'a', systemPrompt: 'a' })
  const second = createDefinition({ name: 'reviewer', description: 'b', systemPrompt: 'b' })
  const { settings } = makeSettings({ definitions: [first] })
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  assert.equal(provided.subagentDefinitions.list().length, 1)
  await assert.rejects(
    () => provided.subagentDefinitions.replace([first, second], { expectedRevision: 0 }),
    CatalogValidationError,
  )
  assert.equal(provided.subagentDefinitions.list().length, 1)
})

test('catalog replace persists a validated catalog and returns the normalized snapshot', async () => {
  const first = createDefinition({ name: 'A', description: 'a', systemPrompt: 'a' })
  const { settings } = makeSettings()
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  const result = await provided.subagentDefinitions.replace([first], { expectedRevision: 0 })
  assert.equal(result.definitions.length, 1)
  assert.equal(result.definitions[0].id, first.id)
  assert.equal(result.revision, 1)
  assert.equal(provided.subagentDefinitions.list().length, 1)
})

test('catalog replace rejects stale revisions without mutating the catalog', async () => {
  const first = createDefinition({ name: 'A', description: 'a', systemPrompt: 'a' })
  const { settings } = makeSettings({ definitions: [first] })
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  await assert.rejects(
    () => provided.subagentDefinitions.replace([first], { expectedRevision: 99 }),
    SettingsConflictError,
  )
  assert.equal(provided.subagentDefinitions.list().length, 1)
})
