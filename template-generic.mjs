// Generic SSH sandbox template builder — works for any supported OS.
// Pattern is always the same: install sshd + websocat, enable root login,
// bridge public WebSocket port 8081 → in-sandbox sshd:22.
// Every image also ships the Supercharge stack by default:
//   /usr/local/bin/supercharge (+ sc)        the agent CLI
//   /usr/local/bin/supercharge-superagent-server   the app daemon
//   /opt/vectra/start-supercharge-daemon.sh  idempotent launcher (port 8790)
//   /home/user/workspace + .superagent-media the workspace contract
import { Template, waitForPort } from 'e2b'

const WEBSOCAT_URL =
  'https://github.com/vi/websocat/releases/latest/download/websocat.x86_64-unknown-linux-musl'
const SC_VERSION = '1.4.73'
const SC_REL = `https://github.com/supercharge-cli/supercharge-releases/releases/download/v${SC_VERSION}`

// Idempotent daemon launcher — same contract as cloud-infra/sandbox/e2b-supercharge-daemon.
const LAUNCHER = `#!/bin/bash
# Idempotent Supercharge daemon launcher (cloud-infra contract, e2b-aware).
set -u
mkdir -p /home/user/workspace /home/user/.superagent /home/user/workspace/.superagent-media /home/user/.supercharge/state /home/user/.supercharge/browser-profile
# Sandbox-local capability for the isolated Plugin API controller (entrypoint.sh contract).
if [ ! -s /home/user/.superagent/plugin-control.capability ]; then
  umask 077
  head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \\n' > /home/user/.superagent/plugin-control.capability
  chmod 600 /home/user/.superagent/plugin-control.capability
  umask 022
fi
set -a
[ -f /home/user/.superagent/daemon.env ] && . /home/user/.superagent/daemon.env
[ -f /home/user/.superagent/gateway.env ] && . /home/user/.superagent/gateway.env
set +a
# e2b-aware: daemon enables browser rules + platform prompt when it sees this.
export SUPERCHARGE_RUNTIME_MODE="\${SUPERCHARGE_RUNTIME_MODE:-e2b}"
export SUPERAGENT_BIND="\${SUPERAGENT_BIND:-0.0.0.0:8790}"
export SUPERAGENT_AGENT_BINARY="\${SUPERAGENT_AGENT_BINARY:-/usr/local/bin/supercharge}"
export SUPERAGENT_DAEMON_WORKDIR="\${SUPERAGENT_DAEMON_WORKDIR:-/home/user/workspace}"
export SUPERAGENT_SHARE_WORKSPACE_ROOT="\${SUPERAGENT_SHARE_WORKSPACE_ROOT:-/home/user/workspace}"
export SUPERAGENT_MEDIA_ROOT="\${SUPERAGENT_MEDIA_ROOT:-/home/user/workspace/.superagent-media}"
export SUPERAGENT_BROWSER_CONTROL_ENABLED="\${SUPERAGENT_BROWSER_CONTROL_ENABLED:-true}"
export SUPERAGENT_WAKE_PORT="\${SUPERAGENT_WAKE_PORT:-8788}"
export SUPERAGENT_DAEMON_COMMAND="\${SUPERAGENT_DAEMON_COMMAND:-/usr/local/bin/supercharge-superagent-server}"
PIDFILE=/home/user/.superagent/supercharge-daemon.pid
LOGFILE=/home/user/.superagent/supercharge-daemon.log
if [ -f "$PIDFILE" ]; then
  old=$(cat "$PIDFILE" || true)
  if [ -n "\${old:-}" ] && kill -0 "$old" 2>/dev/null; then kill "$old" 2>/dev/null || true; sleep 0.5; fi
fi
cd /home/user/workspace
nohup $SUPERAGENT_DAEMON_COMMAND >>"$LOGFILE" 2>&1 &
echo $! >"$PIDFILE"
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:8790/health >/dev/null 2>&1; then echo "daemon healthy on :8790"; exit 0; fi
  sleep 1
done
echo "daemon did not become healthy on :8790" >&2; tail -5 "$LOGFILE" >&2; exit 1
`

// Supercharge layer, appended to every OS setup.
const SUPERCHARGE_CMDS = [
  `curl -fsSL --retry 5 -o /usr/local/bin/supercharge ${SC_REL}/supercharge-linux-x86_64`,
  `curl -fsSL --retry 5 -o /usr/local/bin/supercharge-superagent-server ${SC_REL}/superagent-server-linux-x86_64`,
  'chmod 755 /usr/local/bin/supercharge /usr/local/bin/supercharge-superagent-server',
  'ln -sfn /usr/local/bin/supercharge /usr/local/bin/sc',
  'mkdir -p /opt/vectra /home/user/workspace/.superagent-media /home/user/.superagent /home/user/.supercharge/state /home/user/.supercharge/browser-profile',
  `echo '${Buffer.from(LAUNCHER).toString('base64')}' | base64 -d > /opt/vectra/start-supercharge-daemon.sh`,
  'chmod 755 /opt/vectra/start-supercharge-daemon.sh',
  '/usr/local/bin/supercharge --version',
]

