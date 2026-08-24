#!/usr/bin/env node
// Spec 03-05: official install / upgrade / uninstall lifecycle against the
// real `dsh plugin --profile` CLI (a thin pnpm forwarder) with prebuilt
// tarballs. No source symlinks, no manual preset copies, no repo .dsh-home.
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir, homedir, platform } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { once } from 'node:events'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

// Locate the dsh CLI as a REAL executable file. Candidates are resolved in
// order: an explicit DSH_BIN, the npx cache (any hash dir), the repo's own
// node_modules, and PATH via `which`. Every branch returns a path that can be
// spawned; when none exists the error tells the user how to install the
// prerequisite.
function dshBin() {
  const explicit = process.env.DSH_BIN
  if (explicit && existsSync(explicit)) return explicit

  const npxRoot = join(homedir(), '.npm/_npx')
  if (existsSync(npxRoot)) {
    for (const entry of readdirSync(npxRoot)) {
      const candidate = join(npxRoot, entry, 'node_modules/@deepseek-ai/dsh/lib/bin.js')
      if (existsSync(candidate)) return candidate
    }
  }
  const local = join(ROOT, 'node_modules/@deepseek-ai/dsh/lib/bin.js')
  if (existsSync(local)) return local
  // `where` on Windows, `which` elsewhere; both print one path per line.
  const lookup = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['dsh'], { encoding: 'utf8' })
  if (lookup.status === 0 && lookup.stdout.trim()) {
    const globalBin = resolve(lookup.stdout.trim().split(/\r?\n/)[0])
    if (existsSync(globalBin)) return globalBin
  }
  throw new Error(
    'dsh CLI not found. Install the DeepSeek Harness CLI (e.g. `npm i -g @deepseek-ai/dsh`) or set DSH_BIN to its lib/bin.js path.')
}

function freePort() {
  return new Promise((resolvePort) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolvePort(port))
    })
  })
}

async function apiCall(base, method, payload) {
  const response = await fetch(`${base}/api/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'install-e2e', method, payload }),
  })
  if (!response.ok) throw new Error(`POST ${method} failed: ${response.status}`)
  const body = await response.json()
  if (!body.result?.ok) throw new Error(`POST ${method} failed: ${JSON.stringify(body.result?.error ?? body)}`)
  return body.result.value
}

async function readJson(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`GET ${url} failed: ${response.status}`)
  return response.json()
}

async function waitFor(check, timeoutMs = 30000, intervalMs = 250) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > deadline) throw new Error(`timed out after ${timeoutMs}ms`)
    await new Promise((resolveTimeout) => setTimeout(resolveTimeout, intervalMs))
  }
}

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, { encoding: 'utf8', ...options })
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} failed (${result.status}):\n${result.stdout}\n${result.stderr}`)
  }
  return result
}

function packTarball(sourceDir, destination, versionMarker = null) {
  // A fresh tarball of `sourceDir`. When versionMarker is given, append it to
  // the bundled client artifact so the installed copy proves which artifact
  // actually loaded (comments survive in the classic-script bundle).
  if (versionMarker) {
    const client = resolve(sourceDir, 'lib/client.js')
    writeFileSync(client, `${readFileSync(client, 'utf8')}\n// install-lifecycle-marker ${versionMarker}\n`)
  }
  // --ignore-scripts keeps the JSON report free of prepack build logs; the
  // committed client artifact is the built artifact (freshness is enforced by
  // the stale gate in tests/CI).
  const result = spawnSync('npm', ['pack', '--pack-destination', destination, '--json', '--ignore-scripts'], {
    cwd: sourceDir,
    encoding: 'utf8',
  })
  if (result.status !== 0) throw new Error(`npm pack failed:\n${result.stdout}\n${result.stderr}`)
  const report = JSON.parse(result.stdout)
  return join(destination, report[0].filename)
}

function makeSettingsJson(mockPort) {
  return JSON.stringify({
    'custom-subagents': {
      definitions: [{
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Code Reviewer',
        description: 'Review code for correctness and security.',
        systemPrompt: 'You are a careful code reviewer.',
        model: { kind: 'parent' },
        context: 'fresh',
        tools: ['read', 'glob', 'grep'],
        modes: ['standard'],
        inheritTools: false,
      }],
      blockNestedDelegation: false,
    },
    'llm-pi-ai': {
      providers: {
        mock: {
          displayName: 'Mock',
          apiKeyEnv: 'MOCK_API_KEY',
          api: 'openai-completions',
          baseURL: `http://127.0.0.1:${mockPort}/v1`,
          models: [{ id: 'mock-model', name: 'Mock Model', contextWindow: 32000, maxTokens: 4096 }],
        },
      },
    },
    'agent-default-model': { provider: 'mock', model: 'mock-model' },
  }, null, 2)
}

