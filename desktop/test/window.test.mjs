import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { _electron } from 'playwright-core'
import { MANAGED_TAG } from '../../sbx-config.mjs'

const appPath = dirname(import.meta.dirname)
const fixtureKey = 'e2b_fixture_for_tests'
const button = (page, name) => page.getByRole('button', { name, exact: true })
const visible = (locator) => locator.waitFor({ state: 'visible', timeout: 8000 })
const inViewport = (locator) => locator.evaluate((node) => {
  const { top, bottom } = node.getBoundingClientRect()
  return top >= 0 && bottom <= innerHeight
})

async function launch(t, extraEnv = {}) {
  const home = await mkdtemp(join(tmpdir(), 'sbx-window-'))
  const app = await _electron.launch({
    cwd: appPath, args: [appPath, `--user-data-dir=${join(home, 'electron')}`], chromiumSandbox: true,
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, 'config'), E2B_API_KEY: '', E2B_ACCESS_TOKEN: '', E2B_API_URL: 'http://127.0.0.1:1', ...extraEnv },
  }).catch(async (error) => { await rm(home, { force: true, recursive: true }); throw error })
  t.after(async () => { await app.close(); await rm(home, { force: true, recursive: true }) })
  const page = await app.firstWindow({ timeout: 8000 })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  return { app, page, home, errors }
}

async function fits(page, width, height, screenshot) {
  await page.setViewportSize({ width, height })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `horizontal overflow at ${width}px`)
  const directory = process.env.SBX_REVIEW_DIR
  if (directory && screenshot) {
    await mkdir(directory, { recursive: true })
    const scrollHeight = await page.evaluate(() => document.documentElement.scrollHeight)
    if (scrollHeight > height) await page.setViewportSize({ width, height: scrollHeight })
    await page.screenshot({ path: join(directory, `${screenshot}.png`), fullPage: true, animations: 'disabled' })
    if (scrollHeight > height) await page.setViewportSize({ width, height })
  }
}

