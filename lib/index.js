import z from '@deepseek-ai/schemastery'
import { settingsNamespace } from '@deepseek-ai/dsh-settings'
import SubagentCatalogGateway from './catalog-gateway.js'
import {
  PERSISTED_SETTINGS_SCHEMA,
  SETTINGS_NAMESPACE,
  DEFINITIONS_FIELD,
  BLOCK_NESTED_DELEGATION_FIELD,
  loadDefinitionCatalog,
  validateCatalogCandidate,
  filterDelegationDefinitions,
  isDefinitionEnabled,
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

  const readRevision = () => {
    const described = settingsProvider.describe?.() ?? []
    const found = described.find((entry) => String(entry.ns) === SETTINGS_NAMESPACE)
    return found?.revision ?? 0
  }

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
      const payload = validated.map((definition) => ({ ...definition }))
      await settingsProvider.update(
        settingsNamespace(SETTINGS_NAMESPACE),
        { [DEFINITIONS_FIELD]: payload },
        options.expectedRevision,
      )
      return { definitions: current, revision: readRevision() }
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

export async function apply(ctx) {
  const settings = ctx.get('settings')
  if (!settings) throw new Error('custom-subagents requires ctx.settings')

  const scope = settings.register(settingsNamespace(SETTINGS_NAMESPACE), PERSISTED_SETTINGS_SCHEMA, {
    applies: 'live',
  })

  const catalog = createDefinitionCatalog(ctx, scope, settings)
  ctx.provide('subagentDefinitions', catalog)
  await ctx.plugin(SubagentCatalogGateway)
  ctx.effect(() => catalog.close, 'custom-subagents: definition catalog teardown')
}
