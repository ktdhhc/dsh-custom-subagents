import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'

export declare const name: string
export declare const inject: string[]
export declare const Config: z<{
  toolName?: string
  maxDirectoryEntries?: number
  maxDirectoryTextBytes?: number
}>
export declare function buildToolDescription(
  catalogDefinitions: readonly import('./index.js').SubagentDefinition[],
  visibleToolNames: readonly string[],
  options?: { toolName?: string; maxEntries?: number; maxTextBytes?: number },
): string
export declare function apply(ctx: Context, config?: { toolName?: string; maxDirectoryEntries?: number; maxDirectoryTextBytes?: number }): void
