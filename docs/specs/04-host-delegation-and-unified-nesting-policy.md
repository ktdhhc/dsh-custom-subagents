# Host 委派与统一嵌套策略

> 版本基线:本规范描述的 DSH 运行时行为在 `0.1.1-rc.2` 上实现与验证(见 Spec 03 兼容基线)。文中 "DSH 运行时" 指当前支持版本,不承诺跨 rc 版本保持。

## 问题陈述

当前 `delegate_agent` 由专用 Agent Preset 挂载，并且实现无条件跳过所有子 Agent。由此产生三类问题：

- 正常安装要求用户复制并选择 `custom-subagents` Preset，插件不能仅通过 DSH Bundle 激活；如果用户使用其他标准或自定义 Preset，根 Agent 可能根本没有 `delegate_agent`。
- DSH 原生 `subagent`、`subagent_fork` 与插件 `delegate_agent` 的嵌套治理不统一。当前全局开关只拦原生创建类工具，而 `delegate_agent` 在子 Agent 中永远不存在；开关关闭也无法让子 Agent使用已保存定义继续委派。
- 全局策略虽然已存入 settings，但可见性、执行守卫、深度预算和在线 Agent 热更新没有形成一条统一规则。未来如果创建路径继续增加，弱模型可能重新获得套娃入口。

用户已经选择一个单一、可理解的产品规则：列表页上的“禁止嵌套委派”是所有创建路径的唯一治理开关，不增加定义级授权字段。根 Agent 始终可以创建子 Agent；默认允许嵌套时，未达到硬深度上限的子 Agent也可以使用三种创建工具；禁止嵌套时，所有子 Agent 均看不到且不能执行三种创建工具。控制类工具继续可用。

## 解决方案

把 Delegate 从专用 Agent Preset 迁移到 Host 主插件，由 Host 观察所有 Agent 生命周期并按 Agent 深度、全局策略和工具冲突情况动态注册 `delegate_agent`。同一个 Host 策略统一治理：

- `delegate_agent`（保存定义委派）；
- `subagent`（原生全新上下文委派）；
- `subagent_fork`（原生继承上下文委派）。

规则如下：

- 深度为 0 的根 Agent 始终有资格获得 `delegate_agent`，原生创建工具不被本插件限制。
- `blockNestedDelegation=false` 时，深度小于 `HARD_MAX_DEPTH` 的所有 Agent 均有资格获得 `delegate_agent`，且原生创建工具不被本策略隐藏或拒绝。
- `blockNestedDelegation=true` 时，仅根 Agent 可创建；深度大于 0 的 Agent 的三种创建工具从工具面隐藏，执行时由单调守卫兜底拒绝。
- 达到 `HARD_MAX_DEPTH=3` 的 Agent 无论开关状态如何，都不能再创建；三种创建工具从工具面隐藏，执行时明确拒绝。所有委派请求继续把同一硬上限传给 provider，形成最终运行时校验。
- `list_agents`、`send_message`、`interrupt_agent` 是控制既有实例的工具，不被拦截。
- 策略默认 `false` 并持久化在 `custom-subagents` settings namespace。缺字段归一化为 false；切换立即写入、运行时热更新并在重启后恢复。
- Bundle Host 行统一挂载 Catalog、Remote、Delegate 和策略，不要求专用 Preset，也不静默修改用户默认 Preset。

## 用户故事

