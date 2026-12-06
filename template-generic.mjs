// Generic SSH sandbox template builder — works for any supported OS.
// Pattern is always the same: install sshd + websocat, enable root login,
// bridge public WebSocket port 8081 → in-sandbox sshd:22.
import { Template, waitForPort } from 'e2b'

const WEBSOCAT_URL =
  'https://github.com/vi/websocat/releases/latest/download/websocat.x86_64-unknown-linux-musl'

// Per-OS setup: how to install packages, where sshd config lives.
const OS_SETUP = {
  ubuntu: (pkgs) => [
    `apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq openssh-server curl ${pkgs}`,
    "mkdir -p /run/sshd && echo 'root:password' | chpasswd",
    "sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config",
    "sed -i 's/^#\\?PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config",
    `curl -fsSL -o /usr/local/bin/websocat ${WEBSOCAT_URL} && chmod a+x /usr/local/bin/websocat`,
  ],
  debian: (pkgs) => OS_SETUP.ubuntu(pkgs),
  fedora: (pkgs) => [
    `dnf install -y -q openssh-server curl ${pkgs} && dnf clean all`,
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
    "echo 'root:<password from above>' >/dev/null",
  ],
}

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
  return OS_IMAGE[os](version)
    .runCmd(setup(extraPkgs.join(' ')), { user: 'root' })
    .setStartCmd('sudo websocat -b --exit-on-eof ws-l:0.0.0.0:8081 tcp:127.0.0.1:22', waitForPort(8081))
}
