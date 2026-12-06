// sbxctl — e2b-backed sandbox with SSH access and 15-min inactivity auto-pause.
//
// Commands:
//   sbxctl on        turn the sandbox on (or resume it if paused)
//   sbxctl ssh       SSH in (ProxyCommand tunnels over WebSocket via websocat)
//   sbxctl pause     pause immediately (full memory snapshot)
//   sbxctl resume    resume a paused sandbox without SSH-ing
//   sbxctl status    show sandbox state, TTL, and activity state
//   sbxctl off       kill the sandbox (its state is gone)
//   sbxctl watch     keep-alive loop: extends the TTL while SSH sessions exist
//   sbxctl list      show which flavors exist and which are on
//
// Flavors: --flavor ubuntu | fedora | arch  (default: ubuntu)
// Each flavor keeps its own state file, so several can run side by side.
//
// State file: .sbx-state-<flavor>.json (sandbox id, template, timestamps).
import { Sandbox } from 'e2b'
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { execSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const FLAVORS = {
  ubuntu: 'sbx-ssh-15c16g',
  fedora: 'sbx-ssh-fedora-15c16g',
  arch: 'sbx-ssh-arch-15c16g',
}
const SSH_KEY = new URL('./keys/id_ed25519', import.meta.url).pathname
const TIMEOUT_MS = 15 * 60 * 1000          // auto-pause after 15 min of no activity
const MAX_TTL_MS = 24 * 60 * 60 * 1000     // e2b Pro cap for a continuous run
const WATCH_INTERVAL_S = 60                // keep-alive tick

// ---- flavor from --flavor / SBX_FLAVOR / default --------------------------
const argv = process.argv.slice(2)
const flavorIdx = argv.indexOf('--flavor')
const flavor = (flavorIdx !== -1 ? argv[flavorIdx + 1] : process.env.SBX_FLAVOR) || 'ubuntu'
if (!FLAVORS[flavor]) {
  console.error(`unknown flavor '${flavor}' — available: ${Object.keys(FLAVORS).join(', ')}`)
  process.exit(1)
}
const cmdArgs = flavorIdx !== -1 ? [...argv.slice(0, flavorIdx), ...argv.slice(flavorIdx + 2)] : argv

const TEMPLATE = FLAVORS[flavor]
const STATE_FILE = new URL(`./.sbx-state-${flavor}.json`, import.meta.url).pathname

const readState = () => existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : null
const writeState = (s) => writeFileSync(STATE_FILE, JSON.stringify(s, null, 2))
const clearState = () => { if (existsSync(STATE_FILE)) unlinkSync(STATE_FILE) }

// ssh sessions are counted from the local ControlMaster sockets (see sshCmd).
const sshSessionCount = () => {
  try {
    // `find` exits non-zero on unreadable /tmp subdirs even with 2>/dev/null.
    const out = execSync("find /tmp -maxdepth 2 -name 'sbx-ssh-*.sock' 2>/dev/null || true", { encoding: 'utf8' })
    let n = 0
    for (const f of out.trim().split('\n').filter(Boolean)) {
      if (!existsSync(f)) continue
      // A socket file only exists while the master connection is alive — but
      // ControlPersist keeps it for 15m after the last interactive command.
      // Treat the session as active only if the master was used recently
      // (mtime < 15 min), so closing your laptop / killing the terminal
      // doesn't hold the sandbox open forever.
      try {
        const age = Date.now() - execSync(`stat -c %Y ${f}`, { encoding: 'utf8' }).trim() * 1000
        if (age < 15 * 60 * 1000) n++
      } catch {}
    }
    return n
  } catch { return 0 }
}

// Install the local public key so SSH is key-based (password prompts don't
// work in non-interactive SSH).
async function installSshKey(sandboxId) {
  const pub = readFileSync(SSH_KEY + '.pub', 'utf8').trim()
  const sbx = await Sandbox.connect(sandboxId)
  await sbx.commands.run(
    `mkdir -p /root/.ssh && chmod 700 /root/.ssh && grep -qF '${pub}' /root/.ssh/authorized_keys 2>/dev/null || echo '${pub}' >> /root/.ssh/authorized_keys; chmod 600 /root/.ssh/authorized_keys`,
    { user: 'root' },
  )
  await sbx.commands.run("sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin yes/; s/^#\\?PubkeyAuthentication.*/PubkeyAuthentication yes/' /etc/ssh/sshd_config && pgrep -x sshd >/dev/null && kill -HUP $(pgrep -x sshd) || /usr/sbin/sshd", { user: 'root' })
}

async function findSbx() {
  const st = readState()
  const paginator = Sandbox.list({ query: { state: ['running', 'paused'], template: TEMPLATE } })
  const items = await paginator.nextItems()
  if (st?.sandboxId) {
    const mine = items.find(s => s.sandboxId === st.sandboxId)
    if (mine) return mine
  }
  // Fall back to any sandbox of this template (e.g. state file lost).
  return items[0] ?? null
}

async function ensureOn() {
  const existing = await findSbx()
  if (existing) {
    if (existing.state === 'running') {
      // Activity counts as "on" — extend the TTL to the full inactivity window.
      await Sandbox.setTimeout(existing.sandboxId, TIMEOUT_MS)
      return existing
    }
    // Paused: connect() auto-resumes it.
    const sbx = await Sandbox.connect(existing.sandboxId, { timeoutMs: TIMEOUT_MS })
    return { sandboxId: sbx.sandboxId, state: 'running', cpuCount: sbx.cpuCount ?? existing.cpuCount, memoryMB: sbx.memoryMB ?? existing.memoryMB }
  }
  const sbx = await Sandbox.create({
    template: TEMPLATE,
    timeoutMs: TIMEOUT_MS,
    lifecycle: { onTimeout: 'pause', autoResume: true },
  })
  writeState({ sandboxId: sbx.sandboxId, template: TEMPLATE, createdAt: new Date().toISOString() })
  return sbx
}

function sshCmd(sandboxId) {
  return [
    'ssh',
    `-i ${SSH_KEY}`,
    '-o StrictHostKeyChecking=no',
    '-o UserKnownHostsFile=/dev/null',
    '-o ControlMaster=auto -o ControlPath=/tmp/sbx-ssh-%C.sock -o ControlPersist=15m',
    `-o ProxyCommand='websocat --binary -B 65536 - wss://8081-${sandboxId}.e2b.app'`,
    'root@' + sandboxId,
  ].join(' ')
}

async function cmdOn() {
  const sbx = await ensureOn()
  const st = readState() ?? {}
  writeState({ ...st, sandboxId: sbx.sandboxId, template: TEMPLATE })
  await installSshKey(sbx.sandboxId)
  ensureWatcher() // keep-alive starts automatically; no manual `watch` needed
  console.log(`[${flavor}] sandbox on: ${sbx.sandboxId}`)
  console.log(`  ssh:      sbx --flavor ${flavor} ssh   (or: ${sshCmd(sbx.sandboxId)})`)
}

async function cmdSsh() {
  const sbx = await ensureOn()
  writeState({ ...(readState() ?? {}), sandboxId: sbx.sandboxId, template: TEMPLATE })
  await installSshKey(sbx.sandboxId)
  const { spawnSync } = await import('node:child_process')
  const r = spawnSync(sshCmd(sbx.sandboxId), { stdio: 'inherit', shell: '/bin/bash' })
  process.exit(r.status ?? 1)
}

async function cmdPause() {
  const sbx = await findSbx()
  if (!sbx) return console.log(`[${flavor}] no sandbox found`)
  if (sbx.state !== 'running') return console.log(`[${flavor}] sandbox ${sbx.sandboxId} is already ${sbx.state}`)
  await Sandbox.pause(sbx.sandboxId)
  console.log(`[${flavor}] sandbox paused: ${sbx.sandboxId} (resume with: sbx --flavor ${flavor} on)`)
}

async function cmdResume() { await cmdOn() }

async function cmdStatus() {
  const sbx = await findSbx()
  if (!sbx) return console.log(`[${flavor}] no sandbox found — run: sbx --flavor ${flavor} on`)
  const endAt = sbx.endAt ? new Date(sbx.endAt) : null
  const minsLeft = endAt ? Math.max(0, Math.round((endAt - Date.now()) / 60000)) : '?'
  console.log(`[${flavor}] sandbox:  ${sbx.sandboxId}`)
  console.log(`[${flavor}] state:    ${sbx.state}`)
  console.log(`[${flavor}] template: ${sbx.templateId} (${TEMPLATE})`)
  console.log(`[${flavor}] resources: ${sbx.cpuCount} vCPUs, ${sbx.memoryMB} MiB RAM`)
  console.log(`[${flavor}] expires in: ${sbx.state === 'running' ? minsLeft + ' min (auto-pauses at 0)' : 'n/a (paused; kept until killed)'}`)
  console.log(`[${flavor}] ssh sessions: ${sshSessionCount()} — keep-alive extends TTL only while this is > 0`)
}

async function cmdOff() {
  const sbx = await findSbx()
  if (!sbx) return console.log(`[${flavor}] no sandbox found`)
  await Sandbox.kill(sbx.sandboxId)
  clearState()
  console.log(`[${flavor}] sandbox killed: ${sbx.sandboxId}`)
}

async function cmdList() {
  console.log('flavors:')
  for (const [name, tpl] of Object.entries(FLAVORS)) {
    const stFile = new URL(`./.sbx-state-${name}.json`, import.meta.url).pathname
    let live = '(no sandbox)'
    if (existsSync(stFile)) {
      try {
        const st = JSON.parse(readFileSync(stFile, 'utf8'))
        const paginator = Sandbox.list({ query: { state: ['running', 'paused'], template: tpl } })
        const items = await paginator.nextItems()
        const found = items.find(s => s.sandboxId === st.sandboxId)
        if (found) live = found.sandboxId + ' [' + found.state + ']'
      } catch { /* listing failure → treat as absent */ }
    }
    console.log(`  ${name.padEnd(8)} template=${tpl}  ${live}`)
  }
}

// Watch loop: while at least one SSH session is alive, push the sandbox TTL up
// to MAX_TTL so e2b never auto-pauses mid-session. When no sessions remain,
// stop extending — the TTL set by ensureOn then runs out and e2b's native
// onTimeout:'pause' pauses the sandbox ~15 min after the last activity.
// With --all it watches every flavor that has a running sandbox.
const WATCH_PID_FILE = '/tmp/sbx-watch.pid'

// Spawn a detached watcher so `on`/`ssh` are self-protecting — the user never
// has to remember to start one. Only one watcher (pidfile-guarded).
export function ensureWatcher() {
  try {
    const pid = parseInt(readFileSync(WATCH_PID_FILE, 'utf8').trim(), 10)
    process.kill(pid, 0) // throws if not running
    return // already watching
  } catch { /* no watcher yet */ }
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'watch', '--all'], {
    stdio: 'ignore',
    detached: true,
  })
  child.unref()
  writeFileSync(WATCH_PID_FILE, String(child.pid))
}

