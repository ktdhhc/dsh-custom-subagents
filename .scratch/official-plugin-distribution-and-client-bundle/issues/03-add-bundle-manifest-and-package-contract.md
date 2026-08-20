# 03 — 建立官方 Bundle manifest 与公开包契约

**Spec:** docs/specs/03-official-plugin-distribution-and-client-bundle.md（Bundle 与包结构、Host 激活）

**What to build:** npm 包成为可由 DSH 官方 plugin CLI 激活的公开 Bundle。package metadata 指向根 patch；patch 只挂载 Host 主插件，不改变用户默认 Preset；tarball 包含运行时、客户端、类型、Typert、patch 和许可证，并排除开发垃圾。所有 exports 和声明都能从实际打包内容解析。

**Blocked by:** 02 — 建立正式客户端构建并静态组合 Remote；`.scratch/host-delegation-and-unified-nesting-policy/issues/05-remove-dedicated-preset-runtime-dependency.md` — 移除专用 Preset 正常运行依赖。

**Status:** ready-for-agent

- [ ] package metadata 声明 `dsh.bundle.patch` 指向根 `cordis.patch.yml`
- [ ] patch 只插入稳定 id 的 Host 插件行，name 使用安装后的包名
- [ ] patch 不修改默认 Agent Preset，不引用用户目录中的专用 Preset
- [ ] 移除 `private: true`，新增 MIT LICENSE 文件并保留 license metadata
- [ ] `files` 包含 Host/客户端产物、source map、类型、Typert 描述、patch、LICENSE 和必要文档
- [ ] tarball 不包含 `.dsh-home`、sessions、scratch、浏览器下载或测试缓存
- [ ] 所有 exports 与 types 从 tarball 中可解析，不存在声明漂移
- [ ] 自动包契约测试验证 manifest、patch 和文件白名单
