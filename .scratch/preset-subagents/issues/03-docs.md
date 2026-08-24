# 03 — 文档：Spec 05 + README + CONTEXT.md

**What to build:** 把预置机制的定型行为写成文档：新增 Spec 05（问题陈述 / 解决方案 / 实现决策：presetId 语义、播种与防删策略、升级策略=只补缺不推送 / 测试决策 / 不在范围内：不做预置版本迁移、不锁定编辑）；README「快速上手」提一句内置 Explorer、「列表页操作」注明预置只可停用不可删除；CONTEXT.md 补一行接缝说明。

**Blocked by:**
- 01 — Host 预置基座：Explorer 模板、启动播种、防删防护
- 02 — 客户端与线协议适配：隐藏删除入口、「预置」徽章、副本剥离标记

**Status:** ready-for-agent

## 说明

本票无代码行为，不适用 red→green 循环。验证方式为对照已交付行为逐条核对文档一致性：

## 验收 checklist

- [ ] docs/specs/05-preset-subagents.md 存在且五个章节齐全，内容与实际行为一致（播种时机、防删语义、升级策略、范围外声明）
- [ ] README「快速上手」提到内置 Explorer 及其只读定位
- [ ] README「列表页操作」注明预置只能停用、不能删除
- [ ] CONTEXT.md 有预置机制的一行接缝说明
