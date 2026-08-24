import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const DEFINITION_ID = '11111111-1111-4111-8111-111111111111'
const DEFINITION_2_ID = '22222222-2222-4222-8222-222222222222'

function dshBin() {
  const npxRoot = join(homedir(), '.npm/_npx')
  if (existsSync(npxRoot)) {
    for (const entry of readdirSync(npxRoot)) {
      const candidate = join(npxRoot, entry, 'node_modules/@deepseek-ai/dsh/lib/bin.js')
      if (existsSync(candidate)) return candidate
    }
  }
  const local = join(ROOT, 'node_modules/@deepseek-ai/dsh/lib/bin.js')
  if (existsSync(local)) return local
  throw new Error('cannot locate @deepseek-ai/dsh/lib/bin.js')
}

async function waitFor(fn, timeoutMs = 20000, intervalMs = 150) {
  const deadline = Date.now() + timeoutMs
  let last
  while (Date.now() < deadline) {
    try {
      const value = await fn()
      if (value) return value
    } catch (error) { last = error }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, intervalMs))
  }
  throw new Error(`waitFor timed out${last ? `: ${last}` : ''}`)
}

function freePort() {
  return new Promise((resolvePromise, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close((error) => error ? reject(error) : resolvePromise(port))
    })
  })
}

