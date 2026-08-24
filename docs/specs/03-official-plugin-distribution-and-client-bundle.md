# 官方插件分发与客户端 Bundle

## 问题陈述

自定义子 Agent 插件目前能在仓库自带的隔离 DSH_HOME 中运行，但还不是一个符合 DeepSeek Harness 官方分发契约的插件包：

- 包未声明 `dsh.bundle.patch`，因此通过官方插件 CLI 安装时只会成为普通依赖，不会自动进入 profile 的配置层。
- 包标记为 private，发布文件只包含运行时目录，缺少 Bundle patch、许可证及其他公开发布资产。
- README 把 profile 软链、手工修改 patch 和复制专用 Agent Preset 当作正常安装路径；E2E/UI 测试也绕过了 `dsh plugin --profile … add` 的官方安装路径。
- 浏览器客户端产物在运行时自引用 `dsh-custom-subagents/remote`。DSH 客户端模块图禁止 package row 请求自身：模块无法同时位于自身之前，自引用也不会由 Node exports 在浏览器中生成可用 URL。该失败当前被警告吞掉，真实部署中 Typert Remote contribution 可能未挂载，定义 CRUD 因而不可用。
- 当前所谓 build 只做语法解析，没有客户端源码、依赖图、可复现 bundle 或产物陈旧校验，无法证明发布产物对应当前源码。
- 依赖基线为 DSH `0.1.0-rc.7`。本项目只承诺支持官方 `0.1.0-rc.7`，不维护 rc.7/rc.8 双版本矩阵；`0.1.0-rc.8` 待官方安装链稳定后另行支持。

用户应当能够像安装普通 DSH 插件一样安装、升级和卸载本插件，而不需要理解 profile 内部结构、创建软链、复制 Preset 或手工维护运行时文件。维护者应当能够从干净 checkout 生成确定的客户端产物和 npm tarball，并用正式安装路径验证完整生命周期。

## 解决方案

把项目整理为一个公开发布就绪的 DSH Bundle：

- 固定兼容基线为 DSH `0.1.0-rc.7`；所有 Host 与客户端 DSH 依赖精确固定为 `0.1.0-rc.7`，并用 `overrides` 锁定整棵依赖树为纯 rc.7，避免预发布 caret 把传递 peer 漂移到 rc.8。
- Host 运行时包(`@deepseek-ai/dsh-tools`、`dsh-agent`、`cordis` 等)必须是 **peerDependency + devDependency**,不得写入 `dependencies`。DSH profile 的 pnpm 配置是 `autoInstallPeers: false`;写成普通 dependency 会在 profile 里再装一份 `dsh-tools`,把 `TOOL_RUNTIME_SCHEDULER` 拆成两个 Symbol,导致所有工具调用报 `Cannot read properties of undefined (reading 'prepare')`。客户端 DSH 包继续作为 optional peer。`zod` 由本包自带,不属于 Host 运行时。
- 在包元数据中声明根 Bundle patch，并随 npm 包发布插件入口、客户端产物、类型声明、Typert 描述、patch、许可证和必要文档。
- 根 Bundle patch 只挂载一个 Host 插件行；Host 负责 Definition Catalog、Settings Remote、Delegate 和嵌套策略。安装不得改变用户默认 Agent Preset，也不要求复制 `custom-subagents` Preset。
- 引入正式客户端源码与可复现构建。采用与第一方客户端包一致的 `tsdown` 工具链，生成 DSH lazy-CJS 客户端模块产物及 source map；`exports["./client"]` 指向构建产物。
- Typert Remote contribution 在客户端源码中静态组合进同一个 `./client` bundle，客户端激活时直接 `$mount()`，卸载时执行 disposer。构建产物不得通过 package self-import 动态加载本包子路径。
- CI、测试和 pack 前验证客户端产物可重建、未过期、不含自引用，且 npm tarball 内容与 manifest 一致。
- 用临时 rc.7 profile 和正式 CLI 覆盖 npm/tarball 安装语义、启动、升级、卸载与清理。`dsh plugin` 会把参数原样转发给 profile 内的 pnpm，因此安装使用 `add`、卸载使用 `remove`，升级通过 pnpm 支持的再次 `add` 指定版本或 `update` 完成；测试使用本地预构建 tarball，避免依赖公开 registry。
- README 把 `dsh plugin --profile <name> add <package-or-tarball>` 作为正常安装路径；软链和开发 profile 仅作为本仓库开发手段。