1. 作为 DSH 用户，我希望安装插件后根 Agent 自动获得 `delegate_agent`，以便无需切换 Preset。
2. 作为 DSH 用户，我希望自定义或标准 Agent Preset 都能使用保存定义，以便委派能力不绑定某个模式组合。
3. 作为 DSH 用户，我希望插件不修改默认 Preset，以便现有工作方式不变。
4. 作为 DSH 用户，我希望不再复制 `custom-subagents` Preset，以便升级时没有漂移副本。
5. 作为根 Agent，我希望始终可以使用 `delegate_agent`，以便全局禁止嵌套不影响第一层委派。
6. 作为根 Agent，我希望原生 `subagent` 和 `subagent_fork` 继续可用，以便插件不接管 DSH 的普通委派体验。
7. 作为 DSH 用户，我希望“禁止嵌套委派”是唯一的创建治理开关，以便不用理解多个授权层级。
8. 作为 DSH 用户，我希望开关默认关闭，以便升级后保持 DSH 默认允许嵌套的行为。
9. 作为 DSH 用户，我希望开关状态写入设置，以便重启 DSH 后不会改变。
10. 作为 DSH 用户，我希望开关切换立即生效，以便无需重启正在运行的会话。
11. 作为 DSH 用户，我希望策略对原生和自定义创建路径一致，以便没有绕过入口。
12. 作为 DSH 用户，我希望禁止嵌套时子 Agent 看不到 `delegate_agent`，以便弱模型不浪费 token 尝试。
13. 作为 DSH 用户，我希望禁止嵌套时子 Agent 看不到 `subagent`，以便全新上下文路径不能套娃。
14. 作为 DSH 用户，我希望禁止嵌套时子 Agent 看不到 `subagent_fork`，以便继承上下文路径不能套娃。
15. 作为 DSH 用户，我希望执行时还有守卫兜底，以便陈旧工具 schema 或并发切换不能绕过策略。
16. 作为子 Agent，我希望被拒绝时收到明确原因，以便停止重试并把限制报告给父 Agent。
17. 作为 DSH 用户，我希望开关关闭时未达到上限的子 Agent 可以使用 `delegate_agent`，以便复杂任务可以继续委派专业角色。
18. 作为 DSH 用户，我希望开关关闭时未达到上限的子 Agent 可以使用原生创建工具，以便插件不额外收紧 DSH 默认行为。
19. 作为 DSH 用户，我希望所有创建路径共享同一硬深度上限，以便不会无限套娃。
20. 作为 DSH 用户，我希望达到深度上限的 Agent 看不到三种创建工具，以便模型不会尝试必然失败的调用。
21. 作为 DSH 用户，我希望达到深度上限的创建调用仍被运行时拒绝，以便工具面陈旧时也安全。
22. 作为 DSH 用户，我希望 `list_agents` 不被阻止，以便子 Agent 仍可查看已存在实例。
23. 作为 DSH 用户，我希望 `send_message` 不被阻止，以便子 Agent 仍可给已存在实例发送后续任务。
24. 作为 DSH 用户，我希望 `interrupt_agent` 不被阻止，以便子 Agent 仍可停止失控实例。
25. 作为 DSH 用户，我希望定义是否启用继续决定它能否被选中，以便统一嵌套策略不绕过定义级启停。
26. 作为 DSH 用户，我希望定义的工具集合不决定它是否能继续委派，以便只有全局策略控制嵌套。
27. 作为父 Agent，我希望 `delegate_agent` 目录基于我的实际可见工具过滤，以便不会选择无法满足的定义。
28. 作为子 Agent，我希望可用目录同样按自己的工具面过滤，以便继承链不会扩大权限。
29. 作为 DSH 用户，我希望编辑或禁用定义后所有在线、合资格的 Agent 目录都即时刷新，以便新委派使用最新配置。
30. 作为 DSH 用户，我希望策略开启后已经运行的子 Agent 立即不能执行创建工具，以便没有时间窗。
31. 作为 DSH 用户，我希望策略关闭后未达到上限的在线子 Agent 获得 `delegate_agent`，以便不必重启会话。
32. 作为 DSH 用户，我希望策略变化只影响未来创建调用，不中断已运行的子 Agent 实例。
33. 作为插件维护者，我希望 Host 能观察所有已发布 Agent 的创建和销毁，以便统一维护每个 Agent 的工具注册。
34. 作为插件维护者，我希望每个 Agent 的注册都有精确 disposer，以便销毁和 HMR 不泄漏工具。
35. 作为插件维护者，我希望同一 Agent scope 内只存在一个 `delegate_agent`，以便不会出现重复注册错误或执行歧义。
36. 作为插件维护者，我希望发现已有同名工具时明确诊断而不是覆盖，以便与其他插件冲突可定位。
37. 作为插件维护者，我希望全局守卫是单调拒绝，以便其他守卫无法重新放行。
38. 作为插件维护者，我希望可见性隐藏与执行守卫使用同一策略函数，以便两层 enforcement 不漂移。
39. 作为插件维护者，我希望 deny 只包含目标 Agent 实际可见的工具，以便 DSH 运行时的未知名称校验不会使 Agent 激活失败。
40. 作为插件维护者，我希望硬深度上限既用于工具资格又传给 subagent provider，以便 UI/工具面与运行时校验一致。
41. 作为插件维护者，我希望 Catalog 是 Delegate 的正式就绪依赖，以便 Host 激活顺序确定。
42. 作为插件维护者，我希望策略缺字段时归一化为 false，以便存量设置兼容。
43. 作为插件维护者，我希望设置热更新通知 Delegate 和守卫，以便在线 Agent 立即刷新。
44. 作为插件维护者，我希望移除 Host 插件时所有 Agent 的 `delegate_agent` 和守卫被清理，以便卸载完整。
45. 作为插件维护者，我希望 provider 已注册时不重复注册，同名不同实现时明确失败，以便 HMR 安全。
46. 作为维护者，我希望所有行为在 DSH 运行时真实 Cordis 生命周期中测试，以便 fake 不掩盖作用域问题。
47. 作为维护者，我希望根/子 Agent、开关两值和深度 0–3 形成自动矩阵，以便规则没有遗漏组合。
48. 作为维护者，我希望三种创建工具和三种控制工具分别有自动验证，以便“创建拦截、控制放行”不会回归。
49. 作为维护者，我希望重启测试验证策略持久化，以便设置不是仅内存状态。
50. 作为维护者，我希望不复制 Preset的官方安装 E2E 验证根 Agent 具有 `delegate_agent`，以便 Host 迁移真正完成。

