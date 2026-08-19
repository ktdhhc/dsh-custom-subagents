import z from '@deepseek-ai/schemastery'

export declare const HARD_MAX_DEPTH: number
export declare const CAPABILITY_IDS: string[]
export declare const CAPABILITY_LABELS: Readonly<Record<string, string>>
export declare const MODE_IDS: string[]
export declare const UNAVAILABLE_MODE_IDS: string[]
export declare const DEFAULT_MODES: string[]
export declare const MODE_LABELS: Readonly<Record<string, string>>
export declare const CONTEXT_SOURCES: string[]
export declare const DEFAULT_CONTEXT: string
export declare const PARENT_MODEL: string
export declare const SETTINGS_NAMESPACE: string
export declare const DEFINITIONS_FIELD: string
export declare const SETTINGS_SCHEMA: z<{ definitions: import('./index.js').SubagentDefinition[] }>
export declare const PERSISTED_SETTINGS_SCHEMA: z<{ definitions: unknown[] }>
export declare function loadDefinitionCatalog(rawDefinitions: unknown, options?: { logger?: { warn?: (message: string) => void } }): { definitions: any[]; invalid: any[]; collidingIds: string[] }
export declare function decodePersistedDefinition(raw: unknown): any
export declare class CatalogValidationError extends Error {}
export declare class CapabilityResolutionError extends Error {}
export declare class ModelValidationError extends Error {}
export declare function capabilityTools(capability: string, options?: { platform?: string; delegateToolName?: string }): string[]
export declare const TOOL_TOKEN_IDS: readonly string[]
export declare const DEFINITION_TOOL_TOKEN_IDS: readonly string[]
export declare const AGENT_CONTROL_TOOLS: readonly string[]
export declare function tokenTools(token: string, options?: { platform?: string }): string[]
export declare function expandLegacyCapabilities(capabilities: readonly string[]): string[]
export declare function resolveInheritedParentToolFilter(visibleToolNames: readonly string[]): { deny: readonly string[] } | undefined
export declare function resolveToolFilter(tools: readonly string[], visibleToolNames: readonly string[], options?: { platform?: string; delegateToolName?: string }): { allow: readonly string[] }
export declare function assertKnownTools(tools: readonly string[]): void
/** @deprecated Use assertKnownTools. */
export declare function assertKnownCapabilities(capabilities: readonly string[]): void
export declare function normalizeTools(source: unknown): string[]
/** @deprecated Use normalizeTools. */
export declare function normalizeCapabilities(value: unknown): string[]
export declare function normalizeDefinitionInput(input: unknown, options?: { id?: string }): { normalized: any; errors: string[] }
export declare function createDefinition(input: any): any
export declare function updateDefinition(current: any, input: any): any
export declare function duplicateDefinition(current: any): any
export declare function assertUniqueDefinitionNames(definitions: readonly any[]): void
export declare function assertCatalogShape(value: unknown): any[]
export declare function validateCatalogCandidate(definitions: readonly any[]): any[]
export declare function renderCatalogDirectory(definitions: readonly any[], options?: { maxEntries?: number; maxTextBytes?: number }): { text: string; shownCount: number; totalCount: number; truncated: boolean }
export declare function assertUsableModel(model: any, resolveModel: (provider: string, model: string, signal?: AbortSignal) => Promise<unknown>, signal?: AbortSignal): Promise<any>
export declare function resolveDelegation(definition: any, options?: { visibleToolNames?: readonly string[]; delegateToolName?: string; mode?: string }): any
