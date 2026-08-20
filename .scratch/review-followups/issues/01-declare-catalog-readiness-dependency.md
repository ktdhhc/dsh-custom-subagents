# 01 — 声明 Delegate 的 Definition Catalog 就绪依赖

**Source:** docs/handoffs/2026-08-20-dsh-subagents-review-and-spec-decisions.md（P1-1）

**What to build:** Delegate 必须把 Definition Catalog 声明为正式的 Cordis 激活依赖，而不是在启动后用一次即时查询碰运气。当 Delegate 比 Catalog 更早挂载时，它应保持等待而不是抛错；Catalog 就绪后自动激活并注册恰好一个委派工具；Catalog 被移除时自动卸载相关注册；Catalog 重新提供后再次正确激活且不产生重复工具、监听器或 provider。类型声明应让插件消费者和维护者能从 Cordis Context 上安全访问该服务。

**Blocked by:** None — can start immediately.

**Status:** done

- [x] Delegate 在依赖声明中包含 Definition Catalog 服务，Cordis 能据此安排激活顺序
- [x] Cordis Context 类型声明包含 Definition Catalog 服务及其实际公开接口
- [x] Delegate 先于 Catalog 挂载时保持等待，不抛出缺少服务的启动错误
- [x] Catalog 提供后 Delegate 自动激活，并为适用 Agent 注册恰好一个 delegate_agent
- [x] Catalog 移除后 Delegate 自动卸载其工具、监听器和 provider 注册
- [x] Catalog 重新提供后 Delegate 能再次激活，且不存在重复 delegate_agent、重复监听器或陈旧 disposer
- [x] 使用真实 Cordis 生命周期而非手工调用 apply 的测试覆盖等待、激活、卸载和重新提供全过程
- [x] 本票不迁移 Delegate 到 Host、不升级 DSH 版本，也不改变嵌套委派产品语义