## 实现决策

### Host 统一挂载

- Bundle patch 只挂载 Host 主插件。Host 主插件在 Definition Catalog 和所需 DSH 服务就绪后统一启用 Delegate；不再通过 `custom-subagents` Agent Preset 挂载 Delegate。
- Delegate 将 Definition Catalog 声明为正式 Cordis inject 依赖，并补充 Context 类型扩展。P1 readiness issue 应先完成，Host 迁移复用其生命周期语义。
- Host 监听根 Context 的 `agent/created` 与 `agent/disposed`。DSH 运行时 Agent 注册表对所有已发布 Agent 发出 scope-filtered事件；从 root 注册的监听器可观察全局，Agent scope 监听器只观察自己。
- Host 为每个合资格 Agent 调用该 Agent scope 的工具注册接口。DSH 运行时允许 scoped tool shadow global，但同一 scope 的重复名字明确抛错；注册返回精确 effect disposer。
- Host 插件卸载时清理所有 Agent disposer、Catalog/settings/tools 监听和全局 guard。

### 同名工具冲突

- 插件不覆盖同一 Agent scope 已存在的 `delegate_agent`。注册前检查该 Agent 的可见工具与作用域注册结果；若同名来自其他插件，记录可操作诊断并让本插件对该 Agent 保持不可用。
- 不通过更名自动规避冲突，默认产品工具名仍是 `delegate_agent`。配置化 toolName 只保留现有兼容能力，不作为静默冲突策略。
- 同名冲突不得阻止 Host、Catalog、Settings 或其他 Agent 激活；影响范围限制在发生冲突的 Agent。
- 当冲突工具随后卸载并触发工具变更事件时，本插件重新评估并注册；反向亦然，禁止抖动或递归 tools/change 循环。

### 资格矩阵

- `depth = delegationDepthOf(agent)`，DSH 运行时取 session header 与 runtime subagentDepth 的较大值并校验非负安全整数。
- `canCreate(agent, policy) = depth === 0 || (!blockNestedDelegation && depth < HARD_MAX_DEPTH)`。
- 根 Agent（depth 0）始终合资格；深度 1–2 在策略关闭时合资格；深度 1–3 在策略开启时均不合资格；深度 3 无论策略如何都不合资格。
- `delegate_agent` 仅为合资格 Agent 注册。若 Agent 不合资格，移除本插件在其 scope 的注册。
- 原生 `subagent`/`subagent_fork` 由其他 DSH 插件注册，本插件不接管其实现，只通过 visibility restriction 与执行 guard 统一治理。

