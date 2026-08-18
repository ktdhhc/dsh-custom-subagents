import { randomUUID } from 'node:crypto'
import z from '@deepseek-ai/schemastery'

/** Fixed recursion budget. Recursive delegation is never enabled implicitly. */
export const HARD_MAX_DEPTH = 3

export const CAPABILITY_IDS = [
  'read_files',
  'search_files',
  'edit_files',
  'run_commands',
  'web_search',
  'load_skills',
  'create_subagents',
]

/** Native tools that create or control subagents; never inherited implicitly. */
export const AGENT_CONTROL_TOOLS = Object.freeze([
  'delegate_agent',
  'subagent',
  'subagent_fork',
  'list_agents',
  'send_message',
  'interrupt_agent',
])

/** Retired capability ids accepted in persisted sections for forward compatibility. */
export const LEGACY_CAPABILITY_IDS = []

export const MODE_IDS = ['standard', 'code', 'cordis']
export const UNAVAILABLE_MODE_IDS = ['minimal']
export const DEFAULT_MODES = ['standard']
export const MODE_LABELS = Object.freeze({
  standard: 'Standard mode',
  code: 'PTC mode',
  cordis: 'Creative mode',
  minimal: 'Minimal mode',
})

export const CAPABILITY_LABELS = Object.freeze({
  read_files: 'Read files',
  search_files: 'Search files',
  edit_files: 'Edit files',
  run_commands: 'Run commands',
  web_search: 'Web search',
  load_skills: 'Skills',
  create_subagents: 'Create subagents',
})

export const CONTEXT_SOURCES = ['fresh', 'inherit']
export const DEFAULT_CONTEXT = 'fresh'
export const PARENT_MODEL = 'parent'

export const SETTINGS_NAMESPACE = 'custom-subagents'
export const DEFINITIONS_FIELD = 'definitions'

const CAPABILITIES_SCHEMA = z.transform(
  z.array(z.union([...CAPABILITY_IDS, ...LEGACY_CAPABILITY_IDS].map((id) => z.const(id)))).default([]),
  (capabilities) => [...new Set(capabilities.filter((id) => CAPABILITY_IDS.includes(id)))],
).default([])

const MODES_SCHEMA = z.transform(
  z.array(z.union([...MODE_IDS, ...UNAVAILABLE_MODE_IDS].map((id) => z.const(id)))).default(DEFAULT_MODES),
  (modes) => MODE_IDS.filter((id) => id === 'standard' || modes.includes(id)),
).default(DEFAULT_MODES)

export const SETTINGS_SCHEMA = z.object({
  schemaVersion: z.const(1).default(1),
  [DEFINITIONS_FIELD]: z.array(z.object({
    id: z.string().required().min(1),
    name: z.string().required().min(1).max(120),
    description: z.string().required().min(1).max(2000),
    systemPrompt: z.string().required().min(1).max(20000),
    model: z.union([
      z.object({ kind: z.const(PARENT_MODEL) }),
      z.object({
        kind: z.const('concrete'),
        provider: z.string().required().min(1),
        model: z.string().required().min(1),
      }),
    ]).default({ kind: PARENT_MODEL }),
    context: z.union([z.const('fresh'), z.const('inherit')]).default(DEFAULT_CONTEXT),
    capabilities: CAPABILITIES_SCHEMA,
    modes: MODES_SCHEMA,
    inheritTools: z.boolean().default(true),
  })).default([]),
})

/** Loose persisted envelope: settings may carry hand-edited or legacy entries. */
export const PERSISTED_SETTINGS_SCHEMA = z.object({
  schemaVersion: z.const(1).default(1),
  [DEFINITIONS_FIELD]: z.array(z.any()).default([]),
})

export class CatalogValidationError extends Error {
  constructor(message, options) {
    super(message, options)
    this.name = 'CatalogValidationError'
  }
}

export class CapabilityResolutionError extends Error {
  constructor(message, options) {
    super(message, options)
    this.name = 'CapabilityResolutionError'
  }
}

export class ModelValidationError extends Error {
  constructor(message, options) {
    super(message, options)
    this.name = 'ModelValidationError'
  }
}

/**
 * Deterministic raw-tool expansion for one user-facing capability.
 * Agent control tools are explicit-only: they never appear through inheritance.
 */
