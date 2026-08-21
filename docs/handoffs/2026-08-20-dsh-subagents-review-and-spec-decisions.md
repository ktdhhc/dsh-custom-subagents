# Handoff：dsh-custom-subagents 代码审查、官方规范复核与后续 Spec 决策

**日期：** 2026-08-20  
**项目：** `/home/kaho/projects/dsh-subagents`  
**审查基点：** `39c0279eb05b53c62983be48aff701e9620f4647`  
**审查提交：** `6f975ac1bbd7537b3621b2a0519c50dae5e1734e`（完成 Settings 子 Agent 页重构与嵌套委派治理）

> **修订（2026-08-21）：** 本文件的"升级到 `0.1.0-rc.8` 并仅承诺 rc.8"决策已被**撤回**。经核实，npm `latest` 仍是 `0.1.0-rc.7`、rc.8 位于 `next` 通道且官方安装链未稳定（`cordis-plugin-group` 静态 import 仅声明为 peer）。项目已改为正式支持 `0.1.0-rc.7`（见 `docs/specs/03` 兼容基线与 README 版本说明），Host 依赖与客户端 peer 精确固定 rc.7，并用 `overrides` 锁定依赖树为纯 rc.7。下文涉及 rc.8 的决策仅作为历史记录保留。

## 交接目标

下一位 Agent 应基于本文件继续：

1. 把两个确定性的 P1 缺陷直接拆成 issue；
2. 编写两份新规范：官方插件分发/客户端构建，以及 Host 委派/统一嵌套策略；
3. 根据规范继续拆 issue；
4. 暂不直接实现，除非用户另行要求。

不要重新讨论本文件中已拍板的 7 个产品/架构决定。

## 当前仓库状态

- `HEAD` 为 `6f975ac`，相对基点共 24 个文件、约 `+1246/-350`。
- 工作区无已跟踪修改；仅有未跟踪的 `sessions/`，不在审查范围。
- 当前测试已经验证：
  - `npm test`：65/65 通过；
  - `npm run test:e2e`：通过；
  - `PLAYWRIGHT_BROWSERS_PATH=$PWD/.pw-browsers npm run test:ui`：通过，输出 `UI E2E OK`。
- 已有规范：
  - `docs/specs/01-custom-subagent-definitions.md`
  - `docs/specs/02-subagents-settings-and-nesting-policy.md`
- 已有派票记录：
  - `.scratch/custom-subagents-hardening/issues/`
  - `.scratch/subagents-settings-and-nesting-policy/issues/`

## 代码审查方法和官方资料

审查分为三个轴：仓库规范/代码异味、Spec 忠实度、官方 DeepSeek Harness 插件规范。

官方规范不是仅从本地包推断，而是在线核对了 DeepSeek 官方仓库：

- 仓库：<https://github.com/deepseek-ai/deepseek-harness>
- 插件基础：`docs/user/develop/basic/index.md`
- 配置：`docs/user/develop/basic/config.md`
- 工具：`docs/user/develop/basic/tool.md`
- 发布和 Bundle：`docs/user/develop/basic/publish.md`
- Cordis 服务：`docs/user/develop/framework/service.md`
- 客户端模块：`docs/subsystems/client-modules.md`、`packages/client/modules/README.md`
- Settings：`docs/subsystems/settings.md`
- Subagent：`docs/subsystems/subagent.md`
- Typert：`docs/subsystems/typert.md`、`packages/typert/generator/README.md`
- Extension cookbook：`docs/cookbook/extension-cookbook.md`
- 第一方客户端参照：`packages/client/ui-settings-general`
- 第一方 Bundle 参照：`packages/bundle/base/package.json`、`packages/bundle/base/cordis.patch.yml`

本地 `node_modules/@deepseek-ai/*` 的 README、声明和 Cordis 实现只作为线上资料的补充。

## 已确认符合官方约定的部分

运行时主体总体合规，无需重做：

