# 02 — 让设置页实时呈现 Delegate 降级状态

**What to build:** 当 Delegate 激活状态或 Catalog Remote 生命周期变化时，设置页自动获得最新快照并更新 UI。用户无需手动点击刷新：Remote 从 loading 进入 ready/failed 后页面立即离开旧状态；Delegate 从 pending 进入 degraded 后列表顶部自动出现黄色警告「委派工具未完整激活，请重启 dsh 恢复。」；恢复为 ok 后警告自动消失。

**Blocked by:** 01 — 建立可信的 Delegate 激活状态机。

**Status:** ready-for-agent

## Problem / failure scenarios

- 当前 Delegate 状态只在 Catalog `list()` 时读取。watchdog 在 Host 内把状态改为 `degraded` 后，没有事件、订阅或轮询触发客户端重新调用 `list()`，页面会永久保留旧的 `pending`/`ok` 快照。
- Controller 初次刷新时若 Remote 仍为 `loading`，会直接返回；Remote 后续变成 `ready` 或 `failed` 时只修改外部可变对象，没有通知 controller。设置页可永久显示“正在加载子 Agent…”。
- 现有 schema 测试只验证字段可解析，Host 测试只验证 Gateway 返回状态；没有验证状态变化最终进入真实客户端 bundle 并渲染/移除警告。

## Acceptance criteria

- [ ] 客户端对 Catalog Remote 的 `loading → ready`、`loading → failed`、卸载和重新挂载有明确的可观察通知；每次转换都会刷新 controller 快照。
- [ ] Remote 延迟就绪时，页面自动从 loading 进入 ready，并立即执行 Catalog `list()`；不要求 settings 发生额外变更，也不要求用户点击刷新。
- [ ] Remote 挂载失败时，页面自动进入现有 Catalog failed 体验并给出可操作说明，不停留在 loading。
- [ ] 设置页订阅票 01 提供的 Host 作用域 Delegate 状态变化，或采用等价的有界刷新机制；`pending → degraded` 后自动获取最新状态。
- [ ] Delegate 状态为 `degraded` 时，子 Agent 列表顶部显示黄色警告「委派工具未完整激活，请重启 dsh 恢复。」。
- [ ] 状态恢复为 `ok` 后，警告自动消失；不得依赖页面重载、手动刷新或 settings 写入。
- [ ] 状态为 `pending` 时不提前显示故障警告，但必须保持可观察，能够在 watchdog 超时后自动转换；必要时可显示非错误的短暂加载状态。
- [ ] 老 Host 未返回 `delegateStatus` 时保持向后兼容，不误报 degraded，也不破坏定义管理。
- [ ] 页面卸载/HMR 后释放所有状态订阅、定时器或 Remote 监听，不发生重复刷新和陈旧更新。

## Test requirements

- [ ] 使用真实构建后的客户端 bundle 模拟 Settings 已 ready、Remote 延迟提供；断言 controller 自动从 loading 进入 ready。
- [ ] 模拟 Remote mount 失败，断言 controller 自动进入 failed，不需要手动调用 refresh。
- [ ] 模拟 Host 状态先为 pending、随后由 watchdog 变为 degraded；断言不手动刷新即可在组件树中找到准确的黄色警告文案。
- [ ] 模拟 degraded 恢复为 ok，断言警告自动消失。
- [ ] 覆盖 Remote 卸载/重挂载和客户端 HMR，断言订阅/轮询精确清理且不重复调用 Catalog。
- [ ] 保留 Typert schema 向后兼容、Catalog CRUD 只走 Remote 和 client bundle freshness 门禁。

## References

- `docs/specs/02-subagents-settings-and-nesting-policy.md`：设置页错误与恢复提示应简洁、可操作。
- `docs/specs/03-official-plugin-distribution-and-client-bundle.md`：Remote mount 生命周期、明确失败状态和客户端 HMR 清理。
- `.scratch/review-followups/issues/02-route-definition-crud-through-catalog-only.md`：Catalog Remote 的 loading/ready/failed 状态先例。
- Commit `9f1984c`：设置页黄色警告和“半挂载不再无声”的直接需求来源。

## Non-goals

- 不重新设计票 01 的 Host 激活状态判定。
- 不改变现有定义 CRUD、预置保护、嵌套委派策略或工具执行语义。
- 不增加全局 toast、系统通知或对话内模型提示；本票只完成 Settings → 子 Agent 页面内的状态闭环。
