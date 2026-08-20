# 02 — 按 Agent 深度与全局策略动态注册 Delegate

**Spec:** docs/specs/04-host-delegation-and-unified-nesting-policy.md（资格矩阵、Catalog 与工具目录）

**What to build:** Host 对每个在线 Agent 使用统一资格函数决定是否注册 `delegate_agent`：根 Agent 始终有资格；策略关闭时深度小于 3 的子 Agent 有资格；策略开启或达到深度 3 时无资格。Catalog、模型和工具面变化会刷新所有合资格 Agent 的目录，定义过滤继续针对每个 Agent 自身权限。

**Blocked by:** 01 — 从 Host 统一挂载 Delegate。

**Status:** ready-for-agent

- [ ] 资格规则为 depth 0 始终允许；policy=false 且 depth<3 允许；其余拒绝
- [ ] 策略关闭时 depth 1/2 Agent 获得 `delegate_agent`，depth 3 不获得
- [ ] 策略开启时所有 depth>0 Agent 不获得，根 Agent仍获得
- [ ] Catalog enabled/name/description/modes/tools 变化刷新每个合资格在线 Agent 的 schema和目录
- [ ] LLM adapter 与 Agent 工具面变化重新评估定义可用性
- [ ] 子 Agent 的定义工具解析只使用其自身实际可见工具，绝不扩大权限
- [ ] 签名覆盖所有影响工具 schema/描述的事实，不因 id 未变漏掉更新
- [ ] 测试覆盖 policy × depth 0/1/2/3 的 `delegate_agent` 可见性矩阵
