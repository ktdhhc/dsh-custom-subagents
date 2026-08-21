# 07 — 将 mode provider 注册纳入 effect 生命周期并校验同名契约

**Source:** 2026-08-21 代码审查（基点 2a6ae63）P1，对应 Spec 04「provider 注册保持 effect-scoped。已存在同名同契约 provider 可复用；同名冲突明确失败」（docs/specs/04-host-delegation-and-unified-nesting-policy.md 实现决策与其卸载/HMR 测试决策）。当前 `registerProvider` 返回的 disposer 被丢弃，插件卸载时六个 `custom-*` provider 泄漏；`getProvider() === undefined` 预检又会静默复用任何同名 provider，不校验契约。

**What to build:** 插件挂载期间注册的六个自定义 mode provider 与 Delegate 的其余注册同生命周期：卸载、HMR 或 fiber 重启时被恰好释放一次，重新挂载后可干净再注册。遇到同名 provider 时，契约一致则复用并保证不重复注册；契约不一致则明确失败并给出可操作错误，绝不静默接管他人注册。该行为由真实 Cordis 生命周期测试（而非仅 fake registry）覆盖。

**Blocked by:** None — can start immediately.

**Status:** done

- [x] 每个 `custom-*` provider 的注册 disposer 被持有并接入宿主 effect 清理，卸载时恰好调用一次
- [x] 卸载→重挂载循环后不残留过期 provider，也不产生重复注册
- [x] 同名同契约 provider 复用时行为正确；同名不同契约时明确失败且错误可操作
- [x] 使用真实 Cordis 生命周期的测试覆盖挂载、卸载、重挂载与同名冲突场景
- [x] 全部测试与 UI/E2E smoke 通过
- [x] 本票不改变 provider 的能力标志、工具继承语义或嵌套策略
