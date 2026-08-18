import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CAPABILITY_IDS,
  CONTEXT_SOURCES,
  HARD_MAX_DEPTH,
  SETTINGS_SCHEMA,
  CatalogValidationError,
  CapabilityResolutionError,
  createDefinition,
  updateDefinition,
  duplicateDefinition,
  normalizeDefinitionInput,
  assertUniqueDefinitionNames,
  AGENT_CONTROL_TOOLS,
  resolveInheritedParentToolFilter,
  resolveDelegation,
  resolveToolFilter,
  loadDefinitionCatalog,
  decodePersistedDefinition,
  PERSISTED_SETTINGS_SCHEMA,
  renderCatalogDirectory,
} from '../lib/domain.js'

const baseInput = () => ({
  name: 'Code Reviewer',
  description: 'Reviews pull requests for correctness and security.',
  systemPrompt: 'You are a careful code reviewer.',
  model: { kind: 'parent' },
  context: 'fresh',
  capabilities: ['read_files', 'search_files'],
})

test('creates a valid definition with a stable hidden id', () => {
  const first = createDefinition(baseInput())
  const second = createDefinition(baseInput())
  assert.match(first.id, /^[0-9a-f-]{36}$/)
  assert.notEqual(first.id, second.id)
  assert.equal(first.model.kind, 'parent')
  assert.deepEqual(first.capabilities, ['read_files', 'search_files'])
})

test('normalizeDefinitionInput trims display strings and validates required fields', () => {
  const { normalized, errors } = normalizeDefinitionInput({
    name: '  ',
    description: ' x ',
    systemPrompt: '   ',
    model: { kind: 'concrete', provider: '', model: 'm' },
    context: 'nonsense',
    capabilities: ['wat'],
  })
  assert.ok(errors.length >= 5)
  assert.equal(normalized.name, '')
})

test('updateDefinition preserves the hidden identity', () => {
  const created = createDefinition(baseInput())
  const updated = updateDefinition(created, { ...baseInput(), name: 'Security Reviewer' })
  assert.equal(updated.id, created.id)
  assert.equal(updated.name, 'Security Reviewer')
})

test('duplicateDefinition mints a new identity and proposes a non-conflicting name', () => {
  const created = createDefinition({ ...baseInput(), name: 'Reviewer' })
  const copy = duplicateDefinition(created)
  assert.notEqual(copy.id, created.id)
  assert.equal(copy.name, 'Reviewer copy')
})

test('duplicate visible names are rejected case-insensitively', () => {
  const first = createDefinition(baseInput())
  const second = createDefinition({ ...baseInput(), name: 'code reviewer' })
  assert.throws(() => assertUniqueDefinitionNames([first, second]), CatalogValidationError)
})

test('resolveToolFilter is deterministic, deduplicates, and never grants absent tools', () => {
  const filter = resolveToolFilter(['read_files', 'search_files'], [
    'read', 'glob', 'grep', 'bash', 'web_search',
  ])
  assert.deepEqual(filter.allow, ['read', 'glob', 'grep'])

  const combined = resolveToolFilter(['read_files', 'search_files', 'edit_files'], [
    'read', 'glob', 'grep', 'write', 'edit',
  ])
  assert.deepEqual(combined.allow, ['read', 'glob', 'grep', 'write', 'edit'])
})

test('resolveToolFilter fails all-or-nothing when any required tool is missing', () => {
  assert.throws(
    () => resolveToolFilter(['search_files'], ['read', 'glob']),
    CapabilityResolutionError)
})

test('unknown capabilities and unknown internal tools fail loudly', () => {
  assert.throws(() => resolveToolFilter(['not_a_capability'], ['x']), CapabilityResolutionError)
})

test('Create subagents maps to native agent control tools when they are visible', () => {
  assert.equal(CAPABILITY_IDS.includes('create_subagents'), true)
  const visible = [
    'subagent', 'subagent_fork', 'list_agents', 'send_message', 'interrupt_agent',
  ]
  const filter = resolveToolFilter(['create_subagents'], visible)
  assert.deepEqual(filter.allow, visible)
})

test('Create subagents fails all-or-nothing when any agent control tool is missing', () => {
  assert.throws(
    () => resolveToolFilter(['create_subagents'], ['subagent', 'subagent_fork']),
    CapabilityResolutionError)
})