async function apiCall(base, method, payload) {
  const response = await fetch(`${base}/api/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'e2e', method, payload }),
  })
  const body = await response.json()
  if (!body.result?.ok) throw new Error(`${method} failed: ${JSON.stringify(body.result?.error ?? body)}`)
  return body.result.value
}

async function readJson(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`GET ${url} failed: ${response.status}`)
  return response.json()
}

async function main() {
  const home = mkdtempSync(join(tmpdir(), 'dsh-subagents-e2e-'))
  const profileDir = join(home, 'profiles/web')
  const logs = join(home, 'logs')
  mkdirSync(profileDir, { recursive: true })
  mkdirSync(logs, { recursive: true })
  const mockPort = await freePort()
  const webPort = await freePort()

  writeFileSync(join(profileDir, 'package.json'), JSON.stringify({
    name: 'dsh-profile-web',
    private: true,
    dependencies: { 'dsh-custom-subagents': `file:${ROOT}` },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } },
  }, null, 2))
  writeFileSync(join(profileDir, 'pnpm-workspace.yaml'), 'packages:\n  - .\n\nnodeLinker: hoisted\nautoInstallPeers: false\n')
  writeFileSync(join(profileDir, 'cordis.patch.yml'), `- insert:\n    - id: custom-subagents\n      name: dsh-custom-subagents\n`)
  mkdirSync(join(profileDir, 'node_modules'), { recursive: true })
  // Junction on Windows needs no admin/developer-mode; symlink would EPERM.
  symlinkSync(ROOT, join(profileDir, 'node_modules/dsh-custom-subagents'), process.platform === 'win32' ? 'junction' : 'dir')

  writeFileSync(join(home, 'settings.yaml'), JSON.stringify({
    'custom-subagents': {
      definitions: [{
        id: DEFINITION_ID,
        name: 'Code Reviewer',
        description: 'Review code for correctness and security.',
        systemPrompt: 'You are a careful code reviewer.',
        model: { kind: 'parent' },
        context: 'fresh',
        tools: ['read', 'glob', 'grep'],
        modes: ['standard'],
        inheritTools: false,
      }],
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
  }, null, 2))

  const mock = spawn(process.execPath, [join(ROOT, 'scripts/mock-llm-server.mjs')], {
    cwd: ROOT,
    env: {
      ...process.env,
      MOCK_PORT: String(mockPort),
      MOCK_LOG: process.env.E2E_MOCK_LOG ?? join(logs, 'mock.log'),
      MOCK_DEFINITION_ID: DEFINITION_ID,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  mock.stdout.pipe(process.stdout)
  mock.stderr.pipe(process.stderr)
  await waitFor(async () => {
    const state = await readJson(`http://127.0.0.1:${mockPort}/state`).catch(() => null)
    return state !== null
  })

  const web = spawn(process.execPath, [dshBin(), 'web', '--port', String(webPort)], {
    cwd: ROOT,
    env: {
      ...process.env,
      DSH_HOME: home,
      MOCK_API_KEY: 'test-key',
    },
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

  try {
    const created = await apiCall(base, 'session.create', { cwd: ROOT })
    // The session runs under DSH's own default preset: no dedicated
    // preset is copied or selected. The mock LLM only calls delegate_agent
    // when it sees the tool, so the rest of this smoke proves the Host row
    // alone delivers the tool to the root agent.
    if (typeof created.agentPreset !== 'string' || created.agentPreset.length === 0) throw new Error(`session created without a preset: ${JSON.stringify(created)}`)
    await apiCall(base, 'session.prompt', {
      sessionId: created.sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: 'Use delegate_agent for a smoke test.' }],
    })

    const history = await waitFor(async () => {
      const value = await apiCall(base, 'session.history', { sessionId: created.sessionId })
      const ended = value.events.some(({ event }) => event.type === 'turn/end')
      return ended ? value : null
    }, 30000, 250)

    const assistantText = history.events
      .filter(({ event }) => event.type === 'assistant/message')
      .flatMap(({ event }) => event.data.message.content)
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n')
    if (!assistantText.includes('SPECIALIST_OK')) {
      throw new Error(`root model did not receive child output: ${JSON.stringify(assistantText)}`)
    }

    const subs = await apiCall(base, 'subagent.list', { parentSessionId: created.sessionId })
    const child = subs.entries.find((entry) => entry.kind === 'child')
    if (!child || !child.label.startsWith('Code Reviewer:')) {
      throw new Error(`unexpected child entry: ${JSON.stringify(subs.entries)}`)
    }

    const state = await readJson(`http://127.0.0.1:${mockPort}/state`)
    const rootRequest = state.requests.find((request) => request.trigger === 'first' && !request.isChild)
    const childRequest = state.requests.find((request) => request.childKind === 'reviewer')
    if (!rootRequest) throw new Error('root request never saw delegate_agent')
    if (!childRequest) throw new Error('child specialist never ran')
    const childTools = [...childRequest.toolNames].sort()
    // Spec 04: with the nesting policy off (default), a depth-1 child is
    // eligible for delegate_agent in addition to its definition tokens.
    const expected = ['delegate_agent', 'glob', 'grep', 'read'].sort()
    if (JSON.stringify(childTools) !== JSON.stringify(expected)) {
      throw new Error(`restrictive child tools mismatch: ${JSON.stringify(childRequest.toolNames)}`)
    }
    // The host resolves the `shell` token to pwsh on Windows and bash elsewhere.
    const shellTool = process.platform === 'win32' ? 'pwsh' : 'bash'
    if (childRequest.toolNames.some((name) => ['write', 'edit', shellTool, 'web_search', 'subagent'].includes(name))) {
      throw new Error('child received tools outside its selected tool tokens')
    }

    // Second scenario: Skills capability maps to the native `skill` loader, and
    // delegation tools stay unavailable unless Create subagents is selected.
    const settingsView = await apiCall(base, 'settings.describe', {})
    const customNs = settingsView.namespaces.find((entry) => entry.ns === 'custom-subagents')
    const skillsDefinition = {
      id: DEFINITION_2_ID,
      name: 'Skill Specialist',
      description: 'Loads an existing skill when useful.',
      systemPrompt: 'You are a skill specialist.',
      model: { kind: 'parent' },
      context: 'fresh',
      tools: ['skill'],
      modes: ['standard'],
      inheritTools: false,
    }
    await apiCall(base, 'settings.mutate', {
      ns: 'custom-subagents',
      ops: [{ op: 'set', path: ['definitions'], value: [skillsDefinition] }],
      expectedRevision: customNs.revision,
    })

    const created2 = await apiCall(base, 'session.create', { cwd: ROOT })
    await apiCall(base, 'session.prompt', {
      sessionId: created2.sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: 'Use delegate_agent for a skills smoke test.' }],
    })
    await waitFor(async () => {
      const value = await apiCall(base, 'session.history', { sessionId: created2.sessionId })
      const ended = value.events.some(({ event }) => event.type === 'turn/end')
      return ended ? value : null
    }, 30000, 250)

    const subs2 = await apiCall(base, 'subagent.list', { parentSessionId: created2.sessionId })
    const child2 = subs2.entries.find((entry) => entry.kind === 'child')
    if (!child2 || !child2.label.startsWith('Skill Specialist:')) {
      throw new Error(`unexpected skill child entry: ${JSON.stringify(subs2.entries)}`)
    }

    const state2 = await readJson(`http://127.0.0.1:${mockPort}/state`)
    const skillsRoot = state2.requests.find((request) => request.trigger === 'second' && !request.isChild)
    const skillsChild = state2.requests.find((request) => request.childKind === 'skill-specialist')
    if (!skillsRoot) throw new Error('second root request did not call delegate_agent')
    if (!skillsChild) throw new Error('skill specialist child never ran')
    if (JSON.stringify([...skillsChild.toolNames].sort()) !== JSON.stringify(['delegate_agent', 'skill'])) {
      throw new Error(`skill child tools mismatch: ${JSON.stringify(skillsChild.toolNames)}`)
    }
    if (skillsChild.toolNames.includes('subagent') || skillsChild.toolNames.includes('subagent_fork')) {
      throw new Error(`skill child received native creation tools: ${JSON.stringify(skillsChild.toolNames)}`)
    }

    // Third scenario: a foreground delegation can run in an explicitly enabled
    // non-standard mode. Code mode should present the run_code transport to
    // the child and never expose raw read tools.
    const settingsView3 = await apiCall(base, 'settings.describe', {})
    const customNs3 = settingsView3.namespaces.find((entry) => entry.ns === 'custom-subagents')
    const modeDefinition = {
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Mode Tester',
      description: 'Runs in an enabled non-standard mode.',
      systemPrompt: 'You are a mode tester.',
      model: { kind: 'parent' },
      context: 'fresh',
      tools: ['read'],
      modes: ['standard', 'code'],
      inheritTools: false,
    }
    await apiCall(base, 'settings.mutate', {
      ns: 'custom-subagents',
      ops: [{ op: 'set', path: ['definitions'], value: [modeDefinition] }],
      expectedRevision: customNs3.revision,
    })

    const created3 = await apiCall(base, 'session.create', { cwd: ROOT })
    await apiCall(base, 'session.prompt', {
      sessionId: created3.sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: 'Use delegate_agent for a mode smoke test.' }],
    })
    await waitFor(async () => {
      const value = await apiCall(base, 'session.history', { sessionId: created3.sessionId })
      const ended = value.events.some(({ event }) => event.type === 'turn/end')
      return ended ? value : null
    }, 30000, 250)

    const subs3 = await apiCall(base, 'subagent.list', { parentSessionId: created3.sessionId })
    const child3 = subs3.entries.find((entry) => entry.kind === 'child')
    if (!child3 || !child3.label.startsWith('Mode Tester:')) {
      throw new Error(`unexpected mode child entry: ${JSON.stringify(subs3.entries)}`)
    }
    const state3 = await readJson(`http://127.0.0.1:${mockPort}/state`)
    const modeRoot = state3.requests.find((request) => request.trigger === 'third' && !request.isChild)
    const modeChild = state3.requests.find((request) => request.childKind === 'mode-tester')
    if (!modeRoot) throw new Error('third root request did not call delegate_agent with mode')
    if (!modeChild) throw new Error('mode specialist child never ran')
    if (!modeChild.toolNames.includes('run_code')) {
      throw new Error(`code-mode child did not receive run_code: ${JSON.stringify(modeChild.toolNames)}`)
    }
    if (modeChild.toolNames.includes('read')) {
      throw new Error(`code-mode child leaked a raw read tool: ${JSON.stringify(modeChild.toolNames)}`)
    }

    // Fourth scenario: mode selection is independent from tool inheritance.
    // A definition with inheritTools: true and an enabled PTC mode should still
    // run in code mode (via the custom provider) instead of being forced to
    // follow the parent mode.
    const settingsView4 = await apiCall(base, 'settings.describe', {})
    const customNs4 = settingsView4.namespaces.find((entry) => entry.ns === 'custom-subagents')
    const inheritedModeDefinition = {
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Inherited Mode Tester',
      description: 'Runs in PTC mode while inheriting parent tools.',
      systemPrompt: 'You are an inherited mode tester.',
      model: { kind: 'parent' },
      context: 'fresh',
      tools: [],
      modes: ['standard', 'code'],
      inheritTools: true,
    }
    await apiCall(base, 'settings.mutate', {
      ns: 'custom-subagents',
      ops: [{ op: 'set', path: ['definitions'], value: [inheritedModeDefinition] }],
      expectedRevision: customNs4.revision,
    })

    const created4 = await apiCall(base, 'session.create', { cwd: ROOT })
    await apiCall(base, 'session.prompt', {
      sessionId: created4.sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: 'Use delegate_agent for an inherited PTC smoke test.' }],
    })
    await waitFor(async () => {
      const value = await apiCall(base, 'session.history', { sessionId: created4.sessionId })
      const ended = value.events.some(({ event }) => event.type === 'turn/end')
      return ended ? value : null
    }, 30000, 250)

    const subs4 = await apiCall(base, 'subagent.list', { parentSessionId: created4.sessionId })
    const child4 = subs4.entries.find((entry) => entry.kind === 'child')
    if (!child4 || !child4.label.startsWith('Inherited Mode Tester:')) {
      throw new Error(`unexpected inherited-mode child entry: ${JSON.stringify(subs4.entries)}`)
    }
    const state4 = await readJson(`http://127.0.0.1:${mockPort}/state`)
    const inheritedModeRoot = state4.requests.find((request) => request.trigger === 'fourth' && !request.isChild)
    const inheritedModeChild = state4.requests.find((request) => request.childKind === 'inherited-mode-tester')
    if (!inheritedModeRoot) throw new Error('fourth root request did not call delegate_agent with mode')
    if (!inheritedModeChild) throw new Error('inherited-mode specialist child never ran')
    if (!inheritedModeChild.toolNames.includes('run_code')) {
      throw new Error(`inherited code-mode child did not receive run_code: ${JSON.stringify(inheritedModeChild.toolNames)}`)
    }
    // Code presentation collapses the model-facing schema to the run_code
    // transport (DSH wireSchemas), so even though the child is eligible and
    // registered for delegate_agent, the presentation hides it here — this is
    // DSH's mode semantics, not the nesting policy.
    if (inheritedModeChild.toolNames.includes('delegate_agent')) {
      throw new Error(`inherited-mode child received delegate_agent despite the code collapse: ${JSON.stringify(inheritedModeChild.toolNames)}`)
    }
    for (const forbidden of ['subagent', 'subagent_fork', 'list_agents', 'send_message', 'interrupt_agent']) {
      if (inheritedModeChild.toolNames.includes(forbidden)) {
        throw new Error(`inherited-mode child received agent control tool ${forbidden}: ${JSON.stringify(inheritedModeChild.toolNames)}`)
      }
    }

    // Fifth scenario: leftover agent_control on a definition is stripped and
    // does not grant native recursive tools. Nested creation is list-page only.
    const settingsView5 = await apiCall(base, 'settings.describe', {})
    const customNs5 = settingsView5.namespaces.find((entry) => entry.ns === 'custom-subagents')
    const recursiveDefinition = {
      id: '55555555-5555-4555-8555-555555555555',
      name: 'Recursive Specialist',
      description: 'Must not receive native subagent tools from a definition.',
      systemPrompt: 'You are a recursive specialist.',
      model: { kind: 'parent' },
      context: 'fresh',
      tools: ['read', 'agent_control'],
      modes: ['standard'],
      inheritTools: false,
    }
    await apiCall(base, 'settings.mutate', {
      ns: 'custom-subagents',
      ops: [{ op: 'set', path: ['definitions'], value: [recursiveDefinition] }],
      expectedRevision: customNs5.revision,
    })

    const created5 = await apiCall(base, 'session.create', { cwd: ROOT })
    await apiCall(base, 'session.prompt', {
      sessionId: created5.sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: 'Use delegate_agent for a recursive smoke test.' }],
    })
    await waitFor(async () => {
      const value = await apiCall(base, 'session.history', { sessionId: created5.sessionId })
      const ended = value.events.some(({ event }) => event.type === 'turn/end')
      return ended ? value : null
    }, 30000, 250)

    const state5 = await readJson(`http://127.0.0.1:${mockPort}/state`)
    const recursiveChild = state5.requests.find((request) => request.childKind === 'recursive-specialist')
    if (!recursiveChild) throw new Error('recursive specialist child never ran')
    if (JSON.stringify([...recursiveChild.toolNames].sort()) !== JSON.stringify(['delegate_agent', 'read'])) {
      throw new Error(`recursive child tools mismatch: ${JSON.stringify(recursiveChild.toolNames)}`)
    }
    for (const forbidden of ['subagent', 'subagent_fork', 'list_agents', 'send_message', 'interrupt_agent']) {
      if (recursiveChild.toolNames.includes(forbidden)) {
        throw new Error(`recursive child received agent control tool ${forbidden}: ${JSON.stringify(recursiveChild.toolNames)}`)
      }
    }

    // Sixth scenario: the depth chain. With the policy off, depth-1 and
    // depth-2 agents carry delegate_agent and can delegate onward, while the
    // depth-3 agent cannot (hard limit) — the chain stops at depth 3.
    const settingsView6 = await apiCall(base, 'settings.describe', {})
    const customNs6 = settingsView6.namespaces.find((entry) => entry.ns === 'custom-subagents')
    const chainDefinition = {
      id: '66666666-6666-4666-8666-666666666666',
      name: 'Depth Chain Tester',
      description: 'Delegates onward to grow the chain.',
      systemPrompt: 'You are a depth chain tester.',
      model: { kind: 'parent' },
      context: 'fresh',
      tools: ['read'],
      modes: ['standard'],
      inheritTools: false,
    }
    await apiCall(base, 'settings.mutate', {
      ns: 'custom-subagents',
      ops: [{ op: 'set', path: ['definitions'], value: [chainDefinition] }],
      expectedRevision: customNs6.revision,
    })

    const created6 = await apiCall(base, 'session.create', { cwd: ROOT })
    await apiCall(base, 'session.prompt', {
      sessionId: created6.sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: 'Use delegate_agent for a depth chain smoke test.' }],
    })
    await waitFor(async () => {
      const value = await apiCall(base, 'session.history', { sessionId: created6.sessionId })
      const ended = value.events.some(({ event }) => event.type === 'turn/end')
      return ended ? value : null
    }, 30000, 250)

    const state6 = await readJson(`http://127.0.0.1:${mockPort}/state`)
    // Each chain agent makes two requests (its tool call and its reply after
    // the tool result); the chain itself is the tool-call sequence.
    const chainRequests = state6.requests.filter((request) => request.childKind === 'depth-chain-tester' && !request.toolResult)
    if (chainRequests.length !== 3) {
      throw new Error(`depth chain stopped early: ${JSON.stringify(chainRequests.map((request) => request.toolNames))}`)
    }
    if (!chainRequests[0].toolNames.includes('delegate_agent')) {
      throw new Error(`depth-1 chain agent lacks delegate_agent: ${JSON.stringify(chainRequests[0].toolNames)}`)
    }
    if (!chainRequests[1].toolNames.includes('delegate_agent')) {
      throw new Error(`depth-2 chain agent lacks delegate_agent: ${JSON.stringify(chainRequests[1].toolNames)}`)
    }
    if (chainRequests[2].toolNames.includes('delegate_agent')) {
      throw new Error(`depth-3 chain agent still sees delegate_agent: ${JSON.stringify(chainRequests[2].toolNames)}`)
    }
    // Spec 04-09: the native creation tools share the SAME hard depth budget —
    // a depth-3 agent must not see subagent/subagent_fork either, exactly like
    // delegate_agent. (The depth-chain definition does not inherit parent
    // tools, so depth-1/2 agents see only delegate_agent + their tokens; the
    // root agent's face does carry the native tools, proving the depth-3
    // absence is the budget filter, not a missing native tool.)
    for (const request of chainRequests) {
      if (request.toolNames.includes('subagent') || request.toolNames.includes('subagent_fork')) {
        throw new Error(`chain agent leaked native creation tools: ${JSON.stringify(request.toolNames)}`)
      }
    }
    const rootTools6 = state6.requests.find((request) => request.trigger === 'chain-root' && !request.isChild)
    if (!rootTools6?.toolNames.includes('subagent') || !rootTools6?.toolNames.includes('subagent_fork')) {
      throw new Error(`root agent lacks native subagent tools: ${JSON.stringify(rootTools6?.toolNames)}`)
    }
    // The depth budget applies at execution time too, independent of tool-face
    // visibility: the depth-3 chain agent's delegate_agent registration is gone
    // (asserted above), so a stale-schema call would be rejected by the guard
    // with the hard-depth reason — the same reason the native tools' provider
    // applies. The shared canCreateAtDepth gate covers all three tools, and the
    // unit matrix (test/eligibility.delegate.test.js) asserts the reasons.

    // Seventh scenario: flipping the nesting policy on hot-updates every
    // online agent. A fresh root's depth-1 child then has no delegate_agent,
    // so the chain stops immediately.
    const settingsView7 = await apiCall(base, 'settings.describe', {})
    const customNs7 = settingsView7.namespaces.find((entry) => entry.ns === 'custom-subagents')
    await apiCall(base, 'settings.mutate', {
      ns: 'custom-subagents',
      ops: [{ op: 'set', path: ['blockNestedDelegation'], value: true }],
      expectedRevision: customNs7.revision,
    })

    const created7 = await apiCall(base, 'session.create', { cwd: ROOT })
    await apiCall(base, 'session.prompt', {
      sessionId: created7.sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: 'Use delegate_agent for a depth chain smoke test.' }],
    })
    await waitFor(async () => {
      const value = await apiCall(base, 'session.history', { sessionId: created7.sessionId })
      const ended = value.events.some(({ event }) => event.type === 'turn/end')
      return ended ? value : null
    }, 30000, 250)

    const state7 = await readJson(`http://127.0.0.1:${mockPort}/state`)
    const scenario7Requests = state7.requests.slice(state6.requests.length)
    const blockedChain = scenario7Requests.filter((request) => request.childKind === 'depth-chain-tester' && !request.toolResult)
    if (blockedChain.length !== 1) {
      throw new Error(`policy-on chain did not stop at depth 1: ${JSON.stringify(blockedChain.map((request) => request.toolNames))}`)
    }
    if (blockedChain[0].toolNames.includes('delegate_agent')) {
      throw new Error(`policy-on depth-1 chain agent still sees delegate_agent: ${JSON.stringify(blockedChain[0].toolNames)}`)
    }

    console.log('E2E OK')
    console.log(JSON.stringify({
      sessionId: created.sessionId,
      childId: child.id,
      childLabel: child.label,
      rootToolsContainDelegate: rootRequest.toolNames.includes('delegate_agent'),
      childTools: childRequest.toolNames,
      assistantText,
      skillsSessionId: created2.sessionId,
      skillsChildLabel: child2.label,
      skillsChildTools: skillsChild.toolNames,
      modeSessionId: created3.sessionId,
      modeChildLabel: child3.label,
      modeChildTools: modeChild.toolNames,
      inheritedModeSessionId: created4.sessionId,
      inheritedModeChildLabel: child4.label,
      inheritedModeChildTools: inheritedModeChild.toolNames,
      recursiveSessionId: created5.sessionId,
      recursiveChildTools: recursiveChild.toolNames,
      depthChainLength: chainRequests.length,
      depthChainTools: chainRequests.map((request) => request.toolNames),
      blockedChainLength: blockedChain.length,
    }, null, 2))
  } finally {
    web.kill('SIGTERM')
    mock.kill('SIGTERM')
    await Promise.race([
      Promise.all([once(web, 'exit').catch(() => {}), once(mock, 'exit').catch(() => {})]),
      new Promise((resolvePromise) => setTimeout(resolvePromise, 2000)),
    ])
    if (process.env.E2E_KEEP_HOME) console.log('E2E_HOME_KEPT', home)
    else rmSync(home, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error?.stack ?? error)
  process.exitCode = 1
})