export function capabilityTools(capability, options = {}) {
  const platform = options.platform ?? process.platform
  switch (capability) {
    case 'read_files': return ['read']
    case 'search_files': return ['glob', 'grep']
    case 'edit_files': return ['write', 'edit']
    case 'run_commands': return [platform === 'win32' ? 'pwsh' : 'bash']
    case 'web_search': return ['web_search']
    case 'load_skills': return ['skill']
    case 'create_subagents': return [...AGENT_CONTROL_TOOLS.filter((name) => name !== 'delegate_agent')]
    default: throw new CapabilityResolutionError(`unknown tool capability: ${String(capability)}`)
  }
}

/** Deny agent-control tools that the parent can see when inheriting ordinary tools. */
export function resolveInheritedParentToolFilter(visibleToolNames) {
  const visible = new Set(visibleToolNames)
  const deny = AGENT_CONTROL_TOOLS.filter((name) => visible.has(name))
  if (deny.length === 0) return undefined
  return Object.freeze({ deny: Object.freeze([...deny]) })
}

/**
 * All-or-nothing resolution. The returned allow list is always a subset of
 * `visibleToolNames`; no silent partial degradation.
 */
export function resolveToolFilter(capabilities, visibleToolNames, options = {}) {
  const visible = new Set(visibleToolNames)
  const allow = []
  for (const capability of capabilities) {
    const names = capabilityTools(capability, options)
    for (const name of names) {
      if (!visible.has(name)) {
        throw new CapabilityResolutionError(
          `capability "${CAPABILITY_LABELS[capability] ?? capability}" requires tool "${name}", which is unavailable in this session`)
      }
      if (!allow.includes(name)) allow.push(name)
    }
  }
  return Object.freeze({ allow: Object.freeze([...allow]) })
}

export function assertKnownCapabilities(capabilities) {
  for (const capability of capabilities) {
    if (!CAPABILITY_IDS.includes(capability)) {
      throw new CatalogValidationError(`unknown tool capability: ${String(capability)}`)
    }
  }
}

export function normalizeCapabilities(value) {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new CatalogValidationError('capabilities must be an array')
  const unique = [...new Set(value.filter((id) => !LEGACY_CAPABILITY_IDS.includes(id)))]
  assertKnownCapabilities(unique)
  return unique
}

export function normalizeDefinitionInput(input, options = {}) {
  const source = input ?? {}
  const name = typeof source.name === 'string' ? source.name.trim() : ''
  const description = typeof source.description === 'string' ? source.description.trim() : ''
  const systemPrompt = typeof source.systemPrompt === 'string' ? source.systemPrompt : ''
  const context = source.context ?? DEFAULT_CONTEXT
  const model = source.model ?? { kind: PARENT_MODEL }
  const rawModes = source.modes === undefined ? DEFAULT_MODES : source.modes
  const rawInheritTools = source.inheritTools === undefined ? true : source.inheritTools

  const errors = []
  if (name.length === 0) errors.push('Name is required')
  if (name.length > 120) errors.push('Name must be at most 120 characters')
  if (description.length === 0) errors.push('Description is required')
  if (description.length > 2000) errors.push('Description must be at most 2000 characters')
  if (systemPrompt.trim().length === 0) errors.push('System prompt is required')
  if (systemPrompt.length > 20000) errors.push('System prompt must be at most 20000 characters')

  let normalizedModel
  if (model === PARENT_MODEL || (model && typeof model === 'object' && model.kind === PARENT_MODEL)) {
    normalizedModel = { kind: PARENT_MODEL }
  } else if (model && typeof model === 'object' && model.kind === 'concrete') {
    const provider = typeof model.provider === 'string' ? model.provider.trim() : ''
    const modelId = typeof model.model === 'string' ? model.model.trim() : ''
    if (provider.length === 0) errors.push('Model provider is required')
    if (modelId.length === 0) errors.push('Model is required')
    normalizedModel = { kind: 'concrete', provider, model: modelId }
  } else {
    errors.push('Model must be Parent Model or one configured model')
    normalizedModel = { kind: PARENT_MODEL }
  }

  if (!CONTEXT_SOURCES.includes(context)) errors.push('Context must be Fresh context or Inherit conversation')

  let modes = DEFAULT_MODES
  if (Array.isArray(rawModes)) {
    modes = MODE_IDS.filter((id) => id === 'standard' || rawModes.includes(id))
  } else {
    errors.push('Modes must be a list of Standard mode, PTC mode, or Creative mode')
  }

  if (typeof rawInheritTools !== 'boolean') errors.push('Inherit parent tools must be on or off')
  const inheritTools = rawInheritTools !== false

  let capabilities
  try {
    capabilities = normalizeCapabilities(source.capabilities)
  } catch (error) {
    errors.push(error.message)
    capabilities = []
  }

  const normalized = {
    ...(options.id !== undefined ? { id: options.id } : {}),
    name,
    description,
    systemPrompt,
    model: normalizedModel,
    context,
    capabilities,
    modes,
    inheritTools,
  }
  return { normalized, errors }
}

