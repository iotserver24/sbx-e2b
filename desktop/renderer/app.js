import '@ui-sdk/web/alert-dialog'
import '@ui-sdk/web/button'
import '@ui-sdk/web/field'
import '@ui-sdk/web/input'
import { createTerminal } from './terminal.js'

const paths = {
  stack: '<path d="m3 8 9-5 9 5-9 5-9-5Zm0 4 9 5 9-5M3 16l9 5 9-5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M9.5 3h5l.7 2.4 1.3.8 2.5-.6 2.5 4.3-1.8 1.8v1.6l1.8 1.8-2.5 4.3-2.5-.6-1.3.8-.7 2.4h-5l-.7-2.4-1.3-.8-2.5.6-2.5-4.3 1.8-1.8v-1.6L2.5 10l2.5-4.3 2.5.6 1.3-.8L9.5 3Z"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 8a7.5 7.5 0 0 1 12.2-2L20 9M4 15l2.3 3a7.5 7.5 0 0 0 12.2-2"/>',
  terminal: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m7 9 3 3-3 3m6 0h4"/>',
  play: '<path d="m9 5 11 7-11 7V5Z"/>',
  pause: '<path d="M9 5v14m6-14v14"/>',
  chevron: '<path d="m10 6 6 6-6 6"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5l3 1.5"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx=".5"/><path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/>',
  memory: '<rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M7 10v3m5-3v3m5-3v3M7 17v3m5-3v3m5-3v3"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  paste: '<rect x="7" y="5" width="12" height="16" rx="2"/><path d="M10 5V4h6v1"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8.2 8.2 0 1 0 10.5 10.5Z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3m3 0-.7 13H6.7L6 7m4 4v5m4-5v5"/>',
  monitor: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-4 0h8"/>',
  ubuntu: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="4.6" r="1.9" fill="var(--icon-surface, transparent)"/><circle cx="5.6" cy="15.7" r="1.9" fill="var(--icon-surface, transparent)"/><circle cx="18.4" cy="15.7" r="1.9" fill="var(--icon-surface, transparent)"/>',
  fedora: '<path d="M5 12a7 7 0 1 1 7 7H9a4 4 0 0 1 0-8h8m-5 6V9a3 3 0 0 1 5-2.2"/>',
  arch: '<path d="m12 4 8 16-8-4-8 4 8-16Z"/>',
  key: '<circle cx="7.5" cy="14.5" r="4.5"/><path d="m11 11 8-8 2 2-2 2 1.5 1.5L19 10l-1.5-1.5-3 3"/>',
  external: '<path d="M13 4h7v7m0-7-9 9"/><path d="M17 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h5"/>',
  warning: '<path d="M10.3 4.9 3 18a1.4 1.4 0 0 0 1.2 2h15.6a1.4 1.4 0 0 0 1.2-2L13.7 4.9a2 2 0 0 0-3.4 0ZM12 10v4m0 3h.01"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
}
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
const stackArt = `<svg class="stack-art" viewBox="0 0 200 134" fill="none" aria-hidden="true">
  <path d="M19 79v20l78 31 84-35V76m-162-2 78 33 84-35M19 48v18l78 33 84-34V47M19 48l80-34 82 33-83 35-79-34Z" stroke="currentColor"/>
  <path d="m40 48 60-25 60 24-62 26-58-25Zm57 33v17m0 10v20M19 79l19-8m123-2 20 7M60 38l61 25m-38-34 61 25m-82 3 62-27m-39 37 62-27" stroke="currentColor" opacity=".45"/>
  <circle cx="37" cy="91" r="2.5" fill="currentColor"/><circle cx="45" cy="94.5" r="2.5" fill="currentColor"/>
</svg>`
const types = {
  ubuntu: ['Ubuntu', 'General-purpose Linux', 'ubuntu'],
  fedora: ['Fedora', 'RPM-based development', 'fedora'],
  arch: ['Arch Linux', 'Rolling-release Linux', 'arch'],
  'ubuntu-gui': ['Ubuntu Desktop', 'Graphical workspace', 'monitor'],
}
const type = ({ flavor, attached }) => Object.hasOwn(types, flavor) ? types[flavor] : [flavor, attached ? 'Linked sandbox' : 'Custom template', 'stack']
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const statusName = { running: 'Running', paused: 'Paused', ready: 'Ready to start', missing: 'Unavailable' }
const statusFor = (row) => !row.id && row.attached ? 'missing' : row.state
const statusPill = (state) => `<span class="state-pill state-${state}"><i aria-hidden="true"></i>${statusName[state]}</span>`
const identity = ({ flavor, id }) => `${flavor}:${id ?? ''}`
const shortTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const root = document.querySelector('#app')
const api = window.sbx
const lifecycleActions = ['start', 'pause', 'resume', 'delete']
const sandboxActions = [...lifecycleActions, 'ssh', 'desktop', 'copy-id', 'copy-ssh']
const feedback = ({ error, text }) => `<div class="message ${error ? 'error' : 'success'}" role="${error ? 'alert' : 'status'}">${icon(error ? 'warning' : 'check')}<span>${escape(text)}</span></div>`
let data, selected, lastSync, notice, formError, working, refreshRequest, refreshing = false
let page = 'sandboxes'
let terminalSession, terminalView

