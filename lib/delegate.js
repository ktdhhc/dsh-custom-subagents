import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { delegationDepthOf } from '@deepseek-ai/dsh-subagent'
import {
  DEFAULT_MODES,
  DELEGATION_DEPTH_LIMIT_MESSAGE,
  HARD_MAX_DEPTH,
  MODE_IDS,
  MODE_LABELS,
  ModelValidationError,
  canCreateAtDepth,
  filterDelegationDefinitions,
  isDefinitionEnabled,
  NESTED_DELEGATION_CREATION_TOOLS,
  NESTED_DELEGATION_GUARD_MESSAGE,
  renderCatalogDirectory,
  resolveDelegation,
} from './domain.js'
import { registerModeProviders } from './mode-provider.js'

export const name = 'custom-subagents-delegate'
export const inject = ['tools', 'subagents', 'llm', 'subagentDefinitions', 'agents']

/**
 * Cordis service key of the per-Host Delegate activation status store.
 *
 * The status lives in a per-Host store instead of a module-level singleton:
 * parallel Hosts, HMR remnants and test contexts can no longer overwrite each
 * other's verdicts. The Host provides the store (created in the Delegate's
 * apply scope) and the Catalog gateway reads it through this service.
 */
export const DELEGATE_STATUS_SERVICE = 'subagentDelegateStatus'

/**
 * Runtime activation status of the Delegate, surfaced to the settings page
 * through the Catalog gateway. A host update that replaces plugin files under
 * a live process can leave the Delegate's `ctx.inject` permanently pending
 * (its dependencies never arrive), which used to fail silently: the tool
 * never registered and no UI said why. The activation watchdog flips the
 * status to `degraded` after a timeout so the settings page can ask the user
 * to restart instead of leaving the symptom unexplained.
 */
export const DELEGATE_ACTIVATION_TIMEOUT_MS = 30_000

export function createDelegateStatusStore() {
  let state = 'pending' // 'pending' | 'ok' | 'degraded'
  let detail = null
  // Degraded reasons are tracked separately so a healed cause (e.g. a resolved
  // tool-name conflict) restores `ok` without erasing an unrelated one (e.g.
  // the activation timeout) that is still in effect.
  const degradedReasons = new Set()
  return {
    snapshot() {
      return { state, detail }
    },
    setOk() {
      degradedReasons.clear()
      state = 'ok'
      detail = null
    },
    addDegraded(reason, degradedDetail) {
      degradedReasons.add(reason)
      state = 'degraded'
      detail = degradedDetail
    },
    clearDegraded(reason) {
      degradedReasons.delete(reason)
      if (degradedReasons.size === 0 && state !== 'pending') {
        state = 'ok'
        detail = null
      }
    },
    reset() {
      degradedReasons.clear()
      state = 'pending'
      detail = null
    },
  }
}

export function getDelegateStatus(ctx) {
  const store = ctx?.get?.(DELEGATE_STATUS_SERVICE)
  return store?.snapshot?.() ?? { state: 'pending', detail: null }
}

export const Config = z.object({
  toolName: z.string().default('delegate_agent'),
  maxDirectoryEntries: z.natural().default(20),
  maxDirectoryTextBytes: z.natural().default(6000),
  activationTimeoutMs: z.natural().default(DELEGATE_ACTIVATION_TIMEOUT_MS),
})

function outputText(values) {
  return values
    .filter((value) => value && typeof value === 'object' && !Array.isArray(value) && value.type === 'text' && typeof value.text === 'string')
    .map((value) => value.text)
    .join('')
}

function stopReasonError(result) {
  switch (result.stopReason) {
    case 'completed': return undefined
    case 'aborted': return 'subagent run was cancelled'
    case 'error': return 'subagent run failed'
    case 'max-tokens': return 'subagent run hit its token limit before finishing'
    case 'refusal': return 'subagent declined the task'
    default: return `subagent run ended abnormally (${String(result.stopReason)})`
  }
}

function withPartialText(error, output) {
  const text = output
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
  return text.length === 0 ? error : `${error}\nPartial output before the run ended:\n${text}`
}

