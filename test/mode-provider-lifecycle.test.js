import test from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import SubagentRuntime, { SubagentError } from '@deepseek-ai/dsh-subagent'
import { registerModeProviders } from '../lib/mode-provider.js'

/**
 * Spec 04 / review 07 seam: the six custom mode providers must live in the
 * Delegate's effect scope. Unloading the host must release them exactly once,
 * remounting must register them again without duplicates, and a same-name
 * provider with a different contract must fail loudly instead of being
 * silently reused. Uses the REAL Cordis lifecycle and the REAL SubagentRuntime
 * registry so the effect disposer returned by registerProvider is honored.
 */

function makeHost(ctx, runtime) {
  const iso = ctx.isolate('delegate-host')
  // The real Delegate registers providers from inside its `ctx.inject` body
  // and returns the combined disposer, so the host plugin follows the same
  // shape: the inject callback returns the provider disposer, which the
  // Delegate's host fiber owns and `registry.delete` releases.
  const plugin = {
    inject: ['subagents'],
    apply() {
      return registerModeProviders({
        subagents: runtime,
        get: (name) => (name === 'subagents' ? runtime : undefined),
        root: ctx,
      })
    },
  }
  const fiber = iso.plugin(plugin)
  return { iso, fiber, plugin }
}

async function unload({ iso, plugin }) {
  iso.registry.delete(plugin)
  // Fiber teardown runs through the async inertia chain.
  await new Promise((resolve) => setTimeout(resolve, 20))
}

const PROVIDER_NAMES = [
  'custom-spawn-standard', 'custom-spawn-code', 'custom-spawn-cordis',
  'custom-fork-standard', 'custom-fork-code', 'custom-fork-cordis',
]

test('07: providers are registered on mount and released exactly once on unload', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  const runtime = new SubagentRuntime(ctx)
  const host = makeHost(ctx, runtime)
  await host.fiber
  await new Promise((resolve) => setTimeout(resolve, 10))

  for (const name of PROVIDER_NAMES) {
    assert.ok(runtime.getProvider(name), `${name} must be registered after mount`)
  }

  await unload(host)
  for (const name of PROVIDER_NAMES) {
    assert.equal(runtime.getProvider(name), undefined, `${name} must be released after unload`)
  }
})

test('07: remounting after unload registers cleanly without duplicates', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  const runtime = new SubagentRuntime(ctx)
  const host = makeHost(ctx, runtime)
  await host.fiber
  await new Promise((resolve) => setTimeout(resolve, 10))
  await unload(host)

  const host2 = makeHost(ctx, runtime)
  await host2.fiber
  await new Promise((resolve) => setTimeout(resolve, 10))
  for (const name of PROVIDER_NAMES) {
    assert.ok(runtime.getProvider(name), `${name} must be registered again after remount`)
  }
  await unload(host2)
  for (const name of PROVIDER_NAMES) {
    assert.equal(runtime.getProvider(name), undefined, `${name} must be released after the second unload`)
  }
})

test('07: a same-name provider with a different contract fails loudly', async () => {
  const ctx = new Context()
  await ctx.plugin(() => {})
  const runtime = new SubagentRuntime(ctx)
  const host = makeHost(ctx, runtime)
  await host.fiber
  await new Promise((resolve) => setTimeout(resolve, 10))

  // Another plugin claims the same name with a different contract.
  const foreign = {
    name: 'custom-spawn-standard',
    capabilities: { outputSchema: true, depthLimit: false, toolFilter: false, persona: false },
    inheritsParentContext: false,
    start() { throw new Error('foreign provider') },
  }
  assert.throws(
    () => runtime.registerProvider(foreign),
    (error) => error instanceof SubagentError && /already registered/.test(error.message),
    'a same-name provider with a different contract must be rejected, not silently reused',
  )
  await unload(host)
})