## 用户故事

1. 作为 DSH 用户，我希望通过官方 plugin CLI 安装插件，以便无需手工编辑 profile。
2. 作为 DSH 用户，我希望安装后 Bundle patch 自动生效，以便插件不只是被下载而没有激活。
3. 作为 DSH 用户，我希望安装插件不会更改默认 Agent Preset，以便现有工作模式保持不变。
4. 作为 DSH 用户，我希望无需复制专用 Preset，以便安装步骤短且不产生漂移副本。
5. 作为 DSH 用户，我希望能从 npm 包名安装插件，以便使用标准包分发渠道。
6. 作为 DSH 用户，我希望能从本地 tarball 安装插件，以便在发布前或离线环境中验证。
7. 作为 DSH 用户，我希望能升级已安装插件，以便获得新版本而不重建 profile。
8. 作为 DSH 用户，我希望卸载插件后 Host 行、Settings 页面、Remote namespace 和工具注册全部消失，以便不留下幽灵功能。
9. 作为 DSH 用户，我希望卸载不删除与插件无关的 profile 配置，以便其他插件和用户覆盖保持完整。
10. 作为 Web 用户，我希望 Settings → 子 Agent 页面在正式安装后可以读取和写入 Definition Catalog，以便真实部署与开发环境行为一致。
11. 作为 Web 用户，我希望页面卸载时 Remote contribution 正确释放，以便重装和 HMR 不产生重复 namespace。
12. 作为 Web 用户，我希望浏览器客户端没有 package self-import，以便模块图可以稳定解析。
13. 作为维护者，我希望客户端逻辑有源码入口而不是直接手改 bundle，以便重构和审查可维护。
14. 作为维护者，我希望客户端构建是确定且可重复的，以便相同源码生成相同语义的产物。
15. 作为维护者，我希望使用与第一方 DSH 客户端包一致的构建工具，以便减少自定义基础设施。
16. 作为维护者，我希望构建输出符合 `window.__ModuleLoader__.load({ id, factory })` 契约，以便 DSH 客户端模块系统能够装载。
17. 作为维护者，我希望 `exports["./client"]` 只指向构建产物，以便 Host 的客户端模块图读取稳定入口。
18. 作为维护者，我希望 Typert Remote contribution 静态进入同一客户端 bundle，以便不增加无法排序的自依赖节点。
19. 作为维护者，我希望 Remote mount disposer 由客户端生命周期拥有，以便卸载顺序可靠。
20. 作为维护者，我希望 CI 检测陈旧客户端产物，以便源码变更不会漏打包。
21. 作为维护者，我希望 CI 检测 bundle 内的本包自引用，以便 P0 缺陷不会回归。
22. 作为维护者，我希望 `npm pack` 的文件清单有自动断言，以便 patch、LICENSE、客户端和类型不会漏发。
23. 作为维护者，我希望 tarball 安装测试使用干净 rc.7 profile，以便测试不受仓库软链污染。
24. 作为维护者，我希望安装测试检查 `--dump-config`，以便确认 Bundle 层确实组合进 profile。
25. 作为维护者，我希望安装测试实际启动 Host 和 Web 客户端，以便不仅验证依赖安装。
26. 作为维护者，我希望升级测试保留已保存设置，以便升级不会丢失 Definition Catalog 或全局策略。
27. 作为维护者，我希望卸载测试验证所有贡献清理，以便生命周期泄漏在发布前暴露。
28. 作为维护者，我希望项目只承诺 rc.7，以便不为候选版本维护双矩阵和兼容分支。
29. 作为维护者，我希望所有 DSH Host 和客户端 peer 范围一致指向 rc.7，以便安装器不会解析混合 RC。
30. 作为维护者，我希望发布包不是 private，并携带 MIT LICENSE，以便具备公开发布条件。
31. 作为维护者，我希望 Git 源安装有独立 prepare 构建能力或被明确标为非首选，以便用户不会安装到缺少产物的源码包。
32. 作为维护者，我希望正常安装文档与开发挂载文档分开，以便用户不会把仓库内部脚本当作产品安装流程。
33. 作为插件开发者，我希望构建失败时明确指出缺失客户端依赖或产物，而不是在浏览器里只留一条警告。
34. 作为插件开发者，我希望 source map 随客户端产物生成，以便正式部署中的错误可定位到源码。
35. 作为发布者，我希望本轮达到公开发布就绪但不自动执行 npm publish，以便发布仍是明确的人为动作。

