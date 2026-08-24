import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir, homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const BROWSERS = join(ROOT, '.pw-browsers')
const CHROME_LIBS = join(ROOT, '.chrome-libs/usr/lib/x86_64-linux-gnu')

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
  throw new Error('cannot locate @deepseek-ai/dsh/lib/bin.js')
}

function freePort() {
  return new Promise((resolvePromise, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close((error) => error ? reject(error) : resolvePromise(port))
    })
  })
}

async function waitFor(fn, timeoutMs = 30000, intervalMs = 200) {
  const deadline = Date.now() + timeoutMs
  let last
  while (Date.now() < deadline) {
    try {
      const value = await fn()
      if (value) return value
    } catch (error) { last = error }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, intervalMs))
  }
  throw new Error(`waitFor timed out${last ? `: ${last}` : ''}`)
}

async function apiCall(base, method, payload) {
  const response = await fetch(`${base}/api/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'ui-e2e', method, payload }),
  })
  const body = await response.json()
  if (!body.result?.ok) throw new Error(`${method} failed: ${JSON.stringify(body.result?.error ?? body)}`)
  return body.result.value
}

async function openSubagents(page, base) {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.waitForTimeout(2500)
  for (const name of ['Continue', 'Configure later']) {
    const button = page.getByRole('button', { name })
    if (await button.count()) {
      await button.click({ force: true })
      await page.waitForTimeout(400)
    }
  }
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.waitForTimeout(800)
  const nav = page.locator('button').filter({ hasText: '子 Agent' })
  await nav.first().click({ force: true })
  await page.waitForTimeout(800)
}

async function main() {
  if (!existsSync(join(BROWSERS, 'chromium_headless_shell-1234'))) {
    throw new Error('Playwright browser not installed; run: PLAYWRIGHT_BROWSERS_PATH=.pw-browsers npx playwright install chromium')
  }
  process.env.PLAYWRIGHT_BROWSERS_PATH = BROWSERS
  process.env.LD_LIBRARY_PATH = process.env.LD_LIBRARY_PATH
    ? `${CHROME_LIBS}:${process.env.LD_LIBRARY_PATH}`
    : CHROME_LIBS
  const { chromium } = await import('playwright')

  const home = mkdtempSync(join(tmpdir(), 'dsh-subagents-ui-'))
  const profileDir = join(home, 'profiles/web')
  mkdirSync(profileDir, { recursive: true })
  writeFileSync(join(profileDir, 'package.json'), JSON.stringify({
    name: 'dsh-profile-web',
    private: true,
    dependencies: { 'dsh-custom-subagents': `file:${ROOT}` },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } },
  }, null, 2))
  writeFileSync(join(profileDir, 'pnpm-workspace.yaml'), 'packages:\n  - .\n\nnodeLinker: hoisted\nautoInstallPeers: false\n')
  writeFileSync(join(profileDir, 'cordis.patch.yml'), `- insert:\n    - id: custom-subagents\n      name: dsh-custom-subagents\n`)
  mkdirSync(join(profileDir, 'node_modules'), { recursive: true })
  // Junction on Windows needs no admin/developer-mode; symlink would EPERM.
  symlinkSync(ROOT, join(profileDir, 'node_modules/dsh-custom-subagents'), process.platform === 'win32' ? 'junction' : 'dir')
  writeFileSync(join(home, 'settings.yaml'), JSON.stringify({ 'custom-subagents': { definitions: [] } }, null, 2))

  const webPort = await freePort()
  const base = `http://127.0.0.1:${webPort}`
  const web = spawn(process.execPath, [dshBin(), 'web', '--port', String(webPort)], {
    cwd: ROOT,
    env: { ...process.env, DSH_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  web.stdout.pipe(process.stdout)
  web.stderr.pipe(process.stderr)
  await waitFor(async () => {
    try {
      const value = await apiCall(base, 'settings.describe', {})
      return value.namespaces !== undefined
    } catch {
      return false
    }
  })

  let browser
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    const pageErrors = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    await openSubagents(page, base)

    await page.getByRole('button', { name: '新建', exact: true }).click()
    await page.locator('#subagent-name').fill('UI Smoke Tester')
    await page.locator('#subagent-description').fill('Created by the automated browser smoke test.')
    await page.locator('#subagent-system-prompt').fill('You are a UI smoke test specialist.')
    if ((await page.locator('body').innerText()).includes('Create subagents')) {
      throw new Error('Create subagents should no longer be offered')
    }
    if ((await page.locator('body').innerText()).includes('子 Agent 控制')) {
      throw new Error('agent control should not be offered per definition in the editor')
    }
    // Modes are independent from tool inheritance: select PTC while inheritance
    // is still on (default) and confirm it persists. With the client bundle
    // statically inlining the Catalog Remote (Spec 03), saving goes through the
    // Catalog seam and the definition appears in the list.
    if (!(await page.locator('body').innerText()).includes('可用模式')) {
      throw new Error('the editor does not expose the 可用模式 field')
    }
    await page.getByText('PTC 模式', { exact: true }).click()
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.waitForTimeout(1200)
    if (!(await page.locator('body').innerText()).includes('UI Smoke Tester')) {
      throw new Error('saved specialist did not appear in the list view')
    }
    // Spec 02: a successful save must NOT show a success toast.
    const afterSave = await page.locator('body').innerText()
    if (afterSave.includes('保存成功') || afterSave.includes('成功保存')) {
      throw new Error('a success toast appeared after saving')
    }

    let settings = await apiCall(base, 'settings.describe', {})
    let ns = settings.namespaces.find((entry) => entry.ns === 'custom-subagents')
    let saved = ns?.value?.definitions?.find((entry) => entry.name === 'UI Smoke Tester')
    if (!saved
      || saved.inheritTools !== true
      || JSON.stringify(saved.modes) !== JSON.stringify(['standard', 'code'])) {
      throw new Error(`mode/inherit independence was not persisted: ${JSON.stringify(saved)}`)
    }

    // Spec 02: the list has exactly ONE global nesting switch, and the per-row
    // enable/disable switch persists through the Catalog Remote.
    if (await page.locator('label').filter({ hasText: '禁止嵌套委派' }).count() !== 1) {
      throw new Error('the list page must expose exactly one nested-delegation switch')
    }
    await page.locator('label[title="已启用"] input').click()
    await page.waitForTimeout(800)
    settings = await apiCall(base, 'settings.describe', {})
    ns = settings.namespaces.find((entry) => entry.ns === 'custom-subagents')
    saved = ns?.value?.definitions?.find((entry) => entry.name === 'UI Smoke Tester')
    if (saved?.enabled !== false) throw new Error('disabling a definition did not persist')
    await page.locator('label[title="已禁用"] input').click()
    await page.waitForTimeout(800)
    settings = await apiCall(base, 'settings.describe', {})
    ns = settings.namespaces.find((entry) => entry.ns === 'custom-subagents')
    saved = ns?.value?.definitions?.find((entry) => entry.name === 'UI Smoke Tester')
    if (saved?.enabled !== true) throw new Error('re-enabling a definition did not persist')

    // Spec 02: the refresh entry refreshes the catalog without losing state.
    await page.getByRole('button', { name: '刷新', exact: true }).click()
    await page.waitForTimeout(800)
    if (!(await page.locator('body').innerText()).includes('UI Smoke Tester')) {
      throw new Error('refresh lost the saved definition from the list')
    }

    await page.getByRole('button', { name: '编辑', exact: true }).click()
    await page.getByText('自定义可用工具', { exact: true }).click()
    if (!(await page.locator('body').innerText()).includes('skill')) {
      throw new Error('skill tool token should be offered when custom tools are selected')
    }
    await page.getByText('read', { exact: true }).click()
    await page.getByText('web_search', { exact: true }).click()
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.waitForTimeout(1200)
    if (!(await page.locator('body').innerText()).includes('UI Smoke Tester')) {
      throw new Error('saved specialist did not appear in the list view')
    }

    settings = await apiCall(base, 'settings.describe', {})
    ns = settings.namespaces.find((entry) => entry.ns === 'custom-subagents')
    saved = ns?.value?.definitions?.find((entry) => entry.name === 'UI Smoke Tester')
    if (!saved
      || JSON.stringify(saved.tools) !== JSON.stringify(['read', 'web_search'])
      || saved.inheritTools !== false
      || JSON.stringify(saved.modes) !== JSON.stringify(['standard', 'code'])) {
      throw new Error(`settings write did not persist the expected definition: ${JSON.stringify(saved)}`)
    }

    await page.getByRole('button', { name: '复制', exact: true }).click()
    await page.waitForTimeout(300)
    if (await page.locator('#subagent-name').inputValue() !== 'UI Smoke Tester 副本') {
      throw new Error('Duplicate did not propose a non-conflicting copy name')
    }
    await page.locator('button').filter({ hasText: '取消' }).last().click()
    await page.waitForTimeout(500)

    await page.getByRole('button', { name: '编辑', exact: true }).click()
    await page.locator('#subagent-name').fill('UI Smoke Tester Renamed')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.waitForTimeout(1000)
    if (!(await page.locator('body').innerText()).includes('UI Smoke Tester Renamed')) {
      throw new Error('edited name did not appear in the list view')
    }

    // Spec 02: the editor carries its own delete button, same behavior as the
    // list row delete.
    await page.getByRole('button', { name: '编辑', exact: true }).click()
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: '删除', exact: true }).click()
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: '删除', exact: true }).last().click()
    await page.waitForTimeout(1000)
    if (!(await page.locator('body').innerText()).includes('还没有已保存的专业子 Agent')) {
      throw new Error('editor delete did not return the catalog to the empty list state')
    }

    // List-row delete stays available and behaves identically.
    await page.getByRole('button', { name: '新建', exact: true }).click()
    await page.locator('#subagent-name').fill('List Delete Tester')
    await page.locator('#subagent-description').fill('Deleted from the list row.')
    await page.locator('#subagent-system-prompt').fill('You are a list delete tester.')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.waitForTimeout(1200)
    await page.getByRole('button', { name: '删除', exact: true }).click()
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: '删除', exact: true }).last().click()
    await page.waitForTimeout(1000)
    if (!(await page.locator('body').innerText()).includes('还没有已保存的专业子 Agent')) {
      throw new Error('list delete did not return the catalog to the empty list state')
    }
    if (pageErrors.length > 0) throw new Error(`browser page errors: ${pageErrors.join('; ')}`)

    console.log('UI E2E OK')
    console.log(JSON.stringify({
      catalogRemoteMounted: true,
      created: true,
      modesField: true,
      noSuccessToast: true,
      singleNestingSwitch: true,
      enableTogglePersisted: true,
      refreshEntry: true,
      duplicateCancelPreservedCatalog: true,
      renamed: 'UI Smoke Tester Renamed',
      editorDelete: true,
      deleted: true,
    }, null, 2))
  } finally {
    if (browser) await browser.close().catch(() => {})
    web.kill('SIGTERM')
    await Promise.race([
      once(web, 'exit').catch(() => {}),
      new Promise((resolvePromise) => setTimeout(resolvePromise, 2000)),
    ])
    rmSync(home, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error?.stack ?? error)
  process.exitCode = 1
})
