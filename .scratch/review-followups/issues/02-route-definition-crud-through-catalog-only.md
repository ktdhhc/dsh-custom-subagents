# 02 — 定义 CRUD 只能经过 Definition Catalog

**Source:** docs/handoffs/2026-08-20-dsh-subagents-review-and-spec-decisions.md（P1-2）

**What to build:** Settings → 子 Agent 页面创建、编辑、复制、启停和删除定义时，只能调用 Definition Catalog 的整目录写接口。Remote Catalog 尚未就绪或挂载失败时，页面必须诚实地禁止定义写操作并显示可操作的状态说明，不能回退到通用 Settings mutation 绕过整目录校验、标准化和并发冲突映射。全局 blockNestedDelegation 策略是 namespace 级字段，仍可通过通用 Settings mutation 持久化，不属于定义 CRUD。

**Blocked by:** None — can start immediately.

**Status:** done

- [x] 客户端不再通过通用 Settings mutation 写 definitions 集合
- [x] Catalog Remote 具有明确的 loading、ready 和 failed 状态，页面不会把未挂载误判为可写
- [x] Catalog 未就绪时，创建、编辑、复制、启停和删除定义均不可提交，并显示简洁且可操作的错误或只读说明
- [x] Catalog 就绪时，所有定义 CRUD 只调用 Catalog 的整目录 replace 接口并携带预期 revision
- [x] 成功写入使用 Catalog 返回的规范化快照刷新 UI；校验错误和 revision 冲突继续映射为可恢复提示
- [x] blockNestedDelegation 策略字段仍可通过通用 Settings mutation 保存、热更新并在重启后恢复
- [x] 测试使用拒绝 definitions 写入的通用 Settings adapter，证明 Catalog 就绪时 UI 的创建、编辑、复制、启停和删除仍全部成功
- [x] 测试证明 Catalog 未就绪或挂载失败时没有任何 definitions 通用写入发生
- [x] 本票不解决客户端 package self-import；Remote contribution 的正式静态组合由 Spec 03 负责