const themeKey = 'sbx.theme'
const darkMedia = matchMedia('(prefers-color-scheme: dark)')
const storedTheme = (() => {
  try {
    const value = localStorage.getItem(themeKey)
    return ['system', 'light', 'dark'].includes(value) ? value : 'system'
  } catch { return 'system' }
})()
let themePreference = storedTheme
const resolvedTheme = () => themePreference === 'system' ? (darkMedia.matches ? 'dark' : 'light') : themePreference
const applyTheme = () => { document.documentElement.dataset.theme = resolvedTheme() }
function refreshThemeIndicators() {
  const dark = resolvedTheme() === 'dark'
  const toggle = root.querySelector('.theme-toggle')
  if (toggle) {
    const label = dark ? 'Switch to light theme' : 'Switch to dark theme'
    toggle.setAttribute('aria-label', label)
    toggle.title = label
    toggle.innerHTML = icon(dark ? 'sun' : 'moon')
  }
  const settingIcon = root.querySelector('.appearance-setting .setting-icon')
  if (settingIcon) settingIcon.innerHTML = icon(dark ? 'moon' : 'sun')
}
applyTheme()
darkMedia.addEventListener('change', () => {
  if (themePreference !== 'system') return
  applyTheme()
  refreshThemeIndicators()
})

function setTheme(value) {
  if (!['system', 'light', 'dark'].includes(value)) return
  themePreference = value
  try { localStorage.setItem(themeKey, value) } catch { /* keep the choice for this session */ }
  applyTheme()
  draw(page === 'terminal' ? 'terminal-input' : undefined)
}

function button(label, image, action, { css = 'button', attributes = '', disabled = false, value = '', focus = action } = {}) {
  const inside = `${image ? icon(image) : ''}${label ? `<span>${label}</span>` : ''}`
  return `<ui-button data-command="${action}" data-value="${escape(value)}"${disabled ? ' disabled' : ''}><button type="button" class="${css}" data-focus="${escape(focus)}"${disabled ? ' disabled' : ''} ${attributes}>${inside}</button></ui-button>`
}

const confirmControl = ({ action, trigger, title, description, confirm, disabled }) => `
  <ui-alert-dialog data-confirm="${action}">
    <ui-alert-dialog-trigger><button type="button" class="text-button danger" data-focus="${action}"${disabled ? ' disabled' : ''}>${icon(action === 'delete' ? 'trash' : 'key')}<span>${trigger}</span></button></ui-alert-dialog-trigger>
    <ui-alert-dialog-backdrop hidden></ui-alert-dialog-backdrop>
    <ui-alert-dialog-content hidden>
      <div class="warning-icon">${icon('warning')}</div>
      <ui-alert-dialog-title>${title}</ui-alert-dialog-title>
      <ui-alert-dialog-description>${description}</ui-alert-dialog-description>
      <div class="dialog-actions">
        <ui-alert-dialog-close><button type="button" class="button secondary">Cancel</button></ui-alert-dialog-close>
        <ui-alert-dialog-close value="confirm"><button type="button" class="button destructive" data-agent-confirm="${escape(title)}">${confirm}</button></ui-alert-dialog-close>
      </div>
    </ui-alert-dialog-content>
  </ui-alert-dialog>`

const terminalLabels = { connecting: 'Connecting', connected: 'Connected', closed: 'Ended', error: 'Could not connect' }

