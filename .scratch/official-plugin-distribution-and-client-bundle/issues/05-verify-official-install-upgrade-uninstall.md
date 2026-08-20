# 05 — 验证官方安装、升级与卸载生命周期

**Spec:** docs/specs/03-official-plugin-distribution-and-client-bundle.md（官方安装、升级与卸载；测试决策）

**What to build:** 使用预构建本地 tarball和官方 `dsh plugin --profile` CLI，在干净 rc.8 profile 中完成安装、启动、使用、升级和卸载。安装后无需软链、手工 patch 或复制 Preset即可使用 Settings 和 Delegate；升级保留定义与嵌套策略；卸载清理全部插件贡献而不影响其他 profile 配置。

**Blocked by:** 04 — 增加客户端陈旧与 npm pack 发布门禁；`.scratch/host-delegation-and-unified-nesting-policy/issues/06-verify-host-delegation-depth-matrix-e2e.md` — Host 委派深度矩阵 E2E。

**Status:** ready-for-agent

- [ ] 测试通过 `dsh plugin --profile <name> add ./package.tgz` 安装到全新 rc.8 profile
- [ ] `dsh --profile <name> --dump-config` 显示本 Bundle 配置层且默认 Preset未被改写
- [ ] 实际启动 Web 后 Settings 页面、Catalog Remote 和根 Agent `delegate_agent` 可用
- [ ] 安装流程不创建源码软链、不手工复制 Preset、不使用仓库 `.dsh-home`
- [ ] 升级使用明确的 pnpm 转发语义，并保留 Definition Catalog 与 `blockNestedDelegation`
- [ ] 升级后加载新客户端产物且 Remote namespace 不重复
- [ ] `dsh plugin --profile <name> remove dsh-custom-subagents` 后 Host、Settings section、Remote namespace、工具和 providers 全部清理
- [ ] 卸载不修改其他 profile 插件和用户覆盖
