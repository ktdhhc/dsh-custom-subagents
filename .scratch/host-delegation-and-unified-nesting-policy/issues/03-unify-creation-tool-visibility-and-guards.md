# 03 — 统一三种创建工具的可见性与执行守卫

**Spec:** docs/specs/04-host-delegation-and-unified-nesting-policy.md（可见性与执行守卫、硬深度上限）

**What to build:** `delegate_agent`、`subagent`、`subagent_fork` 共享同一创建资格。无资格 Agent 看不到三种创建工具；若通过陈旧 schema 或并发窗口执行，Host 全局单调守卫明确拒绝。达到硬深度上限与用户开启禁止嵌套分别给出可操作原因。控制既有实例的三种工具始终不受本插件拦截。

**Blocked by:** 02 — 按 Agent 深度与全局策略动态注册 Delegate。

**Status:** ready-for-agent

- [ ] 创建工具集合固定为 `delegate_agent`、`subagent`、`subagent_fork`
- [ ] 控制工具 `list_agents`、`send_message`、`interrupt_agent` 不在隐藏或守卫集合
- [ ] `delegate_agent` 通过注册/disposer控制可见性，不依赖 restriction 隐藏 scope-local 工具
- [ ] 原生创建工具通过与实际可见继承工具求交集后的 restriction deny 隐藏
- [ ] 全局 guard 对三种创建工具执行同一资格判定，拒绝是单调的
- [ ] 拒绝原因区分 `blockNestedDelegation` 与 HARD_MAX_DEPTH，并要求停止重试
- [ ] 每次自定义委派请求继续传 `maxDepth=3`，provider 缺少 depthLimit 时明确失败
- [ ] 测试覆盖三种创建工具在策略/深度矩阵中的可见性和执行；三种控制工具始终放行
- [ ] 多 guard 组合无法翻盘本插件拒绝，deny 不含未知工具
