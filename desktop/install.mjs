import { access, mkdir, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { createRequire } from 'node:module'

const root = import.meta.dirname
const dataHome = process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share')
const directory = join(dataHome, 'applications')
const target = join(directory, 'sbx-desktop.desktop')
const escapeValue = (value) => value.replaceAll('\\', '\\\\')
const escapeExec = (value) => `"${escapeValue(value.replace(/["\\$`]/g, '\\$&')).replaceAll('%', '%%')}"`

if (process.platform !== 'linux' || !isAbsolute(dataHome) || [process.execPath, root, dataHome].some((path) => /[\r\n\t]/.test(path))) {
  throw new Error('The launcher requires Linux and absolute paths without control characters.')
}
if (process.argv.includes('--uninstall')) {
  await rm(target, { force: true })
  console.log(`Removed ${target}`)
} else {
  await access(join(root, 'renderer', 'app.bundle.js'))
  const electronEntry = createRequire(import.meta.url).resolve('electron/cli.js')
  const exec = [process.execPath, electronEntry, root].map(escapeExec).join(' ')
  await mkdir(directory, { recursive: true })
  await writeFile(target, `[Desktop Entry]\nType=Application\nName=sbx Desktop\nComment=Manage E2B Linux sandboxes\nExec=${exec}\nIcon=${escapeValue(join(root, 'icon.svg'))}\nTerminal=false\nCategories=Development;\nStartupWMClass=sbx-desktop\n`)
  console.log(`Installed ${target}`)
}
