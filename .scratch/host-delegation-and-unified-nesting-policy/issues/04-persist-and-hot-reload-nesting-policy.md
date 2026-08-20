# 04 — 持久化并热更新统一嵌套策略

**Spec:** docs/specs/04-host-delegation-and-unified-nesting-policy.md（策略持久化与热更新）

**What to build:** `blockNestedDelegation` 是 definitions 之外的全局持久化策略，默认 false。用户切换后立即写入 settings，并同时刷新所有在线 Agent 的 `delegate_agent` 注册、原生创建工具可见性和执行守卫；重启后恢复同一值。变化只影响未来创建，不中断已运行实例。

**Blocked by:** 03 — 统一三种创建工具的可见性与执行守卫。

**Status:** ready-for-agent

- [ ] settings 缺字段时归一化为 false，存量配置默认允许嵌套
- [ ] UI 每次切换立即通过通用 Settings mutation 写 `blockNestedDelegation`
- [ ] definitions CRUD 仍只经过 Catalog Remote，与策略写路径严格分离
- [ ] false→true 后已运行子 Agent 的三种创建调用立即被 guard 拒绝，工具面最终隐藏
- [ ] true→false 后未达深度上限的在线子 Agent 获得 `delegate_agent` 并恢复原生创建工具
- [ ] 策略切换不打断或删除已运行子 Agent 实例
- [ ] 停止并重启 DSH 后恢复相同布尔值
- [ ] 热切换与重启测试覆盖 true/false、深度 0–3 和并发中的陈旧 schema
