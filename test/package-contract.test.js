import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findSelfImports } from '../scripts/lib/self-import.js'

/**
 * Spec 03 issue 03: the npm package must be an installable DSH Bundle with a
 * public package contract. These tests assert the manifest points at a root
 * patch that only inserts the Host plugin, the tarball ships the required
 * assets and excludes development junk, and every export resolves.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))

test('package manifest declares a bundle patch pointing at an existing root patch', () => {
  assert.equal(pkg.private, undefined, 'package must not be private')
  assert.ok(pkg.dsh?.bundle?.patch, 'dsh.bundle.patch must be declared')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.ok(existsSync(join(ROOT, 'cordis.patch.yml')), 'root patch must exist')
  assert.equal(pkg.license, 'MIT')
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
  const result = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8' })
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
    const module = await import(target)
    assert.ok(module !== undefined, `export ${subpath} -> ${candidate} must import successfully`)
  }
})

test('actual tarball content is parseable and the client artifact has no self-import', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-contract-'))
  try {
    const result = spawnSync('npm', ['pack', '--pack-destination', dir, '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    const tgz = result.stdout.trim().split('\n').pop()
    const untar = spawnSync('tar', ['-xzf', join(dir, tgz), '-C', dir], { encoding: 'utf8' })
    assert.equal(untar.status, 0, untar.stderr)

    const client = readFileSync(join(dir, 'package', 'lib', 'client.js'), 'utf8')
    assert.match(client, /window\.__ModuleLoader__\.load\(/, 'client artifact must keep the lazy-CJS loader shape')
    const selfImports = findSelfImports(client)
    assert.deepEqual(selfImports, [], `client artifact must not self-import (bare name, subpath, static/dynamic): ${JSON.stringify(selfImports)}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
