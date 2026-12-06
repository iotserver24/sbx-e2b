// Fedora flavor of the SSH sandbox template.
// Same pattern as template.mjs: public WebSocket port 8081 bridged to sshd:22.
// websocat isn't in Fedora repos, so we use the same static musl binary.
import { Template, waitForPort } from 'e2b'

export const template = Template()
  .fromFedoraImage('43')
  .runCmd(
    [
      'dnf install -y openssh-server curl && dnf clean all',
      "mkdir -p /run/sshd && echo 'root:password' | chpasswd",
      "sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config",
      "sed -i 's/^#\\?PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config",
      'curl -fsSL -o /usr/local/bin/websocat https://github.com/vi/websocat/releases/latest/download/websocat.x86_64-unknown-linux-musl',
      'chmod a+x /usr/local/bin/websocat',
    ],
    { user: 'root' },
  )
  .setStartCmd('sudo websocat -b --exit-on-eof ws-l:0.0.0.0:8081 tcp:127.0.0.1:22', waitForPort(8081))
