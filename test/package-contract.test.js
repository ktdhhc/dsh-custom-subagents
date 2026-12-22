import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { findSelfImports } from '../scripts/lib/self-import.js'

/**
 * Extract a .tgz (gzip-compressed ustar tar) using only Node built-ins, so
 * the contract test does not depend on a system `tar` binary (Windows ships
 * tar.exe but it is not guaranteed on every image).
 */
function extractTgz(tgzPath, dest) {
  const buf = gunzipSync(readFileSync(tgzPath))
  let offset = 0
  const records = []
  while (offset + 512 <= buf.length) {
    const header = buf.subarray(offset, offset + 512)
    if (header.every((byte) => byte === 0)) break
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '')
    const size = parseInt(header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim(), 8) || 0
    const type = String.fromCharCode(header[156])
    const body = buf.subarray(offset + 512, offset + 512 + size)
    records.push({ name, size, type, body })
    offset += 512 + Math.ceil(size / 512) * 512
  }
  for (const record of records) {
    if (record.type === '5' || record.name.endsWith('/')) {
      mkdirSync(join(dest, record.name), { recursive: true })
    } else {
      const out = join(dest, record.name)
      mkdirSync(dirname(out), { recursive: true })
      writeFileSync(out, record.body)
    }
  }
}

/**
 * Spec 03 issue 03: the npm package must be an installable DSH Bundle with a
 * public package contract. These tests assert the manifest points at a root
 * patch that only inserts the Host plugin, the tarball ships the required
 * assets and excludes development junk, and every export resolves.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))

// Host packages the DSH profile already provides. Declaring them as regular
// dependencies makes `dsh plugin add` materialize a second copy of
// `@deepseek-ai/dsh-tools`, which splits TOOL_RUNTIME_SCHEDULER and crashes
// every tool call with `Cannot read properties of undefined (reading 'prepare')`.
const HOST_RUNTIME_PACKAGES = [
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-agent',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-session',
  '@deepseek-ai/dsh-settings',
  '@deepseek-ai/dsh-subagent',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-typert-protocol',
  '@deepseek-ai/schemastery',
]

test('host runtime packages are peers, not dependencies, so profile install cannot duplicate dsh-tools', () => {
  const dependencies = Object.keys(pkg.dependencies ?? {})
  for (const name of HOST_RUNTIME_PACKAGES) {
    assert.ok(!dependencies.includes(name), `${name} must not be a regular dependency`)
    assert.ok(pkg.peerDependencies?.[name], `${name} must be a required peerDependency`)
    assert.equal(pkg.peerDependenciesMeta?.[name]?.optional, undefined, `${name} must not be an optional peer`)
    assert.ok(pkg.devDependencies?.[name], `${name} must stay in devDependencies for local tests`)
  }
  assert.ok(!dependencies.some((name) => name.startsWith('@deepseek-ai/')), 'no @deepseek-ai/* package may be a regular dependency')
})

test('package manifest declares a bundle patch pointing at an existing root patch', () => {
  assert.equal(pkg.private, undefined, 'package must not be private')
  assert.ok(pkg.dsh?.bundle?.patch, 'dsh.bundle.patch must be declared')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.ok(existsSync(join(ROOT, 'cordis.patch.yml')), 'root patch must exist')
  assert.equal(pkg.license, 'SEE LICENSE IN LICENSE')
  assert.ok(existsSync(join(ROOT, 'LICENSE')), 'LICENSE file must exist')
})

test('bundle patch only inserts the Host plugin row and does not touch the default preset', () => {
  const patch = readFileSync(join(ROOT, 'cordis.patch.yml'), 'utf8')
  const rows = patch.split('\n').filter((line) => line.trim().startsWith('- id:'))
  assert.equal(rows.length, 1, 'patch must contain exactly one plugin row')
  assert.equal(rows[0].trim(), '- id: custom-subagents')
  assert.match(patch, /name: dsh-custom-subagents/)
  // The patch must not change the default Agent Preset, reference a preset
  // copy under a user profile directory, or configure any preset in its data
  // rows (comment lines are documentation and allowed).
  assert.ok(!/default\s*:\s*custom-subagents/.test(patch), 'patch must not change the default preset')
  assert.ok(!/\.agent-presets|profiles\//.test(patch), 'patch must not reference profile preset paths')
  const dataLines = patch.split('\n').filter((line) => !line.trim().startsWith('#') && line.trim().length > 0)
  assert.ok(!dataLines.some((line) => /\bpreset\b/i.test(line)), 'patch data must not configure any preset')
})

test('tarball ships required assets and excludes development junk', () => {
  // --ignore-scripts skips the prepack build so the JSON report is not
  // polluted by tsdown logs; the client artifact is already committed.
  const result = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: ROOT,
    encoding: 'utf8',
    // Windows cannot exec the npm shim directly; it needs a shell.
    shell: process.platform === 'win32',
  })
  assert.equal(result.status, 0, result.stderr)
  const report = JSON.parse(result.stdout)
  const files = report[0].files.map((entry) => entry.path)

  const required = ['cordis.patch.yml', 'LICENSE', 'README.md', 'lib/index.js', 'lib/client.js', 'lib/client.js.map']
  for (const asset of required) {
    assert.ok(files.includes(asset), `tarball must include ${asset}`)
  }
  const forbidden = ['.dsh-home', 'sessions', '.scratch', '.pw-browsers', '.chrome-libs', '.npm-cache', 'node_modules', 'config']
  for (const junk of forbidden) {
    assert.ok(!files.some((file) => file.startsWith(junk) || file.includes(`/${junk}/`)), `tarball must exclude ${junk}`)
  }
  // Spec 04-05: the dedicated Agent Preset is no longer a runtime asset and
  // must not ship in the published package.
  assert.ok(!files.some((file) => /agent-presets|preset\.yml|agent\.cordis\.yml/.test(file)), 'tarball must not ship the dedicated Agent Preset')
})

test('every declared export resolves from the package root', () => {
  for (const [subpath, entry] of Object.entries(pkg.exports)) {
    const candidates = [entry]
    if (typeof entry === 'object') {
      candidates.push(entry.default, entry.types)
    }
    for (const candidate of candidates) {
      if (typeof candidate !== 'string') continue
      const target = resolve(ROOT, candidate.replace(/^\.\//, ''))
      assert.ok(existsSync(target), `export ${subpath} -> ${candidate} must exist`)
    }
  }
})

test('every declared export actually resolves when imported (Spec 03-06 / review 06)', async () => {
  for (const [subpath, entry] of Object.entries(pkg.exports)) {
    if (subpath === './package.json') continue
    const candidate = typeof entry === 'object' ? entry.default : entry
    if (typeof candidate !== 'string') continue
    const target = join(ROOT, candidate.replace(/^\.\//, ''))
    if (subpath === './client') {
      // The client bundle is a browser lazy-CJS loader artifact; it cannot be
      // evaluated under Node. At minimum its transitive imports must resolve
      // (the load fails on missing modules before touching window).
      const source = readFileSync(target, 'utf8')
      const imports = [...source.matchAll(/require\s*\(\s*["']([^"']+)["']\s*\)/g)].map((match) => match[1])
      for (const specifier of imports) {
        if (!specifier.startsWith('.')) continue
        const resolved = resolve(dirname(target), specifier)
        assert.ok(existsSync(resolved), `export ${subpath} requires ${specifier} which does not resolve`)
      }
      continue
    }
    // A real dynamic import must succeed — file existence is not enough
    // (a derived entry can import a sibling that does not exist in lib/).
    // pathToFileURL keeps Windows absolute paths a valid file:// URL.
    const module = await import(pathToFileURL(target).href)
    assert.ok(module !== undefined, `export ${subpath} -> ${candidate} must import successfully`)
  }
})

test('actual tarball content is parseable and the client artifact has no self-import', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-contract-'))
  try {
    const result = spawnSync('npm', ['pack', '--pack-destination', dir, '--ignore-scripts'], {
      cwd: ROOT,
      encoding: 'utf8',
      // Windows cannot exec the npm shim directly; it needs a shell.
      shell: process.platform === 'win32',
    })
    assert.equal(result.status, 0, result.stderr)
    const tgz = result.stdout.trim().split('\n').pop()
    // Extract the tarball with Node's built-in zlib/gzip so the test does not
    // depend on a system tar binary (Windows tar is a separate install).
    await extractTgz(join(dir, tgz), dir)

    const client = readFileSync(join(dir, 'package', 'lib', 'client.js'), 'utf8')
    assert.match(client, /window\.__ModuleLoader__\.load\(/, 'client artifact must keep the lazy-CJS loader shape')
    const selfImports = findSelfImports(client)
    assert.deepEqual(selfImports, [], `client artifact must not self-import (bare name, subpath, static/dynamic): ${JSON.stringify(selfImports)}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
