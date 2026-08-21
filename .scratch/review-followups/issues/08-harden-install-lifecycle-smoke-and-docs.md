# 08 — 修复安装生命周期 smoke 的可移植性与发布文档准确性

**Source:** 2026-08-21 代码审查（基点 2a6ae63）P1/P2 三项：安装 smoke 定位 dsh CLI 的 fallback 分支把 bin.js 的**文件内容**当作可执行路径返回（目前仅靠本机 npx 缓存分支恰好命中才通过）；定位逻辑硬编码了单台机器的用户目录路径；README 声称 Git 安装会运行包的 `prepare` 脚本，但 package.json 并无 `prepare`（Spec 03 票 06 验收框要求文档准确）；`makeSettingsYaml` 名义生成 YAML 实际输出 JSON。

**What to build:** 官方安装/升级/卸载生命周期 smoke 在任何满足前提的开发机上行为一致：dsh CLI 的每个候选定位分支都返回真实可执行路径，全部候选缺失时给出可操作错误；不存在对特定用户目录的隐式依赖。README 的安装、升级、Git 安装说明与 package.json 实际 scripts 逐条吻合。辅助函数的命名与其实际产出一致。

**Blocked by:** None — can start immediately.

**Status:** done

- [x] dsh CLI 定位的每个分支（含 fallback）都返回真实可执行文件路径；找不到时错误信息指明如何安装前提依赖
- [x] 移除对特定机器绝对路径的硬编码依赖，或将其降级为可配置候选之一
- [x] 在 fallback 分支上做一次真实运行验证（而非仅默认分支）
- [x] README 中 Git 安装的 `prepare` 说法与 package.json 实际 scripts 一致；其余安装/升级/卸载命令逐条可复现
- [x] `makeSettingsYaml` 命名或实现二选一修正，使名实相符
- [x] `npm run test:install` 通过，其余测试与门禁不回归
