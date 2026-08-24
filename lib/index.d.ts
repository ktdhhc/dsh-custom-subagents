import type { Context } from '@deepseek-ai/cordis'
import type { SettingsScope } from '@deepseek-ai/dsh-settings'

export interface SubagentDefinition {
  id: string
  presetId?: string
  name: string
  description: string
  systemPrompt: string
  model: { kind: 'parent' } | { kind: 'concrete'; provider: string; model: string }
  context: 'fresh' | 'inherit'
  tools: string[]
  modes: string[]
  inheritTools: boolean
  enabled?: boolean
}

export interface DefinitionCatalog {
  readonly definitions: readonly SubagentDefinition[]
  readonly blockNestedDelegation: boolean
  list(): readonly SubagentDefinition[]
  get(id: string): SubagentDefinition | undefined
  replace(definitions: readonly SubagentDefinition[], options?: { expectedRevision?: number }): Promise<{ definitions: readonly SubagentDefinition[]; revision: number }>
  watch(listener: (definitions: readonly SubagentDefinition[]) => void): () => void
  close(): void
}

export declare const name: string
export declare const inject: string[]
export declare function createDefinitionCatalog(ctx: Context, scope: SettingsScope<{ definitions: SubagentDefinition[] }>, settingsProvider: Context['settings']): DefinitionCatalog
export declare function apply(ctx: Context): Promise<void>