- `export const name`、`apply(ctx)`、`inject`、Schemastery `Config` 形态；
- `ctx.effect` 生命周期清理；
- `ctx.tools.register`、`ctx.tools.guard`；
- versioned settings namespace 和 `applies: 'live'`；
- `dsh.client.inject`、`exports['./client']`；
- 客户端 lazy-CJS loader、`ctx.settingsScope.bind`、Settings slot 注入；
- `ctx.subagents.registerProvider`、spawn/fork、`startContinuable`；
- lockfile 和 `.gitignore` 等基本仓库卫生。

## 审查过程中已经纠正的误判

后续不得把以下内容继续当成 P0/P1：

1. **`agent_control` 退役不是实现偏离。** 提交后的 Spec 02 已明确要求定义不存储 `agent_control`，旧 `create_subagents`/`agent_control` 解码时丢弃；README、CONTEXT.md 和 Spec 01 也已同步。残余 resolver 代码只是 P2 清理问题。
2. **普通对象通过 `ctx.provide()` 提供 Catalog 是官方支持的模式。** 不要求改成 `Service` 子类；这一项从 P1 删除。Cordis 会把 `provide()` 注册自动绑定到当前 fiber 生命周期。
3. **client.js 与 domain.js 重复维护工具令牌表当前有合理性。** Spec 02 要求客户端无构建步骤时不能直接 import Host 领域层；未来引入正式客户端构建后可以重新评估，但不属于当前违规。
4. **仓库约定轴没有硬性违规。** 发现的是维护性判断项，不应夸大为阻断。

## 最终 P0

### P0-1：客户端包自引用

`lib/client.js` 当前动态执行：

```js
import('dsh-custom-subagents/remote')
```

DSH 客户端模块图明确拒绝 package row 请求自身；Node exports 也不会在浏览器中生成可用 URL。失败被 `console.warn` 吞掉，因此真实部署中 Typert Remote contribution 可能根本未挂载，而现有 UI 冒烟未覆盖这条失败路径。

已拍板的修复方向：建立正式客户端构建产物，把 Remote contribution 静态组合进 `./client`，直接 `$mount()`，并在卸载时调用 disposer。不要建立独立客户端包，也不要手工长期内联。

预计：6–10 工时；若连同源代码/打包体系完整整理，约 10–16 工时。

### P0-2：缺少官方 DSH Bundle 分发

当前 `package.json` 只有 `dsh.client`，缺：

```json
"dsh": {
  "bundle": {
    "patch": "./cordis.patch.yml"
  }
}
```

并且：

- `private: true` 阻止 npm 公开发布；
- `files: ['lib']` 不包含 Bundle patch/其他必需资产；
- README 仍以 profile 软链和手工复制 Preset 为正常安装方式；
- E2E/UI 测试绕过官方 `dsh plugin add` 安装路径。

Bundle metadata 是确定性工作，但 Delegate/Preset 激活方式曾是架构决策，现已拍板为 Host 统一挂载。

## 最终 P1

### P1-1：delegate 未声明 Catalog readiness 依赖

`lib/delegate.js` 使用 `ctx.get('subagentDefinitions')`，但 `inject` 仅声明 `tools/subagents/llm`。这使 delegate 可能在 Catalog provider 激活前启动并抛错，而不是由 Cordis 等待依赖。

应直接拆 issue：

- 在 `inject` 中加入 `subagentDefinitions`；
- 在声明中增加 Cordis `Context` augmentation；
- 增加真实 Cordis 生命周期测试：delegate 先挂载时等待；Catalog 提供后激活；Catalog 移除后卸载；重新提供后无重复注册。

预计：3–5 工时。

### P1-2：定义写入回退绕过 Catalog seam

`lib/client.js` 的 `replaceCatalog` 在 Remote Catalog 不可用时回退到通用 `api.settings.mutate()` 写 `definitions`。这与 `.scratch/custom-subagents-hardening/issues/03-route-definition-writes-through-catalog.md` 的已完成验收标准直接冲突，并绕过 Catalog 的整目录校验、标准化、并发冲突映射。

应直接拆 issue：

