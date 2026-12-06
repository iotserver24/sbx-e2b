// E2B sandbox template: Ubuntu 25.04 + OpenSSH server + websocat WebSocket bridge.
// Port 8081 bridges browser-WebSocket traffic to the in-sandbox sshd (port 22),
// which is how e2b exposes SSH from a sandbox (docs.e2b.dev/sandbox/ssh-access).
import { Template, waitForPort } from 'e2b'

export const template = Template()
  .fromUbuntuImage('25.04')
  // libdbus-1-3: required by the Supercharge CLI binary; minimal image lacks it
  .aptInstall(['openssh-server', 'libdbus-1-3'])
  .runCmd([
    // Password root login stays disabled; access is key-only.
    "mkdir -p /run/sshd && echo 'root:password' | chpasswd",
    "sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config",
    "sed -i 's/^#\\?PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config",
    'curl -fsSL -o /usr/local/bin/websocat https://github.com/vi/websocat/releases/latest/download/websocat.x86_64-unknown-linux-musl',
    'chmod a+x /usr/local/bin/websocat',
  ], { user: 'root' })
  .setStartCmd('sudo websocat -b --exit-on-eof ws-l:0.0.0.0:8081 tcp:127.0.0.1:22', waitForPort(8081))
