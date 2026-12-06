// sbxctl — e2b-backed sandbox with SSH access and 15-min inactivity auto-pause.
//
// The sandbox is identified by stable e2b metadata (managed= sbx, flavor=X),
// never by local files — so the SAME sandbox follows you across machines:
// any system with the same E2B_API_KEY finds, resumes, and reuses it.
//
// Commands:
//   sbx on        turn the sandbox on (or resume it if paused)
//   sbx ssh       SSH in (ProxyCommand tunnels over WebSocket via websocat)
//   sbx pause     pause immediately (full memory snapshot)
//   sbx resume    resume a paused sandbox without SSH-ing
//   sbx status    show sandbox state, TTL, and activity state
//   sbx off       kill the sandbox (its state is gone)
//   sbx list      show which flavors exist and which are on
//   sbx watch     keep-alive loop: extends the TTL while SSH sessions exist
//   sbx help      help text
//
// Flavors: --flavor ubuntu | fedora | arch  (default: ubuntu)
import { Sandbox } from 'e2b'
import { readFileSync, writeFileSync, existsSync, unlinkSync, mkdirSync } from 'node:fs'
import { execSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { homedir, platform } from 'node:os'

const MANAGED_TAG = 'sbx-managed-v1'  // marks sandboxes this CLI owns
const TIMEOUT_MS = 15 * 60 * 1000          // auto-pause after 15 min of no activity
const MAX_TTL_MS = 24 * 60 * 60 * 1000     // e2b Pro cap for a continuous run
const WATCH_INTERVAL_S = 60                // keep-alive tick
const WATCH_PID_FILE = '/tmp/sbx-watch.pid'

// Baked-in flavors (template name mapping). Any other OS works via --os <name>
// with template `sbx-ssh-<os>-15c16g` — build it with: node build-all.mjs <os>
const FLAVORS = {
  ubuntu: 'sbx-ssh-15c16g',
  fedora: 'sbx-ssh-fedora-15c16g',
  arch: 'sbx-ssh-arch-15c16g',
}
const templateFor = (f) => FLAVORS[f] ?? `sbx-ssh-${f}-15c16g`

// ---- parse args: flavor may be positional (sbx fedora ssh) or --flavor ----
const argv = process.argv.slice(2)
const COMMANDS = new Set(['on', 'ssh', 'pause', 'resume', 'status', 'off', 'list', 'watch', 'help', '--help', '-h', '-help', 'h'])
const flavorFlagIdx = argv.indexOf('--flavor')
let flavor = process.env.SBX_FLAVOR || ''
let flavorExplicit = flavorFlagIdx !== -1 || !!process.env.SBX_FLAVOR
let cmdArgs = [...argv]
if (flavorFlagIdx !== -1) {
  flavor = argv[flavorFlagIdx + 1] || ''
  cmdArgs = [...argv.slice(0, flavorFlagIdx), ...argv.slice(flavorFlagIdx + 2)]
} else if (!flavor && argv.length && !COMMANDS.has(argv[0])) {
  // positional flavor: sbx fedora ssh  /  sbx fedora:41 ssh
  flavor = argv[0].split(':')[0]
  cmdArgs = argv.slice(1)
  flavorExplicit = true
}
if (!flavor) flavor = 'ubuntu'

const TEMPLATE = templateFor(flavor)
const sbxMetadata = { managed: MANAGED_TAG, flavor }

// Per-user keypair stored in ~/.sbx/keys — synced nowhere, but the PUBLIC key
// is installed into the sandbox, so any machine with the same private key
// (or the password fallback) can SSH in. First machine generates the key.
const KEY_DIR = `${homedir()}/.sbx/keys`
const SSH_KEY = `${KEY_DIR}/id_ed25519`

function ensureKeypair() {
  if (existsSync(SSH_KEY)) return
  mkdirSync(KEY_DIR, { recursive: true })
  execSync(`ssh-keygen -t ed25519 -N "" -f ${SSH_KEY} -C "sbx" -q`)
}

const readState = () => null // legacy: state now lives in e2b metadata
const writeState = () => {}
const clearState = () => {
  // remove legacy per-flavor state files from older versions
  for (const f of ['.sbx-state.json', `.sbx-state-${flavor}.json`]) {
    const p = new URL(`./${f}`, import.meta.url).pathname
    if (existsSync(p)) { try { unlinkSync(p) } catch {} }
  }
}

// ssh sessions are counted from local ControlMaster sockets; a session is
// "active" only if its socket was touched in the last 15 min, so a closed
// terminal doesn't hold the sandbox open forever.
const sshSessionCount = () => {
  try {
    const out = execSync("find /tmp -maxdepth 2 -name 'sbx-ssh-*.sock' 2>/dev/null || true", { encoding: 'utf8' })
    let n = 0
    for (const f of out.trim().split('\n').filter(Boolean)) {
      if (!existsSync(f)) continue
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
  ensureKeypair()
  const pub = readFileSync(SSH_KEY + '.pub', 'utf8').trim()
  const sbx = await Sandbox.connect(sandboxId)
  await sbx.commands.run(
    `mkdir -p /root/.ssh && chmod 700 /root/.ssh && grep -qF '${pub}' /root/.ssh/authorized_keys 2>/dev/null || echo '${pub}' >> /root/.ssh/authorized_keys; chmod 600 /root/.ssh/authorized_keys`,
    { user: 'root' },
  )
  await sbx.commands.run("sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin yes/; s/^#\\?PubkeyAuthentication.*/PubkeyAuthentication yes/' /etc/ssh/sshd_config && pgrep -x sshd >/dev/null && kill -HUP $(pgrep -x sshd) || /usr/sbin/sshd", { user: 'root' })
}

// The sandbox is found by its metadata tag — this is what makes it "the same
// sandbox" on every machine that shares the API key.
async function findSbx() {
  const paginator = Sandbox.list({
    query: { state: ['running', 'paused'], metadata: sbxMetadata, template: TEMPLATE },
  })
  const items = await paginator.nextItems()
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
    metadata: sbxMetadata,
    lifecycle: { onTimeout: 'pause', autoResume: true },
  })
  return sbx
}

function sshCmd(sandboxId) {
  const knownHosts = platform() === 'win32' ? 'NUL' : '/dev/null'
  const proxy = `websocat --binary -B 65536 - wss://8081-${sandboxId}.e2b.app`
  return [
    'ssh',
    `-i ${SSH_KEY}`,
    '-o StrictHostKeyChecking=no',
    `-o UserKnownHostsFile=${knownHosts}`,
    '-o ControlMaster=auto -o ControlPath=/tmp/sbx-ssh-%C.sock -o ControlPersist=15m',
    `-o ProxyCommand="${proxy}"`,
    'root@' + sandboxId,
  ].join(' ')
}

// Spawn a detached watcher so `on`/`ssh` are self-protecting — the user never
// has to remember to start one. Only one watcher (pidfile-guarded).
function ensureWatcher() {
  try {
    const pid = parseInt(readFileSync(WATCH_PID_FILE, 'utf8').trim(), 10)
    process.kill(pid, 0) // throws if not running
    return // already watching
  } catch { /* no watcher yet */ }
  const self = fileURLToPath(import.meta.url)
  const child = spawn(process.execPath, [self, 'watch', '--all'], { stdio: 'ignore', detached: true })
  child.unref()
  writeFileSync(WATCH_PID_FILE, String(child.pid))
}

async function cmdOn() {
  const sbx = await ensureOn()
  clearState() // drop legacy state files
  await installSshKey(sbx.sandboxId)
  ensureWatcher()
  console.log(`[${flavor}] sandbox on: ${sbx.sandboxId}`)
  console.log(`  ssh:      sbx --flavor ${flavor} ssh   (or: ${sshCmd(sbx.sandboxId)})`)
}

async function cmdSsh() {
  if (!flavorExplicit) {
    // Defaulting to ubuntu — check whether the user may have meant another flavor.
    try {
      const others = []
      for (const [name, tpl] of Object.entries(FLAVORS)) {
        if (name === flavor) continue
        const p = Sandbox.list({ query: { state: ['running'], metadata: { managed: MANAGED_TAG, flavor: name }, template: tpl } })
        const items = await p.nextItems()
        if (items[0]) others.push(name)
      }
      if (others.length) {
        console.error(`note: no --flavor given — connecting to the ${flavor} sandbox. Also running: ${others.join(', ')} (use --flavor ${others[0]} ssh to connect to that one)`)
      }
    } catch { /* listing failure → skip the hint */ }
  }
  const sbx = await ensureOn()
  await installSshKey(sbx.sandboxId)
  ensureWatcher()
  const { spawnSync } = await import('node:child_process')
  const r = spawnSync(sshCmd(sbx.sandboxId), { stdio: 'inherit', shell: true })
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
  console.log(`[${flavor}] sandbox killed: ${sbx.sandboxId}`)
}

async function cmdList() {
  console.log('flavors:')
  // All sbx-managed sandboxes (any flavor), grouped by flavor.
  const paginator = Sandbox.list({ query: { state: ['running', 'paused'], metadata: { managed: MANAGED_TAG } } })
  const items = await paginator.nextItems()
  const byFlavor = {}
  for (const s of items) {
    const f = s.metadata?.flavor ?? '?'
    byFlavor[f] = s
  }
  const names = new Set([...Object.keys(FLAVORS), ...Object.keys(byFlavor)])
  for (const name of names) {
    const s = byFlavor[name]
    const live = s ? `${s.sandboxId} [${s.state}]` : '(no sandbox)'
    console.log(`  ${name.padEnd(12)} template=${templateFor(name)}  ${live}`)
  }
}

// Watch loop: while at least one SSH session is alive, push the sandbox TTL up
// to MAX_TTL so e2b never auto-pauses mid-session. When no sessions remain,
// stop extending — the TTL set by ensureOn then runs out and e2b's native
// onTimeout:'pause' pauses the sandbox ~15 min after the last activity.
// Watches every flavor that has a running sandbox.
async function cmdWatch() {
  console.log(`watch: extending TTL while SSH sessions are open (checking every ${WATCH_INTERVAL_S}s; all flavors)`)
  for (;;) {
    try {
      const paginator = Sandbox.list({ query: { state: ['running'], metadata: { managed: MANAGED_TAG } } })
      const items = await paginator.nextItems()
      if (items.length) {
        const sessions = sshSessionCount()
        if (sessions > 0) {
          for (const sbx of items) await Sandbox.setTimeout(sbx.sandboxId, MAX_TTL_MS)
        }
        // sessions === 0: leave the TTL alone so the 15-min auto-pause fires.
      }
    } catch (e) {
      console.error('watch tick failed:', e.message)
    }
    await new Promise(r => setTimeout(r, WATCH_INTERVAL_S * 1000))
  }
}

const [cmd] = cmdArgs
const usage = () => {
  console.log(`sbx — e2b sandbox with SSH + 15-min inactivity auto-pause

The sandbox is tied to your e2b account (API key), not this machine —
any computer with the same E2B_API_KEY gets the same sandbox back.

usage:
  sbx [flavor] <command>          # flavor: ubuntu|fedora|arch|debian|alpine|...
                                  # (default: ubuntu; also --flavor <os>)

commands:
  on        turn the sandbox on (or resume it if paused); auto-starts the keep-alive watcher
  ssh       log in as root
  pause     pause now (full memory snapshot; state survives)
  resume    same as on
  status    state, resources, minutes to auto-pause
  off       kill the sandbox (state is gone)
  list      show all flavors and which have sandboxes
  watch     keep-alive loop (runs automatically after 'on'; covers every flavor)
  help      this text

examples:
  sbx on                    # Ubuntu sandbox
  sbx arch ssh              # SSH into the Arch sandbox
  sbx fedora off            # kill the Fedora sandbox
  sbx --flavor alpine on    # any OS with a built template (node build-all.mjs alpine)`)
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
