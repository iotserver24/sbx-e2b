// Arch flavor of the SSH sandbox template.
// websocat is in Arch's extra repo, so no manual binary download needed.
import { Template, waitForPort } from 'e2b'

export const template = Template()
  .fromArchImage()
  .runCmd(
    [
      'pacman -Sy --noconfirm openssh websocat sudo',
      "echo 'root:password' | chpasswd",
      "sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config",
      "sed -i 's/^#\\?PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config",
      'ssh-keygen -A',
    ],
    { user: 'root' },
  )
  .setStartCmd('sudo websocat -b --exit-on-eof ws-l:0.0.0.0:8081 tcp:127.0.0.1:22', waitForPort(8081))