async function cmdWatch() {
  const flavors = argv.includes('--all') ? Object.keys(FLAVORS) : [flavor]
  console.log(`watch: extending TTL while SSH sessions are open (checking every ${WATCH_INTERVAL_S}s; flavors: ${flavors.join(', ')})`)
  for (;;) {
    for (const f of flavors) {
      try {
        const tpl = FLAVORS[f]
        const paginator = Sandbox.list({ query: { state: ['running'], template: tpl } })
        const items = await paginator.nextItems()
        const sbx = items[0]
        if (sbx) {
          const sessions = sshSessionCount()
          if (sessions > 0) {
            await Sandbox.setTimeout(sbx.sandboxId, MAX_TTL_MS)
          }
          // sessions === 0: leave the TTL alone so the 15-min auto-pause fires.
        }
      } catch (e) {
        console.error(`watch tick failed for ${f}:`, e.message)
      }
    }
    await new Promise(r => setTimeout(r, WATCH_INTERVAL_S * 1000))
  }
}

const [cmd] = cmdArgs
const usage = () => {
  console.log(`sbx — e2b sandbox with SSH + 15-min inactivity auto-pause

usage:
  sbx [--flavor ubuntu|fedora|arch] <command>

commands:
  on        turn the sandbox on (or resume it if paused); auto-starts the keep-alive watcher
  ssh       log in as root
  pause     pause now (full memory snapshot; state survives)
  resume    same as on
  status    state, resources, minutes to auto-pause
  off       kill the sandbox (state is gone)
  list      show all flavors and which have sandboxes
  watch     keep-alive loop (runs automatically after 'on'; --all covers every flavor)
  help      this text

examples:
  sbx on                    # Ubuntu sandbox
  sbx --flavor arch ssh     # SSH into the Arch sandbox
  sbx --flavor fedora off   # kill the Fedora sandbox`)
  return 0
}
const commands = {
  on: cmdOn, ssh: cmdSsh, pause: cmdPause, resume: cmdResume,
  status: cmdStatus, off: cmdOff, watch: cmdWatch, list: cmdList,
  help: usage, '--help': usage, '-h': usage, '-help': usage, h: usage,
}
if (!commands[cmd]) {
  usage()
  process.exit(1)
}
try {
  await commands[cmd]()
} catch (e) {
  console.error('error:', e.message)
  process.exit(1)
}