function terminalPanel() {
  const { row, status, message } = terminalSession
  const [name] = type(row)
  const active = status === 'connected'
  return `<section class="panel terminal-panel" aria-labelledby="terminal-title">
    <header class="terminal-head">
      <div class="terminal-identity"><span class="terminal-light" data-state="${status}" aria-hidden="true"></span><div>
        <h2 id="terminal-title">${escape(`root@${row.id}`)}</h2><p>${escape(name)} · SSH through the sbx CLI</p>
      </div></div>
      <span class="terminal-state" data-state="${status}">${terminalLabels[status]}</span>
      <div class="terminal-actions">
        ${button('Back', 'chevron', 'back', { css: 'button terminal-button back-button', attributes: 'aria-label="Back to sandboxes"' })}
        ${active ? button('Copy', 'copy', 'terminal-copy', { css: 'button terminal-button' }) : ''}
        ${active ? button('Paste', 'paste', 'terminal-paste', { css: 'button terminal-button' }) : ''}
        ${active ? button('Disconnect', 'close', 'disconnect', { css: 'button terminal-button' })
          : button(status === 'connecting' ? 'Opening…' : 'Reconnect', 'refresh', 'reconnect', { css: 'button terminal-button', disabled: status === 'connecting' })}
      </div>
    </header>
    ${message ? `<p class="terminal-message" data-state="${status}" role="status">${escape(message)}</p>` : ''}
    <div id="terminal-stage" class="terminal-stage" data-state="${status}"></div>
    <footer class="terminal-foot"><span>Closing this terminal ends the SSH session.</span>
      <span class="terminal-keys"><span class="shortcut"><kbd>F6</kbd> closes</span><span class="shortcut"><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd> copies</span><span class="shortcut"><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>V</kbd> pastes</span></span></footer>
  </section>`
}

function ensureTerminal() {
  if (terminalView) return terminalView
  terminalView = createTerminal({
    input: (data) => {
      if (terminalSession?.token && terminalSession.status === 'connected') api.terminalWrite(terminalSession.token, data)
    },
    resize: (cols, rows) => {
      if (terminalSession?.token && terminalSession.status === 'connected') api.terminalResize(terminalSession.token, cols, rows)
    },
    shortcut: handleTerminalShortcut,
  })
  return terminalView
}

function mountTerminal() {
  const stage = root.querySelector('#terminal-stage')
  const session = terminalSession
  if (!stage || !session) return
  const term = ensureTerminal()
  term.mount(stage)
  term.setInput(session.status === 'connected')
  if (session.status === 'connecting' && !session.request) {
    const [cols, rows] = term.size()
    if (cols > 1) void connectTerminal(session, cols, rows)
  }
}

async function connectTerminal(session, cols, rows) {
  const request = session.request = Symbol()
  try {
    const result = await call('ssh', session.row.flavor, session.row.id, cols, rows)
    if (terminalSession !== session || session.request !== request) return
    session.token = result.token
    session.status = 'connected'
    session.message = null
    termInput(true)
    draw('terminal-input')
  } catch (error) {
    if (terminalSession !== session || session.request !== request) return
    session.status = 'error'
    session.message = error.message
    session.request = null
    termInput(false)
    draw('reconnect')
  }
}

const termInput = (enabled) => terminalView?.setInput(enabled)

function closeTerminalSession() {
  const session = terminalSession
  terminalSession = undefined
  if (session?.token) void api.terminalClose(session.token)
  termInput(false)
  terminalView?.reset()
}

function leaveTerminal() {
  closeTerminalSession()
  page = 'sandboxes'
  notice = null
  draw('heading')
}

function handleTerminalShortcut(action) {
  if (action === 'leave') leaveTerminal()
  if (action === 'terminal-copy') void copyTerminalSelection()
  if (action === 'terminal-paste') void pasteToTerminal()
}

async function copyTerminalSelection() {
  const session = terminalSession
  if (!session?.token) return
  const selection = terminalView?.selection()
  if (!selection) {
    notice = { error: true, text: 'Select terminal text to copy.' }
    draw('terminal-input')
    return
  }
  try {
    await call('terminalCopy', session.token, selection)
    notice = { text: 'Terminal selection copied.' }
  } catch (error) { notice = { error: true, text: error.message } }
  draw('terminal-input')
}

async function pasteToTerminal() {
  const session = terminalSession
  if (!session?.token) return
  try {
    const text = await call('terminalPaste', session.token)
    if (text) terminalView?.paste(text)
    terminalView?.focus()
  } catch (error) {
    notice = { error: true, text: error.message }
    draw('terminal-input')
  }
}

function accountBadge() {  if (data?.mode === 'demo') return ['demo', 'Demo mode', 'Local sample data']
  if (data?.error) return ['alert', 'Connection issue', 'Check your E2B account']
  if (data?.mode) return ['online', 'E2B connected', 'Cloud workspace']
  return ['offline', 'Not connected', 'E2B account']
}

