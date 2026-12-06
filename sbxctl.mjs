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
import { dirname } from 'node:path'
import { homedir, platform, tmpdir } from 'node:os'

const MANAGED_TAG = 'sbx-managed-v1'  // marks sandboxes this CLI owns
const CREDS_FILE = `${homedir()}/.sbx/credentials`
const FLAVORS_FILE = `${homedir()}/.sbx/flavors.json`

// API key resolution: E2B_API_KEY env var wins; otherwise the saved key
// (`sbx login`) is loaded. The e2b SDK only reads the env var, so we inject it.
function resolveApiKey() {
  if (process.env.E2B_API_KEY) return process.env.E2B_API_KEY
  try {
    const saved = readFileSync(CREDS_FILE, 'utf8').trim()
    if (saved) {
      process.env.E2B_API_KEY = saved
      return saved
    }
  } catch { /* no saved key */ }
  return null
}
resolveApiKey()
const TIMEOUT_MS = 15 * 60 * 1000          // auto-pause after 15 min of no activity
const MAX_TTL_MS = 24 * 60 * 60 * 1000     // e2b Pro cap for a continuous run
const WATCH_INTERVAL_S = 60                // keep-alive tick
const WATCH_PID_FILE = `${tmpdir()}/sbx-watch.pid`

// Baked-in flavors (template name mapping). Any other OS works via --os <name>
// with template `sbx-ssh-<os>-15c16g` — build it with: node build-all.mjs <os>
const FLAVORS = {
  ubuntu: 'sbx-ssh-15c16g',
  fedora: 'sbx-ssh-fedora-15c16g',
  arch: 'sbx-ssh-arch-15c16g',
  'ubuntu-gui': 'biuvwq5wtci5h8vlss02',
}
const readCustomFlavors = () => {
  try { return JSON.parse(readFileSync(FLAVORS_FILE, 'utf8')) } catch { return {} }
}
const saveCustomFlavors = (m) => {
  mkdirSync(dirname(FLAVORS_FILE), { recursive: true })
  writeFileSync(FLAVORS_FILE, JSON.stringify(m, null, 2))
}
const templateFor = (f) => FLAVORS[f] ?? readCustomFlavors()[f]?.template ?? `sbx-ssh-${f}-15c16g`

// ---- parse args: flavor may be positional (sbx fedora ssh) or --flavor ----
const argv = process.argv.slice(2)
const COMMANDS = new Set(['on', 'ssh', 'pause', 'resume', 'status', 'off', 'list', 'watch', 'help', '--help', '-h', '-help', 'h', 'update', 'login', 'logout', 'e2b', 'connect', 'sc-install', 'sc-start', 'sc-stop', 'sc-status', 'sc-logs'])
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
    const t = tmpdir()
    const out = execSync(`find '${t}' -maxdepth 2 -name 'sbx-ssh-*.sock' 2>/dev/null || true`, { encoding: 'utf8' })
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
// For custom (connected) flavors, the saved sandboxId is the identity instead.
async function findSbx() {
  const custom = readCustomFlavors()[flavor]
  if (custom?.sandboxId) {
    const paginator = Sandbox.list({ query: { state: ['running', 'paused'] } })
    const items = await paginator.nextItems()
    return items.find(s => s.sandboxId === custom.sandboxId) ?? null
  }
  const paginator = Sandbox.list({
    query: { state: ['running', 'paused'], metadata: sbxMetadata, template: TEMPLATE },
  })
  const items = await paginator.nextItems()
  return items[0] ?? null
}

