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
      return [{ ns: registrations[0]?.ns ?? 'custom-subagents', revision, value: current }]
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
  // First run seeds exactly the built-in Explorer preset.
  assert.equal(provided.subagentDefinitions.list().length, 1)
  assert.equal(provided.subagentDefinitions.list()[0].presetId, 'explorer')
})

test('catalog reflects validated definitions and preserves stable ids', async () => {
  const first = createDefinition({ name: 'A', description: 'a', systemPrompt: 'a' })
  const settings = makeSettings({ definitions: [first] })
  const { ctx, provided } = makeCtx(settings.settings)
  await applyCatalog(ctx)
  assert.equal(provided.subagentDefinitions.list().length, 2)
  assert.equal(provided.subagentDefinitions.get(first.id).id, first.id)
})

test('catalog keeps valid definitions when a neighboring entry is malformed', async () => {
  const valid = createDefinition({ name: 'Reviewer', description: 'a', systemPrompt: 'a' })
  const { settings, registrations } = makeSettings({
    definitions: [valid, { id: 'bad', name: 'Broken' }],
  })
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  assert.equal(provided.subagentDefinitions.list().length, 2)
  assert.equal(provided.subagentDefinitions.get(valid.id)?.name, 'Reviewer')
})

test('catalog excludes all definitions that share a colliding display name', async () => {
  const first = createDefinition({ name: 'Reviewer', description: 'a', systemPrompt: 'a' })
  const second = createDefinition({ name: 'reviewer', description: 'b', systemPrompt: 'b' })
  const { settings } = makeSettings({ definitions: [first, second] })
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  // Both user entries collide and are excluded; only the seeded Explorer stays.
  assert.equal(provided.subagentDefinitions.list().length, 1)
  assert.equal(provided.subagentDefinitions.list()[0].presetId, 'explorer')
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
  assert.deepEqual(seen, [['Explorer']])

  const scope = registrations[0].scope
  scope.commit({ definitions: [first] })
  assert.deepEqual(seen, [['Explorer'], ['A']])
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
  // Rejected before persistence: only the seeded Explorer remains.
  assert.equal(provided.subagentDefinitions.list().length, 1)
})

test('catalog replace rejects duplicate display names and leaves the prior catalog unchanged', async () => {
  const first = createDefinition({ name: 'Reviewer', description: 'a', systemPrompt: 'a' })
  const second = createDefinition({ name: 'reviewer', description: 'b', systemPrompt: 'b' })
  const { settings } = makeSettings({ definitions: [first] })
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  assert.equal(provided.subagentDefinitions.list().length, 2)
  await assert.rejects(
    () => provided.subagentDefinitions.replace([first, second], { expectedRevision: 0 }),
    CatalogValidationError,
  )
  assert.equal(provided.subagentDefinitions.list().length, 2)
})

test('catalog replace persists a validated catalog and returns the normalized snapshot', async () => {
  const first = createDefinition({ name: 'A', description: 'a', systemPrompt: 'a' })
  const { settings } = makeSettings()
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  // The candidate must carry the seeded preset back in; the revision moved
  // from 0 to 1 when seeding committed.
  const explorer = provided.subagentDefinitions.list()[0]
  const result = await provided.subagentDefinitions.replace([first, explorer], { expectedRevision: settings.revision() })
  assert.equal(result.definitions.length, 2)
  assert.equal(result.definitions[0].id, first.id)
  assert.equal(result.revision, 2)
  assert.equal(provided.subagentDefinitions.list().length, 2)
})

test('catalog replace rejects removing a present preset and leaves the catalog unchanged', async () => {
  const first = createDefinition({ name: 'A', description: 'a', systemPrompt: 'a' })
  const { settings } = makeSettings()
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  await assert.rejects(
    () => provided.subagentDefinitions.replace([first], { expectedRevision: settings.revision() }),
    (error) => error instanceof CatalogValidationError
      && /预置子 Agent「Explorer」不能删除，只能停用/.test(String(error.message)),
  )
  assert.equal(provided.subagentDefinitions.list().length, 1)
  assert.equal(provided.subagentDefinitions.list()[0].presetId, 'explorer')
})

