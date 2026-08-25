# 01 — 建立可信的 Delegate 激活状态机

**What to build:** 让 Host 对 Delegate 激活状态的判断与实际可用性一致。每个 Host/fiber 独立维护状态；每次依赖注入周期都从 `pending` 开始并获得独立 watchdog；只有 provider、监听器、工具注册基础设施和现有 Agent 回填完成后才进入 `ok`。任何阻止 `delegate_agent` 实际可用的激活或注册失败都进入 `degraded`，依赖移除、恢复、HMR 和并行 Host 不得相互覆盖状态。

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

## Problem / failure scenarios

- 当前激活状态是模块全局单例。两个 Host、HMR 新旧 fiber 或并行测试可以互相 reset/clear；健康实例可掩盖异常实例，旧 disposer 也可覆盖新实例状态。
- watchdog 只在最初 `apply` 时创建。第一次激活成功后若 Catalog 或其他正式依赖被移除，状态变回 `pending`，但不会开始新的超时周期，永久缺失也不会进入 `degraded`。
- 当前在依赖刚进入注入体时就报告 `ok`。后续 provider、监听器或 Agent scope 工具注册失败仅写日志，状态仍误报正常。
- Delegate 晚于已有 Agent 激活时只监听未来的创建事件，不回填 Host 注册表中的现有 Agent；当前会话可能没有 `delegate_agent`，但状态仍为 `ok`。

## Acceptance criteria

- [ ] Delegate 激活状态归属于一个明确的 Host/fiber 生命周期，不再由进程级模块单例作为权威状态；并行 Host、HMR 新旧实例和测试 Context 不会互相修改状态。
- [ ] 每次正式依赖集合进入等待状态时建立新的 activation epoch 和 watchdog；该 epoch 成功、被替换或卸载时精确取消自己的计时器。
- [ ] 任一 epoch 超时后进入 `degraded`；依赖随后恢复并完成完整激活后可回到 `ok`。
- [ ] 依赖在首次成功激活后被移除并永久缺失时，也会在超时后从 `pending` 进入 `degraded`。
- [ ] 只有 mode providers、全局 guard、生命周期监听器、Catalog/LLM/tools 监听和当前在线 Agent 的适用工具注册完成后才报告 `ok`。
- [ ] 激活基础设施失败，或某个本应获得 `delegate_agent` 的 Agent 注册失败时，产生可操作的 `degraded` 状态；不得只记录日志后继续报告 `ok`。
- [ ] 同名工具冲突继续按 Agent 隔离，不覆盖其他插件；冲突 Agent 消失或冲突释放后重新评估。一个 Agent 的恢复不得清除其他 Agent 或其他 activation epoch 的故障。
- [ ] Delegate 激活时遍历 Host 当前在线 Agent，并与监听未来 `agent/created` 使用同一幂等注册路径；热挂载到已有会话后，合资格 Agent 无需重建会话即可获得恰好一个 `delegate_agent`。
- [ ] Catalog/依赖移除、恢复、Host 卸载和 HMR 会精确清理对应 epoch 的 tool/provider/listener/disposer；不产生重复注册或陈旧回调。
- [ ] Catalog Gateway 能读取当前 Host 对应的状态快照，不会读取其他 Host/fiber 的状态。

## Test requirements

- [ ] 使用真实 Cordis `Context` 覆盖两个并行 Host：一个超时 degraded、另一个正常 ok，二者状态互不覆盖。
- [ ] 覆盖 HMR 新旧 fiber 重叠：旧 disposer 不得把新实例状态改为 pending/degraded。
- [ ] 覆盖首次成功后移除正式依赖、等待超时、重新提供并恢复 ok 的完整 epoch 生命周期。
- [ ] 注入 provider contract 冲突或工具注册异常，断言状态不是 ok。
- [ ] 在 Delegate 激活前创建根 Agent，激活后断言该现有 Agent 获得且只获得一个 `delegate_agent`。
- [ ] 保留现有根/子 Agent、策略开关、同名冲突恢复和卸载清理测试，并确保全量测试保持通过。

## References

- `docs/specs/04-host-delegation-and-unified-nesting-policy.md`：Host 统一挂载、同名工具冲突、Agent 生命周期及 HMR 清理。
- `.scratch/review-followups/issues/01-declare-catalog-readiness-dependency.md`：Catalog 移除、恢复与无重复激活。
- `.scratch/host-delegation-and-unified-nesting-policy/issues/01-mount-delegate-from-host.md`：Host 观察全部已发布 Agent 并建立作用域工具注册。
- Commit `9f1984c`：30 秒 watchdog、`pending/ok/degraded` 和设置页恢复提示的直接需求来源。

## Non-goals

- 不改变子 Agent 定义、委派参数、模型选择、工具权限或嵌套深度产品语义。
- 不在本票实现 Web 设置页的刷新或黄色警告渲染；客户端闭环由票 02 完成。
- 不迁移到第三方插件协议，也不修改 dshmarket 的热更新实现。