function navigation() {
  const [kind, label, description] = accountBadge()
  return `<aside class="sidebar">
    <div class="brand"><img src="/icon.svg" width="39" height="39" alt=""><div><b>sbx</b><span>Desktop</span></div></div>
    <nav aria-label="Workspace"><p class="nav-caption">Workspace</p>
      ${button('Sandboxes', 'stack', 'sandboxes', { css: 'nav-button', attributes: page !== 'settings' ? 'aria-current="page"' : '' })}
      ${button('Settings', 'settings', 'settings', { css: 'nav-button', attributes: page === 'settings' ? 'aria-current="page"' : '' })}
    </nav>
    <div class="sidebar-status"><span class="connection-light ${kind}"></span><div><strong>${label}</strong><small>${description}</small></div></div>
  </aside>`
}

function accountForm() {
  return `<form class="key-form" aria-label="Connect to E2B">
    <ui-field name="apiKey"${formError ? ' invalid' : ''}>
      <ui-field-label>E2B API key</ui-field-label>
      <ui-input><input type="password" data-focus="api-key" autocomplete="off" spellcheck="false" placeholder="e2b_…" maxlength="264" required data-agent-secret${working ? ' disabled' : ''}></ui-input>
      ${formError ? `<ui-field-error role="alert">${escape(formError)}</ui-field-error>` : ''}
      <ui-field-description>Saved locally for both sbx Desktop and the sbx command line.</ui-field-description>
    </ui-field>
    <div class="action-row"><ui-button${working ? ' disabled' : ''}><button type="submit" class="button primary" data-focus="connect"${working ? ' disabled' : ''}>${icon('key')}<span>${working === 'login' ? 'Checking key…' : data?.mode === 'saved' ? 'Save new key' : 'Connect account'}</span></button></ui-button>
    ${button('Get an API key', 'external', 'keys', { css: 'text-button', disabled: !!working })}</div>
  </form>`
}

function onboarding() {
  return `<section class="onboarding" aria-labelledby="connect-title">
    <div class="onboarding-art">${stackArt}<p>Your Linux machines.<br>One workspace.</p></div>
    <div class="onboarding-content"><h2 id="connect-title">Connect to E2B</h2>
      <p>Use your E2B API key to see your existing sandboxes or start a new one.</p>
      ${accountForm()}
      <div class="demo-offer"><div><b>Just looking around?</b><small>Try the controls without an account or cloud usage.</small></div>${button(working === 'demo' ? 'Opening…' : 'Try demo', 'play', 'demo', { css: 'button secondary', disabled: !!working })}</div>
    </div>
  </section>`
}

function settings() {
  const mode = data?.mode
  const checks = [['terminal', 'Built-in terminal', 'Runs the interactive SSH session inside sbx Desktop.'], ['ssh', 'OpenSSH', 'Provides SSH and local key generation.'], ['websocat', 'websocat', 'Carries SSH traffic over the E2B WebSocket.']]
  return `<div class="settings-grid">
    <section class="panel setting" aria-labelledby="account-title">
      <div class="setting-icon">${icon('key')}</div><h2 id="account-title">E2B account</h2>
      ${mode === 'environment' ? '<p>The app uses <code>E2B_API_KEY</code> from its environment. To switch accounts, change or unset it and restart sbx Desktop.</p>' : mode === 'demo' ? `<p>You’re viewing sample data. Demo actions never contact E2B or modify your saved key.</p>${button('Exit demo', null, 'exit-demo', { css: 'button secondary', disabled: !!working })}` : `<p>${mode === 'saved' ? 'A key is saved on this machine. Enter a new key to switch accounts.' : 'Connect an E2B account to see your cloud sandboxes.'}</p>${accountForm()}`}
      ${mode === 'saved' ? `<div class="setting-footer">${confirmControl({ action: 'logout', trigger: 'Disconnect account', title: 'Disconnect this account?', description: 'This removes the saved API key from this device for both the app and the CLI. Your sandboxes stay in E2B.', confirm: 'Remove saved key', disabled: !!working })}</div>` : ''}
      ${!mode ? `<div class="setting-footer">${button('Try demo', 'play', 'demo', { css: 'text-button', disabled: !!working })}</div>` : ''}
    </section>
    <section class="panel setting" aria-labelledby="integration-title">
      <div class="setting-icon">${icon('terminal')}</div><h2 id="integration-title">Linux integration</h2>
      <p>SSH runs in the app. These local tools provide the connection.</p>
      <ul class="checks">${checks.map(([key, label, description]) => `<li><div><b>${label}</b><small>${description}</small></div><span class="tool-state ${data?.tools?.[key] ? 'found' : 'absent'}">${data?.tools?.[key] ? 'Available' : 'Not found'}</span></li>`).join('')}</ul>
    </section>
    <section class="panel setting appearance-setting" aria-labelledby="appearance-title">
      <div class="setting-icon">${icon(resolvedTheme() === 'dark' ? 'moon' : 'sun')}</div>
      <h2 id="appearance-title">Appearance</h2>
      <p>Choose a theme. System follows your desktop setting.</p>
      <div class="theme-options" role="group" aria-label="Theme">
        ${[['system', 'System', 'monitor'], ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']].map(([value, label, image]) => `<ui-button data-command="theme" data-value="${value}"><button type="button" class="theme-option" data-focus="theme-${value}" aria-pressed="${themePreference === value}">${icon(image)}<span>${label}</span></button></ui-button>`).join('')}
      </div>
    </section>
  </div>`
}

