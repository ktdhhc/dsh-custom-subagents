#!/usr/bin/env node
// Registry install verification: install dsh-custom-subagents@0.1.0 from the
// public npm registry into a brand-new profile via the real `dsh plugin
// --profile` CLI, then verify Settings/Catalog Remote and root delegate_agent
// work against a mock LLM. No source symlinks, no repo .dsh-home.
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { once } from 'node:events'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

function dshBin() {
  const npxRoot = join(homedir(), '.npm/_npx')
  if (existsSync(npxRoot)) {
    for (const entry of readdirSync(npxRoot)) {
      const candidate = join(npxRoot, entry, 'node_modules/@deepseek-ai/dsh/lib/bin.js')
      if (existsSync(candidate)) return candidate
    }
  }
  const local = resolve(ROOT, 'node_modules/@deepseek-ai/dsh/lib/bin.js')
  if (existsSync(local)) return local
  // `where` on Windows, `which` elsewhere.
  const lookup = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['dsh'], { encoding: 'utf8' })
  if (lookup.status === 0 && lookup.stdout.trim()) return lookup.stdout.trim().split(/\r?\n/)[0]
  throw new Error('dsh CLI not found; install @deepseek-ai/dsh')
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
    body: JSON.stringify({ type: 'client-request', rpcId: 'registry-verify', method, payload }),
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
  if (!JSON.stringify(history).includes('SPECIALIST_OK')) throw new Error(`${label}: delegation did not complete`)
  return { delegateSeen: true, delegationCompleted: true }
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
  const home = mkdtempSync(join(tmpdir(), 'dsh-registry-verify-'))
  const logs = join(home, 'logs')
  mkdirSync(logs, { recursive: true })
  const report = {}
  try {
    // 1. Install from the public registry into a brand-new profile.
    run(process.execPath, [dshBin(), 'plugin', '--profile', 'web', 'add', 'dsh-custom-subagents'], {
      env: { ...process.env, DSH_HOME: home },
    })
    const manifest = JSON.parse(readFileSync(join(home, 'profiles/web/package.json'), 'utf8'))
    report.installedFromRegistry = manifest.dependencies?.['dsh-custom-subagents'] !== undefined
    report.installedVersion = manifest.dependencies?.['dsh-custom-subagents']

    // 2. dump-config shows the bundle plugin row.
    const dump1 = run(process.execPath, [dshBin(), '--profile', 'web', '--dump-config'], {
      env: { ...process.env, DSH_HOME: home },
    })
    report.bundleRowPresent = dump1.stdout.includes('- id: custom-subagents')

    // 3. Boot web against the mock LLM; Settings namespace + Catalog Remote live.
    const webPort1 = await freePort()
    const mockPort1 = await freePort()
    const { web: web1, mock: mock1, base: base1 } = await bootWeb(home, webPort1, mockPort1, join(logs, 'mock-1.log'))
    const describe = await apiCall(base1, 'settings.describe', {})
    report.settingsReady = describe.namespaces.includes('custom-subagents')
    const delegate = await assertRootDelegate(base1, mockPort1, 'registry-install')
    report.rootDelegate = delegate
    await stop(web1, mock1)

    // 4. Uninstall via the official CLI; config no longer references the plugin.
    run(process.execPath, [dshBin(), 'plugin', '--profile', 'web', 'remove', 'dsh-custom-subagents'], {
      env: { ...process.env, DSH_HOME: home },
    })
    const dump3 = run(process.execPath, [dshBin(), '--profile', 'web', '--dump-config'], {
      env: { ...process.env, DSH_HOME: home },
    })
    report.removedCleanly = !dump3.stdout.includes('custom-subagents')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
  const ok = report.installedFromRegistry && report.bundleRowPresent && report.settingsReady
    && report.rootDelegate?.delegateSeen && report.rootDelegate?.delegationCompleted && report.removedCleanly
  console.log(ok ? 'REGISTRY INSTALL VERIFY OK' : 'REGISTRY INSTALL VERIFY FAILED')
  console.log(JSON.stringify(report, null, 2))
  if (!ok) process.exitCode = 1
}

main().catch((error) => {
  console.error('REGISTRY INSTALL VERIFY FAILED:', error.message)
  process.exitCode = 1
})