async function settleForegroundRun(run) {
  const [execution] = await Promise.allSettled([
    run.result.then((result) => {
      const error = stopReasonError(result)
      if (error !== undefined) throw new Error(withPartialText(error, result.output))
      return { kind: 'foreground', runId: run.id, output: result.output }
    }),
  ])
  const [disposal] = await Promise.allSettled([Promise.resolve().then(() => run.dispose())])
  if (execution.status === 'rejected') {
    if (disposal.status === 'rejected') {
      throw new AggregateError(
        [execution.reason, disposal.reason],
        `subagent run failed: ${String(execution.reason)}; dispose failed: ${String(disposal.reason)}`)
    }
    throw execution.reason
  }
  if (disposal.status === 'rejected') throw disposal.reason
  return execution.value
}

function truncateUtf8(value, maxBytes) {
  if (Buffer.byteLength(value, 'utf8') <= maxBytes) return value
  let result = ''
  for (const char of value) {
    if (Buffer.byteLength(result + char, 'utf8') > maxBytes - 1) break
    result += char
  }
  return `${result}…`
}

function toolSchema(toolName, ids, description) {
  return {
    name: toolName,
    description,
    parameters: {
      definition_id: {
        type: 'string',
        required: true,
        ...(ids.length > 0 ? { enum: ids } : {}),
        description: ids.length > 0
          ? 'Stable identity of the saved specialist to delegate to. Choose exactly one of the listed ids.'
          : 'No saved specialist definitions are currently usable in this session.',
      },
      description: {
        type: 'string',
        required: true,
        description: 'A short (3-5 word) display description of this delegation.',
      },
      prompt: {
        type: 'string',
        required: true,
        description: 'The task prompt delivered to the specialist. It may be brief when the specialist inherits this conversation; otherwise it must be complete and self-contained.',
      },
      mode: {
        type: 'string',
        description: 'Which enabled mode to run the specialist in. Omit for standard mode. The specialist definition lists its enabled modes.',
      },
      run_in_background: {
        type: 'boolean',
        description: 'Set true for independent work. The child runs in the background and returns a durable subagent id; use send_message for follow-ups. Defaults to false: wait for and return the result.',
      },
    },
  }
}

export function buildToolDescription(catalogDefinitions, visibleToolNames, options = {}) {
  const toolName = options.toolName ?? 'delegate_agent'
  const blockNestedDelegation = options.blockNestedDelegation === true
  const usable = []
  for (const definition of filterDelegationDefinitions(catalogDefinitions)) {
    const effectiveVisible = [...visibleToolNames, toolName]
    try {
      resolveDelegation(definition, {
        visibleToolNames: effectiveVisible,
        delegateToolName: toolName,
        mode: (definition.modes ?? DEFAULT_MODES)[0] ?? 'standard',
        blockNestedDelegation,
      })
      usable.push(definition)
    } catch {
      // A definition that cannot be satisfied by this exact parent session is omitted.
    }
  }
  const directory = renderCatalogDirectory(usable, {
    ...options,
    formatDefinition(definition) {
      const modes = (definition.modes ?? DEFAULT_MODES).map((mode) => MODE_LABELS[mode] ?? mode)
      const inheritance = definition.inheritTools === false ? 'does not inherit parent tools' : 'inherits parent tools'
      return `${definition.id}: ${definition.name} — ${definition.description} [modes: ${modes.join(', ')}; ${inheritance}]`
    },
  })
  const prefix = `Delegate a task to one of your saved specialist subagents. Each specialist is a reusable role with its own system prompt, model, context source, modes, and tools. The available specialists are listed below with stable ids.`
  if (directory.totalCount === 0) {
    return `${prefix}\nNo saved specialist definitions are currently usable in this session.`
  }
  return `${prefix}\n\nAvailable specialists:\n${directory.text}\n\nChoose definition_id by id and describe one concrete task.`
}

async function validateConcreteModel(llm, definition, signal) {
  if (definition.model.kind !== 'concrete') return
  const { provider, model } = definition.model
  try {
    await llm.resolveModelInfo(provider, model, signal)
  } catch (error) {
    throw new ModelValidationError(
      `model "${model}" on provider "${provider}" is unavailable or invalid: ${String(error?.message ?? error)}`,
      { cause: error })
  }
}

