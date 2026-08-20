// Shared detector for package self-imports in the client bundle and source.
//
// A self-import is any static or dynamic import of this package by its own
// bare name (`dsh-custom-subagents`), by one of its subpaths
// (`dsh-custom-subagents/remote`, `dsh-custom-subagents/client`, …), or by a
// relative specifier that escapes back into this package's published `lib`
// (`./lib/...`, `../lib/...`). The DSH client module graph cannot order a
// package row before itself, so any such import would fail at runtime.

const PACKAGE = 'dsh-custom-subagents'

// Static: `from "dsh-custom-subagents/..."`, `require("dsh-custom-subagents/...")`
// Dynamic: `import("dsh-custom-subagents/...")`
const BARE_OR_SUBPATH = new RegExp(
  `(?:from\\s*|import\\s*\\(|require\\s*\\()\\s*["']${PACKAGE}(?:/[^"']*)?["']`,
  'g',
)

// Relative specifiers that resolve into this package's published lib tree:
// `./lib/...`, `../lib/...` (from src/client or src/typert), or `../../lib/...`.
const RELATIVE_INTO_LIB = /(?:from\s*|import\s*\(|require\s*\()\s*["'](?:\.\.?\/)+lib\/[^"']*["']/g

/**
 * Detect self-import occurrences in `source`.
 * @returns array of { specifier, index } violations (empty when clean).
 */
export function findSelfImports(source, { packageName = PACKAGE } = {}) {
  const violations = []
  const push = (re) => {
    for (const match of source.matchAll(re)) {
      const specifier = match[0]
      violations.push({ specifier, index: match.index })
    }
  }
  if (packageName !== PACKAGE) {
    push(new RegExp(`(?:from\\s*|import\\s*\\(|require\\s*\\()\\s*["']${packageName}(?:/[^"']*)?["']`, 'g'))
  } else {
    push(BARE_OR_SUBPATH)
  }
  push(RELATIVE_INTO_LIB)
  // Deduplicate by specifier+index.
  const seen = new Set()
  return violations.filter((v) => {
    const key = `${v.specifier}@${v.index}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
