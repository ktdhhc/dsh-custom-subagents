import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// Derive the published lib/typert.* artifacts from the single authority in
// src/typert. The Host side (lib/typert.host.js) imports './typert.schemas.js'
// and the published remote entry './typert.remote-client.js' must stay in
// sync with the authority. A derived artifact keeps its internal references
// valid in the published lib/ tree, so the remote entry's import of the
// authority schema is rewritten to the derived artifact's file name.
const pairs = [
  { authority: 'src/typert/schemas.js', artifact: 'lib/typert.schemas.js', rewrite: null },
  { authority: 'src/typert/remote.js', artifact: 'lib/typert.remote-client.js', rewrite: [['./schemas.js', './typert.schemas.js']] },
]
for (const { authority: authorityRel, artifact: artifactRel, rewrite } of pairs) {
  const authority = join(ROOT, authorityRel)
  const artifact = join(ROOT, artifactRel)
  let source = readFileSync(authority, 'utf8')
  if (rewrite) {
    for (const [from, to] of rewrite) {
      if (!source.includes(from)) {
        throw new Error(`build-typert: expected "${from}" in ${authorityRel}, cannot derive ${artifactRel}`)
      }
      source = source.replaceAll(from, to)
    }
  }
  mkdirSync(dirname(artifact), { recursive: true })
  writeFileSync(artifact, source)
  console.log(`derived ${artifactRel} from ${authorityRel}`)
}
