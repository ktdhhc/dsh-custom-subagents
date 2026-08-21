# 09 — 集成断言原生创建工具同样使用硬深度上限 3

**Source:** 2026-08-21 代码审查（基点 2a6ae63）P1，对应 Spec 04 测试决策「集成测试确认 profile 中原生创建工具也使用 3，不依赖仅有的 UI 隐藏」。当前测试套件没有任何断言覆盖该不变量；若 rc.8 升级改变原生 `subagent`/`subagent_fork` 的深度语义，策略一致性会静默失守。

**What to build:** 在真实 DSH profile（或等价的高保真集成环境）中挂载插件后，测试确认原生创建工具 `subagent`、`subagent_fork` 与本插件的 `delegate_agent` 在硬深度上限 3 上行为一致：到达上限时三者都以硬深度理由拒绝，而不是仅被 UI 可见性隐藏。该断言作为 rc 升级契约测试的一部分运行，DSH 原生行为漂移时测试变红。

**Blocked by:** None — can start immediately.

**Status:** done

- [x] 集成测试覆盖原生 `subagent`/`subagent_fork` 在深度 3 处被硬深度上限拒绝
- [x] 同场景下 `delegate_agent` 的拒绝理由与原生工具一致地区分策略与硬深度
- [x] 测试运行在真实或高保真 DSH 装配中，而非只测插件内部 helper
- [x] 现有深度矩阵 E2E 与全部测试不回归
- [x] 本票只加验证，不改变任何运行时行为
