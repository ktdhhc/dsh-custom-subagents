import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Spec 03 issue 05: Typert schema and Remote contribution must have a single
 * authoritative source. `src/typert/` is the authority; the published
 * `lib/typert.*` files are derived artifacts. The client bundle inlines the
 * Remote from the authority and must not keep duplicate hand-maintained
 * copies under `src/client/`.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function read(relative) {
  const p = join(ROOT, relative)
  assert.ok(existsSync(p), `${relative} must exist`)
  return readFileSync(p, 'utf8')
}

test('lib/typert.schemas.js is derived from the single source of truth in src/typert', () => {
  const authority = read('src/typert/schemas.js')
  const published = read('lib/typert.schemas.js')
  assert.equal(published, authority, 'lib/typert.schemas.js must match src/typert/schemas.js')
})

test('lib/typert.remote-client.js is derived from the single source of truth in src/typert', () => {
  const authority = read('src/typert/remote.js')
  const published = read('lib/typert.remote-client.js')
  // The derived artifact rewrites the authority's internal schema import to
  // the published file name; everything else stays identical.
  const expected = authority.replaceAll('./schemas.js', './typert.schemas.js')
  assert.equal(published, expected, 'lib/typert.remote-client.js must equal src/typert/remote.js with the schema import rewritten')
  assert.ok(!published.includes('./schemas.js'), 'the derived remote must not reference a non-existent lib/schemas.js')
  assert.ok(published.includes('./typert.schemas.js'), 'the derived remote must reference the published schema file')
})

test('there is no duplicate hand-maintained copy of the Typert contract under src/client', () => {
  assert.ok(!existsSync(join(ROOT, 'src/client/schemas.js')), 'src/client/schemas.js must not exist (single source)')
  assert.ok(!existsSync(join(ROOT, 'src/client/remote.js')), 'src/client/remote.js must not exist (single source)')
})

test('src/client/client.js inlines the Remote from the single authority', () => {
  const client = read('src/client/client.js')
  assert.match(client, /from ['"].*typert.*['"]|from ['"].*\.\.\/typert\/.*['"]/)
  assert.ok(!/from ['"]\.\/remote\.js['"]/.test(client), 'client must not import the removed duplicate remote.js')
})
