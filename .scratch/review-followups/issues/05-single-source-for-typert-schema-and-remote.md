# 05 — 消除 Typert schema/Remote 的双份源码，建立单一来源

**Source:** 2026-08-20 代码审查（以 6f975ac 为基点）P1：`src/client/schemas.js` 与 `lib/typert.schemas.js` 逐字节重复，`src/client/remote.js` 与 `lib/typert.remote-client.js` 仅 import 路径不同；两份手工维护的副本意味着 schema 漂移风险，且 staleness 门禁只守护 src→bundle、不守护这对孪生文件（Duplicated Code + Shotgun Surgery）。

**What to build:** Typert Remote 的契约 schema 与 contribution 定义在仓库中只有一份权威源码，Host 侧与客户端侧都从它派生。维护者修改 schema 时只改一处；任一副本漂移都会在测试或构建门禁处变红，而不是静默发布不一致的契约。客户端 bundle 依然静态内联 Remote contribution（不引入本包 self-import），Host 侧 Typert 描述符行为不变。采用「客户端从 Host 侧权威模块再导出/派生，由构建器内联」或等价方案；方案选择以不产生新的运行时依赖、不破坏现有 staleness 门禁为准。

**Blocked by:** None — can start immediately.

**Status:** done

- [ ] schema 与 Remote contribution 各只有一份权威源码，另一处改为派生（再导出、构建期生成或共享模块）
- [ ] 新增或调整测试/门禁：权威源码与派生产物不一致时明确失败
- [ ] 客户端 bundle 仍静态内联 Remote contribution，产物中无本包裸名或子路径 import
- [ ] Host 侧 Typert 描述符与 Catalog Remote 契约行为不变，相关测试全部通过
- [ ] staleness 检查、构建与全部测试通过
- [ ] 本票只合并重复源码，不改变 schema 字段、Remote 方法签名或 Settings 页行为
