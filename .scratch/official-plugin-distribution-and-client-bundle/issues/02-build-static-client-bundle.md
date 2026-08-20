# 02 — 建立正式客户端构建并静态组合 Remote

**Spec:** docs/specs/03-official-plugin-distribution-and-client-bundle.md（客户端源码与构建、Typert Remote 静态组合）

**What to build:** Settings 客户端从可维护源码通过正式、可复现的 tsdown 构建生成 DSH lazy-CJS bundle。Typert Remote contribution 静态进入同一个客户端节点，激活时直接 mount，卸载/HMR 时恰好 dispose；产物不再动态自引用本包。构建失败或 Remote mount 失败有明确状态，定义 CRUD 不回退到通用 Settings 写入。

**Blocked by:** 01 — 升级并验证 DSH rc.8 基线；`.scratch/review-followups/issues/02-route-definition-crud-through-catalog-only.md` — 定义 CRUD 只能经过 Definition Catalog。

**Status:** ready-for-agent

- [ ] 建立客户端源码入口，生成 `exports["./client"]` 指向的 lazy-CJS bundle与 source map
- [ ] 使用 tsdown，并把 React/DSH 客户端包声明为模块图 external
- [ ] UI 与 Remote contribution 静态打入同一客户端 package row
- [ ] 客户端不再执行本包裸名或子路径的动态 self-import
- [ ] Remote mount disposer 由客户端 Cordis effect 拥有，卸载和 HMR 时恰好执行一次
- [ ] Remote mount 失败使 Catalog 进入明确 failed 状态，定义 CRUD 保持不可写且无 definitions fallback
- [ ] 构建脚本支持一次构建与 watch，构建产物不再作为手工编辑源
- [ ] 测试覆盖静态 Remote mount/dispose、无重复 namespace、lazy-CJS 语法和 source map
