# dsh-custom-subagents

DeepSeek Harness 自定义子 Agent 定义插件：一个持久化的 Definition Catalog、一个 Settings → 子 Agent（Subagents）页面，以及模型侧的单个 `delegate_agent` 工具。

实现依据仓库内 `SPEC.md`。核心承诺：

- 每个定义只有 Name 一个可见身份；插件生成并保留稳定隐藏 id。
- 定义是配置，实例是原生 DSH 子会话；编辑/删除定义只影响未来的委派。
- 工具能力是全有或全无的限制性解析，绝不授予父会话没有的工具。
- 前端只有列表和单表单编辑器两个主视图，不暴露 provider、allow/deny、深度、后台模式等 DSH 内部概念。

## 架构

| 平面 | 模块 | 说明 |
| --- | --- | --- |
| Host | `lib/index.js` | 注册 `custom-subagents` settings namespace，提供共享 Definition Catalog（schema 校验、唯一名称、乐观并发） |
| Host/Client | `lib/client.js` | Settings → 子 Agent 列表和编辑器（中文 UI），通过 `ctx.settingsScope` 读写定义 |
| Agent Preset | `lib/delegate.js` | 为每个 Agent 注册一个 `delegate_agent` 工具，目录按当前会话可见工具过滤 |
| 纯领域层 | `lib/domain.js` | 定义 schema、能力映射、模式校验、委派快照、目录截断等可单测逻辑 |
| 模式 Provider | `lib/mode-provider.js` | 需要显式挂载所选模式时（关闭工具继承，或开启继承但选择非标准模式），按模式挂载 standard/code/cordis 的 in-process 子 Agent |

委派执行复用 DSH seam：

- Fresh context → `ctx.subagents` 的 `spawn` provider（标准模式 + 继承工具时）
- Inherit conversation → `ctx.subagents` 的 `fork` provider（标准模式 + 继承工具时）
- 非标准模式 → 插件注册的 `custom-spawn-*` / `custom-fork-*` provider，显式挂载所选 Agent Preset
- System prompt → child persona
- Model = Parent Model 时不传 agentOptions；具体模型传 provider/model options
- Tool Capabilities → `{ allow: [...] }` 工具过滤器
- 前台返回原生 Subagent 结果；后台使用 `startContinuable`，由原生 `send_message` / `interrupt_agent` 继续控制

## 文件

```
lib/                  插件实现
config/agent-presets/custom-subagents/   Agent Preset 组合（标准模式 + delegate_agent 行）
test/                 单元测试（catalog/resolver/delegate/client）
scripts/mock-llm-server.mjs              端到端用 OpenAI 兼容 mock LLM
scripts/e2e-smoke.mjs                    自动端到端冒烟测试
scripts/run-web.mjs                      DSH_HOME 隔离启动 Web
.dsh-home/            本地挂载运行时（gitignored）
```

## 测试

```bash
npm install
npm test          # 39 个单元/集成测试
npm run test:e2e  # 起临时 DSH_HOME + mock LLM，跑真实 session → delegate_agent → 子 Agent
npm run test:ui   # 起临时 DSH_HOME + Playwright，跑 Settings → 子 Agent 真实浏览器交互
```

UI 测试环境需要先安装浏览器：

```bash
PLAYWRIGHT_BROWSERS_PATH=$PWD/.pw-browsers npx playwright install chromium
```

端到端测试会断言：根 Agent 的工具面包含 `delegate_agent`；`read/search` 子 Agent 只获得 `read/glob/grep`；`Skills` 子 Agent 只获得 `skill`；`code` 模式子 Agent 获得 `run_code`；开启工具继承时仍可选择 PTC 模式并获得 `run_code`；子 Agent 都产生带定义名称的原生 DSH 实例标签。

## 本地挂载（隔离 DSH_HOME）

本项目自带的 `.dsh-home` 已经是一个可写的最小 profile，包含：

- `profiles/web/cordis.patch.yml`：插入 `dsh-custom-subagents` 行，并把默认 preset 切到 `custom-subagents`
- `.agent-presets/custom-subagents`：标准编码 preset + Agent-plane `delegate_agent` 行
- `settings.yaml`：`custom-subagents` namespace

启动：

```bash
npm run web -- --port 3081
```

启动后访问 `http://127.0.0.1:3081`，Settings → 子 Agent 即为管理页。

## 挂载到真实 profile

在可写的 DSH profile 中：

1. 让 profile 能解析本包，例如在 `$DSH_HOME/profiles/web/node_modules/` 下建立
   `dsh-custom-subagents -> /path/to/dsh-subagents` 软链接。
2. 在 profile 的 `cordis.patch.yml` 中追加：

   ```yaml
   - insert:
       - id: custom-subagents
         name: dsh-custom-subagents
   - id: agent-presets
     config:
       default: custom-subagents
   ```

3. 把 `config/agent-presets/custom-subagents` 复制到
   `$DSH_HOME/.agent-presets/custom-subagents`。
4. 重启 `dsh web`。

## 能力映射

| 用户能力 | 原始 DSH 工具 |
| --- | --- |
| Read files | `read` |
| Search files | `glob`, `grep` |
| Edit files | `write`, `edit` |
| Run commands | Linux/macOS `bash`；Windows `pwsh` |
| Web search | `web_search` |
| Skills | `skill` |

`Create subagents` 已从产品词汇表中移除，子 Agent 不再获得 `delegate_agent`。

固定后端递归深度上限：`HARD_MAX_DEPTH = 3`。

## 模式与工具继承

- `modes` 是子 Agent 的独立属性，放在配置开头：`standard` 固定启用且不可取消，可选 `code`（PTC 模式）和 `cordis`（创造模式），`minimal`（极简模式）不可选。
- `inheritTools` 是“工具”区域的选项，默认开启，且与模式选择解耦：开启时不限制模式选择，子 Agent 在所选模式下运行，同时继承父 Agent 当前可见的工具。
- 关闭继承后，才可单独配置工具能力；前台执行使用插件注册的 `custom-spawn-*` / `custom-fork-*` provider，按所选模式挂载 `standard` / `code` / `cordis` Agent Preset。
- 后台执行仅在标准模式时开放（沿用原生 continuable seam）；非标准模式的后台委派会明确失败，不会静默降级。
