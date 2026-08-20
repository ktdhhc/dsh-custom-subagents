# 05 — 移除专用 Preset 的正常运行依赖

**Spec:** docs/specs/04-host-delegation-and-unified-nesting-policy.md（模式 Provider 与 Preset 退出）

**What to build:** 公开安装与正常运行不再复制、选择或依赖 `custom-subagents` 专用 Agent Preset。开发模板和测试 profile 只通过 Host 插件行激活功能，默认 Preset 保持 DSH 自身配置；非标准模式仍可由内部 mode provider 显式挂载标准 code/cordis Preset，不改变“可用模式”产品语义。

**Blocked by:** 04 — 持久化并热更新统一嵌套策略。

**Status:** ready-for-agent

- [ ] 正常运行不再要求 `.agent-presets/custom-subagents`
- [ ] 开发模板和测试 profile 不复制专用 Preset，也不把默认 Preset改为 custom-subagents
- [ ] Host 插件行单独激活 Catalog、Settings、Delegate 和策略
- [ ] standard/code/cordis 可用模式继续正常运行，非标准模式内部挂载对应官方 Agent Preset
- [ ] 删除或隔离过时的专用 Preset 资产和 bootstrap 复制逻辑，不影响公开包
- [ ] README 和脚本不再把复制/选择专用 Preset作为必要步骤
- [ ] 测试在默认 DSH Preset 下证明根 Agent 获得 `delegate_agent` 且模式委派通过
