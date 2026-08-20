import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// Derive the published lib/typert.* artifacts from the single authority in
// src/typert. The Host side (lib/typert.host.js) imports './typert.schemas.js'
// and the published remote entry './typert.remote-client.js' must stay in
// sync with the authority; this script keeps them byte-identical.
const pairs = [
  ['src/typert/schemas.js', 'lib/typert.schemas.js'],
  ['src/typert/remote.js', 'lib/typert.remote-client.js'],
]
for (const [authorityRel, artifactRel] of pairs) {
  const authority = join(ROOT, authorityRel)
  const artifact = join(ROOT, artifactRel)
  const source = readFileSync(authority, 'utf8')
  mkdirSync(dirname(artifact), { recursive: true })
  writeFileSync(artifact, source)
  console.log(`derived ${artifactRel} from ${authorityRel}`)
}
