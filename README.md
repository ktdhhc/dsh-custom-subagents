# dsh-custom-subagents

DeepSeek Harness 自定义子 Agent 定义插件：一个持久化的 Definition Catalog、一个 Settings → 子 Agent（Subagents）页面，以及模型侧的单个 `delegate_agent` 工具。

仅支持 DeepSeek Harness `0.1.0-rc.8`。实现依据仓库内 `docs/specs/01-custom-subagent-definitions.md`，以及修订工具词汇、列表/编辑器与嵌套委派治理的 `docs/specs/02-subagents-settings-and-nesting-policy.md`、官方分发与客户端构建的 `docs/specs/03-official-plugin-distribution-and-client-bundle.md`、Host 委派与统一嵌套策略的 `docs/specs/04-host-delegation-and-unified-nesting-policy.md`。核心承诺：

- 每个定义只有 Name 一个可见身份；插件生成并保留稳定隐藏 id。
- 定义是配置，实例是原生 DSH 子会话；编辑/删除定义只影响未来的委派。
- 工具令牌是全有或全无的限制性解析，绝不授予父会话没有的工具。
- 前端只有列表和单表单编辑器两个主视图，不暴露 provider、allow/deny、深度、后台模式等 DSH 内部概念。
- 子 Agent 创建与控制不按定义勾选；是否禁止套娃由列表页「禁止嵌套委派」统一控制。

## 安装

通过官方 CLI 安装到某个 DSH profile（`plugin` 子命令把剩余参数转发给 pnpm）：

```bash
# 从 npm registry 安装
dsh plugin --profile <name> add dsh-custom-subagents

# 或安装预构建 tarball
dsh plugin --profile <name> add ./dsh-custom-subagents-<version>.tgz
```

安装后无需软链、手工 patch 或复制 Agent Preset：Bundle 的 Host 行自动挂载
Definition Catalog、Settings 区块、Typert Remote 与 `delegate_agent`，根 Agent
立即获得该工具，默认 Preset 不会被改写。升级沿用 pnpm 语义：

```bash
dsh plugin --profile <name> add dsh-custom-subagents@<new-version>
# 或：dsh plugin --profile <name> update dsh-custom-subagents
```

升级保留 Definition Catalog 与「禁止嵌套委派」设置。卸载：

```bash
dsh plugin --profile <name> remove dsh-custom-subagents
```

卸载清理全部插件贡献（settings namespace、Remote、工具、providers），不影响
其他 profile 插件与用户覆盖。Git 源安装（`add <git-url>`）会执行包的
`prepack` 构建脚本（`prepare` 不在包内），需 profile 显式允许构建
（pnpm `allowBuilds`），建议优先使用 registry 或 tarball。

## 架构

| 平面 | 模块 | 说明 |
| --- | --- | --- |
| Host | `lib/index.js` | 注册 `custom-subagents` settings namespace，提供共享 Definition Catalog（schema 校验、唯一名称、乐观并发），并挂载 Typert Gateway 与 Delegate |
| Host/Client | `lib/client.js` | Settings → 子 Agent 列表和编辑器（中文 UI），通过 `ctx.settingsScope` 读写定义 |
| Host | `lib/delegate.js` | 由 Host 主插件挂载，观察所有已发布 Agent，为每个合格 Agent 注册作用域 `delegate_agent` 工具，目录按当前会话可见工具过滤 |
| 纯领域层 | `lib/domain.js` | 定义 schema、工具令牌映射、模式校验、委派快照、目录截断等可单测逻辑 |
| 模式 Provider | `lib/mode-provider.js` | 需要显式挂载所选模式时（关闭工具继承，或开启继承但选择非标准模式），按模式挂载 standard/code/cordis 的 in-process 子 Agent |

委派执行复用 DSH seam：

- Fresh context → `ctx.subagents` 的 `spawn` provider（标准模式 + 继承工具时）
- Inherit conversation → `ctx.subagents` 的 `fork` provider（标准模式 + 继承工具时）
- 非标准模式 → 插件注册的 `custom-spawn-*` / `custom-fork-*` provider，显式挂载所选 Agent Preset
- System prompt → child persona
- Model = Parent Model 时不传 agentOptions；具体模型传 provider/model options
- 自定义工具令牌 → `{ allow: [...] }` 工具过滤器；继承父工具时 → 排除创建/控制类工具的 deny 过滤器
- 前台返回原生 Subagent 结果；后台使用 `startContinuable`，由原生 `send_message` / `interrupt_agent` 继续控制

## 文件

```
lib/                  插件实现
test/                 单元测试（catalog/resolver/delegate/client）
scripts/mock-llm-server.mjs              端到端用 OpenAI 兼容 mock LLM
scripts/e2e-smoke.mjs                    自动端到端冒烟测试
scripts/install-lifecycle-smoke.mjs      官方安装/升级/卸载生命周期冒烟测试
scripts/run-web.mjs                      DSH_HOME 隔离启动 Web
.dsh-home/            本地挂载运行时（gitignored）
```

