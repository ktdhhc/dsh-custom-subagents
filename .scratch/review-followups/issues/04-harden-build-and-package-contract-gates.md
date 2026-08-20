# 04 — 加固构建与包契约门禁

**Source:** 2026-08-20 代码审查（以 6f975ac 为基点）P1 两项：self-import 静态门禁窄于 Spec 03（「静态检查拒绝客户端产物中的本包裸名或子路径 self-import」）；包契约测试中存在 `|| true` 恒真断言（test/package-contract.test.js），使该门禁形同虚设。

**What to build:** 发布门禁必须诚实且覆盖规格要求的全部 self-import 形态。客户端产物（及源码）中出现本包裸名（`dsh-custom-subagents`）或任意子路径（如 `/remote`、`/client`、`./lib/...` 回本包的相对逃逸）的动态或静态 import，构建检查与包契约测试都应拒绝，而不是只匹配 `import('dsh-custom-subagents/remote')` 这一个精确字符串。同时，包契约测试中的每一条断言都必须真实生效——不存在恒真或恒假的空断言；被断言的包契约（bundle patch 指向、files 白名单、不含 dedicated Preset 依赖等）破坏时测试必须变红。

**Blocked by:** None — can start immediately.

**Status:** done

- [ ] 构建检查拒绝客户端产物中本包裸名和任意子路径的 import（静态与动态），而非仅单一精确字符串
- [ ] 包契约测试同步覆盖上述形态，并包含正面用例（合法 bundle 不被误伤）
- [ ] 删除或重写恒真断言：相关包契约被破坏时测试确实失败（可通过对 fixture/临时包做反例验证）
- [ ] 门禁报错信息指出违规形态与位置，可操作
- [ ] 现有构建、staleness 检查与全部测试通过
- [ ] 本票只加固门禁与测试，不改变包契约本身的内容（patch 路径、files 列表、依赖范围保持不变）