## 实现决策

### DSH 兼容基线

- 正式支持 DeepSeek Harness `0.1.0-rc.7`（npm `latest` 默认版本）。Host 依赖和客户端 peer 依赖统一精确固定为 `0.1.0-rc.7`；不保留 rc.8 条件分支或双版本 CI。
- rc.7 各 `@deepseek-ai/dsh-*` 包之间以 `^0.1.0-rc.7` 互相声明 peer；npm 的预发布 caret 语义在 rc.8 发布后会把传递 peer 漂移到 rc.8。因此项目用 `overrides` 将整棵依赖树锁定为纯 rc.7，避免与 rc.7 宿主混装两套 DSH 运行时。
- `0.1.0-rc.8` 目前位于 npm `next` 通道，官方安装链（`cordis-plugin-group` 静态 import 仅声明为 peer）尚未稳定。待官方修复并完成完整验证后，再以单独发行版支持 rc.8。

### Bundle 与包结构

- package metadata 声明 `dsh.bundle.patch` 指向根 `cordis.patch.yml`。
- patch 顶层为数组，插入一个稳定 id 的 Host 插件行，name 使用安装后的包名。patch 不修改默认 Agent Preset，不复制或引用用户目录中的专用 Preset。
- `files` 至少包含运行时 Host 产物、客户端 bundle/source map、类型声明、Typert Host/Remote 描述、`cordis.patch.yml`、LICENSE 及发布所需文档。测试、临时 DSH_HOME、浏览器、session 与 scratch 资产不得进入 tarball。
- 移除 `private: true`，保留 MIT license metadata 并新增实际 LICENSE 文件。是否设置 `publishConfig.access` 由包名作用域决定；不把 npm publish 纳入自动化执行。
- 对外 exports 必须与 tarball 内容一致；每个声明 types 的 export 都有真实声明文件。仅为内部构建使用的源码不必对外 export。

### Host 激活

- Bundle patch 只挂载 Host 主插件。Host 主插件统一提供 Definition Catalog、Typert Host service、Delegate 与嵌套策略；具体行为由 Spec 04 定义。
- 正常运行不依赖 `config/agent-presets/custom-subagents`。开发目录可以暂时保留兼容资产，但公开安装、启动和测试不得复制或选择该 Preset。
- 安装不得静默覆盖 profile 用户层或默认 preset。

### 客户端源码与构建

- 建立独立客户端源码入口，构建后生成 `exports["./client"]` 指向的 lazy-CJS bundle。运行时产物保留 DSH 要求的 `window.__ModuleLoader__.load({ id, factory })` 形态。
- 使用第一方客户端包采用的 `tsdown` 工具链。项目维护明确的构建配置，使 React 和 DSH 客户端包作为模块图 external，而本包内部客户端模块和 Typert Remote contribution 静态打入同一节点。
- 源码负责 React UI、Settings scope、Remote mount 和清理；构建产物不作为手工编辑源。
- 构建生成 source map；构建和 watch 脚本具有明确名称。`npm test` 可不隐式重建，但 CI/pack/prepare 必须先构建或验证产物。
- 正式构建修订 Spec 02 的“不引入构建步骤”决定；UI 产品行为不因此改变。

### Typert Remote 静态组合

- Remote contribution 通过源码静态 import 进入客户端 bundle，并在获得 Remote 服务后直接 `$mount()`。
- mount 返回的 disposer 由客户端 Cordis effect 返回或持有，卸载、HMR 和 fiber 重启时恰好调用一次。
- 客户端不得执行 `import('dsh-custom-subagents/remote')` 或任何本包自引用。`dsh.client.external` 仅声明真正由其他 package row 提供的精确依赖，不声明自身。
- Remote 未就绪或 mount 失败时，Catalog 状态明确进入 failed，定义 CRUD 按 P1 Catalog-only issue 禁用；不得回退到通用 definitions mutation。

### 官方安装、升级与卸载

