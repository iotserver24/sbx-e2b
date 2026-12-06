// Supercharge daemon layer for the sbx SSH sandbox.
// Installs the contract from cloud-infra/sandbox (docs/supercharge-e2b-template.md):
//   - /usr/local/bin/supercharge + sc symlink (the agent CLI)
//   - /usr/local/bin/supercharge-superagent-server (the daemon binary)
//   - /opt/vectra/start-supercharge-daemon.sh (idempotent launcher, port 8790)
//   - /home/user/workspace as the daemon workdir
// The wake-http service (8788) and browser stack (9223) belong to the full
// desktop image (supercharge-full-sandbox); this layer covers the CLI+daemon
// contract so you can run/manage the daemon inside the plain SSH sandbox.
import { Template, waitForPort } from 'e2b'

const SC_VERSION = '1.4.73'
const REL = `https://github.com/supercharge-cli/supercharge-releases/releases/download/v${SC_VERSION}`

export function withSuperchargeDaemon(tpl, { workspace = '/home/user/workspace' } = {}) {
  return tpl.runCmd(
    [
      // CLI + daemon binaries from the official release
      `curl -fsSL --retry 5 -o /usr/local/bin/supercharge ${REL}/supercharge-linux-x86_64`,
      'chmod 755 /usr/local/bin/supercharge',
      `curl -fsSL --retry 5 -o /usr/local/bin/supercharge-superagent-server ${REL}/superagent-server-linux-x86_64`,
      'chmod 755 /usr/local/bin/supercharge-superagent-server',
      'ln -sfn /usr/local/bin/supercharge /usr/local/bin/sc',
      // Launcher (idempotent, safe to re-run after e2b resume)
      'mkdir -p /opt/vectra',
      'cat > /opt/vectra/start-supercharge-daemon.sh << \'LAUNCHER\'',
      ...launcherScript(workspace),
      'LAUNCHER',
      'chmod 755 /opt/vectra/start-supercharge-daemon.sh',
      // Workspace contract
      `mkdir -p ${workspace}/.superagent-media /home/user/.superagent`,
      '/usr/local/bin/supercharge --version',
    ],
    { user: 'root' },
  )
}

function launcherScript(workspace) {
  return [
    '#!/bin/bash',
    '# Idempotent Supercharge daemon launcher (cloud-infra contract).',
    'set -u',
    `mkdir -p ${workspace} /home/user/.superagent ${workspace}/.superagent-media`,
    'set -a',
    '[ -f /home/user/.superagent/daemon.env ] && . /home/user/.superagent/daemon.env',
    '[ -f /home/user/.superagent/gateway.env ] && . /home/user/.superagent/gateway.env',
    'set +a',
    'export SUPERAGENT_BIND="${SUPERAGENT_BIND:-0.0.0.0:8790}"',
    'export SUPERAGENT_AGENT_BINARY="${SUPERAGENT_AGENT_BINARY:-/usr/local/bin/supercharge}"',
    `export SUPERAGENT_DAEMON_WORKDIR="\${SUPERAGENT_DAEMON_WORKDIR:-${workspace}}"`,
    `export SUPERAGENT_SHARE_WORKSPACE_ROOT="\${SUPERAGENT_SHARE_WORKSPACE_ROOT:-${workspace}}"`,
    `export SUPERAGENT_MEDIA_ROOT="\${SUPERAGENT_MEDIA_ROOT:-${workspace}/.superagent-media}"`,
    'export SUPERAGENT_BROWSER_CONTROL_ENABLED="${SUPERAGENT_BROWSER_CONTROL_ENABLED:-true}"',
    'export SUPERAGENT_WAKE_PORT="${SUPERAGENT_WAKE_PORT:-8788}"',
    'export SUPERAGENT_DAEMON_COMMAND="${SUPERAGENT_DAEMON_COMMAND:-/usr/local/bin/supercharge-superagent-server}"',
    'PIDFILE=/tmp/supercharge-daemon.pid',
    'LOGFILE=/tmp/supercharge-daemon.log',
    'if [ -f "$PIDFILE" ]; then',
    '  old=$(cat "$PIDFILE" || true)',
    '  if [ -n "${old:-}" ] && kill -0 "$old" 2>/dev/null; then',
    '    kill "$old" 2>/dev/null || true; sleep 0.5',
    '  fi',
    'fi',
    `cd ${workspace}`,
    'nohup $SUPERAGENT_DAEMON_COMMAND >>"$LOGFILE" 2>&1 &',
    'echo $! >"$PIDFILE"',
    'for i in $(seq 1 30); do',
    '  if curl -fsS http://127.0.0.1:8790/health >/dev/null 2>&1; then',
    '    echo "daemon healthy on :8790"; exit 0',
    '  fi',
    '  sleep 1',
    'done',
    'echo "daemon did not become healthy on :8790; log:" >&2; tail -5 "$LOGFILE" >&2',
    'exit 1',
  ]
}

export { waitForPort }