test('Skills maps to the skill loader', () => {
  assert.equal(CAPABILITY_IDS.includes('load_skills'), true)
  const filter = resolveToolFilter(['load_skills'], ['skill'], { delegateToolName: 'delegate_agent' })
  assert.deepEqual(filter.allow, ['skill'])
  assert.throws(() => resolveToolFilter(['load_skills'], ['read']), CapabilityResolutionError)
})

test('run commands maps deterministically by platform', () => {
  assert.deepEqual(resolveToolFilter(['run_commands'], ['bash'], { platform: 'linux' }).allow, ['bash'])
  assert.deepEqual(resolveToolFilter(['run_commands'], ['pwsh'], { platform: 'win32' }).allow, ['pwsh'])
})

test('inherit-parent tool access denies agent control tools present on the parent', () => {
  const parentVisible = [
    'read', 'glob', 'grep', 'bash', 'subagent', 'subagent_fork', 'delegate_agent', 'list_agents',
  ]
  const filter = resolveInheritedParentToolFilter(parentVisible)
  assert.deepEqual([...filter.deny].sort(), [
    'delegate_agent', 'list_agents', 'subagent', 'subagent_fork',
  ].sort())
})

test('inherit-parent tool access omits a filter when no agent control tools are visible', () => {
  assert.equal(resolveInheritedParentToolFilter(['read', 'glob']), undefined)
})

test('resolveDelegation snapshots persona, provider, tool filter, mode, and hard depth', () => {
  const inherited = createDefinition(baseInput())
  const parentVisible = ['read', 'glob', 'grep', 'subagent', 'subagent_fork', 'delegate_agent']
  const resolved = resolveDelegation(inherited, {
    visibleToolNames: parentVisible,
  })
  assert.equal(resolved.provider, 'spawn')
  assert.equal(resolved.maxDepth, HARD_MAX_DEPTH)
  assert.equal(resolved.persona, inherited.systemPrompt)
  assert.equal(resolved.agentOptions, undefined)
  assert.ok(resolved.toolFilter)
  assert.deepEqual([...resolved.toolFilter.deny].sort(), [
    'delegate_agent', 'subagent', 'subagent_fork',
  ].sort())
  assert.equal(resolved.mode, 'standard')
  assert.equal(resolved.inheritTools, true)

  const restricted = createDefinition({ ...baseInput(), inheritTools: false })
  const filtered = resolveDelegation(restricted, {
    visibleToolNames: ['read', 'glob', 'grep'],
  })
  assert.deepEqual(filtered.toolFilter.allow, ['read', 'glob', 'grep'])
  assert.equal(filtered.provider, 'custom-spawn-standard')

  const inheritedRestricted = resolveDelegation({ ...restricted, context: 'inherit' }, {
    visibleToolNames: ['read', 'glob', 'grep'],
  })
  assert.equal(inheritedRestricted.provider, 'custom-fork-standard')

  const ptc = createDefinition({ ...baseInput(), inheritTools: false, modes: ['standard', 'code'] })
  assert.equal(resolveDelegation(ptc, { visibleToolNames: ['read', 'glob', 'grep'], mode: 'code' }).provider, 'custom-spawn-code')
  assert.throws(
    () => resolveDelegation(ptc, { visibleToolNames: ['read', 'glob', 'grep'], mode: 'cordis' }),
    CatalogValidationError)

  const inheritedPtc = createDefinition({ ...baseInput(), inheritTools: true, modes: ['standard', 'code'] })
  const inheritedCode = resolveDelegation(inheritedPtc, {
    visibleToolNames: [...parentVisible, 'run_code'],
    mode: 'code',
  })
  assert.equal(inheritedCode.provider, 'custom-spawn-code')
  assert.ok(inheritedCode.toolFilter)
  assert.deepEqual([...inheritedCode.toolFilter.deny].sort(), [
    'delegate_agent', 'subagent', 'subagent_fork',
  ].sort())
  assert.equal(inheritedCode.mode, 'code')

  const concrete = resolveDelegation({
    ...restricted,
    model: { kind: 'concrete', provider: 'deepseek-official', model: 'deepseek-v4-pro' },
  }, { visibleToolNames: ['read', 'glob', 'grep'] })
  assert.deepEqual(concrete.agentOptions, { provider: 'deepseek-official', model: 'deepseek-v4-pro' })
})

