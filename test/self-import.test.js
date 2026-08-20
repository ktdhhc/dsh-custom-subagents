import test from 'node:test'
import assert from 'node:assert/strict'
import { findSelfImports } from '../scripts/lib/self-import.js'

/**
 * Spec 03 issue 04: the self-import gate must catch every form of a package
 * importing itself — bare name, any subpath, static and dynamic, and relative
 * escapes back into the published lib tree — while not flagging legitimate
 * imports of other packages.
 */

test('detects bare-name dynamic import', () => {
  const violations = findSelfImports(`import('dsh-custom-subagents')`)
  assert.equal(violations.length, 1)
  assert.match(violations[0].specifier, /dsh-custom-subagents/)
})

test('detects subpath dynamic import', () => {
  const violations = findSelfImports(`import('dsh-custom-subagents/remote')`)
  assert.equal(violations.length, 1)
  assert.match(violations[0].specifier, /dsh-custom-subagents\/remote/)
})

test('detects static bare and subpath imports', () => {
  const source = `import x from 'dsh-custom-subagents'\nimport y from 'dsh-custom-subagents/client'\nconst z = require('dsh-custom-subagents/typert')`
  const violations = findSelfImports(source)
  assert.equal(violations.length, 3)
})

test('detects relative escapes back into the published lib', () => {
  const source = `import a from '../lib/typert.schemas.js'\nconst b = require('../../lib/client.js')`
  const violations = findSelfImports(source)
  assert.equal(violations.length, 2)
})

test('does not flag legitimate external imports', () => {
  const source = [
    `import React from 'react'`,
    `import z from 'zod'`,
    `import { settingsNamespace } from '@deepseek-ai/dsh-settings'`,
    `import TYPERT_REMOTE from '../typert/remote.js'`,
    `import './style.css'`,
  ].join('\n')
  assert.deepEqual(findSelfImports(source), [])
})

test('reports specifier and position for actionable diagnostics', () => {
  const violations = findSelfImports(`const x = import('dsh-custom-subagents/remote')`)
  assert.equal(violations.length, 1)
  assert.equal(typeof violations[0].index, 'number')
  assert.ok(violations[0].index >= 0)
})
