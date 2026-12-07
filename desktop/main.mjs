import { app, BrowserWindow, clipboard, ipcMain, net, protocol, session, shell } from 'electron'
import { accessSync, constants, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { delimiter, isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createSandboxService, UserError, userMessage } from './service.mjs'
import { createSshTerminal } from './ssh-terminal.mjs'

const rendererURL = 'sbx-app://desktop/index.html'
const root = app.isPackaged ? join(process.resourcesPath, 'runtime') : app.getAppPath()
const cli = app.isPackaged ? join(root, 'sbxctl.mjs') : join(root, '..', 'sbxctl.mjs')
const service = createSandboxService({ demo: process.argv.includes('--demo') })
let window, spawnPty
try { ({ spawn: spawnPty } = createRequire(join(app.getAppPath(), 'package.json'))('node-pty')) } catch { /* Settings reports an unavailable built-in terminal. */ }
const terminal = createSshTerminal({
  spawn: spawnPty,
  send: (message) => {
    if (window && !window.isDestroyed()) window.webContents.send('sbx:terminal', message)
  },
})

protocol.registerSchemesAsPrivileged([{ scheme: 'sbx-app', privileges: { standard: true, secure: true } }])
app.setName('sbx Desktop')
if (process.platform === 'linux') app.setDesktopName('sbx-desktop.desktop')

function executable(name) {
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!isAbsolute(dir)) continue
    const file = join(dir, name)
    try {
      accessSync(file, constants.X_OK)
      if (statSync(file).isFile()) return file
    } catch { /* check the next path */ }
  }
  return null
}

function cliCommand(row) {
  const node = executable('node')
  return [
    ...(node ? [node] : ['/usr/bin/env', 'ELECTRON_RUN_AS_NODE=1', process.execPath]),
    cli, '--flavor', row.flavor, 'ssh', '--sandbox-id', row.id,
  ]
}
const quote = (word) => /^[\w/.:=+-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`
const tools = () => ({ terminal: !!spawnPty, ssh: !!executable('ssh') && !!executable('ssh-keygen'), websocat: !!executable('websocat') })
const withTools = async (promise) => ({ ...await promise, tools: tools() })
async function changeAccount(promise) {
  const result = await promise
  terminal.closeAll('Account changed.')
  return withTools(result)
}

const handlers = {
  state: () => withTools(service.readState()),
  action: async (action, flavor, id) => {
    const result = await service.action(action, flavor, id)
    if (action === 'pause') terminal.closeTarget(id, 'The sandbox was paused.')
    if (action === 'delete') terminal.closeTarget(id, 'The sandbox was deleted.')
    return withTools(result)
  },
  login: (key) => changeAccount(service.login(key)),
  logout: () => changeAccount(service.logout()),
  demo: (enabled) => changeAccount(service.setDemo(enabled)),
  copy: async (kind, flavor, id) => {
    if (!['id', 'ssh'].includes(kind)) throw new UserError('Unknown clipboard action.')
    const { row, demo } = await service.resolve(`copy-${kind}`, flavor, id)
    if (demo && kind === 'ssh') throw new UserError('Demo sandboxes have no SSH endpoint.')
    clipboard.writeText(kind === 'id' ? row.id : cliCommand(row).map(quote).join(' '))
    return kind === 'id' ? 'Sandbox ID copied.' : 'SSH command copied.'
  },
  ssh: async (flavor, id, cols, rows) => {
    const { row, demo } = await service.resolve('ssh', flavor, id)
    if (demo) throw new UserError('Demo sandboxes have no SSH endpoint. Open a real sandbox to use the terminal.')
    if (!tools().ssh || !tools().websocat) throw new UserError('Install OpenSSH and websocat before opening an SSH terminal.')
    const command = cliCommand(row)
    const token = randomUUID()
    await terminal.open(token, row.id, cols, rows, async () => command)
    return { token, sandboxId: row.id, flavor: row.flavor }
  },
  desktop: async (flavor, id) => {
    const { row, demo } = await service.resolve('desktop', flavor, id)
    if (demo) return 'Demo sandboxes have no remote desktop.'
    await shell.openExternal(`https://6080-${row.id}.e2b.app/vnc.html`)
    return 'Remote desktop opened in your browser.'
  },
  keys: () => shell.openExternal('https://console.e2b.dev/'),
  terminalWrite: (token, data) => terminal.write(token, data),
  terminalResize: (token, cols, rows) => terminal.resize(token, cols, rows),
  terminalAck: (token, length) => terminal.acknowledge(token, length),
  terminalClose: (token) => terminal.close(token),
  terminalCopy: (token, text) => {
    if (!terminal.has(token)) throw new UserError('The SSH session is no longer connected.')
    if (typeof text !== 'string' || !text || text.length > 1_048_576) throw new UserError('Select some terminal text to copy.')
    clipboard.writeText(text)
  },
  terminalPaste: (token) => {
    if (!terminal.has(token)) throw new UserError('The SSH session is no longer connected.')
    return clipboard.readText()
  },
}

function createWindow() {
  window = new BrowserWindow({
    width: 1250, height: 850, minWidth: 380, minHeight: 490, show: false,
    backgroundColor: '#f5f6f0', autoHideMenuBar: true, title: 'sbx Desktop',
    webPreferences: { preload: join(root, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.once('ready-to-show', () => window.show())
  window.on('closed', () => terminal.closeAll('Window closed.'))
  window.loadURL(rendererURL).catch(() => app.exit(1))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (!window || window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  app.whenReady().then(() => {
    const assets = new Map([
      ['/index.html', 'renderer/index.html'], ['/app.bundle.js', 'renderer/app.bundle.js'],
      ['/app.bundle.css', 'renderer/app.bundle.css'], ['/theme-init.js', 'renderer/theme-init.js'],
      ['/styles.css', 'renderer/styles.css'], ['/icon.svg', 'icon.svg'],
      ['/fonts/barlow-700.woff2', 'renderer/fonts/barlow-700.woff2'],
    ])
    protocol.handle('sbx-app', (request) => {
      const url = new URL(request.url)
      const path = url.host === 'desktop' && request.method === 'GET' && assets.get(url.pathname)
      return path ? net.fetch(pathToFileURL(join(root, path)).href) : new Response('Not found', { status: 404 })
    })
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    session.defaultSession.setPermissionCheckHandler(() => false)
    for (const [name, handler] of Object.entries(handlers)) {
      ipcMain.handle(`sbx:${name}`, async (event, ...args) => {
        if (event.sender !== window?.webContents || event.senderFrame !== event.sender.mainFrame || event.senderFrame?.url !== rendererURL) {
          return { ok: false, error: 'This window cannot access the desktop app.' }
        }
        try { return { ok: true, value: await handler(...args) } }
        catch (error) { return { ok: false, error: userMessage(error) } }
      })
    }
    createWindow()
  }).catch(() => app.exit(1))
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => terminal.closeAll('App closing.'))
}
