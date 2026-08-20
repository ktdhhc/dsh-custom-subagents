# 06 — 验证 Host 委派、深度矩阵与冲突恢复 E2E

**Spec:** docs/specs/04-host-delegation-and-unified-nesting-policy.md（测试决策）

**What to build:** 在真实 rc.8 Cordis/DSH 运行时中验证 Host 统一委派的完整矩阵：根/子 Agent、深度 0–3、策略两值、三种创建工具、三种控制工具、策略热切换、重启持久化、Catalog 热更新、同名冲突恢复和卸载清理。测试不依赖专用 Preset，是 Spec 03 官方安装 E2E 的运行时前置门禁。

**Blocked by:** 05 — 移除专用 Preset 的正常运行依赖。

**Status:** ready-for-agent

- [ ] 自动矩阵覆盖 policy=false/true × depth 0/1/2/3
- [ ] 三种创建工具的可见性与执行结果逐格符合统一资格规则
- [ ] 三种控制工具在所有子 Agent 深度均不被本插件拦截
- [ ] policy=false 时 depth 2 可创建 depth 3，depth 3 无法创建 depth 4
- [ ] 运行中 false↔true 热切换立即影响执行并最终刷新工具面
- [ ] 重启后策略、定义和 enabled 状态保持
- [ ] Catalog 变化更新所有合资格在线 Agent 目录
- [ ] 另一个插件同 scope 注册 `delegate_agent` 时不被覆盖；冲突只影响该 Agent，释放后自动恢复
- [ ] Host 卸载/HMR 清理所有 scoped tools、restrictions、guards、listeners 和 providers
- [ ] 全流程不复制或选择专用 Preset