async function bootWeb(home, webPort, mockPort, logPath) {
  const mock = spawn(process.execPath, [join(ROOT, 'scripts/mock-llm-server.mjs')], {
    cwd: ROOT,
    env: {
      ...process.env,
      MOCK_PORT: String(mockPort),
      MOCK_LOG: logPath,
      MOCK_DEFINITION_ID: '11111111-1111-4111-8111-111111111111',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await waitFor(async () => (await readJson(`http://127.0.0.1:${mockPort}/state`).catch(() => null)) !== null)
  const web = spawn(process.execPath, [dshBin(), '--profile', 'web', '--port', String(webPort)], {
    env: { ...process.env, DSH_HOME: home, MOCK_API_KEY: 'test-key' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  web.stdout.pipe(process.stdout)
  web.stderr.pipe(process.stderr)
  const base = `http://127.0.0.1:${webPort}`
  await waitFor(async () => {
    try {
      const value = await apiCall(base, 'settings.describe', {})
      return value.namespaces !== undefined
    } catch {
      return false
    }
  }, 30000, 250)
  return { web, mock, base }
}

async function assertRootDelegate(base, mockPort, label) {
  const created = await apiCall(base, 'session.create', { cwd: ROOT })
  await apiCall(base, 'session.prompt', {
    sessionId: created.sessionId,
    mode: 'queue',
    content: [{ type: 'text', text: 'Use delegate_agent for a smoke test.' }],
  })
  await waitFor(async () => {
    const value = await apiCall(base, 'session.history', { sessionId: created.sessionId })
    return value.events.some(({ event }) => event.type === 'turn/end') ? value : null
  }, 30000, 250)
  const state = await readJson(`http://127.0.0.1:${mockPort}/state`)
  const rootRequest = state.requests.find((request) => request.trigger === 'first' && !request.isChild)
  if (!rootRequest?.toolNames.includes('delegate_agent')) {
    throw new Error(`${label}: root agent has no delegate_agent: ${JSON.stringify(rootRequest?.toolNames)}`)
  }
  const history = await apiCall(base, 'session.history', { sessionId: created.sessionId })
  const text = JSON.stringify(history)
  if (!text.includes('SPECIALIST_OK')) throw new Error(`${label}: delegation did not complete`)
}

async function stop(web, mock) {
  web.kill('SIGTERM')
  mock.kill('SIGTERM')
  await Promise.race([
    Promise.all([once(web, 'exit').catch(() => {}), once(mock, 'exit').catch(() => {})]),
    new Promise((resolveTimeout) => setTimeout(resolveTimeout, 2000)),
  ])
}

async function main() {
  const home = mkdtempSync(join(tmpdir(), 'dsh-install-e2e-'))
  const packDir = mkdtempSync(join(tmpdir(), 'dsh-install-pack-'))
  const logs = join(home, 'logs')
  mkdirSync(logs, { recursive: true })
  try {
    // 1. Install a fresh tarball into a brand-new profile.
    const tarball1 = packTarball(ROOT, packDir)
    run(process.execPath, [dshBin(), 'plugin', '--profile', 'web', 'add', tarball1], {
      env: { ...process.env, DSH_HOME: home },
      timeout: 300000,
    })
    const manifest = JSON.parse(readFileSync(join(home, 'profiles/web/package.json'), 'utf8'))
    if (!manifest.dsh.profile.bundles.includes('dsh-custom-subagents')) {
      throw new Error('bundle layer was not appended to the profile')
    }
    if (existsSync(join(home, '.agent-presets/custom-subagents'))) {
      throw new Error('install created a preset copy')
    }
    const profileTools = join(home, 'profiles/web/node_modules/@deepseek-ai/dsh-tools')
    if (existsSync(profileTools)) {
      throw new Error('install materialized a second @deepseek-ai/dsh-tools copy in the profile')
    }
    const dump1 = run(process.execPath, [dshBin(), '--profile', 'web', '--dump-config'], {
      env: { ...process.env, DSH_HOME: home },
    }).stdout
    if (!dump1.includes('- id: custom-subagents')) throw new Error('dump-config lacks the plugin row')
    if (/default\s*:\s*custom-subagents/.test(dump1)) throw new Error('dump-config rewrote the default preset')

    // 2. Boot the installed profile: Settings namespace, Catalog Remote and
    //    root delegate_agent all work through the mock LLM flow.
    const mockPort1 = await freePort()
    const webPort1 = await freePort()
    writeFileSync(join(home, 'settings.yaml'), makeSettingsJson(mockPort1))
    const { web: web1, mock: mock1, base: base1 } = await bootWeb(home, webPort1, mockPort1, join(logs, 'mock-1.log'))
    try {
      const view = await apiCall(base1, 'settings.describe', {})
      const ns = view.namespaces.find((entry) => entry.ns === 'custom-subagents')
      if (!ns) throw new Error('installed profile has no custom-subagents settings namespace')
      await assertRootDelegate(base1, mockPort1, 'install')
    } finally {
      await stop(web1, mock1)
    }

    // 3. Upgrade: a version-bumped tarball (with a distinct client marker)
    //    reinstalls through the same CLI; definitions and the nesting policy
    //    survive, and the booted profile loads the new artifact without a
    //    duplicate Remote namespace.
    const upgraded = mkdtempSync(join(tmpdir(), 'dsh-install-upgrade-'))
    const stashed = join(home, 'settings.yaml')
    cpSync(ROOT, upgraded, {
      recursive: true,
      filter: (src) => !/(^|\/)(node_modules|\.git|\.dsh-home|sessions|\.scratch)(\/|$)/.test(src),
    })
    const pkgPath = join(upgraded, 'package.json')
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
    pkg.version = '0.1.0-rc.2'
    writeFileSync(pkgPath, JSON.stringify(pkg, null, 2))
    const tarball2 = packTarball(upgraded, packDir, 'rc2')
    const beforeUpgrade = readFileSync(stashed, 'utf8')
    run(process.execPath, [dshBin(), 'plugin', '--profile', 'web', 'add', tarball2], {
      env: { ...process.env, DSH_HOME: home },
      timeout: 300000,
    })
    if (readFileSync(stashed, 'utf8') !== beforeUpgrade) throw new Error('upgrade modified settings.yaml')
    const manifest2 = JSON.parse(readFileSync(join(home, 'profiles/web/package.json'), 'utf8'))
    if (!String(manifest2.dependencies['dsh-custom-subagents']).includes('0.1.0-rc.2')) {
      throw new Error(`upgrade did not install rc.2: ${manifest2.dependencies['dsh-custom-subagents']}`)
    }
    const installedClient = readFileSync(join(home, 'profiles/web/node_modules/dsh-custom-subagents/lib/client.js'), 'utf8')
    if (!installedClient.includes('install-lifecycle-marker rc2')) {
      throw new Error('upgraded profile did not load the new client artifact')
    }
    const mockPort2 = await freePort()
    const webPort2 = await freePort()
    // The mock LLM moved to a new port; repoint settings.yaml (the upgrade
    // itself must not touch it, which the check above already proved).
    writeFileSync(stashed, makeSettingsJson(mockPort2))
    const { web: web2, mock: mock2, base: base2 } = await bootWeb(home, webPort2, mockPort2, join(logs, 'mock-2.log'))
    try {
      const view2 = await apiCall(base2, 'settings.describe', {})
      const ns2 = view2.namespaces.find((entry) => entry.ns === 'custom-subagents')
      if (!ns2) throw new Error('upgraded profile lost the settings namespace')
      if (String(ns2.value?.blockNestedDelegation) !== 'false') throw new Error('upgrade lost the nesting policy')
      if (ns2.value?.definitions?.length !== 1) throw new Error('upgrade lost the definition catalog')
      await assertRootDelegate(base2, mockPort2, 'upgrade')
    } finally {
      await stop(web2, mock2)
    }

    // 4. Uninstall: the bundle layer, namespace, tools and providers vanish;
    //    the default preset and other profile config survive.
    run(process.execPath, [dshBin(), 'plugin', '--profile', 'web', 'remove', 'dsh-custom-subagents'], {
      env: { ...process.env, DSH_HOME: home },
      timeout: 300000,
    })
    const manifest3 = JSON.parse(readFileSync(join(home, 'profiles/web/package.json'), 'utf8'))
    if (manifest3.dsh.profile.bundles.includes('dsh-custom-subagents')) {
      throw new Error('bundle layer survived the removal')
    }
    const dump3 = run(process.execPath, [dshBin(), '--profile', 'web', '--dump-config'], {
      env: { ...process.env, DSH_HOME: home },
    }).stdout
    if (dump3.includes('custom-subagents')) throw new Error('dump-config still references the plugin')
    if (!/default\s*:\s*standard/.test(dump3)) throw new Error('uninstall touched the default preset')
    const mockPort3 = await freePort()
    const webPort3 = await freePort()
    const { web: web3, mock: mock3, base: base3 } = await bootWeb(home, webPort3, mockPort3, join(logs, 'mock-3.log'))
    try {
      const view3 = await apiCall(base3, 'settings.describe', {})
      const ns3 = view3.namespaces.find((entry) => entry.ns === 'custom-subagents')
      if (ns3) throw new Error('uninstalled profile still serves the custom-subagents namespace')
    } finally {
      await stop(web3, mock3)
    }

    console.log('INSTALL LIFECYCLE OK')
    console.log(JSON.stringify({
      installedBundle: true,
      defaultPresetUntouched: true,
      installedDelegate: true,
      upgradedVersion: '0.1.0-rc.2',
      upgradeKeptSettings: true,
      removedNamespace: true,
    }, null, 2))
  } finally {
    if (!process.env.E2E_KEEP_HOME) rmSync(home, { recursive: true, force: true })
    rmSync(packDir, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error?.stack ?? error)
  process.exitCode = 1
})