function inventory(rows) {
  const counts = { running: 0, paused: 0, ready: 0 }
  for (const row of rows) if (Object.hasOwn(counts, statusFor(row))) counts[statusFor(row)]++
  const blocked = !!working
  return `<div class="inventory-grid">
    <section class="panel inventory" aria-labelledby="inventory-title">
      <div class="inventory-heading"><h2 id="inventory-title">Sandbox inventory</h2><span class="entry-count">${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}</span></div>
      <ul class="inventory-summary" aria-label="Sandbox counts">
        ${Object.entries(counts).map(([state, count]) => `<li class="state-${state}"><i aria-hidden="true"></i><strong>${count}</strong> ${statusName[state]}</li>`).join('')}
      </ul>
      ${rows.length ? `<div class="register-labels" aria-hidden="true"><span>Linux flavor</span><span>State</span></div>
      <ul class="register" aria-label="Linux flavors">${rows.map((row) => {
        const [name, desc, vector] = type(row)
        const key = identity(row)
        const hasDuplicate = rows.some((other) => other !== row && other.flavor === row.flavor)
        return `<li><ui-button data-command="select" data-value="${escape(key)}"${blocked ? ' disabled' : ''}>
          <button type="button" class="flavor-row" data-focus="${escape(key)}" aria-pressed="${key === selected}" aria-label="${escape(`${name}${hasDuplicate ? ` ${row.id}` : ''}, ${statusName[statusFor(row)]}`)}"${blocked ? ' disabled' : ''}>
            <span class="flavor-icon flavor-${escape(vector)}">${icon(vector)}</span><span class="flavor-label"><strong>${escape(name)}</strong><small>${escape(hasDuplicate ? row.id : desc)}</small></span>
            ${statusPill(statusFor(row))}${icon('chevron')}
          </button></ui-button></li>`
      }).join('')}</ul>` : '<p class="empty">There are no sandbox flavors to display. Refresh to try again.</p>'}
      <p class="sync-info">${icon('clock')} ${data.error ? 'Showing the last available state' : lastSync ? `Updated at ${escape(shortTime.format(lastSync))}` : 'Waiting for the first update'}</p>
    </section>
    ${rows.length ? detail(rows.find((row) => identity(row) === selected) ?? rows[0]) : ''}
  </div>`
}

function memory(value) {
  if (value == null) return '—'
  return value >= 1024 ? `${Number((value / 1024).toFixed(1))} GiB` : `${value} MiB`
}

function countdown(row) {
  if (row.state === 'paused') return `<div class="lifecycle-note">${icon('pause')}<div><b>State preserved</b><p>Resume to pick up where you left off.</p></div></div>`
  if (!row.endAt || row.state !== 'running') return ''
  return `<div class="countdown">
    <div class="countdown-label"><span>${icon('clock')}${row.pausesOnTimeout ? 'Scheduled auto-pause' : 'Scheduled timeout'}</span><strong id="remaining">${timeRemaining(row.endAt)}</strong></div>
    <div class="ticks" aria-hidden="true">${'<i></i>'.repeat(30)}</div>
    <span class="deadline">${escape(shortTime.format(row.endAt))} local time <span>15-minute scale</span></span>
  </div>`
}

