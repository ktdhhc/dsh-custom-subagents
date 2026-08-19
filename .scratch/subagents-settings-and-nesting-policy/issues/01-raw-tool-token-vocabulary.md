# 01 — 工具选择改为原始工具令牌（含存量迁移）

**Spec:** docs/specs/02-subagents-settings-and-nesting-policy.md（工具词汇表与存储一节）

**What to build:** 定义的工具集合从"工具能力"抽象改为原始工具令牌存储与展示，所见即所得：文件、Web、Skills 类工具以 DSH 注册名各自成项（read、glob、grep、write、edit、web_search、skill）；Shell 是单个平台自适应项，界面显示 bash / pwsh，委派时按 Host 平台解析。自定义网格不包含子 Agent 创建与控制工具；套娃由列表页「禁止嵌套委派」统一控制。旧能力词汇保存的定义在加载时确定展开迁移，无需手动干预，写回只写新词汇。`create_subagents` 与已退役的 `agent_control` 在解码时丢弃。委派的限制性与全有或全无语义保持不变：令牌解析出的原始工具必须全部存在于父会话可见面，否则整个定义对该会话不可用；绝不授予父会话没有的工具。

**Blocked by:** None — can start immediately.

**Status:** done

- [x] 定义存储的工具集合使用原始工具令牌词汇表：read、glob、grep、write、edit、shell、web_search、skill；不存储 agent_control
- [x] 编辑器工具选择以原始工具名呈现：文件/Web/Skills 类工具各自成项；Shell 显示为单项 bash / pwsh；网格不含子 Agent 创建与控制项
- [x] shell 令牌在委派时按 Host 平台解析为 bash（Linux/macOS）或 pwsh（Windows），持久化数据不绑定创建时的平台
- [x] 专业子 Agent 不通过定义获得 subagent、subagent_fork、list_agents、send_message、interrupt_agent；永不获得 delegate_agent
- [x] 旧能力词汇确定展开迁移：read_files→read；search_files→glob、grep；edit_files→write、edit；run_commands→shell；web_search→web_search；load_skills→skill；create_subagents 与 agent_control 丢弃；迁移是定义解码的一部分，对存量目录透明
- [x] 不可用工具的委派仍然明确失败；混合新旧词汇的输入被校验、去重并归一化为新词汇
- [x] 继承父 Agent 工具的行为不变：继承时仍排除 Agent 控制类工具与保留传输 run_code
- [x] 领域层测试覆盖迁移展开、shell 平台解析、旧 agent_control / create_subagents 丢弃、混合词汇校验；端到端冒烟的断言更新为原始工具集合
- [x] 文档同步：SPEC 01 的工具能力条目标注由 02 修订，README 能力映射表改写为原始工具清单，CONTEXT.md 的"工具能力"词条修订为工具令牌
