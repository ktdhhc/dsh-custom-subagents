# 04 — 增加客户端陈旧与 npm pack 发布门禁

**Spec:** docs/specs/03-official-plugin-distribution-and-client-bundle.md（发布检查）

**What to build:** 维护者从干净 checkout 可以重建并验证客户端和 npm tarball。CI/pack 前拒绝陈旧产物、package self-import、缺失 patch/类型/许可证或意外开发文件；产出经过验证的本地 tarball，但不自动发布到 npm。

**Blocked by:** 02 — 建立正式客户端构建并静态组合 Remote；03 — 建立官方 Bundle manifest 与公开包契约。

**Status:** ready-for-agent

- [ ] 从干净源码重建客户端后，产物差异会使陈旧检查失败
- [ ] 静态检查拒绝客户端 bundle 中的本包裸名或子路径 self-import
- [ ] 客户端入口、source map、`dsh.client` 和 Bundle patch 存在性自动校验
- [ ] `npm pack --dry-run` 或等效检查断言必需资产和排除列表
- [ ] 每个公开 export 的 JavaScript 与 types 都从 pack 内容解析成功
- [ ] pack/prepare 脚本先生成或验证客户端，不依赖用户授权 npm/tarball install-time build
- [ ] 自动化只产出并验证 tarball，不执行 npm publish