function detail(row) {
  const [name, desc, vector] = type(row)
  const status = statusFor(row)
  const disabled = !!(working || data.error || refreshing)
  const hasSSH = data.mode === 'demo' || (data.tools?.terminal && data.tools?.ssh && data.tools?.websocat)
  return `<section id="sandbox-detail" class="panel detail" aria-labelledby="detail-title">
    <div class="detail-heading" data-state="${status}">${stackArt}<div class="detail-heading-content">
      ${statusPill(status)}<h2 id="detail-title" tabindex="-1" data-focus="detail-heading">${escape(name)}</h2><p>${escape(desc)}</p>
    </div></div>
    <div class="detail-body" aria-busy="${!!working}">
      ${row.id ? `<dl class="resources"><div>${icon('cpu')}<dt>vCPU</dt><dd>${row.cpu ?? '—'}</dd></div><div>${icon('memory')}<dt>Memory</dt><dd>${memory(row.memory)}</dd></div></dl>
      ${countdown(row)}
      <div class="record"><div><span>Sandbox ID</span><code title="${escape(row.id)}">${escape(row.id)}</code></div>${button('', 'copy', 'copy-id', { css: 'icon-button', attributes: 'aria-label="Copy sandbox ID" title="Copy sandbox ID"', disabled })}</div>` : `<div class="new-flavor"><span class="flavor-icon flavor-${escape(vector)}">${icon(vector)}</span><div><h3>${row.attached ? 'Linked sandbox unavailable' : 'No sandbox started yet'}</h3><p>${row.attached ? 'This sandbox is no longer in the current E2B account. Reconnect it using the CLI.' : `Start an E2B machine from the ${escape(name)} template.`}</p></div></div><div class="record"><div><span>Template</span><code title="${escape(row.template)}">${escape(row.template)}</code></div></div>`}
      <div class="detail-actions">
        ${status === 'running' ? `${row.desktop ? button('Open desktop', 'monitor', 'desktop', { css: 'button primary', disabled }) : ''}
          ${button('Open SSH', 'terminal', 'ssh', { css: row.desktop ? 'button secondary' : 'button primary', disabled: disabled || !hasSSH })}
          ${button('Pause', 'pause', 'pause', { css: 'button secondary', disabled })}` : ''}
        ${status === 'paused' ? button('Resume sandbox', 'play', 'resume', { css: 'button primary', disabled }) : ''}
        ${status === 'ready' ? button('Start sandbox', 'play', 'start', { css: 'button primary', disabled }) : ''}
      </div>
      ${status === 'running' && !hasSSH ? '<p class="helper">Check Settings for missing SSH tools, or copy the command to run it yourself.</p>' : ''}
      ${row.id ? `<div class="detail-footer">
        ${status === 'running' && data.mode !== 'demo' ? button('Copy SSH command', 'copy', 'copy-ssh', { css: 'text-button', disabled }) : ''}
        ${confirmControl({ action: 'delete', trigger: 'Delete sandbox', title: `Delete ${escape(name)}?`, description: `This permanently deletes <code>${escape(row.id)}</code>, including its files and memory. You can’t undo this.`, confirm: 'Delete permanently', disabled })}
      </div>` : ''}
      ${sandboxActions.includes(working) ? '<p class="pending-text" role="status">Working…</p>' : ''}
      ${notice?.detail ? feedback(notice) : ''}
    </div>
  </section>`
}

