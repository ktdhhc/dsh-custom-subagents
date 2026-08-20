# 01 — 从 Host 统一挂载 Delegate

**Spec:** docs/specs/04-host-delegation-and-unified-nesting-policy.md（Host 统一挂载）

**What to build:** Delegate 不再依赖专用 Agent Preset，而由 Host 主插件在 Catalog 和 DSH 服务就绪后挂载。Host 观察所有已发布 Agent 的创建与销毁，为根 Agent 建立作用域 `delegate_agent` 注册并在 Agent/插件卸载时精确清理。此票先建立 Host 生命周期骨架，嵌套 Agent 资格与全局策略由后续票扩展。

**Blocked by:** `.scratch/review-followups/issues/01-declare-catalog-readiness-dependency.md` — 声明 Delegate 的 Definition Catalog 就绪依赖；`.scratch/official-plugin-distribution-and-client-bundle/issues/01-upgrade-dsh-baseline-to-rc8.md` — 升级并验证 DSH rc.8 基线。

**Status:** ready-for-agent

- [ ] Host 主插件在 Catalog、tools、subagents、llm 等正式依赖就绪后激活 Delegate
- [ ] 不再要求 Agent Preset 行显式挂载 Delegate
- [ ] root Context 监听所有 `agent/created` 和 `agent/disposed`
- [ ] 深度 0 的根 Agent 获得恰好一个作用域 `delegate_agent`
- [ ] Agent dispose、Host卸载和 HMR 会精确移除工具、监听与 provider 注册
- [ ] Delegate 先于 Catalog 时等待，Catalog 移除/恢复时正确卸载/重激活
- [ ] 真实 Cordis 生命周期测试覆盖挂载、Agent 创建、销毁、Host 重载和无重复注册
