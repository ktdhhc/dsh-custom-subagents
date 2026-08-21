import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import {
  CatalogValidationError,
  DEFINITIONS_FIELD,
  SETTINGS_NAMESPACE,
  loadDefinitionCatalog,
} from './domain.js'

var __runInitializers = function (thisArg, initializers, value) {
  var useValue = arguments.length > 2
  for (var i = 0; i < initializers.length; i++) {
    value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg)
  }
  return useValue ? value : void 0
}

var __esDecorate = function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
  function accept(f) {
    if (f !== void 0 && typeof f !== 'function') throw new TypeError('Function expected')
    return f
  }
  var kind = contextIn.kind
  var key = kind === 'getter' ? 'get' : kind === 'setter' ? 'set' : 'value'
  var target = !descriptorIn && ctor ? contextIn['static'] ? ctor : ctor.prototype : null
  var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {})
  var _, done = false
  for (var i = decorators.length - 1; i >= 0; i--) {
    var context = {}
    for (var p in contextIn) context[p] = p === 'access' ? {} : contextIn[p]
    for (var p in contextIn.access) context.access[p] = contextIn.access[p]
    context.addInitializer = function (f) {
      if (done) throw new TypeError('Cannot add initializers after decoration has completed')
      extraInitializers.push(accept(f || null))
    }
    var result = (0, decorators[i])(kind === 'accessor' ? {
      get: descriptor.get,
      set: descriptor.set,
    } : descriptor[key], context)
    if (kind === 'accessor') {
      if (result === void 0) continue
      if (result === null || typeof result !== 'object') throw new TypeError('Object expected')
      if (_ = accept(result.get)) descriptor.get = _
      if (_ = accept(result.set)) descriptor.set = _
      if (_ = accept(result.init)) initializers.unshift(_)
    } else if (_ = accept(result)) {
      if (kind === 'field') initializers.unshift(_)
      else descriptor[key] = _
    }
  }
  if (target) Object.defineProperty(target, contextIn.name, descriptor)
  done = true
}

function buildRecoveryNotice(loaded) {
  const parts = []
  if (loaded.invalid.length > 0) parts.push(`${loaded.invalid.length} 条无效定义已忽略`)
  if (loaded.collidingIds.length > 0) parts.push(`${loaded.collidingIds.length} 条名称冲突的定义已排除`)
  if (parts.length === 0) return null
  return `${parts.join('；')}。可在 Host 设置文档中修复后重新加载。`
}

function readRevision(settings) {
  const described = settings.describe?.() ?? []
  const found = described.find((entry) => String(entry.ns) === SETTINGS_NAMESPACE)
  return found?.revision ?? 0
}

function readRawDefinitions(settings) {
  const described = settings.describe?.() ?? []
  const found = described.find((entry) => String(entry.ns) === SETTINGS_NAMESPACE)
  const raw = found?.user?.[DEFINITIONS_FIELD] ?? found?.value?.[DEFINITIONS_FIELD]
  return Array.isArray(raw) ? raw : []
}

let SubagentCatalogGateway = (() => {
  let _classSuper = TypertRemoteService
  let _instanceExtraInitializers = []
  let _list_decorators
  let _replace_decorators
  return class SubagentCatalogGateway extends _classSuper {
    static {
      const _metadata = typeof Symbol === 'function' && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0
      _list_decorators = [Remote('list')]
      _replace_decorators = [Remote('replace')]
      __esDecorate(this, null, _list_decorators, {
        kind: 'method',
        name: 'list',
        static: false,
        private: false,
        access: { has: (obj) => 'list' in obj, get: (obj) => obj.list },
        metadata: _metadata,
      }, null, _instanceExtraInitializers)
      __esDecorate(this, null, _replace_decorators, {
        kind: 'method',
        name: 'replace',
        static: false,
        private: false,
        access: { has: (obj) => 'replace' in obj, get: (obj) => obj.replace },
        metadata: _metadata,
      }, null, _instanceExtraInitializers)
      if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata })
    }

    static inject = ['settings']

    constructor(ctx) {
      super(ctx, 'subagentCatalog')
      __runInitializers(this, _instanceExtraInitializers)
    }

    list() {
      const catalog = this.ctx.get('subagentDefinitions')
      if (!catalog) throw new Error('custom-subagents: catalog is unavailable')
      const loaded = loadDefinitionCatalog(readRawDefinitions(this.ctx.settings), { logger: this.ctx.logger })
      return {
        definitions: catalog.list(),
        revision: readRevision(this.ctx.settings),
        recoveryNotice: buildRecoveryNotice(loaded),
        blockNestedDelegation: catalog.blockNestedDelegation === true,
      }
    }

    async replace(request) {
      const catalog = this.ctx.get('subagentDefinitions')
      if (!catalog) {
        return { ok: false, error: { code: 'catalog-validation-error', message: 'catalog is unavailable' } }
      }
      try {
        const value = await catalog.replace(request.definitions, { expectedRevision: request.expectedRevision })
        return { ok: true, value }
      } catch (error) {
        if (error instanceof CatalogValidationError) {
          return { ok: false, error: { code: 'catalog-validation-error', message: String(error.message ?? error) } }
        }
        // Host and plugin each carry their own dsh-settings copy (npx cache vs
        // profile node_modules), so instanceof is unreliable across installs.
        // The settings service always sets a stable code on conflicts.
        if (error?.code === 'SETTINGS_CONFLICT') {
          return { ok: false, error: { code: 'catalog-conflict', expected: error.expected, actual: error.actual } }
        }
        throw error
      }
    }
  }
})()

export { SubagentCatalogGateway, SubagentCatalogGateway as default }
