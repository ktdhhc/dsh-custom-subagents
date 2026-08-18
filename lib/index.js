import z from '@deepseek-ai/schemastery'
import { settingsNamespace } from '@deepseek-ai/dsh-settings'
import {
  SETTINGS_NAMESPACE,
  SETTINGS_SCHEMA,
  DEFINITIONS_FIELD,
  assertUniqueDefinitionNames,
} from './domain.js'

export const name = 'custom-subagents'
export const inject = ['settings']

export const Config = z.object({})

export function createDefinitionCatalog(ctx, scope) {
  const listeners = new Set()
  let current = []
  let closed = false

  const commit = (next) => {
    const raw = next?.[DEFINITIONS_FIELD]
    let accepted = []
    if (Array.isArray(raw)) {
      try {
        assertUniqueDefinitionNames(raw)
        accepted = raw.map((definition) => Object.freeze({ ...definition }))
      } catch (error) {
        ctx.logger?.warn(`custom-subagents: persisted catalog rejected: ${String(error?.message ?? error)}`)
        accepted = []
      }
    }
    current = accepted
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
    watch(listener) {
      if (closed) throw new Error('custom-subagents: catalog is closed')
      listeners.add(listener)
      listener(current)
      return () => {
        listeners.delete(listener)
      }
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

export function apply(ctx) {
  const settings = ctx.get('settings')
  if (!settings) throw new Error('custom-subagents requires ctx.settings')

  const scope = settings.register(settingsNamespace(SETTINGS_NAMESPACE), SETTINGS_SCHEMA, {
    applies: 'live',
    validate(value) {
      assertUniqueDefinitionNames(value[DEFINITIONS_FIELD] ?? [])
    },
  })

  const catalog = createDefinitionCatalog(ctx, scope)
  ctx.provide('subagentDefinitions', catalog)
  ctx.effect(() => catalog.close, 'custom-subagents: definition catalog teardown')
}
