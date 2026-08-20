import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parse } from 'acorn'
import { resolve } from 'node:path'

const root = resolve(new URL('..', import.meta.url).pathname)

// Real client build: bundle src/client into the lazy-CJS loader artifact at
// lib/client.js. tsdown keeps `react` and the DSH client packages external
// (provided by the DSH module graph) and inlines the Typert Remote
// contribution, so the artifact never self-imports this package.
const result = spawnSync('npx', ['tsdown', '--config', 'tsdown.config.mjs'], {
  cwd: root,
  stdio: 'inherit',
})
if (result.status !== 0) {
  console.error('client bundle build failed')
  process.exit(result.status ?? 1)
}

// Post-build gate: the artifact must be parseable as a classic script (the
// loader wrapper is not a module), and must not contain a dynamic self-import.
const artifact = readFileSync(resolve(root, 'lib/client.js'), 'utf8')
try {
  parse(artifact, { ecmaVersion: 'latest', sourceType: 'script' })
} catch (error) {
  console.error(`client bundle syntax error at ${error.loc?.line}:${error.loc?.column}: ${error.message}`)
  process.exit(1)
}
if (/import\(\s*["']dsh-custom-subagents\/remote["']\s*\)/.test(artifact)) {
  console.error('client bundle must not dynamically import its own remote subpath')
  process.exit(1)
}
console.log('client bundle is ready (lib/client.js)')