export function apply(ctx, config = {}) {
  const toolName = config.toolName ?? 'delegate_agent'
  const maxDirectoryEntries = config.maxDirectoryEntries ?? 20
  const maxDirectoryTextBytes = config.maxDirectoryTextBytes ?? 6000
  const activationTimeoutMs = config.activationTimeoutMs ?? DELEGATE_ACTIVATION_TIMEOUT_MS

  // The status store is per-apply (per-Host): a remount or HMR fiber gets its
  // own store, and a fresh apply cannot inherit a stale verdict from a
  // previous activation.
  const statusStore = createDelegateStatusStore()
  ctx.provide(DELEGATE_STATUS_SERVICE, statusStore)

  // The watchdog lives at apply scope, not inside the inject body: it must
  // run even while the injection is still pending (a dependency that never
  // arrives would otherwise leave the status pending forever). Each epoch
  // re-arms it: activation clears it, and an epoch disposer (dependency
  // removed) starts a fresh timeout for the next pending epoch.
  let epochWatchdog = null
  const armWatchdog = () => {
    clearTimeout(epochWatchdog)
    epochWatchdog = setTimeout(() => {
      if (statusStore.snapshot().state !== 'ok') {
        statusStore.addDegraded('timeout', '委派工具未完整激活，请重启 dsh 恢复。')
      }
    }, activationTimeoutMs)
    epochWatchdog.unref?.()
  }
  armWatchdog()

  // The Delegate consumes the Host-plane Definition Catalog as a formal
  // dependency. `ctx.inject` re-runs the body whenever the Catalog is
  // provided, removed, or re-provided, so activation is driven by Cordis
  // service lifecycle rather than a one-time `ctx.get` lookup.
  return ctx.inject(['tools', 'subagents', 'llm', 'subagentDefinitions', 'agents'], (injected) => {
    const tools = injected.get('tools')
    const subagents = injected.get('subagents')
    const llm = injected.get('llm')
    const catalog = injected.get('subagentDefinitions')

    const disposeModeProviders = registerModeProviders(injected)

    // Unified creation tool set (Spec 04-03): this plugin's own tool plus the
    // native creation tools, governed by the same eligibility rule.
    const creationTools = new Set([...NESTED_DELEGATION_CREATION_TOOLS, toolName])

    const agents = new Set()
  const conflicts = new Set()
  const agentDisposers = new Map()
  const visibilityDisposers = new Map()
  const agentGenerations = new Map()
  const agentToolIds = new Map()
  let disposed = false
  let toolMutationDepth = 0

  const visibleNames = (agent) => tools.schemas(agent).map((schema) => schema.name)

  // Visibility: ineligible agents must not see any creation tool. The
  // plugin's own `delegate_agent` is hidden by not registering it at all
  // (DSH restriction cannot filter scope-local tools); the native creation
  // tools are hidden through a deny restriction intersected with what the
  // agent actually sees, so unknown names never fail agent activation.
  const refreshVisibility = (agent) => {
    visibilityDisposers.get(agent)?.()
    visibilityDisposers.delete(agent)
    if (disposed || canCreateAtDepth(delegationDepthOf(agent), catalog.blockNestedDelegation)) return
    const visible = visibleNames(agent)
    const deny = NESTED_DELEGATION_CREATION_TOOLS.filter((name) => visible.includes(name))
    if (deny.length === 0) return
    visibilityDisposers.set(agent, agent.ctx.tools.restrict({ deny }))
  }

  const refreshAllVisibility = () => {
    for (const agent of [...agents]) refreshVisibility(agent)
  }

  // Execution backstop: the same eligibility rule, monotonic string denial
  // (DSH guards cannot be re-allowed by another guard). The reason
  // distinguishes the user policy from the hard depth budget, and both tell
  // the model to stop retrying and report the limit to its parent.
  const offGuard = tools.guard((exec) => {
    if (!exec.agent) return undefined
    if (!creationTools.has(exec.name)) return undefined
    const depth = delegationDepthOf(exec.agent)
    if (canCreateAtDepth(depth, catalog.blockNestedDelegation)) return undefined
    // Attribute the real constraint first: at the hard depth budget the call
    // is refused no matter how the policy is set, so the reason must be the
    // depth limit; only a purely policy-driven refusal names the policy.
    if (depth >= HARD_MAX_DEPTH) return DELEGATION_DEPTH_LIMIT_MESSAGE
    return NESTED_DELEGATION_GUARD_MESSAGE
  })

  const usableFor = (agent, definitions) => {
    const visible = visibleNames(agent)
    const effective = [...new Set([...visible, toolName])]
    const blockNestedDelegation = catalog.blockNestedDelegation === true
    const usable = []
    for (const definition of filterDelegationDefinitions(definitions)) {
      try {
        resolveDelegation(definition, {
          visibleToolNames: effective,
          delegateToolName: toolName,
          blockNestedDelegation,
        })
        usable.push(definition)
      } catch {
        // Unusable for this parent session: omitted from the directory.
      }
    }
    return usable
  }

  const registerForAgent = (agent, definitions) => {
    const usable = usableFor(agent, definitions)
    const ids = usable.map((definition) => definition.id)
    const description = buildToolDescription(usable, visibleNames(agent), {
      toolName,
      maxEntries: maxDirectoryEntries,
      maxTextBytes: maxDirectoryTextBytes,
      blockNestedDelegation: catalog.blockNestedDelegation === true,
    })
    const definition = defineTool({
      ...toolSchema(toolName, ids, description),
      output: {
        schema: {
          oneOf: [
            {
              type: 'object',
              additionalProperties: false,
              properties: {
                kind: { type: 'string', required: true, const: 'foreground' },
                runId: { type: 'string', required: true },
                output: { type: 'array', required: true, items: { type: 'json' } },
              },
            },
            {
              type: 'object',
              additionalProperties: false,
              properties: {
                kind: { type: 'string', required: true, const: 'background' },
                subagentId: { type: 'string', required: true },
              },
            },
          ],
        },
        render: (_args, value) => [{
          type: 'text',
          text: value.kind === 'background'
            ? `started background specialist subagent ${value.subagentId}`
            : outputText(value.output),
        }],
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const parent = exec.agent
        if (!parent) throw new Error(`${toolName} requires a calling agent (exec.agent was undefined)`)

        const definitionEntry = catalog.get(args.definition_id)
        if (!definitionEntry) {
          throw new Error(
            `specialist definition "${args.definition_id}" is not usable in this session; it may have been renamed, edited, deleted, or its tools are unavailable here`)
        }
        if (!isDefinitionEnabled(definitionEntry)) {
          throw new Error(
            `specialist definition "${definitionEntry.name}" is disabled; re-enable it in Settings → Subagents before delegating`)
        }

        const requestedMode = args.mode ?? 'standard'
        const snapshot = resolveDelegation(definitionEntry, {
          visibleToolNames: [...new Set([...visibleNames(parent), toolName])],
          delegateToolName: toolName,
          mode: requestedMode,
          blockNestedDelegation: catalog.blockNestedDelegation === true,
        })

        await validateConcreteModel(llm, definitionEntry, exec.signal)

        const backgroundStandard = args.run_in_background === true
          && snapshot.inheritTools === false
          && requestedMode === 'standard'
        const providerName = backgroundStandard
          ? (snapshot.context === 'inherit' ? 'fork' : 'spawn')
          : snapshot.provider
        const provider = subagents.getProvider(providerName)
        if (!provider) throw new Error(`subagent provider "${providerName}" is not registered`)
        if (!provider.capabilities.persona) throw new Error(`subagent provider "${providerName}" does not support a child persona`)
        if (!provider.capabilities.toolFilter) throw new Error(`subagent provider "${providerName}" does not support tool filtering`)
        if (!provider.capabilities.depthLimit) throw new Error(`subagent provider "${providerName}" does not support the recursion depth limit`)

        const label = truncateUtf8(`${definitionEntry.name}: ${args.description}`.trim(), 120)
        const request = {
          label,
          prompt: [{ type: 'text', text: args.prompt }],
          parent,
          persona: snapshot.persona,
          toolFilter: snapshot.toolFilter,
          maxDepth: HARD_MAX_DEPTH,
          agentPreset: snapshot.mode,
          inheritTools: snapshot.inheritTools,
          ...(providerName.startsWith('custom-') ? { delegateToolName: toolName } : {}),
          ...(snapshot.agentOptions !== undefined ? { agentOptions: snapshot.agentOptions } : {}),
        }

        if (args.run_in_background === true && provider.prepareContinuable === undefined) {
          throw new Error(`background execution is not available for specialist "${definitionEntry.name}" in ${MODE_LABELS[requestedMode] ?? requestedMode} mode; use foreground execution or Standard mode`)
        }

        if (args.run_in_background === true) {
          const started = await subagents.startContinuable({
            provider: providerName,
            label,
            request: {
              prompt: request.prompt,
              parent,
              persona: request.persona,
              toolFilter: request.toolFilter,
              maxDepth: request.maxDepth,
              agentPreset: request.agentPreset,
              inheritTools: request.inheritTools,
              ...(request.delegateToolName !== undefined ? { delegateToolName: request.delegateToolName } : {}),
              ...(request.agentOptions !== undefined ? { agentOptions: request.agentOptions } : {}),
            },
            signal: exec.signal,
          })
          return { kind: 'background', subagentId: started.childId }
        }

        const run = await subagents.start(providerName, { ...request, signal: exec.signal })
        return await settleForegroundRun(run)
      },
    })

    return agent.ctx.tools.register(definition)
  }

  const replaceTool = (agent, definitions) => {
    // Unified eligibility (Spec 04-02): the tool exists only for agents that
    // may create children right now; flipping the policy re-evaluates every
    // online agent through the same gate.
    if (!canCreateAtDepth(delegationDepthOf(agent), catalog.blockNestedDelegation)) {
      const previous = agentDisposers.get(agent)
      if (previous) {
        try {
          previous()
        } catch {
          // A stale disposer during agent teardown is harmless.
        }
      }
      agentDisposers.delete(agent)
      agentToolIds.delete(agent)
      conflicts.delete(agent)
      return
    }
    // The signature covers every fact that shapes the tool schema — the
    // policy and the full normalized definitions (enabled, name, description,
    // modes, tools, model) — so a refresh can never miss a change that only
    // alters text rather than ids.
    const signature = JSON.stringify([catalog.blockNestedDelegation === true, definitions])
    if (agentToolIds.get(agent) === signature) return
    toolMutationDepth += 1
    try {
      const previous = agentDisposers.get(agent)
      if (previous) {
        try {
          previous()
        } catch {
          // A stale disposer during agent teardown is harmless.
        }
      }
      agentDisposers.delete(agent)
      agentToolIds.delete(agent)
      // Name-conflict policy (Spec 04-04/06): never overwrite a
      // `delegate_agent` another plugin already exposed in this agent's
      // scope. The conflict is per-agent; a later `tools/change` re-evaluates
      // and registers once the other registration is released. The diagnostic
      // is emitted once per conflict, not on every refresh.
      if (visibleNames(agent).includes(toolName)) {
        if (!conflicts.has(agent)) {
          conflicts.add(agent)
          // The degraded reason is per-agent: one agent's conflict healing
          // must not clear another agent's still-active conflict.
          statusStore.addDegraded(`conflict:${agent.id}`, '另一个插件占用了 delegate_agent 工具名，请重启 dsh 或移除冲突插件。')
          ctx.logger?.warn(
            `custom-subagents-delegate: another plugin already registered "${toolName}" for agent ${agent.id}; keeping this agent without the custom tool (the tool resumes automatically when the conflict is released)`)
        }
        return
      }
      conflicts.delete(agent)
      statusStore.clearDegraded(`conflict:${agent.id}`)
      agentToolIds.set(agent, signature)
      agentDisposers.set(agent, registerForAgent(agent, definitions))
    } finally {
      toolMutationDepth -= 1
    }
  }

  const refreshAgent = (agent) => {
    if (disposed) return
    const generation = (agentGenerations.get(agent) ?? 0) + 1
    agentGenerations.set(agent, generation)
    try {
      replaceTool(agent, catalog.list())
    } catch (error) {
      ctx.logger?.warn(`custom-subagents-delegate: could not register ${toolName} for agent ${agent.id}: ${String(error?.message ?? error)}`)
    }
    void validateModels(agent, generation)
  }

  const validateModels = async (agent, generation) => {
    if (disposed || agentGenerations.get(agent) !== generation) return
    const definitions = catalog.list()
    const checked = await Promise.all(definitions.map(async (definition) => {
      if (definition.model.kind !== 'concrete') return definition
      try {
        await llm.resolveModelInfo(definition.model.provider, definition.model.model)
        return definition
      } catch {
        // Omit definitions whose concrete model is no longer routable.
        return null
      }
    }))
    const valid = checked.filter((definition) => definition !== null)
    if (disposed || agentGenerations.get(agent) !== generation) return
    try {
      replaceTool(agent, valid)
    } catch (error) {
      ctx.logger?.warn(`custom-subagents-delegate: could not refresh ${toolName} for agent ${agent.id}: ${String(error?.message ?? error)}`)
    }
  }

  const refreshAll = () => {
    if (toolMutationDepth > 0) return
    for (const agent of [...agents]) refreshAgent(agent)
  }

  const onCreated = ({ agent }) => {
    if (disposed) return
    // Every published agent is tracked; eligibility for `delegate_agent` is
    // decided per refresh by the unified gate, so a later policy flip can
    // reach agents created under the previous policy.
    agents.add(agent)
    refreshVisibility(agent)
    refreshAgent(agent)
  }

  const onDisposed = ({ agent }) => {
    agents.delete(agent)
    conflicts.delete(agent)
    statusStore.clearDegraded(`conflict:${agent.id}`)
    visibilityDisposers.get(agent)?.()
    visibilityDisposers.delete(agent)
    agentGenerations.delete(agent)
    agentToolIds.delete(agent)
    const dispose = agentDisposers.get(agent)
    agentDisposers.delete(agent)
    try {
      dispose?.()
    } catch {
      // Agent disposal already removed its scoped registrations.
    }
  }

  const root = injected.root ?? injected
  const offCreated = root.on('agent/created', onCreated)
  const offDisposed = root.on('agent/disposed', onDisposed)
  const offCatalog = catalog.watch(() => {
    refreshAll()
    refreshAllVisibility()
  })
  const offLlm = root.on('llm/adapters-updated', refreshAll)
  const offTools = root.on('tools/change', refreshAll)

  // Backfill agents that were already live before this epoch activated: the
  // listener above only sees future publications, and a hot-mounted plugin
  // must serve the current session without requiring it to be recreated.
  const registry = injected.get('agents')
  for (const existing of registry?.list?.() ?? []) {
    if (existing && existing !== undefined) refreshAgent(existing)
  }

  // Only now is the Delegate fully active: providers, guards, listeners and
  // the online-agent backfill have all succeeded. A failure anywhere above
  // rejected the inject body instead of being reported as healthy.
  statusStore.setOk()
  clearTimeout(epochWatchdog)

  // Returning a disposer from `ctx.inject` runs it when any declared
  // dependency changes or the surrounding fiber is unloaded.
  return () => {
    disposed = true
    clearTimeout(epochWatchdog)
    statusStore.reset()
    for (const agent of conflicts) statusStore.clearDegraded(`conflict:${agent.id}`)
    offGuard()
    disposeModeProviders()
    offCreated()
    offDisposed()
    offCatalog()
    offLlm()
    offTools()
    for (const dispose of visibilityDisposers.values()) {
      try { dispose() } catch {}
    }
    visibilityDisposers.clear()
    for (const dispose of agentDisposers.values()) {
      try {
        dispose()
      } catch {
        // Best-effort cleanup; each agent fiber owns its scoped registrations.
      }
    }
    agentDisposers.clear()
    agentGenerations.clear()
    agentToolIds.clear()
    agents.clear()
    conflicts.clear()
    // A new pending epoch begins (dependency change); re-arm so a dependency
    // that never comes back still degrades. After a final unload this timer
    // is unref'd and touches only the discarded store, so it is harmless.
    armWatchdog()
  }
  })
}