test('catalog replace allows disabling a preset and deleting ordinary definitions', async () => {
  const first = createDefinition({ name: 'A', description: 'a', systemPrompt: 'a' })
  const { settings } = makeSettings({ definitions: [first] })
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  const explorer = provided.subagentDefinitions.list().find((definition) => definition.presetId === 'explorer')
  assert.equal(provided.subagentDefinitions.list().length, 2)

  // Disabling the preset is allowed; the entry stays with enabled: false.
  const disabled = await provided.subagentDefinitions.replace(
    [{ ...explorer, enabled: false }, first],
    { expectedRevision: settings.revision() },
  )
  assert.equal(disabled.definitions.find((definition) => definition.presetId === 'explorer').enabled, false)

  // Deleting only the ordinary definition is allowed; the preset remains.
  const trimmed = await provided.subagentDefinitions.replace(
    [explorer],
    { expectedRevision: settings.revision() },
  )
  assert.equal(trimmed.definitions.length, 1)
  assert.equal(trimmed.definitions[0].presetId, 'explorer')
})

test('preset seeding retries after a conflict and preserves a concurrent writer\u2019s content', async () => {
  const concurrent = createDefinition({ name: 'Concurrent', description: 'c', systemPrompt: 'c' })
  const { settings, registrations } = makeSettings()
  let calls = 0
  const originalUpdate = settings.update.bind(settings)
  settings.update = async (ns, patch, expectedRevision) => {
    calls += 1
    if (calls === 1) {
      // A concurrent writer landed content between our read and write.
      const value = settings.describe()[0].value
      registrations[0].scope.commit({ ...value, definitions: [...(value.definitions ?? []), concurrent] })
      throw new SettingsConflictError(ns, expectedRevision, expectedRevision + 1)
    }
    return originalUpdate(ns, patch, expectedRevision)
  }
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  assert.ok(calls >= 2)
  // The retry re-read the persisted state: the concurrent entry and the
  // seeded Explorer both live in the catalog.
  const names = provided.subagentDefinitions.list().map((definition) => definition.name).sort()
  assert.deepEqual(names, ['Concurrent', 'Explorer'])
})

test('preset seeding gives up after repeated conflicts without throwing', async () => {
  const warnings = []
  const { settings } = makeSettings()
  settings.update = async (ns, patch, expectedRevision) => {
    throw new SettingsConflictError(ns, expectedRevision, expectedRevision + 1)
  }
  const { ctx, provided } = makeCtx(settings)
  ctx.logger = { warn: (message) => warnings.push(message) }
  await applyCatalog(ctx)
  assert.equal(provided.subagentDefinitions.list().length, 0, 'uncommitted seeding leaves the catalog empty')
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /preset seeding did not commit/)
})

test('preset seeding defers when a user definition already owns the preset display name', async () => {
  const userExplorer = createDefinition({ name: 'Explorer', description: 'mine', systemPrompt: 'mine' })
  const { settings } = makeSettings({ definitions: [userExplorer] })
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  // The user's entry wins; no preset is seeded under the same name, so no
  // name-collision isolation can exile the user's definition.
  assert.equal(provided.subagentDefinitions.list().length, 1)
  assert.equal(provided.subagentDefinitions.list()[0].id, userExplorer.id)
  assert.equal(provided.subagentDefinitions.list()[0].presetId, undefined)

  // Restart over the same value: still stable, nothing re-seeded.
  const restarted = makeSettings({ ...settings.describe()[0].value }).settings
  const { ctx: ctx2, provided: provided2 } = makeCtx(restarted)
  await applyCatalog(ctx2)
  assert.equal(provided2.subagentDefinitions.list().length, 1)
  assert.equal(provided2.subagentDefinitions.list()[0].id, userExplorer.id)
})

test('preset seeding keeps invalid persisted entries in storage instead of purging them', async () => {
  const valid = createDefinition({ name: 'Valid', description: 'v', systemPrompt: 'v' })
  const broken = { id: 'broken', name: 'Broken' }
  const { settings } = makeSettings({ definitions: [valid, broken] })
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  // The active catalog decodes the valid entry plus the seeded Explorer.
  const names = provided.subagentDefinitions.list().map((definition) => definition.name).sort()
  assert.deepEqual(names, ['Explorer', 'Valid'])
  // Storage still holds the invalid entry: seeding appended, never rewrote.
  const stored = settings.describe()[0].value.definitions
  assert.equal(stored.length, 3)
  assert.ok(stored.some((definition) => definition.id === 'broken'))
})

test('catalog replace rejects stale revisions without mutating the catalog', async () => {
  const first = createDefinition({ name: 'A', description: 'a', systemPrompt: 'a' })
  const { settings } = makeSettings({ definitions: [first] })
  const { ctx, provided } = makeCtx(settings)
  await applyCatalog(ctx)
  const explorer = provided.subagentDefinitions.list().find((definition) => definition.presetId === 'explorer')
  await assert.rejects(
    () => provided.subagentDefinitions.replace([first, explorer], { expectedRevision: 99 }),
    SettingsConflictError,
  )
  assert.equal(provided.subagentDefinitions.list().length, 2)
})