function timeRemaining(endAt) {
  const seconds = Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
  if (!seconds) return 'Due now'
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)}h ${Math.floor(seconds % 3600 / 60)}m`
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function tick() {
  const row = data?.rows.find((item) => identity(item) === selected)
  const display = document.querySelector('#remaining')
  if (!row?.endAt || !display) return
  display.textContent = timeRemaining(row.endAt)
  const active = Math.min(30, Math.max(0, Math.ceil((row.endAt - Date.now()) / 30_000)))
  document.querySelectorAll('.ticks i').forEach((item, index) => item.toggleAttribute('data-lit', index < active))
}

function draw(explicitFocus) {
  const focus = explicitFocus ?? document.activeElement?.dataset.focus
  const title = page === 'terminal' ? 'Terminal' : page === 'sandboxes' ? 'Sandboxes' : 'Settings'
  const subtitle = page === 'terminal' ? `An interactive SSH session to ${terminalSession?.row.id ?? 'a sandbox'}.` : page === 'sandboxes' ? 'Start, pause, and connect to your E2B machines.' : 'Manage your E2B account and the tools sbx uses on Linux.'
  const [modeClass, modeLabel] = accountBadge()
  const dark = resolvedTheme() === 'dark'
  const error = data?.error
  const terminalMode = page === 'terminal' && !!terminalSession
  root.innerHTML = `<div class="layout${terminalMode ? ' terminal-layout' : ''}">${navigation()}<main class="${terminalMode ? 'terminal-main' : ''}">
    <header class="topbar"><div class="breadcrumb">Workspace ${icon('chevron')} <strong>${title}</strong></div><div class="topbar-actions">
      <ui-button data-command="toggle-theme"><button type="button" class="theme-toggle" data-focus="theme-toggle" aria-label="${dark ? 'Switch to light theme' : 'Switch to dark theme'}" title="${dark ? 'Switch to light theme' : 'Switch to dark theme'}">${icon(dark ? 'sun' : 'moon')}</button></ui-button>
      <span class="mode ${modeClass}"><i class="connection-light ${modeClass}"></i>${modeLabel}</span></div></header>
    <div class="workspace${terminalMode ? ' terminal-workspace' : ''}">
    ${terminalMode ? '' : `<div class="page-header"><div><h1 tabindex="-1" data-focus="heading">${title}</h1><p>${escape(subtitle)}</p></div>
      ${data?.mode ? button(refreshing ? 'Refreshing…' : 'Refresh', 'refresh', 'refresh', { css: 'button secondary refresh', disabled: !!working || refreshing }) : ''}</div>`}
    ${error ? `<div class="message error" role="alert">${icon('warning')}<span>${escape(error)}</span></div>` : ''}
    ${notice && !notice.detail ? feedback(notice) : ''}
    ${working && !['login', 'demo', 'exit-demo'].includes(working) && !sandboxActions.includes(working) ? '<p class="pending-text" role="status">Working…</p>' : ''}
    ${!data ? '<div class="skeleton panel" role="status">Checking your E2B connection…</div>' : page === 'settings' ? settings() : page === 'terminal' && terminalSession ? terminalPanel() : !data.mode ? onboarding() : (error && !data.rows.length) ? `<div class="panel unavailable"><h2>Sandboxes unavailable</h2><p>Refresh to retry or check your account settings.</p>${button('Open settings', 'settings', 'settings', { css: 'button secondary', focus: 'open-settings' })}</div>` : inventory(data.rows)}
    </div></main></div>`
  root.querySelectorAll('[data-command]').forEach((el) => el.addEventListener('action', (event) => {
    const pending = act(el.dataset.command, el.dataset.value)
    if (pending) event.detail.waitUntil(pending)
  }))
  root.querySelectorAll('ui-alert-dialog[data-confirm]').forEach((dialog) => dialog.addEventListener('openchange', (event) => {
    if (!event.detail.value && event.detail.returnValue === 'confirm') void act(dialog.dataset.confirm)
  }))
  root.querySelector('.key-form')?.addEventListener('submit', (event) => {
    event.preventDefault()
    if (working || refreshing) return
    const input = event.currentTarget.querySelector('input')
    const key = input.value
    input.value = ''
    void act('login', key)
  })
  tick()
  if (page === 'terminal') {
    mountTerminal()
    if (focus === 'terminal-input') terminalView?.focus()
    return
  }
  if (focus) root.querySelector(`[data-focus="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true })
}

async function call(name, ...args) {
  if (!api) throw new Error('Start this interface with sbx Desktop.')
  const result = await api[name](...args)
  if (!result.ok) throw new Error(result.error)
  return result.value
}

function apply(next, flavor) {
  const old = data
  data = next.error && old?.mode === next.mode ? { ...next, rows: old.rows } : next
  if (!data.error) lastSync = new Date()
  if (old?.mode !== data.mode) selected = null
  if (!data.rows.some((row) => identity(row) === selected)) {
    const row = data.rows.find((item) => item.flavor === flavor) ?? data.rows[0]
    selected = row ? identity(row) : null
  }
}

const dialogOpen = () => [...root.querySelectorAll('ui-alert-dialog')].some((dialog) => dialog.open)

async function refresh(silent = false) {
  if (working || refreshing || (silent && refreshRequest) || dialogOpen()) return
  const request = Symbol()
  refreshRequest = request
  const current = () => refreshRequest === request && (!silent || (page === 'sandboxes' && !dialogOpen()))
  if (!silent) { refreshing = true; notice = null; draw() }
  try {
    const next = await call('state')
    if (current()) apply(next)
  } catch (error) {
    if (current()) notice = { error: true, text: error.message }
  } finally {
    const redraw = current()
    if (refreshRequest === request) { refreshRequest = null; refreshing = false }
    if (redraw) draw()
  }
}