test('desktop and narrow UI: onboarding, navigation, lifecycle, keyboard confirmation, and demo isolation', { timeout: 50_000 }, async (t) => {
  const { page, home, errors } = await launch(t)
  await visible(page.getByRole('heading', { name: 'Connect to E2B' }))
  assert.equal(await page.getByLabel('E2B API key').getAttribute('type'), 'password')
  const initialTheme = await page.evaluate(() => document.documentElement.dataset.theme)
  const targetTheme = initialTheme === 'dark' ? 'light' : 'dark'
  await page.getByRole('button', { name: targetTheme === 'dark' ? 'Switch to dark theme' : 'Switch to light theme' }).click()
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), targetTheme)
  if (targetTheme === 'dark') assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(8, 8, 10)')
  await button(page, 'Settings').click()
  await visible(page.getByRole('heading', { name: 'Appearance' }))
  assert.equal(await page.getByRole('button', { name: targetTheme === 'dark' ? 'Dark' : 'Light', exact: true }).getAttribute('aria-pressed'), 'true')
  await page.reload()
  await visible(page.getByRole('heading', { name: 'Connect to E2B' }))
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), targetTheme)
  await page.getByRole('button', { name: targetTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme' }).click()
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), initialTheme)
  await button(page, 'Try demo').click()
  await visible(button(page, 'Ubuntu, Running'))
  await visible(page.getByText('Scheduled auto-pause'))
  assert.equal(await page.evaluate(async () => {
    const [barlow] = await document.fonts.load('700 42px Barlow', 'Sandboxes')
    return barlow?.status === 'loaded' && [...document.querySelectorAll('h1, #detail-title')].every((heading) => getComputedStyle(heading).fontFamily.startsWith('Barlow'))
  }), true)
  await fits(page, 1360, 825, 'desktop')
  await fits(page, 390, 844, 'mobile')
  await button(page, 'Fedora, Paused').press('Enter')
  await visible(page.getByText('State preserved'))
  const resume = button(page, 'Resume sandbox')
  assert.equal(await resume.evaluate((node) => document.activeElement === node), true)
  assert.equal(await inViewport(resume), true)
  await resume.click()
  await visible(button(page, 'Fedora, Running'))
  assert.equal(await button(page, 'Fedora, Running').getAttribute('aria-pressed'), 'true')
  await button(page, 'Open SSH').click()
  const sshNotice = page.getByText('Demo sandboxes have no SSH endpoint. Open a real sandbox to use the terminal.')
  await visible(sshNotice)
  assert.equal(await inViewport(sshNotice), true)
  await button(page, 'Pause').click()
  await visible(button(page, 'Fedora, Paused'))
  await button(page, 'Arch Linux, Ready to start').click()
  await visible(page.getByText('No sandbox started yet'))
  await button(page, 'Start sandbox').click()
  await visible(button(page, 'Arch Linux, Running'))
  const confirm = page.getByRole('alertdialog', { name: 'Delete Arch Linux?' })
  await button(page, 'Delete sandbox').focus()
  await page.keyboard.press('Enter')
  await visible(confirm)
  assert.equal(await confirm.getByRole('button', { name: 'Cancel' }).evaluate((node) => document.activeElement === node), true)
  await page.keyboard.press('Escape')
  await confirm.waitFor({ state: 'hidden', timeout: 6000 })
  await visible(button(page, 'Arch Linux, Running'))
  await button(page, 'Delete sandbox').click()
  await visible(confirm)
  await confirm.getByRole('button', { name: 'Delete permanently' }).click()
  await visible(button(page, 'Arch Linux, Ready to start'))
  await button(page, 'Ubuntu Desktop, Ready to start').click()
  await button(page, 'Start sandbox').click()
  await visible(button(page, 'Ubuntu Desktop, Running'))
  await button(page, 'Open desktop').click()
  await visible(page.getByText('Demo sandboxes have no remote desktop.'))
  await button(page, 'Settings').click()
  await visible(page.getByRole('heading', { name: 'Linux integration' }))
  await fits(page, 390, 844)
  await button(page, 'Sandboxes').click()
  await visible(button(page, 'Fedora, Paused'))
  await visible(button(page, 'Ubuntu Desktop, Running'))
  await button(page, 'Refresh').click()
  await visible(button(page, 'Ubuntu Desktop, Running'))
  await button(page, 'Settings').click()
  await button(page, 'Exit demo').click()
  await visible(page.getByRole('heading', { name: 'E2B account' }))
  await button(page, 'Sandboxes').click()
  await visible(page.getByRole('heading', { name: 'Connect to E2B' }))
  await assert.rejects(readFile(join(home, '.sbx', 'credentials')), { code: 'ENOENT' })
  assert.deepEqual(errors, [])
})

