# Install sbx and use it from another computer

This guide covers installing sbx on Fedora and Arch, reusing one E2B account (API key) across machines, and driving the same sandbox from an agent that runs on a different computer.

## Why the same key is enough

A sandbox is identified by E2B cloud metadata (`managed=sbx-managed-v1` plus the flavor name), not by anything stored on your laptop. Any machine signed in to the same E2B account finds the same sandbox, resumes it if paused, and edits the same filesystem.

| Lives in E2B (shared) | Lives on each machine (local) |
| --- | --- |
| Sandbox, its disk, processes, and memory snapshot | E2B API key (`~/.sbx/credentials`) |
| Flavor metadata and template | SSH keypair (`~/.sbx/keys/id_ed25519`) |
| Auto-pause timer and state | Connected-flavor map (`~/.sbx/flavors.json`) |

The local SSH public key is appended to the sandbox's `/root/.ssh/authorized_keys` by `sbx on` and `sbx ssh`, so every machine gets its own key installed automatically.

## Install the CLI

The CLI needs Node.js 18+, git, and npm. SSH access additionally needs `openssh` and `websocat`.

`install.sh` clones the project to `~/.local/share/sbx-e2b`, installs production dependencies, and writes `~/.local/bin/sbx`.

### Fedora

```bash
sudo dnf install -y nodejs npm git openssh-clients
```

Fedora does not package `websocat`; install the static binary (or use `cargo install websocat`):

```bash
mkdir -p ~/.local/bin
curl -fsSL -o ~/.local/bin/websocat \
  https://github.com/vi/websocat/releases/download/v1.14.2/websocat.x86_64-unknown-linux-musl
chmod +x ~/.local/bin/websocat
```

Then install the CLI:

```bash
curl -fsSL https://raw.githubusercontent.com/iotserver24/sbx-e2b/main/install.sh | bash
export PATH="$HOME/.local/bin:$PATH"   # add to ~/.bashrc or ~/.zshrc
sbx --help
```

### Arch

```bash
sudo pacman -S --needed nodejs npm git openssh websocat
curl -fsSL https://raw.githubusercontent.com/iotserver24/sbx-e2b/main/install.sh | bash
export PATH="$HOME/.local/bin:$PATH"   # add to ~/.bashrc or ~/.zshrc
sbx --help
```

### Debian / Ubuntu

```bash
sudo apt install nodejs npm git openssh-client
# websocat: cargo install websocat, or the static binary as above
curl -fsSL https://raw.githubusercontent.com/iotserver24/sbx-e2b/main/install.sh | bash
```

### From a checkout

```bash
git clone https://github.com/iotserver24/sbx-e2b.git
cd sbx-e2b
npm ci
./sbx help
```

### Desktop app (optional)