async function ensureOn() {
  let existing = await findSbx()
  if (existing) {
    try {
      if (existing.state === 'running') {
        // Activity counts as "on" — extend the TTL to the full inactivity window.
        await Sandbox.setTimeout(existing.sandboxId, TIMEOUT_MS)
        return existing
      }
      // Paused: connect() auto-resumes it.
      const sbx = await Sandbox.connect(existing.sandboxId, { timeoutMs: TIMEOUT_MS })
      return { sandboxId: sbx.sandboxId, state: 'running', cpuCount: sbx.cpuCount ?? existing.cpuCount, memoryMB: sbx.memoryMB ?? existing.memoryMB }
    } catch (e) {
      // Stale listing entry (e.g. killed moments ago) — fall through and create fresh.
      if (!/not found/i.test(e.message)) throw e
      console.error(`(stale entry ${existing.sandboxId} — creating a fresh sandbox)`)
      existing = null
    }
  }
  const custom = readCustomFlavors()[flavor]
  if (custom?.sandboxId) {
    // Connected flavor: the sandbox already exists (someone else's or paused);
    // never create a new one — error if unreachable so the user reconnects.
    throw new Error(`sandbox ${custom.sandboxId} for flavor '${flavor}' is not running or paused — reconnect with: sbx connect ${custom.sandboxId} ${flavor}`)
  }
  return await Sandbox.create({
    template: TEMPLATE,
    timeoutMs: TIMEOUT_MS,
    metadata: sbxMetadata,
    lifecycle: { onTimeout: 'pause', autoResume: true },
  })
}

