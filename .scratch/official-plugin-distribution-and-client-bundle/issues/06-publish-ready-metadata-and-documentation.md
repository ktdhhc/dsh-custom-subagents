# 06 — 完成公开发布 metadata 与安装文档

**Spec:** docs/specs/03-official-plugin-distribution-and-client-bundle.md（发布检查、补充说明）

**What to build:** README 和包 metadata 把官方 Bundle 安装作为产品路径，把仓库开发挂载明确标为开发方式。文档准确描述 rc.8 基线、npm/tarball 安装、升级、卸载、构建、pack 验证和 Git 源安装限制；包具备公开发布条件，但本票不执行实际发布。

**Blocked by:** 05 — 验证官方安装、升级与卸载生命周期。

**Status:** ready-for-agent

- [ ] README 以 `dsh plugin --profile <name> add <package-or-tarball>` 作为正常安装方式
- [ ] 文档给出卸载命令和经过测试的升级命令，不发明独立插件协议
- [ ] 软链、隔离 DSH_HOME 和开发 profile 移到开发章节，不再作为用户安装步骤
- [ ] 文档明确仅支持 DSH rc.8，且不要求复制/选择专用 Preset
- [ ] 构建、watch、测试、pack 和发布前验证命令与实际 scripts 一致
- [ ] Git 安装说明 prepare/allowBuilds 的安全含义，或明确标为非首选
- [ ] package description、keywords/repository 等公开 metadata 完整，仓库可添加 dsh-plugin topic 的操作不自动执行
- [ ] 本票不执行 npm publish、GitHub release 或外部发布动作
