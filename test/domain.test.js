import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFINITION_TOOL_TOKEN_IDS,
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
  isDefinitionEnabled,
  applyNestedDelegationPolicyToToolFilter,
  filterDelegationDefinitions,
  PRESET_DEFINITIONS,
  addMissingPresets,
  describeCatalog,
} from '../lib/domain.js'

const baseInput = () => ({
  name: 'Code Reviewer',
  description: 'Reviews pull requests for correctness and security.',
  systemPrompt: 'You are a careful code reviewer.',
  model: { kind: 'parent' },
  context: 'fresh',
  tools: ['read', 'glob', 'grep'],
})

test('creates a valid definition with a stable hidden id', () => {
  const first = createDefinition(baseInput())
  const second = createDefinition(baseInput())
  assert.match(first.id, /^[0-9a-f-]{36}$/)
  assert.notEqual(first.id, second.id)
  assert.equal(first.model.kind, 'parent')
  assert.deepEqual(first.tools, ['read', 'glob', 'grep'])
  assert.equal(first.enabled, true)
})

test('decodePersistedDefinition defaults missing enabled to true', () => {
  const raw = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Reviewer',
    description: 'Reviews code.',
    systemPrompt: 'You review code.',
    model: { kind: 'parent' },
    context: 'fresh',
    tools: ['read'],
    modes: ['standard'],
    inheritTools: false,
  }
  assert.equal(decodePersistedDefinition(raw).enabled, true)
})

test('isDefinitionEnabled treats missing and explicit false differently', () => {
  assert.equal(isDefinitionEnabled({ enabled: true }), true)
  assert.equal(isDefinitionEnabled({}), true)
  assert.equal(isDefinitionEnabled({ enabled: false }), false)
})

test('applyNestedDelegationPolicyToToolFilter removes creation tools when policy is on', () => {
  const filtered = applyNestedDelegationPolicyToToolFilter({
    allow: ['read', 'subagent', 'subagent_fork', 'list_agents'],
  }, true)
  assert.deepEqual(filtered.allow, ['read', 'list_agents'])
})

test('decodePersistedDefinition migrates legacy read_files capability to read tool token', () => {
  const raw = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Reviewer',
    description: 'Reviews code.',
    systemPrompt: 'You review code.',
    model: { kind: 'parent' },
    context: 'fresh',
    capabilities: ['read_files'],
    modes: ['standard'],
    inheritTools: false,
  }
  const decoded = decodePersistedDefinition(raw)
  assert.deepEqual(decoded.tools, ['read'])
  assert.equal(decoded.capabilities, undefined)
})

test('decodePersistedDefinition migrates legacy search_files capability to glob and grep tokens', () => {
  const raw = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Searcher',
    description: 'Searches code.',
    systemPrompt: 'You search code.',
    model: { kind: 'parent' },
    context: 'fresh',
    capabilities: ['search_files'],
    modes: ['standard'],
    inheritTools: false,
  }
  const decoded = decodePersistedDefinition(raw)
  assert.deepEqual(decoded.tools, ['glob', 'grep'])
})

test('normalizeDefinitionInput deduplicates mixed legacy capabilities and explicit tools', () => {
  const { normalized, errors } = normalizeDefinitionInput({
    ...baseInput(),
    tools: ['write'],
    capabilities: ['read_files', 'search_files'],
  })
  assert.deepEqual(errors, [])
  assert.deepEqual(normalized.tools, ['write', 'read', 'glob', 'grep'])
})