test('settings schema is versioned and defaults to an empty catalog', () => {
  const value = SETTINGS_SCHEMA({})
  assert.equal(value.schemaVersion, 1)
  assert.deepEqual(value.definitions, [])
})

test('settings schema migrates legacy create_subagents and locks standard mode', () => {
  const value = SETTINGS_SCHEMA({ definitions: [{
    id: 'legacy',
    name: 'Legacy',
    description: 'd',
    systemPrompt: 's',
    capabilities: ['read_files', 'create_subagents'],
    modes: ['minimal', 'code'],
  }] })
  assert.deepEqual(value.definitions[0].capabilities, ['read_files', 'create_subagents'])
  assert.deepEqual(value.definitions[0].modes, ['standard', 'code'])
  assert.equal(value.definitions[0].inheritTools, true)
})

test('restricted capabilities mode grants agent control tools only with Create subagents', () => {
  const parentVisible = [
    'read', 'glob', 'grep', 'subagent', 'subagent_fork', 'list_agents', 'send_message', 'interrupt_agent',
  ]
  const without = resolveDelegation(
    createDefinition({ ...baseInput(), inheritTools: false, capabilities: ['read_files'] }),
    { visibleToolNames: parentVisible },
  )
  assert.deepEqual(without.toolFilter.allow, ['read'])

  const withCreate = resolveDelegation(
    createDefinition({ ...baseInput(), inheritTools: false, capabilities: ['read_files', 'create_subagents'] }),
    { visibleToolNames: parentVisible },
  )
  assert.deepEqual(withCreate.toolFilter.allow, [
    'read', 'subagent', 'subagent_fork', 'list_agents', 'send_message', 'interrupt_agent',
  ])
})

test('capability and context vocabularies stay deliberately small', () => {
  assert.equal(CAPABILITY_IDS.length, 7)
  assert.deepEqual(CONTEXT_SOURCES, ['fresh', 'inherit'])
})

test('loadDefinitionCatalog keeps valid definitions and drops malformed neighbors', () => {
  const valid = createDefinition({ name: 'Reviewer', description: 'a', systemPrompt: 'a' })
  const loaded = loadDefinitionCatalog([valid, { id: 'bad', name: 'Broken' }])
  assert.equal(loaded.definitions.length, 1)
  assert.equal(loaded.definitions[0].id, valid.id)
  assert.equal(loaded.invalid.length, 1)
})

test('loadDefinitionCatalog excludes every definition involved in a name collision', () => {
  const first = createDefinition({ name: 'Reviewer', description: 'a', systemPrompt: 'a' })
  const second = createDefinition({ name: 'reviewer', description: 'b', systemPrompt: 'b' })
  const loaded = loadDefinitionCatalog([first, second])
  assert.equal(loaded.definitions.length, 0)
  assert.equal(loaded.collidingIds.length, 2)
})

test('persisted settings schema accepts unknown definition shapes', () => {
  const value = PERSISTED_SETTINGS_SCHEMA({ definitions: [{ id: 'x', name: 'Broken' }] })
  assert.equal(value.definitions.length, 1)
})

test('renderCatalogDirectory is deterministic, bounded, and reports truncation', () => {
  const definitions = Array.from({ length: 30 }, (_, i) => ({
    id: `id-${String(i).padStart(2, '0')}`,
    name: `Specialist ${String(i).padStart(2, '0')}`,
    description: 'does one thing well',
  })).reverse()

  const bounded = renderCatalogDirectory(definitions, { maxEntries: 5, maxTextBytes: 10000 })
  assert.equal(bounded.shownCount, 5)
  assert.equal(bounded.totalCount, 30)
  assert.equal(bounded.truncated, true)
  assert.match(bounded.text, /Showing 5 of 30/)

  const byteBounded = renderCatalogDirectory(definitions, { maxEntries: 30, maxTextBytes: 80 })
  assert.ok(byteBounded.shownCount < 30)
  assert.match(byteBounded.text, /Showing \d+ of 30/)
})

test('renderCatalogDirectory ordering is name-sorted', () => {
  const dir = renderCatalogDirectory([
    { id: 'b', name: 'Zeta', description: 'z' },
    { id: 'a', name: 'Alpha', description: 'a' },
  ])
  assert.ok(dir.text.indexOf('Alpha') < dir.text.indexOf('Zeta'))
})
