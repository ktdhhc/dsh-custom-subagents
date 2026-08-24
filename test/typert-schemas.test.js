import test from 'node:test'
import assert from 'node:assert/strict'
import {
  subagentCatalogListResultSchema,
  subagentCatalogReplaceRequestSchema,
} from '../lib/typert.schemas.js'

/**
 * Wire-contract seam: the Typert schemas are the only typed boundary between
 * the client bundle and the Host gateway. A preset marker (`presetId`) added
 * by the Host must survive both directions — list results reaching the client
 * and replace requests leaving it — so the zod definition shape carries it as
 * an optional field.
 */

const presetDefinition = () => ({
  id: 'preset-1',
  presetId: 'explorer',
  name: 'Explorer',
  description: '只读探索',
  systemPrompt: '你是探索专员',
  model: { kind: 'parent' },
  context: 'fresh',
  tools: ['read', 'glob', 'grep'],
  modes: ['standard'],
  inheritTools: false,
  enabled: true,
})

test('wire schemas carry presetId through list results and replace requests', () => {
  const listed = subagentCatalogListResultSchema.parse({
    definitions: [presetDefinition()],
    revision: 0,
    recoveryNotice: null,
    blockNestedDelegation: false,
  })
  assert.equal(listed.definitions[0].presetId, 'explorer')

  const request = subagentCatalogReplaceRequestSchema.parse({
    definitions: [presetDefinition()],
    expectedRevision: 0,
  })
  assert.equal(request.definitions[0].presetId, 'explorer')
})

test('wire schemas still accept definitions without a preset marker', () => {
  const { presetId, ...plain } = presetDefinition()
  const listed = subagentCatalogListResultSchema.parse({
    definitions: [plain],
    revision: 0,
    recoveryNotice: null,
    blockNestedDelegation: false,
  })
  assert.equal(listed.definitions[0].presetId, undefined)
})