test('normalizeDefinitionInput trims display strings and validates required fields', () => {
  const { normalized, errors } = normalizeDefinitionInput({
    name: '  ',
    description: ' x ',
    systemPrompt: '   ',
    model: { kind: 'concrete', provider: '', model: 'm' },
    context: 'nonsense',
    tools: ['wat'],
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
  const filter = resolveToolFilter(['read', 'glob', 'grep'], [
    'read', 'glob', 'grep', 'bash', 'web_search',
  ])
  assert.deepEqual(filter.allow, ['read', 'glob', 'grep'])

  const combined = resolveToolFilter(['read', 'glob', 'grep', 'write', 'edit'], [
    'read', 'glob', 'grep', 'write', 'edit',
  ])
  assert.deepEqual(combined.allow, ['read', 'glob', 'grep', 'write', 'edit'])
})

test('resolveToolFilter fails all-or-nothing when any required tool is missing', () => {
  assert.throws(
    () => resolveToolFilter(['glob', 'grep'], ['read', 'glob']),
    CapabilityResolutionError)
})

test('unknown tool tokens and unknown internal tools fail loudly', () => {
  assert.throws(() => resolveToolFilter(['not_a_token'], ['x']), CapabilityResolutionError)
})

test('agent_control is no longer a grantable token (P2 retirement)', () => {
  assert.throws(() => resolveToolFilter(['agent_control'], [
    'subagent', 'subagent_fork', 'list_agents', 'send_message', 'interrupt_agent',
  ]), CapabilityResolutionError)
})

test('skill maps to the skill loader', () => {
  assert.equal(DEFINITION_TOOL_TOKEN_IDS.includes('skill'), true)
  const filter = resolveToolFilter(['skill'], ['skill'], { delegateToolName: 'delegate_agent' })
  assert.deepEqual(filter.allow, ['skill'])
  assert.throws(() => resolveToolFilter(['skill'], ['read']), CapabilityResolutionError)
})

test('shell maps deterministically by platform', () => {
  assert.deepEqual(resolveToolFilter(['shell'], ['bash'], { platform: 'linux' }).allow, ['bash'])
  assert.deepEqual(resolveToolFilter(['shell'], ['pwsh'], { platform: 'win32' }).allow, ['pwsh'])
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

test('settings schema drops legacy create_subagents and locks standard mode', () => {
  const value = SETTINGS_SCHEMA({ definitions: [{
    id: 'legacy',
    name: 'Legacy',
    description: 'd',
    systemPrompt: 's',
    capabilities: ['read_files', 'create_subagents'],
    modes: ['minimal', 'code'],
  }] })
  assert.deepEqual(value.definitions[0].tools, ['read'])
  assert.deepEqual(value.definitions[0].modes, ['standard', 'code'])
  assert.equal(value.definitions[0].inheritTools, true)
})

test('restricted tools mode never grants agent control tools from a definition', () => {
  const parentVisible = [
    'read', 'glob', 'grep', 'subagent', 'subagent_fork', 'list_agents', 'send_message', 'interrupt_agent',
  ]
  const leftover = decodePersistedDefinition({
    id: 'legacy-control',
    name: 'Legacy Control',
    description: 'd',
    systemPrompt: 's',
    inheritTools: false,
    tools: ['read', 'agent_control'],
  })
  assert.deepEqual(leftover.tools, ['read'])
  const resolved = resolveDelegation(leftover, { visibleToolNames: parentVisible })
  assert.deepEqual(resolved.toolFilter.allow, ['read'])
})

test('tool token and context vocabularies stay deliberately small', () => {
  assert.equal(DEFINITION_TOOL_TOKEN_IDS.length, 8)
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

test('decodePersistedDefinition keeps a known presetId and drops unknown preset values', () => {
  const base = { id: 'x', name: 'N', description: 'd', systemPrompt: 'p' }
  const known = decodePersistedDefinition({ ...base, presetId: 'explorer' })
  assert.equal(known.presetId, 'explorer')

  const unknown = decodePersistedDefinition({ ...base, presetId: 'self-made-id' })
  assert.equal(unknown.presetId, undefined)
})

test('addMissingPresets adds only absent presets and mints fresh ids', () => {
  const seeded = decodePersistedDefinition({ ...PRESET_DEFINITIONS[0], id: 'existing-explorer' })
  const empty = addMissingPresets([])
  assert.equal(empty.added.length, 1)
  assert.equal(empty.added[0].presetId, 'explorer')
  assert.ok(empty.added[0].id)
  assert.equal(empty.definitions.length, 1)

  const alreadySeeded = addMissingPresets([seeded])
  assert.deepEqual(alreadySeeded.added, [])
  assert.equal(alreadySeeded.definitions.length, 1)
  assert.equal(alreadySeeded.definitions[0].id, 'existing-explorer')
})

test('addMissingPresets skips a preset whose display name a user definition already uses', () => {
  const userExplorer = decodePersistedDefinition({
    id: 'user-entry', name: 'Explorer', description: 'd', systemPrompt: 'p',
  })
  const merged = addMissingPresets([userExplorer])
  assert.deepEqual(merged.added, [])
  assert.equal(merged.definitions.length, 1)
  assert.equal(merged.definitions[0].id, 'user-entry')
})

test('describeCatalog returns the revision and raw definitions of the settings entry', () => {
  const settings = {
    describe: () => [
      { ns: 'other-namespace', revision: 7, value: { definitions: [] } },
      { ns: 'custom-subagents', revision: 3, value: { definitions: [{ id: 'raw' }], blockNestedDelegation: true } },
    ],
  }
  assert.deepEqual(describeCatalog(settings), { revision: 3, definitions: [{ id: 'raw' }] })
  assert.deepEqual(describeCatalog({ describe: () => [] }), { revision: 0, definitions: [] })
})
