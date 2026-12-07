const { contextBridge, ipcRenderer } = require('electron')

const channels = ['state', 'action', 'login', 'logout', 'demo', 'copy', 'ssh', 'desktop', 'keys',
  'terminalWrite', 'terminalResize', 'terminalAck', 'terminalClose', 'terminalCopy', 'terminalPaste']
const methods = Object.fromEntries(channels.map((name) => [name, (...args) => ipcRenderer.invoke(`sbx:${name}`, ...args)]))
contextBridge.exposeInMainWorld('sbx', {
  ...methods,
  onTerminal(listener) {
    const event = (_sender, message) => listener(message)
    ipcRenderer.on('sbx:terminal', event)
    return () => ipcRenderer.removeListener('sbx:terminal', event)
  },
})
