# 01 — Make agent delegation an explicit capability

**Superseded by:** docs/specs/02-subagents-settings-and-nesting-policy.md. 定义不再授予创建/控制工具；套娃只由列表页「禁止嵌套委派」控制。继承父工具时排除创建与控制类工具这一条仍然成立。

**What to build:** A specialist that inherits its parent Agent's ordinary tools must not implicitly gain tools that create or control subagents. Recursive delegation becomes available only when the user explicitly grants the Create subagents capability in the restricted-capabilities access mode. The UI explains that inherited tools exclude Agent creation and control; the runtime applies the fixed delegation-depth cap.

**Blocked by:** None — can start immediately.

**Status:** done

- [x] A specialist in inherited-parent-tools mode can use inherited ordinary tools but cannot see or execute subagent creation or control tools.
- [x] A specialist in restricted-capabilities mode gains subagent creation and control tools only when Create subagents is selected.
- [x] Recursive delegation remains subject to the fixed server-side depth limit.
- [x] Runtime-level integration coverage proves the visible schemas and execution behavior for both access modes.
