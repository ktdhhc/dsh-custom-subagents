import { readFileSync, rmSync, copyFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const artifact = resolve(ROOT, 'lib/client.js')

// Derive the published lib/typert.* artifacts from the authority so a source
// change to the Typert contract is picked up by the staleness comparison.
{
  const derive = spawnSync(process.execPath, [resolve(ROOT, 'scripts/build-typert.js')], {
    cwd: ROOT,
    stdio: 'inherit',
  })
  if (derive.status !== 0) process.exit(derive.status ?? 1)
}

// Rebuild the client bundle in place (same as `npm run build`), then compare
// against the pre-build artifact. If the artifact changed, src/client is newer
// than the committed bundle and CI/pack must fail: a source change must never
// ship without a rebuilt client bundle. On failure we restore the committed
// artifact so the working tree stays clean.
if (!existsSync(artifact)) {
  console.error('lib/client.js is missing; run npm run build')
  process.exit(1)
}
const backup = `${artifact}.stale-backup`
copyFileSync(artifact, backup)
const before = readFileSync(artifact, 'utf8')
const result = spawnSync('npx', ['tsdown', '--config', 'tsdown.config.mjs'], {
  cwd: ROOT,
  encoding: 'utf8',
  // Windows cannot exec the npx shim directly; it needs a shell.
  shell: process.platform === 'win32',
})
if (result.status !== 0) {
  copyFileSync(backup, artifact)
  rmSync(backup, { force: true })
  console.error(result.stderr || result.stdout)
  process.exit(result.status ?? 1)
}
const after = readFileSync(artifact, 'utf8')
rmSync(backup, { force: true })
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12)
if (hash(before) !== hash(after)) {
  console.error('client bundle is STALE: src/client changed but lib/client.js was not rebuilt. Run npm run build.')
  process.exit(1)
}
console.log('client bundle is up to date')