export function createDefinition(input) {
  const { normalized, errors } = normalizeDefinitionInput(input)
  if (errors.length > 0) throw new CatalogValidationError(errors.join('; '), { cause: errors })
  return { ...normalized, id: randomUUID() }
}

export function updateDefinition(current, input) {
  const { normalized, errors } = normalizeDefinitionInput(input, { id: current?.id })
  if (errors.length > 0) throw new CatalogValidationError(errors.join('; '), { cause: errors })
  return { ...current, ...normalized }
}

export function duplicateDefinition(current) {
  const base = current.name.replace(/\s+copy(?:\s+\d+)?$/i, '')
  const proposed = `${base} copy`
  const duplicate = { ...current, id: randomUUID(), name: proposed }
  return duplicate
}

/** Unique-name enforcement for a complete candidate catalog. */
export function assertUniqueDefinitionNames(definitions) {
  const seen = new Map()
  for (const definition of definitions) {
    const name = typeof definition?.name === 'string' ? definition.name.trim() : ''
    if (name.length === 0) continue
    const key = name.toLocaleLowerCase()
    if (seen.has(key)) {
      throw new CatalogValidationError(
        `duplicate subagent name "${name}" (${seen.get(key)} and ${definition.id ?? 'unsaved'})`)
    }
    seen.set(key, definition.id ?? 'unsaved')
  }
}

export function decodePersistedDefinition(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new CatalogValidationError('each subagent definition must be an object')
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (id.length === 0) throw new CatalogValidationError('definition id is required')
  const { normalized, errors } = normalizeDefinitionInput(raw, { id })
  if (errors.length > 0) {
    throw new CatalogValidationError(errors.join('; '), { cause: errors })
  }
  return { ...normalized, id }
}

/** Decode a persisted catalog, isolating invalid entries and ambiguous collisions. */
export function loadDefinitionCatalog(rawDefinitions, options = {}) {
  const logger = options.logger
  if (!Array.isArray(rawDefinitions)) {
    logger?.warn('custom-subagents: persisted definitions must be an array; using an empty catalog')
    return { definitions: [], invalid: [{ reason: 'definitions must be an array' }] }
  }

  const decoded = []
  const invalid = []
  for (const candidate of rawDefinitions) {
    try {
      decoded.push(decodePersistedDefinition(candidate))
    } catch (error) {
      invalid.push({ candidate, reason: String(error?.message ?? error) })
    }
  }

  const collidingIds = new Set()
  const nameOwners = new Map()
  const idCounts = new Map()
  for (const definition of decoded) {
    idCounts.set(definition.id, (idCounts.get(definition.id) ?? 0) + 1)
    const nameKey = definition.name.toLocaleLowerCase()
    const owners = nameOwners.get(nameKey) ?? []
    owners.push(definition.id)
    nameOwners.set(nameKey, owners)
  }
  for (const [id, count] of idCounts) {
    if (count > 1) collidingIds.add(id)
  }
  for (const [nameKey, owners] of nameOwners) {
    if (owners.length > 1) {
      for (const id of owners) collidingIds.add(id)
      logger?.warn(`custom-subagents: ignoring ${owners.length} definitions with colliding display name "${nameKey}"`)
    }
  }

  const definitions = decoded
    .filter((definition) => !collidingIds.has(definition.id))
    .map((definition) => Object.freeze({ ...definition }))

  for (const entry of invalid) {
    logger?.warn(`custom-subagents: ignoring invalid definition: ${entry.reason}`)
  }

  return { definitions, invalid, collidingIds: [...collidingIds] }
}

