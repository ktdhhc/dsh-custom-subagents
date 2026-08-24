import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

function dshBin() {
  const npxRoot = join(homedir(), '.npm/_npx')
  if (existsSync(npxRoot)) {
    for (const entry of readdirSync(npxRoot)) {
      const candidate = join(npxRoot, entry, 'node_modules/@deepseek-ai/dsh/lib/bin.js')
      if (existsSync(candidate)) return candidate
    }
  }
  const local = join(ROOT, 'node_modules/@deepseek-ai/dsh/lib/bin.js')
  if (existsSync(local)) return local
  throw new Error('cannot locate @deepseek-ai/dsh/lib/bin.js; run `npm exec --yes @deepseek-ai/dsh web --help` once, or set DSH_BIN')
}

const bin = process.env.DSH_BIN ?? dshBin()
const child = spawn(process.execPath, [bin, 'web', ...process.argv.slice(2)], {
  cwd: ROOT,
  env: { ...process.env, DSH_HOME: join(ROOT, '.dsh-home') },
  stdio: 'inherit',
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal))
}
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  else process.exit(code ?? 0)
})
