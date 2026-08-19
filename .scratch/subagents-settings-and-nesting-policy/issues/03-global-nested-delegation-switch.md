# 03 — 全局"禁止嵌套委派"开关

**Spec:** docs/specs/02-subagents-settings-and-nesting-policy.md（嵌套委派策略一节）

**What to build:** 列表页顶部、列表之上出现一个独立于任何单个定义的全局开关（默认关闭，升级后行为不变）。这是套娃治理的唯一产品控制点，不另设「允许子 Agent 控制」，也不按定义勾选创建/控制工具。开启后，深度大于 0 的子 Agent 一律不得调用创建类派生工具（subagent、subagent_fork），无论它由自定义委派路径还是原生工具路径创建；根 Agent 的派生能力不受影响。enforcement 分两层：新建子 Agent 的工具面中直接隐藏创建类工具，弱模型看不到就不会浪费 token 尝试；执行时的全局工具守卫兜底拒绝，对开关打开前已在运行的子 Agent 同样立即生效，拒绝原因明确说明开关位置，引导子 Agent 把限制转述给父 Agent。自定义委派路径本身不为专业子 Agent 放行创建/控制工具；开关主要治理原生派生路径并形成兜底。控制类工具（list_agents、send_message、interrupt_agent）不在拦截范围内。

**Blocked by:** None — can start immediately.

**Status:** done

- [x] settings namespace 新增独立的布尔策略字段，默认关闭；它是全局运行时策略，定义 schema 不受影响
- [x] 列表页顶部、列表之上出现全局开关，附一句话说明；页面不出现第二个「允许子 Agent 控制」开关
- [x] 策略当前值随定义目录服务向 Agent Preset 平面暴露，与目录共用同一监听通路，变更即时推送
- [x] 开关开启时，深度大于 0 的 Agent 调用 subagent 或 subagent_fork 被全局工具守卫单调拒绝，拒绝原因说明开关位置
- [x] 守卫在执行时读取策略当前值，对开关打开前已在运行的子 Agent 立即生效
- [x] 新建的深度大于 0 的子 Agent，其工具面中创建类工具被作用域限制隐藏；deny 列表与该 Agent 实际可见工具取交集，不对未注册名字报错
- [x] 自定义委派路径不为专业子 Agent 放行创建或控制类工具
- [x] 深度为 0 的根 Agent 不受任何影响；开关关闭时不拦截任何委派
- [x] 与固定递归深度上限 HARD_MAX_DEPTH = 3 并存：开关开启等效于嵌套深度封顶为 1
- [x] 测试覆盖：拦截/放行/自定义路径不授予创建工具/可见性隐藏/策略变更即时推送；守卫拒绝的单调性不被其他守卫翻盘