The GUI bundles the same CLI and is not needed for the rest of this guide. Fedora: `sudo dnf install <rpm URL>`; Arch: download the AppImage and mark it executable (`fuse2` from `pacman` if it will not start). Both assets are on the [v1.6.0 release](https://github.com/iotserver24/sbx-e2b/releases/tag/v1.6.0).

## Sign in with the same key

```bash
sbx login e2b_your_key_here    # saved to ~/.sbx/credentials (mode 600)
# or, without saving:
export E2B_API_KEY=e2b_your_key_here
```

`E2B_API_KEY` wins over the saved key. Check the account:

```bash
sbx list       # every managed flavor and the sandbox id, state, template
sbx status     # ubuntu flavor, state, resources, minutes until auto-pause
```

The key is the same one used by `sbx login` on your first computer, and the same one the desktop app stores. `sbx logout` removes the saved copy; `sbx login` validates a new key before saving.

## Set up the second computer

1. Install the CLI or the desktop app (above).
2. `sbx login e2b_...` with the key from the first machine.
3. `sbx list` — the same sandbox IDs appear, possibly paused.
4. `sbx arch on` — resumes the sandbox and installs this machine's SSH public key. This is idempotent; it never creates a second sandbox when one already exists.
5. `sbx arch ssh` — interactive shell as root.

Notes:

- Use the same flavor name on both machines (`sbx fedora ...` vs `sbx arch ...` are separate sandboxes). A flavor only exists if it was created once.
- Sandboxes made with `sbx connect <id> [name]` are remembered in `~/.sbx/flavors.json` on one machine only. On the second machine run `sbx connect <id> <name>` once to attach to the same sandbox under that name.
- Files never need copying; they are already inside the sandbox. Pausing snapshots memory, so processes survive too.
- The desktop app reads the same `~/.sbx/credentials`; enter the key once under Settings and the inventory shows the same sandboxes.

## Use it from an agent on another machine

`sbx ssh` is interactive, so agents should call `ssh` directly with the same tunnel. Run `sbx <flavor> on` once per host first, which installs the host's public key and prints the exact command.

The pieces of that command:

```bash
ID=$(sbx arch status | awk '/\[arch\] sandbox:/{print $3}')

ssh -i "$HOME/.sbx/keys/id_ed25519" \
  -o StrictHostKeyChecking=accept-new \
  -o ControlMaster=auto \
  -o ControlPath="${TMPDIR:-/tmp}/sbx-ssh-%C.sock" \
  -o ControlPersist=15m \
  -o ProxyCommand="websocat --binary -B 65536 - wss://8081-$ID.e2b.app" \
  "root@$ID" 'uname -a && ls /root'
```

That is non-interactive: the remote command's output goes to stdout, stderr stays on stderr, and ssh exits with the remote exit code. Keep the `ControlMaster` options — they create the local socket that sbx's keep-alive watcher uses to extend the sandbox timeout while work is running.

Agent rules of thumb:

- Call `sbx <flavor> on` before the first SSH on a machine; it installs the key and starts the watcher.
- Use `sbx <flavor> status` to discover the current sandbox ID; do not cache IDs across machines.
- Prefer one ssh call per step over `sbx ssh`, which expects a terminal.
- `sbx <flavor> pause` snapshots immediately; `sbx <flavor> on` resumes with memory and files intact.
- The default timeout is 15 minutes after the last activity. While an SSH control socket is active, the watcher raises it up to 24 hours; if the agent runs long jobs, keep the connection (or a follow-up `ssh` on the same control socket) alive.
- The desktop app's **Open SSH** terminal also installs the local key, so it can be used to bootstrap a machine.

If the sandbox should run a Supercharge daemon for the agent:

```bash
sbx arch sc-install     # supercharge CLI + superagent server inside the sandbox
sbx arch sc-start       # daemon on 127.0.0.1:8790 inside the sandbox
sbx arch sc-status      # health + pid
sbx arch sc-logs        # last 40 log lines
```

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `no sandbox found` | Wrong key or account; or that flavor was never created on any machine. Check `sbx list`. |
| `401` / unauthorized | `sbx login e2b_...` again; unset a stale `E2B_API_KEY` if it points at another account. |
| `Permission denied (publickey)` | Run `sbx <flavor> on` on this machine to install its key, then reconnect. |
| `websocat: command not found` | Install `websocat` (dnf/pacman/cargo/brew). |
| AppImage will not start on Arch | `sudo pacman -S fuse2`, or add `--appimage-extract-and-run`. |
| `sbx-desktop: command not found` after rpm | Open a new shell; the package links `/usr/bin/sbx-desktop`. The binary is at `/opt/sbx Desktop/sbx-desktop`. |
| Sandbox paused during a long job | Run `sbx <flavor> on` again, or keep an ssh control socket open so the watcher extends the TTL. |
| Connected sandbox missing on machine 2 | `sbx connect <sandboxId> <name>` once on that machine. |
| `sbx update` says not a git checkout | Reinstall with `install.sh`; packaged desktop builds update by installing the next release. |

## Cheat sheet

```bash
sbx login e2b_...          # save the account key
sbx list                   # flavors and sandbox ids
sbx on                     # ubuntu sandbox on/resume
sbx fedora on              # Fedora sandbox on/resume
sbx arch ssh               # interactive root shell
sbx arch status            # state, resources, time to pause
sbx arch pause             # snapshot now
sbx arch off               # destroy the sandbox
sbx connect <id> <name>    # attach a shared sandbox as a flavor
sbx update                 # update a git-installed CLI
```