- 删除 definitions 通用 mutation fallback；
- 明确 Remote Catalog 的 loading/ready/failed 状态；
- 未就绪时禁止定义 CRUD 或只读并显示可操作错误；
- 创建、编辑、复制、启停、删除只能调用 `catalog.replace`；
- 测试确保 generic settings adapter 即使拒绝写 `definitions`，UI CRUD 仍成功；
- `blockNestedDelegation` 策略字段仍可走通用 settings mutation，这不在该问题范围。

预计：3–6 工时。

## 最终 P2/P3

### P2

- 删除退役 `agent_control` 的直接 resolver 授予路径和固化该行为的测试；保留旧持久化数据“解码后丢弃”的迁移语义。
- 决定是否删除 `CAPABILITY_IDS`、`CAPABILITY_LABELS`、`capabilityTools`、`normalizeCapabilities`、`assertKnownCapabilities` 等 deprecated 公共导出。`./domain` 是公开 exports 子路径，因此广泛清理属于兼容性决策。
- 补齐 `domain.d.ts` 与运行时导出漂移。
- 补 Spec 02 明文要求但尚未覆盖的测试：
  - UI 冒烟断言可用模式、编辑器删除、启用开关、刷新入口、唯一嵌套开关和无成功 toast；
  - 多守卫组合下单调拒绝；
  - Agent 已运行后的策略热切换；
  - deny 列表只包含实际可见工具。
- 记录并验证对 dsh-subagent 未文档化扩展参数/内部接缝的依赖，尤其在 rc.8 升级时。

### P3

- `ctx.locale.register` 双语 UI、README.zh.md；
- LICENSE 文件；
- Typert 生成声明和 export `types` 完整性；
- `prepare`/发布脚本、仓库 `dsh-plugin` topic；
- 规划用 `.scratch/` 是否应继续随产品提交。

## 7 个已拍板决策

### 1. 分发目标

**公开发布就绪。** 本轮不必真的 `npm publish`，但包结构、metadata、构建、测试和文档达到公开发布标准，并可通过 `dsh plugin add` 安装。

### 2. Delegate 激活方式

**Host 统一挂载。** 不再要求用户复制或切换 `custom-subagents` Preset；不得静默改用户默认 Preset。

### 3. 客户端构建

**引入正式、可复现的客户端构建。** Remote contribution 静态进入 `./client` 产物；CI/pack 前验证产物无 self-import 且未过期。这明确修订 Spec 02 的“客户端不引入构建步骤”。

### 4. DSH 兼容基线

**升级并仅承诺支持 `0.1.0-rc.8`。** 不维护 rc.7 双版本矩阵。

### 5. `delegate_agent` 挂载范围

**受全局嵌套委派策略控制，不再仅限根 Agent。** 这修订现有“子 Agent 永远不获得 `delegate_agent`”承诺。

### 6. 子级授权规则

**一个全局策略统一控制所有 Agent，不增加定义级授权字段。**

- 根 Agent 始终可获得创建类工具；
- `blockNestedDelegation=false` 时，深度小于 `HARD_MAX_DEPTH` 的所有 Agent（原生或自定义创建）都可获得 `delegate_agent`；
- `blockNestedDelegation=true` 时，仅根 Agent 可创建子 Agent；子 Agent 的 `delegate_agent`、`subagent`、`subagent_fork` 均需从工具面隐藏，并在执行时兜底拒绝；
- `list_agents`、`send_message`、`interrupt_agent` 不拦截；
- `HARD_MAX_DEPTH=3` 继续是最终硬上限。

### 7. 默认值和持久化

**沿用默认允许，即 `blockNestedDelegation=false`。** 用户明确补充：开关状态必须入库，不能因 DSH 停启而改变。

具体含义：

- settings 缺字段时归一化为 `false`；
- 用户每次切换立即写入 `custom-subagents` namespace；
- 重启后恢复相同布尔值；
- 运行时监听并即时影响已运行 Agent 的执行守卫和新建 Agent 的工具面；
- 升级后子 Agent 能获得 `delegate_agent` 是有意的能力扩大，不是迁移错误。

## 建议新增的两份 Spec

原先拟定的单一 Spec 03 范围过大，建议拆为：

### `docs/specs/03-official-plugin-distribution-and-client-bundle.md`

覆盖：