test('real SDK against a local E2B fixture: account, stale data, Linux integrations, and disconnect', { timeout: 50_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'sbx-native-tools-'))
  const terminalLog = join(dir, 'terminal-args')
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeFile(join(dir, 'node'), `#!/bin/sh
{ for a in "$@"; do printf '%s\\n' "$a"; done; printf 'size %s\\n' "$(stty size)"; } > "$SBX_TEST_TERMINAL_LOG"
exec /bin/sh -i
`, { mode: 0o755 })
  for (const command of ['ssh', 'ssh-keygen', 'websocat']) await writeFile(join(dir, command), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  let broken = false
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json')
    if (!req.url.startsWith('/v2/sandboxes?')) { res.writeHead(404).end('{}'); return }
    if (req.headers['x-api-key'] !== fixtureKey) { res.writeHead(401).end('{"message":"invalid key"}'); return }
    if (broken) { res.writeHead(503).end('{"message":"fixture unavailable"}'); return }
    const makeSandbox = (sandboxID, flavor) => ({
      sandboxID, templateID: 'fixture-template', state: 'running', cpuCount: 2, memoryMB: 4096,
      startedAt: new Date().toISOString(), endAt: new Date(Date.now() + 600_000).toISOString(),
      envdVersion: '0.5.0', metadata: { managed: MANAGED_TAG, flavor },
    })
    res.end(JSON.stringify([makeSandbox('fixture-ubuntu', 'ubuntu'), makeSandbox('fixture-gui', 'ubuntu-gui')]))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const { app, page, home, errors } = await launch(t, {
    E2B_API_URL: `http://127.0.0.1:${server.address().port}`, PATH: `${dir}:${process.env.PATH}`,
    SBX_TEST_TERMINAL_LOG: terminalLog, NO_PROXY: '127.0.0.1,localhost',
  })
  await app.evaluate(({ clipboard, shell }) => {
    globalThis.handoffs = {}
    clipboard.writeText = (text) => { globalThis.handoffs.clipboard = text }
    clipboard.readText = () => globalThis.handoffs.pasteText ?? ''
    shell.openExternal = async (url) => { globalThis.handoffs.url = url }
  })
  await button(page, 'Settings').click()
  const input = page.getByLabel('E2B API key')
  await visible(input)
  await input.fill('bad-key')
  await input.press('Enter')
  await visible(page.getByText('Enter an E2B API key starting with e2b_.'))
  await input.fill('e2b_rejected_fixture')
  await button(page, 'Connect account').click()
  await visible(page.getByText('E2B rejected this API key. Check the key in Settings and try again.'))
  await input.fill(fixtureKey)
  await button(page, 'Connect account').click()
  await visible(page.getByText('E2B account connected.'))
  assert.equal((await readFile(join(home, '.sbx', 'credentials'), 'utf8')).trim(), fixtureKey)
  await button(page, 'Sandboxes').click()
  await visible(button(page, 'Ubuntu, Running'))
  await visible(page.getByText('4 GiB', { exact: true }))
  await button(page, 'Open SSH').click()
  await visible(page.getByRole('heading', { name: 'root@fixture-ubuntu' }))
  await visible(page.getByText('Connected', { exact: true }))
  await visible(button(page, 'Back to sandboxes'))
  const full = await page.evaluate(() => {
    const main = document.querySelector('main').getBoundingClientRect()
    const panel = document.querySelector('.terminal-panel').getBoundingClientRect()
    const topbar = document.querySelector('.topbar').getBoundingClientRect()
    const stage = document.querySelector('.terminal-stage').getBoundingClientRect()
    return { widthDelta: Math.abs(main.width - panel.width), topDelta: Math.abs(panel.top - topbar.bottom), bottomDelta: Math.abs(panel.bottom - innerHeight), stage: Math.round(stage.height), pageScroll: document.documentElement.scrollHeight > innerHeight, headings: document.querySelectorAll('h1').length }
  })
  assert.ok(full.widthDelta <= 1 && full.topDelta <= 1 && full.bottomDelta <= 1, JSON.stringify(full))
  assert.ok(full.stage >= 500, JSON.stringify(full))
  assert.equal(full.headings, 0)
  assert.equal(full.pageScroll, false)
  await page.waitForFunction(() => document.querySelector('.xterm-rows')?.innerText.trim().length > 0)
  await page.keyboard.type('echo TERMINAL_READY')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => (document.querySelector('.xterm-rows')?.innerText.match(/TERMINAL_READY/g) ?? []).length >= 2)
  await app.evaluate(() => { globalThis.handoffs.pasteText = 'echo PASTED_OK' })
  await button(page, 'Paste').click()
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => (document.querySelector('.xterm-rows')?.innerText.match(/PASTED_OK/g) ?? []).length >= 2)
  await button(page, 'Copy').click()
  await visible(page.getByText('Select terminal text to copy.'))
  const initialSize = (await readFile(terminalLog, 'utf8')).trim().split('\n').pop().replace('size ', '')
  await page.setViewportSize({ width: 760, height: 640 })
  await page.waitForTimeout(400)
  await page.keyboard.type('stty size')
  await page.keyboard.press('Enter')
  await page.waitForFunction((previous) => (document.querySelector('.xterm-rows')?.innerText.split('\n') ?? [])
    .some((line) => /^\d+ \d+$/.test(line.trim()) && line.trim() !== previous), initialSize)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(350)
  const narrowTerminal = await page.evaluate(() => {
    const main = document.querySelector('main').getBoundingClientRect()
    const panel = document.querySelector('.terminal-panel').getBoundingClientRect()
    const stage = document.querySelector('.terminal-stage').getBoundingClientRect()
    return { widthDelta: Math.abs(main.width - panel.width), bottomGap: Math.abs(panel.bottom - innerHeight), stage: Math.round(stage.height), overflow: document.documentElement.scrollWidth > innerWidth, pageScroll: document.documentElement.scrollHeight > innerHeight }
  })
  assert.ok(narrowTerminal.widthDelta <= 1 && narrowTerminal.bottomGap <= 1, JSON.stringify(narrowTerminal))
  assert.ok(narrowTerminal.stage >= 250, JSON.stringify(narrowTerminal))
  assert.equal(narrowTerminal.overflow, false)
  assert.equal(narrowTerminal.pageScroll, false)
  await button(page, 'Disconnect').click()
  await visible(page.getByText('Disconnected. Reconnect to start a new session.'))
  await button(page, 'Reconnect').click()
  await visible(page.getByText('Connected', { exact: true }))
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'SSH terminal input')
  await page.keyboard.press('F6')
  await visible(page.getByRole('heading', { name: 'Sandboxes' }))
  assert.equal(await page.getByRole('heading', { name: 'root@fixture-ubuntu' }).count(), 0)
  const args = (await readFile(terminalLog, 'utf8')).trim().split('\n')
  assert.deepEqual(args.slice(1, 6), ['--flavor', 'ubuntu', 'ssh', '--sandbox-id', 'fixture-ubuntu'])
  assert.match(args[0], /sbxctl\.mjs$/)
  assert.match(args[6], /^size \d+ \d+$/)
  assert.ok(!args.join('\n').includes(fixtureKey))
  await button(page, 'Copy sandbox ID').click()
  await visible(page.getByText('Sandbox ID copied.'))
  assert.equal(await app.evaluate(() => globalThis.handoffs.clipboard), 'fixture-ubuntu')
  await button(page, 'Copy SSH command').click()
  await visible(page.getByText('SSH command copied.'))
  const sshCommand = await app.evaluate(() => globalThis.handoffs.clipboard)
  assert.match(sshCommand, / --flavor ubuntu ssh --sandbox-id fixture-ubuntu$/)
  assert.ok(!sshCommand.includes(fixtureKey))
  await button(page, 'Ubuntu Desktop, Running').click()
  await button(page, 'Open desktop').click()
  await visible(page.getByText('Remote desktop opened in your browser.'))
  assert.equal(await app.evaluate(() => globalThis.handoffs.url), 'https://6080-fixture-gui.e2b.app/vnc.html')
  await button(page, 'Ubuntu, Running').click()
  broken = true
  await button(page, 'Refresh').click()
  await visible(page.getByText('Showing the last available state'))
  assert.equal(await button(page, 'Pause').isDisabled(), true)
  broken = false
  await button(page, 'Refresh').click()
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Pause' && !b.disabled))
  await button(page, 'Settings').click()
  await button(page, 'Disconnect account').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove saved key' }).click()
  await visible(page.getByText('Saved E2B key removed.'))
  await assert.rejects(readFile(join(home, '.sbx', 'credentials')), { code: 'ENOENT' })
  await button(page, 'Sandboxes').click()
  await visible(page.getByRole('heading', { name: 'Connect to E2B' }))
  assert.deepEqual(errors, [])
})