## 测试

```bash
npm install
npm test          # 单元/集成测试
npm run test:e2e     # 起临时 DSH_HOME + mock LLM，跑真实 session → delegate_agent → 子 Agent
npm run test:install # 官方 dsh plugin CLI 安装/升级/卸载生命周期（真实 tarball）
npm run test:ui      # 起临时 DSH_HOME + Playwright，跑 Settings → 子 Agent 真实浏览器交互
```

UI 测试环境需要先安装浏览器：

```bash
PLAYWRIGHT_BROWSERS_PATH=$PWD/.pw-browsers npx playwright install chromium
```

端到端测试会断言：根 Agent 的工具面包含 `delegate_agent`；`read/search` 子 Agent 只获得 `read/glob/grep`；`Skills` 子 Agent 只获得 `skill`；`code` 模式子 Agent 获得 `run_code`；开启工具继承时仍可选择 PTC 模式并获得 `run_code`；子 Agent 都产生带定义名称的原生 DSH 实例标签。

## 开发

开发时使用仓库自带的隔离运行时或软链挂载，两者都不是用户安装步骤。

### 隔离 DSH_HOME

`.dsh-home` 是一个可写的最小 profile（gitignored），通过
`npm run bootstrap` 从 `dev/dsh-home-template` 生成：

```bash
npm run bootstrap
npm run web -- --port 3081   # 访问 http://127.0.0.1:3081 → Settings → 子 Agent
```

### 软链挂载到本地 profile

1. 在 `$DSH_HOME/profiles/web/node_modules/` 下建立
   `dsh-custom-subagents -> /path/to/dsh-subagents` 软链接。
2. 在 profile 的 `cordis.patch.yml` 中追加 Host 行：

   ```yaml
   - insert:
       - id: custom-subagents
         name: dsh-custom-subagents
   ```

   根 Agent 即自动获得 `delegate_agent`，无需复制或切换 Agent Preset。
3. 重启 `dsh web`。

> 插件不附带专用 Agent Preset；`delegate_agent` 完全由 Host 行提供，非标准
> 「可用模式」由插件内部按需挂载官方 `standard` / `code` / `cordis` preset。

### 构建与发布前验证

```bash
npm run build          # tsdown 构建客户端 bundle（lib/client.js）
npm run build:watch    # 客户端 watch 构建
npm run check:client   # 陈旧产物门禁（源码新于产物时失败）
npm pack --dry-run     # 发布前检查 tarball 内容
npm test && npm run test:e2e && npm run test:install && npm run test:ui
```

`prepack` 自动执行构建与陈旧检查；`files` 白名单只发布 `lib`、Bundle patch、
LICENSE 与 README。

## 工具令牌

自定义网格中勾选的令牌与委派时授予的原始工具一致（`shell` 除外，按 Host 平台解析）：

| 令牌 | 原始 DSH 工具 |
| --- | --- |
| `read` | `read` |
| `glob` | `glob` |
| `grep` | `grep` |
| `write` | `write` |
| `edit` | `edit` |
| `shell` | Linux/macOS `bash`；Windows `pwsh` |
| `web_search` | `web_search` |
| `skill` | `skill` |

定义不存储、也不授予子 Agent 创建与控制工具（`subagent`、`subagent_fork`、`list_agents`、`send_message`、`interrupt_agent`）。旧能力 `create_subagents` 与已退役令牌 `agent_control` 在加载时丢弃。

三种创建工具（`delegate_agent`、`subagent`、`subagent_fork`）由同一资格规则治理：根 Agent（深度 0）始终可以创建；否则只有在「禁止嵌套委派」关闭且未达到硬深度上限时才可以。Settings → 子 Agent 列表页的「禁止嵌套委派」是唯一开关（默认关闭，持久化、即时热更新）。禁止嵌套时子 Agent 看不到三种创建工具；达到硬深度上限时无论开关如何都不可创建；`list_agents` / `send_message` / `interrupt_agent` 控制工具始终不受拦截。执行时还有单调守卫兜底，拒绝原因区分策略与深度上限。

固定后端递归深度上限：`HARD_MAX_DEPTH = 3`。

## 模式与工具继承

- `modes` 是子 Agent 的独立属性，放在配置开头：`standard` 固定启用且不可取消，可选 `code`（PTC 模式）和 `cordis`（创造模式），`minimal`（极简模式）不可选。
- `inheritTools` 是“工具”区域的选项，默认开启，且与模式选择解耦：开启时不限制模式选择，子 Agent 在所选模式下运行，同时继承父 Agent 当前可见的常规工具；创建与控制类工具不会自动继承。
- 关闭继承后，才可单独勾选上方令牌表中的自定义工具；前台执行使用插件注册的 `custom-spawn-*` / `custom-fork-*` provider，按所选模式挂载 `standard` / `code` / `cordis` Agent Preset。
- 后台执行仅在标准模式时开放（沿用原生 continuable seam）；非标准模式的后台委派会明确失败，不会静默降级。