function sshCmd(sandboxId) {
  const knownHosts = platform() === 'win32' ? 'NUL' : '/dev/null'
  const proxy = `websocat --binary -B 65536 - wss://8081-${sandboxId}.e2b.app`
  return [
    'ssh',
    `-i ${SSH_KEY}`,
    '-o StrictHostKeyChecking=no',
    `-o UserKnownHostsFile=${knownHosts}`,
    `-o ControlMaster=auto -o ControlPath=${tmpdir()}/sbx-ssh-%C.sock -o ControlPersist=15m`,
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
        console.error(`(defaulting to ${flavor}; also running: ${others.join(', ')})`)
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

// ---- connect: attach to a shared sandbox and remember it as a flavor ------
async function cmdConnect() {
  const target = cmdArgs[1]
  if (!target) {
    console.error('usage: sbx connect <sandboxId> [name]')
    console.error('  e.g. sbx connect i4qifb1x4dj5ufsre2brt myarch')
    process.exit(1)
  }
  const { execSync: es } = await import('node:child_process')
  // 1. Detect OS from the sandbox itself.
  let osName = null
  try {
    const sbx = await Sandbox.connect(target)
    const r = await sbx.commands.run(
      ". /etc/os-release 2>/dev/null && echo $NAME", { user: 'root' })
    osName = (r.stdout || '').trim().split(' ')[0].toLowerCase() || null
  } catch (e) {
    console.error('cannot reach sandbox:', e.message.slice(0, 120))
    process.exit(1)
  }
  if (!osName) { console.error('could not detect the OS inside the sandbox'); process.exit(1) }

  // 2. Resolve the template it runs on.
  let templateId = null
  try {
    const list = await Sandbox.list({ query: { state: ['running', 'paused'] } }).nextItems()
    templateId = list.find(s => s.sandboxId === target)?.templateId ?? null
  } catch { /* listing failure → fall back to name guess */ }

  // 3. Save it as a named flavor (default name = the OS).
  const name = (cmdArgs[2] || osName).toLowerCase().replace(/[^a-z0-9-]/g, '-')
  const map = readCustomFlavors()
  map[name] = { template: templateId ?? `sbx-ssh-${osName}-15c16g`, sandboxId: target, os: osName, connectedAt: new Date().toISOString() }
  saveCustomFlavors(map)
  console.log(`connected: ${osName} sandbox ${target}`)
  console.log(`saved as flavor '${name}' — from now on: sbx ${name}   (ssh) | sbx ${name} status | sbx ${name} off`)
  console.log(`template: ${map[name].template}`)
}

// ---- account: save/clear the e2b API key (~/.sbx/credentials) -------------
async function cmdLogin() {
  // Usage: sbx login — interactive wizard:
  //   1. asks for the API key (input hidden)
  //   2. validates it against e2b
  //   3. saves it to ~/.sbx/credentials
  const rl = (await import('node:readline/promises')).default
  const rl2 = rl.createInterface({ input: process.stdin, output: process.stderr, terminal: true })
  console.error('sbx login — connect your e2b account')
  console.error('Get a key at https://console.e2b.dev (Settings → API Keys).\n')
  // Hide input while typing.
  const stdin = process.stdin
  const wasRaw = stdin.isRaw
  if (stdin.isTTY) stdin.setRawMode(true)
  let key = await rl2.question('Paste your e2b API key (hidden): ')
  if (stdin.isTTY) stdin.setRawMode(wasRaw)
  rl2.close()
  console.error('')
  key = (key ?? '').trim()
  if (!/^e2b_[A-Za-z0-9_-]+$/.test(key)) {
    console.error("that doesn't look like an e2b API key (expected format: e2b_...)")
    process.exit(1)
  }
  // Validate the key against the API before saving.
  process.env.E2B_API_KEY = key
  try {
    const { Sandbox } = await import('e2b')
    const p = Sandbox.list({ query: { state: ['running', 'paused'] } })
    await p.nextItems()
  } catch (e) {
    console.error('key rejected by e2b:', e.message.slice(0, 120))
    process.exit(1)
  }
  mkdirSync(dirname(CREDS_FILE), { recursive: true })
  writeFileSync(CREDS_FILE, key + '\n', { mode: 0o600 })
  console.log('saved. sbx will use this key automatically (env var still overrides).')
  console.log('file:', CREDS_FILE, '(chmod 600)')
}

async function cmdLogout() {
  if (existsSync(CREDS_FILE)) { unlinkSync(CREDS_FILE); console.log('saved key removed.') }
  else console.log('no saved key.')
}

// ---- self-update: git pull the installed copy -----------------------------
async function cmdUpdate() {
  // Resolve the real location of this script through any symlinks.
  let self = fileURLToPath(import.meta.url)
  try {
    const real = execSync(`readlink -f ${self}`, { encoding: 'utf8' }).trim()
    if (real) self = real
  } catch {}
  const dir = dirname(self)
  const isGitCheckout = existsSync(`${dir}/.git`)
  if (!isGitCheckout) {
    console.error('sbx was not installed from a git checkout — re-run the install script instead:')
    console.error('  curl -fsSL https://raw.githubusercontent.com/iotserver24/sbx-e2b/main/install.sh | bash')
    process.exit(1)
  }
  const before = execSync(`git -C "${dir}" rev-parse --short HEAD`, { encoding: 'utf8' }).trim()
  execSync(`git -C "${dir}" fetch -q origin`, { stdio: 'inherit' })
  execSync(`git -C "${dir}" reset -q --hard origin/main`, { stdio: 'inherit' })
  execSync(`npm install --prefix "${dir}" --omit=dev --silent`, { stdio: 'inherit' })
  const after = execSync(`git -C "${dir}" rev-parse --short HEAD`, { encoding: 'utf8' }).trim()
  if (before === after) {
    console.log(`sbx already up to date (${after})`)
    return
  }
  console.log(`sbx updated: ${before} -> ${after}`)
  // Show what changed, briefly.
  try {
    const log = execSync(`git -C "${dir}" log --oneline ${before}..${after}`, { encoding: 'utf8' }).trim()
    for (const line of log.split('\n').slice(0, 5)) console.log('  • ' + line)
    if (log.split('\n').length > 5) console.log('  • …')
  } catch { /* log display is best-effort */ }
  console.log('run "sbx help" to see what is new')
}

// ---- Supercharge daemon control (cloud-infra contract, port 8790) --------
async function scRun(sbxId, script) {
  const sbx = await Sandbox.connect(sbxId)
  const r = await sbx.commands.run(script, { user: 'root' })
  return (r.stdout ?? '') + (r.stderr ?? '')
}

async function scFindDaemon() {
  const sbx = await findSbx()
  if (!sbx) throw new Error(`no ${flavor} sandbox — run: sbx ${flavor} on`)
  return sbx
}

async function cmdScStart() {
  const sbx = await scFindDaemon()
  await ensureOn()
  const out = await scRun(sbx.sandboxId, '/opt/vectra/start-supercharge-daemon.sh')
  console.log(out.trim() || `daemon start signal sent (check: sbx ${flavor} sc-status)`)
}

async function cmdScStop() {
  const sbx = await scFindDaemon()
  const out = await scRun(sbx.sandboxId,
    'if [ -f /home/user/.superagent/supercharge-daemon.pid ]; then kill $(cat /home/user/.superagent/supercharge-daemon.pid) 2>/dev/null && echo stopped; else echo "not running"; fi')
  console.log(out.trim())
}

async function cmdScStatus() {
  const sbx = await scFindDaemon()
  const out = await scRun(sbx.sandboxId,
    'curl -fsS -m 3 http://127.0.0.1:8790/health 2>/dev/null && echo " :8790 healthy" || echo "daemon not responding on :8790"; [ -f /home/user/.superagent/supercharge-daemon.pid ] && echo "pid: $(cat /home/user/.superagent/supercharge-daemon.pid)"')
  console.log(out.trim())
}

async function cmdScLogs() {
  const sbx = await scFindDaemon()
  const out = await scRun(sbx.sandboxId, 'tail -n 40 /home/user/.superagent/supercharge-daemon.log 2>/dev/null || echo "no log yet"')
  console.log(out)
}

async function cmdScInstall() {
  const found = await scFindDaemon()
  await ensureOn()
  console.log(`installing Supercharge CLI + daemon into ${flavor} sandbox ${found.sandboxId}...`)
  const VER = '1.4.73'
  const REL = `https://github.com/supercharge-cli/supercharge-releases/releases/download/v${VER}`
  const cmds = [
    `curl -fsSL --retry 5 -o /usr/local/bin/supercharge ${REL}/supercharge-linux-x86_64`,
    `curl -fsSL --retry 5 -o /usr/local/bin/supercharge-superagent-server ${REL}/superagent-server-linux-x86_64`,
    'chmod 755 /usr/local/bin/supercharge /usr/local/bin/supercharge-superagent-server',
    'ln -sfn /usr/local/bin/supercharge /usr/local/bin/sc',
    'mkdir -p /opt/vectra /home/user/workspace/.superagent-media /home/user/.superagent',
  ]
  // Launcher (same as template-supercharge.mjs)
  const launcher = [
    '#!/bin/bash', 'set -u',
    'mkdir -p /home/user/workspace /home/user/.superagent /home/user/workspace/.superagent-media',
    'set -a',
    '[ -f /home/user/.superagent/daemon.env ] && . /home/user/.superagent/daemon.env',
    '[ -f /home/user/.superagent/gateway.env ] && . /home/user/.superagent/gateway.env',
    'set +a',
    'export SUPERAGENT_BIND="${SUPERAGENT_BIND:-0.0.0.0:8790}"',
    'export SUPERAGENT_AGENT_BINARY="${SUPERAGENT_AGENT_BINARY:-/usr/local/bin/supercharge}"',
    'export SUPERAGENT_DAEMON_WORKDIR="${SUPERAGENT_DAEMON_WORKDIR:-/home/user/workspace}"',
    'export SUPERAGENT_SHARE_WORKSPACE_ROOT="${SUPERAGENT_SHARE_WORKSPACE_ROOT:-/home/user/workspace}"',
    'export SUPERAGENT_MEDIA_ROOT="${SUPERAGENT_MEDIA_ROOT:-/home/user/workspace/.superagent-media}"',
    'export SUPERAGENT_BROWSER_CONTROL_ENABLED="${SUPERAGENT_BROWSER_CONTROL_ENABLED:-true}"',
    'export SUPERAGENT_WAKE_PORT="${SUPERAGENT_WAKE_PORT:-8788}"',
    'export SUPERAGENT_DAEMON_COMMAND="${SUPERAGENT_DAEMON_COMMAND:-/usr/local/bin/supercharge-superagent-server}"',
    'PIDFILE=/home/user/.superagent/supercharge-daemon.pid',
    'LOGFILE=/home/user/.superagent/supercharge-daemon.log',
    'if [ -f "$PIDFILE" ]; then',
    '  old=$(cat "$PIDFILE" || true)',
    '  if [ -n "${old:-}" ] && kill -0 "$old" 2>/dev/null; then kill "$old" 2>/dev/null || true; sleep 0.5; fi',
    'fi',
    'cd /home/user/workspace',
    'nohup $SUPERAGENT_DAEMON_COMMAND >>"$LOGFILE" 2>&1 &',
    'echo $! >"$PIDFILE"',
    'for i in $(seq 1 30); do',
    '  if curl -fsS http://127.0.0.1:8790/health >/dev/null 2>&1; then echo "daemon healthy on :8790"; exit 0; fi',
    '  sleep 1',
    'done',
    'echo "daemon did not become healthy on :8790" >&2; tail -5 "$LOGFILE" >&2; exit 1',
  ]
  const b64 = Buffer.from(launcher.join('\n')).toString('base64')
  cmds.push(`echo ${b64} | base64 -d > /opt/vectra/start-supercharge-daemon.sh && chmod 755 /opt/vectra/start-supercharge-daemon.sh`)
  const sbx = await Sandbox.connect(found.sandboxId)
  for (const c of cmds) {
    await sbx.commands.run(c, { user: 'root' })
  }
  console.log('installed: supercharge, sc, supercharge-superagent-server')
  console.log(`start it:  sbx ${flavor} sc-start`)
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

let [cmd] = cmdArgs
// `sbx e2b <key>` is an alias for `sbx login <key>`.
if (cmd === 'e2b') { cmd = 'login' }
// `sbx fedora` with no command = shorthand for `sbx fedora ssh`.
if (!cmd && flavorExplicit) cmd = 'ssh'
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
  sc-install  install Supercharge CLI + daemon into the sandbox
  sc-start    start the Supercharge daemon (port 8790)
  sc-stop     stop the daemon
  sc-status   daemon health (:8790) + pid
  sc-logs     last 40 daemon log lines
  update      update sbx itself (git pull the installed copy)
  login       save your e2b API key once (sbx login e2b_... or interactive)
  logout      remove the saved key
  connect     attach to a shared sandbox: sbx connect <id> [name] — detects OS, saves it
  (then use it like any flavor: sbx <name>, sbx <name> ssh, sbx <name> off)
  help      this text

examples:
  sbx fedora                # shorthand for: sbx fedora ssh
  sbx on                    # Ubuntu sandbox
  sbx arch ssh              # SSH into the Arch sandbox
  sbx fedora off            # kill the Fedora sandbox
  sbx --flavor alpine on    # any OS with a built template (node build-all.mjs alpine)`)
  return 0
}
const commands = {
  on: cmdOn, ssh: cmdSsh, pause: cmdPause, resume: cmdResume,
  status: cmdStatus, off: cmdOff, watch: cmdWatch, list: cmdList,
  'sc-install': cmdScInstall, 'sc-start': cmdScStart, 'sc-stop': cmdScStop,
  'sc-status': cmdScStatus, 'sc-logs': cmdScLogs,
  update: cmdUpdate, login: cmdLogin, logout: cmdLogout, connect: cmdConnect,
  help: usage, '--help': usage, '-h': usage, '-help': usage, h: usage,
}
if (!commands[cmd]) {
  usage()
  process.exit(1)
}
try {
  await commands[cmd]()
} catch (e) {
  if (/401|Unauthorized|api key|E2B_API_KEY/i.test(e.message) && !process.env.E2B_API_KEY) {
    console.error('error: no e2b API key found. Set it once with:')
    console.error('  sbx login            (interactive, hidden input)')
    console.error('  sbx login e2b_...    (inline)')
    process.exit(1)
  }
  console.error('error:', e.message)
  process.exit(1)
}
