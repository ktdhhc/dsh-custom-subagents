# 02 — Load an invalid Definition Catalog safely

**What to build:** Custom Subagents remains available when its persisted Definition Catalog includes hand-edited, legacy, malformed, or conflicting entries. Valid definitions remain available for Settings and delegation, while invalid and ambiguous definitions are isolated and recorded for maintainers to diagnose. A bad catalog must never prevent sessions using the preset from starting.

**Blocked by:** None — can start immediately.

**Status:** done

- [x] A malformed or incomplete persisted definition does not block preset loading or session creation.
- [x] Valid definitions remain available when neighboring definitions are invalid.
- [x] Definitions with colliding display names or hidden identities cannot be delegated to ambiguously.
- [x] An externally updated invalid settings document leaves the feature operational and produces actionable diagnostics.
- [x] The Settings experience exposes only definitions that are safe to use and gives a concise recoverable configuration notice when needed.
