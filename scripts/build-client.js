import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parse } from 'acorn'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findSelfImports } from './lib/self-import.js'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))

// Derive the published lib/typert.* artifacts from the single authority in
// src/typert before bundling the client (the bundle inlines the authority).
{
  const derive = spawnSync(process.execPath, [resolve(root, 'scripts/build-typert.js')], {
    cwd: root,
    stdio: 'inherit',
  })
  if (derive.status !== 0) process.exit(derive.status ?? 1)
}

// Real client build: bundle src/client into the lazy-CJS loader artifact at
// lib/client.js. tsdown keeps `react` and the DSH client packages external
// (provided by the DSH module graph) and inlines the Typert Remote
// contribution, so the artifact never self-imports this package. We invoke
// tsdown's run entry directly with the current Node executable so the build
// works on every platform without an npx shim (Windows has no npx binary).
const tsdownRun = resolve(root, 'node_modules/tsdown/dist/run.mjs')
const result = spawnSync(process.execPath, [tsdownRun, '--config', 'tsdown.config.mjs'], {
  cwd: root,
  stdio: 'inherit',
})
if (result.status !== 0) {
  console.error('client bundle build failed')
  process.exit(result.status ?? 1)
}

// Post-build gate: the artifact must be parseable as a classic script (the
// loader wrapper is not a module), and must not contain any self-import of
// this package (bare name, subpath, static or dynamic).
const artifact = readFileSync(resolve(root, 'lib/client.js'), 'utf8')
try {
  parse(artifact, { ecmaVersion: 'latest', sourceType: 'script' })
} catch (error) {
  console.error(`client bundle syntax error at ${error.loc?.line}:${error.loc?.column}: ${error.message}`)
  process.exit(1)
}
const selfImports = findSelfImports(artifact)
if (selfImports.length > 0) {
  for (const violation of selfImports) {
    console.error(`client bundle self-import at byte ${violation.index}: ${violation.specifier}`)
  }
  console.error('client bundle must not import its own package (bare name, subpath, or relative escape into lib)')
  process.exit(1)
}
console.log('client bundle is ready (lib/client.js)')