export function assertCatalogShape(value) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new CatalogValidationError('definitions must be an array')
  for (const definition of value) {
    if (definition === null || typeof definition !== 'object' || Array.isArray(definition)) {
      throw new CatalogValidationError('each subagent definition must be an object')
    }
  }
  return value
}

/** Case-insensitive duplicate check used by the client before writing. */
export function validateCatalogCandidate(definitions) {
  const list = assertCatalogShape(definitions)
  for (const definition of list) {
    if (!CONTEXT_SOURCES.includes(definition.context)) {
      throw new CatalogValidationError(`invalid context for "${definition.name ?? definition.id ?? 'unsaved'}"`)
    }
    assertKnownCapabilities(definition.capabilities ?? [])
  }
  assertUniqueDefinitionNames(list)
  return list
}

/** Deterministic name-and-description directory with enforced bounds. */
export function renderCatalogDirectory(definitions, options = {}) {
  const maxEntries = options.maxEntries ?? 20
  const maxTextBytes = options.maxTextBytes ?? 6000
  const sorted = [...definitions].sort((a, b) => a.name.localeCompare(b.name))
  const shown = sorted.slice(0, maxEntries)
  const format = options.formatDefinition
    ?? ((definition) => `- ${definition.id}: ${definition.name} — ${definition.description}`)
  const lines = []
  let bytes = 0
  for (const definition of shown) {
    const line = format(definition)
    const next = bytes + Buffer.byteLength(line, 'utf8') + (lines.length > 0 ? 1 : 0)
    if (lines.length > 0 && next > maxTextBytes) break
    lines.push(line)
    bytes = next
  }
  const truncated = lines.length < sorted.length || bytes >= maxTextBytes
  const suffix = truncated ? `\n(Showing ${lines.length} of ${sorted.length} definitions; unavailable entries are omitted.)` : ''
  return {
    text: lines.join('\n') + suffix,
    shownCount: lines.length,
    totalCount: sorted.length,
    truncated,
  }
}

/**
 * Validate a concrete model route against the live DSH model directory.
 * `resolveModel` is expected to reject when the adapter does not know the
 * provider/model pair.
 */
export async function assertUsableModel(model, resolveModel, signal) {
  if (model.kind === PARENT_MODEL) return undefined
  await resolveModel(model.provider, model.model, signal)
  return model
}

/** Immutable delegation snapshot for one definition and call-time mode. */
export function resolveDelegation(definition, options = {}) {
  const visibleToolNames = options.visibleToolNames ?? []
  const requestedMode = options.mode ?? 'standard'
  const modes = Array.isArray(definition.modes) ? definition.modes : DEFAULT_MODES
  if (!modes.includes(requestedMode)) {
    throw new CatalogValidationError(
      `mode "${MODE_LABELS[requestedMode] ?? requestedMode}" is not enabled for specialist "${definition.name}"`)
  }
  const inheritTools = definition.inheritTools !== false
  const toolFilter = inheritTools
    ? resolveInheritedParentToolFilter(visibleToolNames)
    : resolveToolFilter(definition.capabilities ?? [], visibleToolNames, {
      delegateToolName: options.delegateToolName,
    })
  const context = definition.context === 'inherit' ? 'fork' : 'spawn'
  // Mode is independent from tool inheritance. Standard mode can keep using
  // the native spawn/fork providers (which also preserves continuable
  // background support); non-standard modes always use the custom providers so
  // the selected mode is actually mounted even when tools are inherited.
  const provider = inheritTools && requestedMode === 'standard'
    ? context
    : `custom-${context}-${requestedMode}`
  return Object.freeze({
    definition,
    provider,
    toolFilter,
    maxDepth: HARD_MAX_DEPTH,
    persona: definition.systemPrompt,
    agentOptions: definition.model.kind === 'concrete'
      ? { provider: definition.model.provider, model: definition.model.model }
      : undefined,
    context: definition.context,
    mode: requestedMode,
    inheritTools,
  })
}
