# 01 — 升级并验证 DSH rc.8 基线

**Spec:** docs/specs/03-official-plugin-distribution-and-client-bundle.md（DSH 兼容基线）

**What to build:** 项目只承诺支持 DeepSeek Harness `0.1.0-rc.8`。所有 Host 依赖与客户端 peer 依赖使用一致的 rc.8 范围，lockfile 不再混入 rc.7；现有单元、真实委派 E2E 和 UI 冒烟在 rc.8 上全部通过。升级中发现的公开类型或运行时契约变化应在本票内适配，不保留 rc.7 条件分支。

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [ ] 所有 `@deepseek-ai/dsh-*` Host 依赖和客户端 peer 依赖统一为 `^0.1.0-rc.8`
- [ ] lockfile 中本插件直接依赖链不再解析 rc.7
- [ ] subagent provider、工具守卫、Settings、Typert 和客户端接口按 rc.8 公开契约适配
- [ ] 不引入 rc.7/rc.8 条件分支或双版本矩阵
- [ ] 单元测试、真实委派 E2E 和 UI 冒烟全部在 rc.8 上通过
- [ ] 依赖基线和支持范围在发布文档中明确记录