// Auto-start the daemon on sandbox boot (safe after resume: launcher kills the old pid).
const SC_AUTOSTART = '/opt/vectra/start-supercharge-daemon.sh || true; '

// Per-OS setup: how to install packages, where sshd config lives.
// Every image ships basic dev tools + fetch tools (fastfetch; neofetch where packaged).
const DEV_PKGS = {
  ubuntu: ['build-essential', 'git', 'curl', 'wget', 'unzip', 'htop', 'jq', 'fastfetch'],
  debian: ['build-essential', 'git', 'curl', 'wget', 'unzip', 'htop', 'jq', 'fastfetch'],
  fedora: ['gcc', 'gcc-c++', 'make', 'git', 'curl', 'wget', 'unzip', 'htop', 'jq', 'fastfetch'],
  arch: ['base-devel', 'git', 'wget', 'unzip', 'htop', 'jq', 'fastfetch'],
  alpine: ['build-base', 'git', 'wget', 'unzip', 'htop', 'jq', 'fastfetch'],
}
const OS_SETUP = {
  ubuntu: (pkgs) => [
    `apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq openssh-server curl libdbus-1-3 ${pkgs}`,
    "mkdir -p /run/sshd && echo 'root:password' | chpasswd",
    "sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config",
    "sed -i 's/^#\\?PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config",
    `curl -fsSL -o /usr/local/bin/websocat ${WEBSOCAT_URL} && chmod a+x /usr/local/bin/websocat`,
  ],
  debian: (pkgs) => OS_SETUP.ubuntu(pkgs),
  fedora: (pkgs) => [
    `dnf install -y -q openssh-server curl dbus-libs ${pkgs} && dnf clean all`,
    "mkdir -p /run/sshd && echo 'root:password' | chpasswd",
    "sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config",
    "sed -i 's/^#\\?PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config",
    `curl -fsSL -o /usr/local/bin/websocat ${WEBSOCAT_URL} && chmod a+x /usr/local/bin/websocat`,
  ],
  arch: (pkgs) => [
    `pacman -Sy --noconfirm openssh curl ${pkgs} websocat`,
    "echo 'root:password' | chpasswd",
    "sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config",
    "sed -i 's/^#\\?PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config",
    'ssh-keygen -A',
  ],
  alpine: (pkgs) => [
    `apk add --no-cache openssh curl bash ${pkgs} && curl -fsSL -o /usr/local/bin/websocat ${WEBSOCAT_URL} && chmod a+x /usr/local/bin/websocat`,
    "echo 'root:password' | chpasswd",
    "sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config",
  ],
}

// Alpine is musl-based; the glibc Supercharge binaries can't run there, so the
// Supercharge layer is only applied to glibc distros.
const SC_CAPABLE = new Set(['ubuntu', 'debian', 'fedora', 'arch'])

// Map flavor name → e2b base image constructor.
const OS_IMAGE = {
  ubuntu: (v) => Template().fromUbuntuImage(v),
  debian: (v) => Template().fromDebianImage(v),
  fedora: (v) => Template().fromFedoraImage(v),
  arch: (v) => Template().fromArchImage(v),
  alpine: (v) => Template().fromAlpineImage(v),
}

export const SUPPORTED_OS = Object.keys(OS_IMAGE)

/**
 * Build a template definition for any supported OS.
 * @param {string} os        one of SUPPORTED_OS
 * @param {string[]} extraPkgs additional packages to preinstall
 * @param {string} [version] optional OS version tag (e.g. '24.04', '41', 'bookworm')
 */
export function buildSshTemplate(os, extraPkgs = [], version) {
  const setup = OS_SETUP[os]
  if (!setup) {
    throw new Error(`unsupported OS '${os}' — supported: ${SUPPORTED_OS.join(', ')}`)
  }
  const allPkgs = [...new Set([...(DEV_PKGS[os] ?? []), ...extraPkgs])]
  let tpl = OS_IMAGE[os](version)
    .runCmd(setup(allPkgs.join(' ')), { user: 'root' })
  if (SC_CAPABLE.has(os)) tpl = tpl.runCmd(SUPERCHARGE_CMDS, { user: 'root' })
  return tpl
    .setStartCmd(
      (SC_CAPABLE.has(os) ? SC_AUTOSTART : '') +
        'sudo websocat -b --exit-on-eof ws-l:0.0.0.0:8081 tcp:127.0.0.1:22',
      waitForPort(8081),
    )
}
