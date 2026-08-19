# 03 — Route Definition Catalog writes through the catalog

**What to build:** Creating, editing, duplicating, and deleting a Subagent Definition uses a single Definition Catalog interface that strictly validates the whole candidate catalog before persistence. The Settings UI receives a normalized updated snapshot on success and provides clear field or revision-conflict recovery on failure.

**Blocked by:** 02 — Load an invalid Definition Catalog safely.

**Status:** done

- [x] Create, edit, duplicate, and delete reject invalid definitions and duplicate display names or hidden identities before persistence.
- [x] A rejected write leaves the prior valid Definition Catalog unchanged and usable for delegation.
- [x] Concurrent browser edits retain optimistic revision protection and direct the stale editor to reload and retry.
- [x] Successful writes refresh the Settings UI from the normalized server snapshot rather than comparing client input to resolved settings data.
- [x] The Settings UI no longer writes the definitions collection through a generic settings-array mutation path.