### 可见性与执行守卫

- 创建工具集合固定为 `delegate_agent`、`subagent`、`subagent_fork`；控制工具集合固定为 `list_agents`、`send_message`、`interrupt_agent`。
- 对不合资格 Agent，创建工具从模型工具面隐藏。`delegate_agent` 通过不注册/注销实现；原生工具通过 Agent scope restriction deny 实现。
- DSH 运行时 `restrict()` 会拒绝未知名字、空 filter、scope-local名字和保留传输名，因此 deny 列表必须与 Agent 当前实际可见且可被限制的继承工具求交集。插件自己在 Agent scope 注册的 `delegate_agent` 不能依赖 restriction 隐藏，必须卸载注册。
- 全局 `tools.guard()` 对三种创建工具执行同一 `canCreate` 判定。plain Host context guard 全局生效；返回字符串形成单调拒绝，其他 guard 无法重新允许。
- guard 对已运行 Agent 即时生效，并兜底处理陈旧 schema、并发策略切换和其他插件的创建工具注册。
- 拒绝原因区分全局策略与硬深度上限，均要求模型停止重试并向父 Agent报告限制。
- 控制工具不在 restriction 和 guard 拦截集合内。

### 硬深度上限

- `HARD_MAX_DEPTH` 保持 3，不新增用户可配置数字字段。
- `delegate_agent` 每次 start/continuable request 均传 `maxDepth=HARD_MAX_DEPTH`；provider 必须声明 depthLimit 或在启动前明确失败。
- 原生创建工具的最终深度校验由 DSH 运行时原生配置负责；官方 `tool-subagent` 默认 maxDepth 为 3。集成测试确认 profile 中原生创建工具也使用 3，不依赖仅有的 UI 隐藏。
- 到达上限时工具面隐藏和 guard 拒绝是用户体验层；provider/resolveChildDepth 是最终安全边界。

### Catalog 与工具目录

- 每个合资格 Agent 都获得基于当前 Catalog 和自身工具面的 `delegate_agent` schema。禁用、损坏、模型不可路由或工具不可满足的定义继续被省略。
- Catalog 变化、LLM adapters 变化和该 Agent 工具面变化触发重新计算。签名必须包含所有会影响 schema/描述的事实，而不只定义 id，避免 enabled/description/modes/policy 变化被漏掉。
- 注册更新采用“移除旧 scoped registration → 注册新定义”的有界过程，并抑制由自身 mutation 触发的递归刷新。
- 子 Agent 通过全局规则获得 `delegate_agent` 后，定义工具过滤仍是父工具面的子集，不能扩大权限。

### 策略持久化与热更新

- `blockNestedDelegation` 是 `custom-subagents` settings namespace 的独立布尔字段，不属于定义；缺字段归一化为 false。
- 每次 UI 切换立即通过通用 Settings mutation 写入该字段。定义 CRUD 继续只走 Catalog Remote；两条写路径按字段职责分离。
- Definition Catalog 服务或相邻 Host 策略服务暴露当前值和 watch 通知。设置更新时重新评估所有在线 Agent 的资格与工具面。
- 重启后从 settings 恢复同一值；策略变化不修改、删除或中断已运行实例。
- 本规范修订 Spec 02“子 Agent 永不获得 `delegate_agent`”和“自定义委派路径始终排除创建工具”的承诺。升级后在策略关闭时子 Agent 获得 `delegate_agent` 是有意能力扩大，不是迁移错误。

### 模式 Provider 与 Preset 退出

- Delegate 与 Settings 的正常激活不再依赖专用 Preset。`config/agent-presets/custom-subagents` 从公开安装资产和正常运行文档中移除。
- 非标准可用模式仍需显式挂载 standard/code/cordis 对应 Agent Preset；现有 custom mode provider 可以继续内部调用 agentPresets 服务，但它不是用户要选择的插件专用 Preset。
- provider 注册保持 effect-scoped。已存在同名同契约 provider 可复用；同名冲突明确失败，不静默覆盖。
- 开发模板和测试 profile 改为通过 Host Bundle 行激活插件，默认 preset 保持 DSH 自身配置。

