import { randomUUID } from 'node:crypto'
import { foldConsumedWork } from '@deepseek-ai/dsh-agent'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import {
  appendDelegatedPolicyOverrides,
  assertSubagentMaxDepth,
  captureDelegatedPolicyOverrides,
  childSessionMeta,
  finalAssistantOutput,
  resolveChildAgentOptions,
  resolveChildDepth,
} from '@deepseek-ai/dsh-subagent'
import { DEFAULT_MODES, MODE_IDS, AGENT_CONTROL_TOOLS } from './domain.js'

const SUBAGENT_DELEGATION_CONTEXT = 'You are a delegated subagent: your permission scope was fixed when you were started and cannot be widened from inside this session — operations that require approval are rejected automatically. When the task needs access beyond that scope, do not retry the denied operation; state the limitation in your reply so the delegating agent can handle it.'

function toStopReason(reason) {
  switch (reason?.kind) {
    case 'completed': return 'completed'
    case 'max-tokens': return 'max-tokens'
    case 'aborted': return 'aborted'
    case 'blocked': return 'refusal'
    default: return 'error'
  }
}

function prePublicationAbort() {
  return new Error('subagent request was aborted before child publication')
}

function completedTurnPrefix(parent) {
  const events = parent.session.events
  const lastEnd = events.findLast((event) => event.type === 'turn/end')
  if (lastEnd === undefined) return []
  return events.slice(0, lastEnd.seq + 1)
}

function attachDescriptorAppend(childCtx, descriptor) {
  let appended = false
  childCtx.on('agent/pre-step', async ({ agent }, next) => {
    const decision = await next()
    if (!appended && decision.kind === 'enter') {
      appended = true
      agent.session.append('subagent/descriptor', descriptor)
    }
    return decision
  })
}

function readResult(child, boundary, cancelled) {
  const own = child.session.events.slice(boundary)
  const lastEnd = foldConsumedWork(own).end
  const output = finalAssistantOutput(own) ?? []
  const recorded = toStopReason(lastEnd?.data.reason)
  return {
    output,
    stopReason: cancelled && recorded !== 'completed' ? 'aborted' : recorded,
  }
}

function drivePublishedRun(handle, signal, prompt, childId, boundary) {
  const child = handle.agent
  const flags = { cancelled: false }
  const onAbort = () => {
    flags.cancelled = true
    child.cancel({ kind: 'parent' })
  }
  signal.addEventListener('abort', onAbort, { once: true })
  if (signal.aborted) onAbort()
  const result = (async () => {
    try {
      if (!flags.cancelled) {
        child.followup(createUserMessage({
          content: prompt,
          source: { kind: 'user' },
        }))
        await child.whenIdle()
      }
      return readResult(child, boundary, flags.cancelled)
    } finally {
      signal.removeEventListener('abort', onAbort)
    }
  })()
  return {
    id: childId,
    localAgent: child,
    result,
    async dispose() {
      signal.removeEventListener('abort', onAbort)
      flags.cancelled = true
      const disposal = (await Promise.allSettled([handle.dispose(), result]))[0]
      if (disposal.status === 'rejected') throw disposal.reason
    },
  }
}

/**
 * Copy the parent's visible tool definitions into the child's own layer.
 *
 * This is how tool inheritance stays independent from mode selection: the
 * child mounts the requested mode's preset (which supplies mode-specific tools
 * and prompt sections), and then additionally inherits every tool the parent
 * can see. `delegate_agent` is deliberately excluded so recursive custom
 * delegation stays retired, and `run_code` is excluded because it is a
 * reserved presentation transport rather than a registrable tool.
 */
function inheritParentTools(childCtx, parent, options = {}) {
  const tools = parent.ctx?.tools
  if (!tools || typeof tools.schemas !== 'function' || !childCtx.tools || typeof childCtx.tools.register !== 'function') {
    return 0
  }
  const excluded = new Set([
    ...AGENT_CONTROL_TOOLS,
    'run_code',
    ...(options.delegateToolName ? [options.delegateToolName] : []),
  ])
  const names = tools.schemas(parent).map((schema) => schema.name)
  let copied = 0
  for (const name of names) {
    if (excluded.has(name)) continue
    const definition = tools.get(name, parent)
    if (!definition) continue
    childCtx.tools.register(definition)
    copied += 1
  }
  return copied
}

