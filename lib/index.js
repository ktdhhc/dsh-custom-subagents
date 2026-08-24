import z from '@deepseek-ai/schemastery'
import { settingsNamespace } from '@deepseek-ai/dsh-settings'
import SubagentCatalogGateway from './catalog-gateway.js'
import { apply as applyDelegate, Config as DelegateConfig, name as delegateName } from './delegate.js'
import {
  PERSISTED_SETTINGS_SCHEMA,
  SETTINGS_NAMESPACE,
  DEFINITIONS_FIELD,
  BLOCK_NESTED_DELEGATION_FIELD,
  loadDefinitionCatalog,
  validateCatalogCandidate,
  filterDelegationDefinitions,
  isDefinitionEnabled,
  addMissingPresets,
  assertPresetsRetained,
  describeCatalog,
  NESTED_DELEGATION_CREATION_TOOLS,
  NESTED_DELEGATION_GUARD_MESSAGE,
} from './domain.js'

export const name = 'custom-subagents'
export const inject = ['settings']

export const Config = z.object({})

export function createDefinitionCatalog(ctx, scope, settingsProvider) {
  const listeners = new Set()
  let current = []
  let blockNestedDelegation = false
  let closed = false

  const commit = (next) => {
    blockNestedDelegation = next?.[BLOCK_NESTED_DELEGATION_FIELD] === true
    const { definitions } = loadDefinitionCatalog(next?.[DEFINITIONS_FIELD], { logger: ctx.logger })
    current = definitions
    for (const listener of [...listeners]) {
      try {
        listener(current)
      } catch (error) {
        ctx.logger?.warn(`custom-subagents: catalog listener failed: ${String(error?.message ?? error)}`)
      }
    }
  }

  commit(scope.get())
  const disposeWatch = scope.watch((next) => commit(next))

  const catalog = {
    get definitions() {
      return current
    },
    list() {
      return current
    },
    get(id) {
      return current.find((definition) => definition.id === id)
    },
    get blockNestedDelegation() {
      return blockNestedDelegation
    },
    watch(listener) {
      if (closed) throw new Error('custom-subagents: catalog is closed')
      listeners.add(listener)
      listener(current)
      return () => {
        listeners.delete(listener)
      }
    },
    async replace(definitions, options = {}) {
      if (closed) throw new Error('custom-subagents: catalog is closed')
      const validated = validateCatalogCandidate(definitions)
      assertPresetsRetained(current, validated)
      const payload = validated.map((definition) => ({ ...definition }))
      await settingsProvider.update(
        settingsNamespace(SETTINGS_NAMESPACE),
        { [DEFINITIONS_FIELD]: payload },
        options.expectedRevision,
      )
      return { definitions: current, revision: describeCatalog(settingsProvider).revision }
    },
    close() {
      if (closed) return
      closed = true
      listeners.clear()
      disposeWatch()
    },
  }
  return catalog
}

/**
 * Seed any preset missing from persisted storage (first run or tampered
 * storage). Presets are never removed through the catalog write path, so
 * "missing" implies seeding has not committed yet. Each attempt re-reads the
 * persisted definitions and appends only the absent presets, so a concurrent
 * writer's content and any invalid entries already in storage survive; the
 * settings revision guards the read-modify-write against races.
 */
async function seedMissingPresets(ctx, settings) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const persisted = describeCatalog(settings)
    const merged = addMissingPresets(persisted.definitions)
    if (merged.added.length === 0) return
    try {
      await settings.update(
        settingsNamespace(SETTINGS_NAMESPACE),
        { [DEFINITIONS_FIELD]: merged.definitions.map((definition) => ({ ...definition })) },
        persisted.revision,
      )
      return
    } catch (error) {
      if (error?.code !== 'SETTINGS_CONFLICT') throw error
    }
  }
  ctx.logger?.warn('custom-subagents: preset seeding did not commit after 3 attempts')
}

export async function apply(ctx) {
  const settings = ctx.get('settings')
  if (!settings) throw new Error('custom-subagents requires ctx.settings')

  const scope = settings.register(settingsNamespace(SETTINGS_NAMESPACE), PERSISTED_SETTINGS_SCHEMA, {
    applies: 'live',
  })

  const catalog = createDefinitionCatalog(ctx, scope, settings)
  await seedMissingPresets(ctx, settings)
  ctx.provide('subagentDefinitions', catalog)
  ctx.effect(() => catalog.close, 'custom-subagents: definition catalog teardown')
  await ctx.plugin(SubagentCatalogGateway)
  // The Delegate is a Host responsibility: the official bundle patch mounts
  // only this plugin, so the per-agent delegate_agent must be activated here
  // rather than through a dedicated Agent Preset. The Delegate's own
  // `ctx.inject` waits for the tool/subagent/LLM registries and the Catalog,
  // then observes every published Agent and registers a scoped tool per
  // eligible Agent, with exact disposers for teardown and HMR.
  await ctx.plugin({ name: delegateName, apply: applyDelegate, Config: DelegateConfig })
}
