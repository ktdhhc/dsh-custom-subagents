# 领域词汇表

## 子 Agent 定义（Subagent Definition）

用户创建并可重复使用的专业子 Agent 描述。它拥有稳定的隐藏身份，以及用户可见的名称、用途描述、系统 Prompt、模型选择、上下文来源和工具能力。它是配置，不是正在运行的 Agent。

## 子 Agent 实例（Subagent Instance）

父 Agent 针对一次具体委派任务，依据某个子 Agent 定义创建出来的子 Agent。它拥有自己的 DSH Session 和生命周期。编辑或删除来源定义不会改变已经创建的实例。

## 定义目录（Definition Catalog）

保存的全部子 Agent 定义的集合，可供新的或已经存在的父 Session 使用。父 Agent 根据目录中的名称和用途描述选择专业角色。

## 委派（Delegation）

父 Agent 选择一个子 Agent 定义，创建对应实例，并向其交付具体任务的一次请求。

## 上下文来源（Context Source）

子 Agent 实例使用全新对话，或继承父 Agent 已完成轮次的选择。父 Agent 当前尚未结束的轮次永远不会被继承。

## 工具能力（Tool Capability）

面向用户的能力分组，例如“读取文件”“搜索文件”“编辑文件”“运行命令”“Web 搜索”或“创建子 Agent”。工具能力会解析为当前父 Session 已有的 DSH 工具。它可以收紧继承工具，但不能授予父 Session 不具备的工具。

## 父模型（Parent Model）

发起委派的父 Agent 当前使用的模型路由。选择“使用父模型”的子 Agent 定义会在创建实例时继承该路由。
