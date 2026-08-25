import { z } from 'zod'

const definitionSchema = z.object({
  id: z.string(),
  presetId: z.string().optional(),
  name: z.string(),
  description: z.string(),
  systemPrompt: z.string(),
  model: z.union([
    z.object({ kind: z.literal('parent') }),
    z.object({ kind: z.literal('concrete'), provider: z.string(), model: z.string() }),
  ]),
  context: z.union([z.literal('fresh'), z.literal('inherit')]),
  tools: z.array(z.string()),
  modes: z.array(z.string()),
  inheritTools: z.boolean(),
  enabled: z.boolean(),
})

export const subagentCatalogListResultSchema = z.object({
  definitions: z.array(definitionSchema).readonly(),
  revision: z.number().int().nonnegative(),
  recoveryNotice: z.string().nullable().readonly(),
  blockNestedDelegation: z.boolean().readonly(),
  // Optional: older Hosts (or an older client talking to a newer Host) do not
  // send this field, so the wire contract stays backward compatible.
  delegateStatus: z.object({
    state: z.enum(['ok', 'degraded', 'pending']),
    detail: z.string().nullable(),
  }).readonly().optional(),
}).readonly()

export const subagentCatalogReplaceRequestSchema = z.object({
  definitions: z.array(definitionSchema),
  expectedRevision: z.number().int().nonnegative().optional(),
})

export const subagentCatalogReplaceResultSchema = z.union([
  z.object({
    ok: z.literal(true),
    value: z.object({
      definitions: z.array(definitionSchema).readonly(),
      revision: z.number().int().nonnegative(),
    }).readonly(),
  }),
  z.object({
    ok: z.literal(false),
    error: z.union([
      z.object({
        code: z.literal('catalog-validation-error'),
        message: z.string(),
      }),
      z.object({
        code: z.literal('catalog-conflict'),
        expected: z.number().int().nonnegative(),
        actual: z.number().int().nonnegative(),
      }),
    ]),
  }),
])