## 测试决策

- 测试验证公开行为和 DSH 运行时 Cordis 生命周期，不断言私有 map 或 helper 调用。
- 最高接缝是临时 DSH profile 中通过 Host Bundle 激活插件，创建根 Agent 和多层子 Agent，观察真实工具 schema、执行结果、settings 热更新和重启恢复。
- 生命周期测试使用真实 Cordis：Delegate 先于 Catalog 挂载时等待；Catalog 提供后激活；移除后卸载；重新提供后无重复注册。
- Agent 事件测试证明 root listener 观察根和子 Agent，并在 disposed 时清理 scoped registrations。
- 资格矩阵覆盖：策略 false/true × depth 0/1/2/3。对每格断言三种创建工具的可见性和执行结果。
- 控制工具矩阵覆盖 `list_agents`、`send_message`、`interrupt_agent` 在策略 true 和深度 1–3 均不被本插件拒绝。
- 深度上限测试证明策略 false 时 depth 2 可创建 depth 3，depth 3 不能创建 depth 4；`delegate_agent` request 带 maxDepth 3，原生工具 profile 配置同为 3。
- 热切换测试：运行中的 depth 1 Agent 在 false→true 后三种创建调用立即被 guard 拒绝且 schema 最终隐藏；true→false 后在未达上限时获得 `delegate_agent` 和原生创建工具。
- 持久化测试：写 true，停止并重启 DSH，策略仍为 true；再写 false 同理。缺字段启动归一化为 false。
- Catalog 热更新测试覆盖名称、描述、enabled、modes、工具和模型可用性变化，所有合资格在线 Agent 目录更新。
- 同名冲突测试：另一个插件先在一个 Agent scope 注册 `delegate_agent`，本插件不覆盖且给诊断；对其他 Agent 正常注册；冲突释放后自动恢复。
- 多守卫测试证明任一 guard 拒绝均无法被其他 guard 翻盘。
- deny 过滤测试证明 restriction 只包含目标 Agent 实际可见的原生创建工具，不因未知名字使激活失败。
- 卸载/HMR 测试证明所有 Agent scoped tools、restrictions、guards、listeners 和 providers 清理，重新挂载不重复。
- 官方安装 E2E 不复制专用 Preset，仍证明根 Agent 获得 `delegate_agent`；这项与 Spec 03 的 tarball 安装测试合并为发布门禁。

## 不在范围内

- 定义级“允许创建子 Agent”或每个定义独立深度设置。
- 用户可配置 HARD_MAX_DEPTH。
- 拦截 `list_agents`、`send_message`、`interrupt_agent`。
- 替换原生 `subagent`/`subagent_fork` 实现。
- 自动改名 `delegate_agent` 来躲避其他插件冲突。
- 跨进程集中式嵌套策略；本规范治理当前 DSH Host 中的 Agent。
- 改变定义的模型、上下文来源、可用模式或工具限制语义。
- 中断已经运行的子 Agent 实例。
- 同时支持 rc.7（旧版本兼容矩阵）。

## 补充说明

- DSH 运行时工具规定：普通 Context 注册全局工具，Agent Context 注册作用域工具；作用域工具可 shadow 全局，但同一层重复注册失败。故 per-Agent `delegate_agent` 应注册在 Agent scope，冲突必须显式处理。
- DSH 运行时 restriction 只过滤继承工具，不过滤 Agent 自己 scope 注册的工具。这是为什么 `delegate_agent` 的隐藏通过 disposer 完成，而原生创建工具可用 restriction。
- `agent/created` 在 Agent 完成 setup 并发布后发出；同步 listener 可 veto publication。实现应保持 listener 轻量、同步建立必要 scoped policy，异步模型校验放在发布后刷新，避免把外部网络可用性变成 Agent 发布门槛。
- 全局 guard 是最终策略兜底，但隐藏工具仍然必要：本功能的首要动机之一是阻止弱模型看到必然失败的创建路径并浪费 token。
- 本规范取代 Spec 02 中递归自定义委派退役的决定；Spec 01/02 的定义/实例分离、限制性工具解析和 UI 设计仍继续有效。
