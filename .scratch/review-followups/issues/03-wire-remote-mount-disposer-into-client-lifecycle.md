# 03 — 将 Remote mount disposer 接入客户端 Cordis 生命周期

**Source:** 2026-08-20 代码审查（以 6f975ac 为基点）P0，对应 Spec 03「Remote mount disposer 由客户端 Cordis effect 拥有，卸载和 HMR 时恰好执行一次」（docs/specs/03-official-plugin-distribution-and-client-bundle.md，用户故事 11 与测试决策）。

**What to build:** 客户端挂载 Typert Remote contribution 后，`$mount()` 返回的 disposer 必须由发起挂载的那个 Cordis effect 拥有：页面卸载、HMR 或 fiber 重启时该 disposer 恰好被调用一次，Remote namespace 被干净释放；重新挂载后不出现重复 namespace、重复注册或陈旧状态。当前实现把 disposer 存进内部状态对象却从未在任何清理路径调用它，effect 回调在成功路径返回 undefined，导致卸载时 namespace 泄漏。修复后，挂载失败路径行为保持不变（状态进入 failed、给出可操作错误，不影响 Settings 页其余功能）。

**Blocked by:** None — can start immediately.

**Status:** done

- [ ] 持有 `$mount()` disposer 的 effect 在清理时恰好调用它一次（成功路径回调返回或注册了真正的清理函数，而非只存入状态对象）
- [ ] 卸载/HMR/重启后重新挂载，不产生重复 Remote namespace 或重复服务注册
- [ ] 挂载失败路径行为不变：状态为 failed、错误信息可操作、不调用 disposer
- [ ] 新增覆盖 mount → unmount（→ 再 mount）生命周期的测试，断言 disposer 恰好调用一次且无重复注册
- [ ] 现有客户端测试与 UI smoke 全部通过
- [ ] 本票只修生命周期接线，不改变 Remote 的契约 schema 或 Settings 页交互