/**
 * One-shot in-process provider driver that mounts an explicit agent preset.
 *
 * Mode is independent from tool inheritance:
 * - `inheritTools: true` mounts the requested mode and also copies the
 *   parent's visible tools into the child, so the child keeps inherited tools
 *   while still running in the selected mode.
 * - `inheritTools: false` mounts the requested mode and restricts the child to
 *   the definition's selected capabilities.
 */
export async function startModeRun(request, options = {}) {
  assertSubagentMaxDepth(request.maxDepth)
  if (request.signal.aborted) throw prePublicationAbort()
  const parent = request.parent
  const childDepth = resolveChildDepth(parent, request.maxDepth)
  const childId = SessionId(randomUUID())
  const seed = options.seed
  const activationBoundary = seed?.length ?? 0
  const inheritedPolicies = captureDelegatedPolicyOverrides(parent)
  const mode = MODE_IDS.includes(request.agentPreset) ? request.agentPreset : DEFAULT_MODES[0]

  const setup = async (childCtx) => {
    appendDelegatedPolicyOverrides(childCtx.agent.session, inheritedPolicies)
    const agentPresets = childCtx.get('agentPresets')
    if (agentPresets) {
      await agentPresets.mount(childCtx, mode)
    }
    if (request.inheritTools === true) {
      inheritParentTools(childCtx, parent, { delegateToolName: request.delegateToolName })
    } else if (request.toolFilter !== undefined) {
      childCtx.tools.restrict(request.toolFilter)
    }
    childCtx.systemPrompt.context({
      name: 'subagent:delegation',
      order: 120,
      text: SUBAGENT_DELEGATION_CONTEXT,
    })
    if (request.persona !== undefined) {
      childCtx.systemPrompt.section({
        name: 'deployment:persona',
        order: 0,
        text: request.persona,
      })
    }
    attachDescriptorAppend(childCtx, request.descriptor)
  }

  const meta = childSessionMeta(parent, childDepth, activationBoundary)
  meta.agentPreset = mode

  return drivePublishedRun(await parent.ctx.agents.create({
    sessionId: childId,
    meta,
    ...seed !== undefined ? { seed } : {},
    agentOptions: resolveChildAgentOptions(parent, request.agentOptions, childDepth),
    signal: request.signal,
    setup,
  }), request.signal, request.prompt, childId, activationBoundary)
}

/**
 * Register `custom-spawn-<mode>` and `custom-fork-<mode>` providers. They are
 * used whenever the selected mode must be mounted explicitly: either because
 * the definition does not inherit parent tools, or because a non-standard mode
 * is requested while still inheriting parent tools.
 *
 * Each registration is effect-scoped: `registerProvider` returns an exact
 * Cordis disposer that this function hands back to the caller (the Delegate
 * host), so unload/HMR releases every provider exactly once. A same-name
 * provider with a different contract must fail loudly — rc.8's
 * `registerProvider` already throws on a duplicate name, and the pre-check
 * below only reuses the name when the contract is identical.
 */
export function registerModeProviders(ctx) {
  const subagents = ctx.subagents
  const disposers = []
  for (const kind of ['spawn', 'fork']) {
    for (const mode of MODE_IDS) {
      const inheritsParentContext = kind === 'fork'
      const provider = {
        name: `custom-${kind}-${mode}`,
        capabilities: {
          outputSchema: false,
          depthLimit: true,
          toolFilter: true,
          persona: true,
        },
        inheritsParentContext,
        start(request) {
          return startModeRun(request, inheritsParentContext ? { seed: completedTurnPrefix(request.parent) } : {})
        },
      }
      const existing = subagents.getProvider(provider.name)
      if (existing === undefined) {
        disposers.push(subagents.registerProvider(provider))
        continue
      }
      const sameContract = JSON.stringify(existing.capabilities) === JSON.stringify(provider.capabilities)
        && existing.inheritsParentContext === provider.inheritsParentContext
      if (!sameContract) {
        throw new Error(
          `custom-subagents-delegate: a subagent provider named "${provider.name}" is already registered with a different contract; refusing to reuse it`)
      }
      // Same name, same contract: reuse without a second registration.
    }
  }
  return () => {
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        // Best-effort release; the registry may already be gone.
      }
    }
  }
}
