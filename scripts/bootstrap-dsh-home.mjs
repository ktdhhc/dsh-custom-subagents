import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const TEMPLATE = join(ROOT, 'dev/dsh-home-template')
const HOME = join(ROOT, '.dsh-home')
const PROFILE = join(HOME, 'profiles/web')
const LINK = join(PROFILE, 'node_modules/dsh-custom-subagents')

if (existsSync(HOME)) {
  console.error('.dsh-home already exists; remove it first if you want to re-bootstrap.')
  process.exit(1)
}

cpSync(TEMPLATE, HOME, { recursive: true })
mkdirSync(join(PROFILE, 'node_modules'), { recursive: true })
symlinkSync(ROOT, LINK, 'dir')

console.log('Bootstrapped .dsh-home from dev/dsh-home-template')
