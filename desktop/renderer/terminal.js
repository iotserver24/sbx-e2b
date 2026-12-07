import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

export function createTerminal({ input, resize, shortcut }) {
  const host = document.createElement('div')
  host.className = 'terminal-viewport'
  const emulator = new Terminal({
    disableStdin: true, cursorBlink: true, cursorStyle: 'block',
    fontFamily: 'ui-monospace, monospace', fontSize: 14, lineHeight: 1.24,
    scrollback: 3000, minimumContrastRatio: 4.5,
    theme: {
      background: '#0b0b0d', foreground: '#e8e8ea', cursor: '#e8e8ea', selectionBackground: '#3a3a44',
      black: '#0b0b0d', red: '#ee9a85', green: '#a9d99a', yellow: '#edca90', blue: '#a9c7ef',
      magenta: '#ddb3df', cyan: '#9bdac9', white: '#e8e8ea',
    },
  })
  const fit = new FitAddon()
  emulator.loadAddon(fit)
  emulator.onData(input)
  emulator.onResize(({ cols, rows }) => resize(cols, rows))
  emulator.attachCustomKeyEventHandler((event) => {
    const key = event.key.toLowerCase()
    const action = key === 'f6' ? 'leave' : event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey ? { c: 'terminal-copy', v: 'terminal-paste' }[key] : null
    if (!action) return true
    if (event.type === 'keydown') { event.preventDefault(); shortcut(action) }
    return false
  })
  const fitVisible = () => { if (host.clientWidth && host.clientHeight) fit.fit() }
  const observer = new ResizeObserver(fitVisible)
  observer.observe(host)
  return {
    mount(parent) {
      parent.append(host)
      if (!emulator.element) {
        emulator.open(host)
        emulator.textarea?.setAttribute('aria-label', 'SSH terminal input')
      }
      fitVisible()
    },
    focus: () => emulator.focus(),
    hasFocus: () => host.contains(document.activeElement),
    size: () => [emulator.cols, emulator.rows],
    write: (data, done) => emulator.write(data, done),
    setInput: (enabled) => { emulator.options.disableStdin = !enabled; emulator.options.cursorBlink = enabled },
    selection: () => emulator.getSelection(),
    paste: (data) => emulator.paste(data),
    reset: () => { emulator.reset(); emulator.clear() },
    dispose: () => { observer.disconnect(); emulator.dispose(); host.remove() },
  }
}