- 公开发布就绪；
- DSH rc.8；
- Bundle manifest、根 `cordis.patch.yml`；
- 正式客户端构建；
- Remote contribution 静态组合和 teardown；
- npm package payload；
- `dsh plugin add` 安装、升级、卸载；
- 删除软链/手工复制作为正常安装路径。

预计拆票：

1. 升级 DSH 依赖到 rc.8；
2. 建立客户端源码与可复现构建；
3. 静态组合并释放 Typert Remote contribution；
4. Bundle manifest 与公开 npm 包结构；
5. 官方安装/升级/卸载 E2E；
6. LICENSE、发布 metadata 和文档。

预计：14–24 工时。

### `docs/specs/04-host-delegation-and-unified-nesting-policy.md`

覆盖：

- delegate 从专用 Agent Preset 迁移至 Host；
- 根 Agent 始终获得；
- 子 Agent 按全局策略与深度预算获得；
- 三种创建工具统一隐藏和执行守卫；
- `HARD_MAX_DEPTH`；
- 默认允许、状态持久化、热更新；
- 移除正常运行对 custom-subagents Preset 的依赖。

预计拆票：

1. Host 平面挂载；
2. 按 Agent 深度动态注册/注销；
3. 把 `delegate_agent` 纳入统一策略；
4. 策略热切换的工具面刷新与执行守卫；
5. 默认值、持久化和升级归一化；
6. 移除专用 Preset 正常运行依赖；
7. 根/子 Agent、深度上限、重启和热切换 E2E。

预计：8–16 工时。

两份规范合计预计：22–40 工时（约 4–6 个工程日）。

## 推荐推进顺序

1. 直接创建并实现两个 P1 issue；两者可并行，合计约 6–11 工时。
2. 编写 Spec 03 和 Spec 04，把以上 7 个决策写成明确验收语义，不再重新征询。
3. 从两份 spec 拆 issue；先 rc.8 升级和客户端构建，再 Bundle/Host 挂载。
4. 建立官方安装级 E2E，测试真实 `dsh plugin add`，不得继续仅靠 profile symlink。
5. 最后处理 P2 的 `agent_control`、deprecated API 和声明清理。

## 下一会话开始前应核实的事实

这些属于事实，不要向用户提问：

- `rc.8` 在 npm 与官方仓库中的准确包版本和 peer 范围；
- rc.8 中 `ctx.subagents`、request extension、provider 与工具守卫的实际类型/行为；
- Host 插件所在 Context 是否能观察所有需要治理的 Agent 创建事件；
- Host 统一挂载是否可能与其他 preset/plugin 注册同名 `delegate_agent`，以及官方推荐的冲突处理方式；
- `dsh plugin add` 针对本地 tarball、npm 包和卸载的准确 CLI；
- 正式构建工具应复用 DSH 自身客户端构建链还是采用项目内 bundler。

## Suggested skills

- `/to-spec`：根据已确认决策撰写 Spec 03 和 Spec 04。
- `/to-tickets`：把两份新 spec 拆成依赖明确的 issue。
- `/tdd`：先补 P1 生命周期和 Catalog-only write 测试。
- `/implement`：在 spec/issue 获批后实施。
- `/code-review`：分别以 P1 修复前提交和 Spec 03/04 实现前提交为基点复审。
- `/qa`：运行单元、E2E、UI，以及新增的官方安装/卸载矩阵。
- `/research`：核实 rc.8 接缝和官方客户端构建/Bundle CLI 细节。

## 完成定义

下一阶段只有在以下条件同时满足时才算结束：

- 两个 P1 修复有行为测试；
- client artifact 无 package self-import，Remote mount/dispose 有测试；
- `npm pack` 内容正确；
- 临时 DSH rc.8 profile 可通过官方 CLI 安装并启动插件；
- 不复制专用 Preset即可在适用 Agent 获得 `delegate_agent`；
- 嵌套开关重启后保持状态，热切换立即生效；
- 深度矩阵、三种创建工具、控制工具不拦截、`HARD_MAX_DEPTH` 都有自动化验证；
- 卸载后 Host 行、Settings section、Remote namespace 和工具注册全部清理。