- 官方 CLI 语义是 `dsh plugin --profile <name> [pnpm arguments...]`，参数原样转发给 profile 目录中的 pnpm。
- npm 安装：`dsh plugin --profile <name> add <package>`；本地 tarball：`… add ./package-version.tgz`；卸载：`… remove <package>`。
- 升级不发明插件专用命令；使用 pnpm 语义（再次 `add <package>@<version>` 或 `update <package>`），测试选一种确定路径并记录。
- 发布级测试从预构建的本地 tarball 安装。安装后执行 `dsh --profile <name> --dump-config`，再实际启动 Web；升级后验证设置保留；卸载后验证配置层和运行时贡献清理。
- Git 安装不是首要发布路径。若保留支持，提供可独立运行的 `prepare`；文档说明 pnpm 10 可能需要用户在 profile `pnpm-workspace.yaml` 中为可信包设置 `allowBuilds`。npm/tarball 用户安装预构建代码，不依赖 install-time build。

### 发布检查

- `npm pack --dry-run` 或等效检查断言包内容白名单。
- 构建陈旧检查从干净树重建客户端，并比较受版本控制产物；不同则失败。
- 静态检查拒绝客户端产物中的本包裸名或子路径 self-import。
- package exports、`dsh.client`、`dsh.bundle.patch`、patch 文件存在性和客户端语法均自动验证。
- 公开发布是人工动作；自动化只产出并验证 tarball。

## 测试决策

- 测试只验证公开安装和运行行为，不断言 tsdown 内部插件顺序或 DSH 私有缓存。
- 最高测试接缝是“本地 tarball → 官方 plugin CLI → 临时 rc.7 profile → dump config → 启动 Web → 使用 Settings/Delegate → 升级 → 卸载”。这是发布完成定义的权威接缝。
- 保留现有 unit/E2E/UI 测试作为快速反馈，但发布级测试不得使用 profile node_modules 软链、手工复制 Preset或仓库内 `.dsh-home`。
- rc.7 测试覆盖全部单元、真实委派 E2E 和 UI 冒烟，确保没有混装 rc.8。
- 客户端构建测试覆盖：从源码构建；产物 lazy-CJS 语法；source map；静态 Typert Remote；无 self-import；产物陈旧检查。
- Remote 生命周期测试覆盖：挂载一次；卸载一次；HMR/重新激活无重复 namespace；mount 失败进入明确 failed 状态。
- 包检查覆盖：`dsh.bundle.patch` 指向存在文件；patch 只插入 Host 行且不改默认 preset；tarball 含必需资产且不含开发垃圾；exports/types 均可解析。
- 官方安装测试覆盖：npm/pnpm 能从 tarball安装；dump-config 出现 Bundle 层；Host 和 Web 可启动；Settings 页面和 Catalog Remote 可用；不复制 Preset也能使用 `delegate_agent`（最终行为与 Spec 04 集成验证）。
- 升级测试覆盖：安装旧测试 tarball后写入定义和 `blockNestedDelegation`，升级新 tarball，数据和策略保持且客户端产物更新。
- 卸载测试覆盖：package 依赖和 Bundle 层移除；Host 插件不再激活；Settings section、Remote namespace、Delegate 工具和 provider 注册全部清理；其他 profile 配置不变。
- README 命令可作为可执行文档抽查，避免示例与 CLI 漂移。

## 不在范围内

- 本轮实际执行 `npm publish`、创建 GitHub release 或发布 release notes。
- 支持 rc.7 或更早 DSH 版本。
- 建立独立客户端 npm 包；客户端仍属于同一个插件 package。
- 开发一套自定义客户端模块加载器或替代 DSH WebBootGraph。
- 将每个内部模块变成独立 package row。
- 修改用户默认 Agent Preset。
- 把 profile 作为 npm bundle 发布。
- Windows/macOS/Linux 的完整发布矩阵；至少在当前 CI 平台验证，平台工具行为沿用已有领域测试。
- 自动信任 Git 依赖的 install-time build。

## 补充说明

- 官方文档明确：未声明 `dsh.bundle` 的包可以被安装为普通依赖，但不会激活配置层并产生警告；因此 Bundle manifest 是功能正确性而非纯 metadata。
- DSH 客户端模块系统通过 package row 的 external 边排序。一个 row 无法请求自身，故把 Remote contribution 静态组合进同一 bundle 是结构性修复，不是仅替换 import 语法。
- 官方客户端文档规定产物契约但不强制唯一 bundler；选择 tsdown 是因为第一方客户端包使用 `bundle: tsdown`，不是 DSH runtime 的硬要求。
- `dsh plugin` 是 pnpm 转发器，不存在需要插件定义的独立升级协议。
- 本规范修订 Spec 02 中“不引入构建步骤”的决定，并与 Spec 04 共同修订 README 的手工 Preset 安装路径。