const success = { start: 'Sandbox started.', pause: 'Sandbox paused. Your state is preserved.', resume: 'Sandbox resumed.', delete: 'Sandbox deleted.', login: 'E2B account connected.', logout: 'Saved E2B key removed.' }
function act(action, value) {
  if (action === 'sandboxes' || action === 'settings') {
    if (terminalSession) closeTerminalSession()
    page = action; notice = null; formError = null; draw('heading'); return
  }
  if (action === 'back') { leaveTerminal(); return }
  if (action === 'disconnect') {
    const session = terminalSession
    if (!session || session.status !== 'connected') return
    void api.terminalClose(session.token)
    session.token = null
    session.request = null
    session.status = 'closed'
    session.message = 'Disconnected. Reconnect to start a new session.'
    termInput(false)
    draw('reconnect')
    return
  }
  if (action === 'reconnect') {
    const session = terminalSession
    if (!session || session.status === 'connecting') return
    session.token = null
    session.request = null
    session.status = 'connecting'
    session.message = 'Opening an SSH session…'
    terminalView?.reset()
    termInput(false)
    draw('terminal-input')
    return
  }
  if (action === 'terminal-copy') return copyTerminalSelection()
  if (action === 'terminal-paste') return pasteToTerminal()
  if (action === 'theme') { setTheme(value); return }
  if (action === 'toggle-theme') { setTheme(resolvedTheme() === 'dark' ? 'light' : 'dark'); return }
  if (action === 'select') {
    selected = value; notice = null; draw()
    if (matchMedia('(max-width: 810px)').matches) {
      const detail = root.querySelector('#sandbox-detail')
      const control = detail?.querySelector('.detail-actions button:enabled') ?? detail?.querySelector('#detail-title')
      control?.focus({ preventScroll: true })
      detail?.scrollIntoView({ block: 'nearest' })
    }
    return
  }
  if (action === 'refresh') return refresh()
  if (working || refreshing) return
  const row = data?.rows.find((item) => identity(item) === selected)
  const lifecycle = lifecycleActions.includes(action)
  const inDetail = sandboxActions.includes(action)
  if (inDetail && (!row || data.error)) return
  const previousFocus = document.activeElement?.dataset.focus
  refreshRequest = null
  working = action; notice = null; formError = null
  draw()
  return (async () => {
    let focus = previousFocus
    try {
      if (lifecycle) {
        apply(await call('action', action, row.flavor, row.id), row.flavor)
        if (!data.error) notice = { text: success[action] }
        if (lifecycleActions.includes(focus) || action === 'delete') focus = 'detail-heading'
      } else if (action === 'login' || action === 'logout') {
        apply(await call(action, ...(action === 'login' ? [value] : [])))
        notice = { text: success[action] }
        if (action === 'login' && page === 'sandboxes') focus = 'heading'
        if (action === 'logout') focus = 'api-key'
      } else if (action === 'demo' || action === 'exit-demo') {
        apply(await call('demo', action === 'demo'))
        if (action === 'demo') page = 'sandboxes'
        focus = 'heading'
      } else if (action === 'copy-id' || action === 'copy-ssh') {
        notice = { text: await call('copy', action.slice(5), row.flavor, row.id) }
      } else if (action === 'ssh') {
        if (data.mode === 'demo') notice = { text: 'Demo sandboxes have no SSH endpoint. Open a real sandbox to use the terminal.' }
        else {
          terminalSession = { row: { flavor: row.flavor, id: row.id }, status: 'connecting', message: 'Opening an SSH session…' }
          ensureTerminal()
          page = 'terminal'
          focus = 'terminal-input'
        }
      } else if (action === 'desktop') {
        notice = { text: await call('desktop', row.flavor, row.id) }
      } else if (action === 'keys') await call('keys')
    } catch (error) {
      if (action === 'login') { formError = error.message; focus = 'api-key' }
      else notice = { error: true, text: error.message }
    } finally {
      working = null
      if (notice && inDetail) notice.detail = true
      draw(focus)
      if (inDetail) root.querySelector('#sandbox-detail .message')?.scrollIntoView({ block: 'nearest' })
    }
  })()
}

void refresh()
setInterval(tick, 1000)
setInterval(() => {
  if (data?.mode && page === 'sandboxes' && document.visibilityState === 'visible' && !document.activeElement?.matches('input')) void refresh(true)
}, 30_000)

api?.onTerminal?.((message) => {
  const session = terminalSession
  if (!session?.token || message.token !== session.token) return
  if (message.type === 'data') {
    const token = message.token
    terminalView?.write(message.data, () => { void api.terminalAck(token, message.data.length) })
    return
  }
  if (message.type !== 'exit') return
  session.token = null
  session.request = null
  session.status = 'closed'
  session.message = message.reason || (Number.isInteger(message.exitCode) && message.exitCode !== 0 ? `SSH exited with code ${message.exitCode}.` : 'SSH session ended.')
  termInput(false)
  draw('reconnect')
})
