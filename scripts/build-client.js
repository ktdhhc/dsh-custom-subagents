import { readFileSync } from 'node:fs'
import { parse } from 'acorn'

const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
try {
  parse(source, { ecmaVersion: 'latest', sourceType: 'script' })
} catch (error) {
  console.error(`client bundle syntax error at ${error.loc?.line}:${error.loc?.column}: ${error.message}`)
  process.exit(1)
}
console.log('client bundle is ready (lib/client.js)')
