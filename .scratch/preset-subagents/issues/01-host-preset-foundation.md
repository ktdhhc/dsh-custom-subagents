# 01 — Host 预置基座：Explorer 模板、启动播种、防删防护

**What to build:** 全新安装启动后，子 Agent 目录自动包含一个内置 Explorer 预置定义（只读工具 read/glob/grep、父模型、全新上下文、标准模式、启用，带预置标记）。Host 写入路径是权威防线：通过目录 replace 删除预置被中文校验错误拒绝；停用与编辑照常。每次启动幂等补种缺失的预置（写入冲突时重读重试），已存在的条目——含用户修改过的 prompt 与停用状态——一律不覆盖。

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

## 测试接缝（预先约定，只在接缝上写测试）

- **Host 生命周期**：`apply()` + 真实 Cordis Context + fake settings 服务（重启 = 用保存的值重新 apply）
- **Host 目录接口**：catalog 的 `list/replace` + settings 持久化结果
- **解码接口**：持久化定义的公共解码入口

## TDD 循环（红先于绿，一次一个循环）

1. 🔴 全新环境 `apply()` 后目录恰好新增一条 Explorer：预置标记、read/glob/grep、Parent Model、Fresh context、Standard mode、启用 → 🟢 Explorer 模板 + 启动补种写入（tracer bullet，打通全链路）
2. 🔴 同值重启后仍只有一条、无重复 → 🟢 按 presetId 判缺失的幂等合并
3. 🔴 手工从持久化数据中删掉预置后重启能恢复
4. 🔴 已有预置被用户停用/改过 prompt，重启后原样保留（补种绝不覆盖）
5. 🔴 经目录接口 replace 一个缺失已知预置的候选列表 → 校验错误（中文提示"预置子 Agent 不能删除，只能停用"）且持久化未变 → 🟢 保留性断言接入 replace 路径
6. 🔴 停用状态的预置可通过 replace；删除普通定义不受任何影响
7. 🔴 非法的预置标记值经解码接口被丢弃（仅已知 presetId 被承认）

## 执行规则

- 红先于绿：每个循环先跑出失败测试，再写刚好让它通过的最小实现。
- 禁止把 7 个红灯测试一次性写完（水平切片反模式）。
- 重构不在循环内，留给 review 阶段。

## 验收 checklist

- [ ] 循环 1–7 全部绿
- [ ] 全量 `npm test` 通过（现有测试零回归）
