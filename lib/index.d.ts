import type { Context } from '@deepseek-ai/cordis'
import type { SettingsScope } from '@deepseek-ai/dsh-settings'

export interface SubagentDefinition {
  id: string
  name: string
  description: string
  systemPrompt: string
  model: { kind: 'parent' } | { kind: 'concrete'; provider: string; model: string }
  context: 'fresh' | 'inherit'
  capabilities: string[]
  modes: string[]
  inheritTools: boolean
}

export interface DefinitionCatalog {
  readonly definitions: readonly SubagentDefinition[]
  list(): readonly SubagentDefinition[]
  get(id: string): SubagentDefinition | undefined
  watch(listener: (definitions: readonly SubagentDefinition[]) => void): () => void
  close(): void
}

export declare const name: string
export declare const inject: string[]
export declare function createDefinitionCatalog(ctx: Context, scope: SettingsScope<{ definitions: SubagentDefinition[] }>): DefinitionCatalog
export declare function apply(ctx: Context): void
