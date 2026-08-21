# 06 — 修复已发布的 `./remote` 导出并让包契约门禁真实解析导出

**Source:** 2026-08-21 代码审查（基点 2a6ae63）P0。Typert 单一来源改造后，`build-typert.js` 逐字节派生 Remote contribution，其中对契约 schema 的 import 路径未随派生文件名改写，导致 package.json 声明的 `./remote` 导出在真实 `import()` 时抛模块不存在；而包契约测试的「导出可解析」检查只做文件存在性判断，无法发现该破损——这同时暴露 review-followups 04「契约被破坏时测试必须变红」尚未真正达成。

**What to build:** 消费者 `import('dsh-custom-subagents/remote')`（以及 package.json 声明的每一个导出）都能真实解析并加载成功，得到的 Remote contribution 与 Host 侧 Typert 描述符契约一致。派生管道保证产出物的内部引用与 `lib/` 实际文件名一致。包契约门禁对声明的导出执行真实模块解析（而非仅检查文件存在），任何导出破损都会让发布前检查变红。

**Blocked by:** None — can start immediately.

**Status:** done

- [x] `dsh-custom-subagents/remote` 及其余声明的导出均可被真实 import 成功
- [x] 派生的 Typert 产物内部引用指向 `lib/` 中真实存在的文件，单一来源原则不回退
- [x] 包契约门禁对每个声明的导出做真实解析；制造一个破损导出时测试/门禁确实失败（反例验证）
- [x] 构建、staleness、pack 门禁与全部测试通过
- [x] review-followups 票 04、05 的验收框按实际代码状态重新核对并勾选
- [x] 本票不改变 Remote 契约 schema 或方法签名
