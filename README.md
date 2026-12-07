# sbx — e2b sandbox with SSH + 15-min inactivity auto-pause

Turn on an [e2b.dev](https://e2b.dev) cloud sandbox, SSH into it, and it **auto-pauses after 15 minutes of inactivity** — preserving the full filesystem *and* memory (running processes survive a pause/resume). Three OS flavors: **Ubuntu, Fedora, and Arch**, all 16 vCPU / 16 GB RAM, runnable side by side.

**The sandbox belongs to your e2b account, not your machine.** Log in from a laptop, pause it, and `sbx on` from a different computer (same API key) brings back the *same* sandbox with everything intact.

```bash
sbx --flavor arch on     # turn on an Arch sandbox
sbx --flavor arch ssh    # log in as root
```

## Install

Requires **Node.js 18+** and an **e2b API key** (free at [console.e2b.dev](https://console.e2b.dev), starts with `e2b_`).

### Linux / macOS

```bash
curl -fsSL https://raw.githubusercontent.com/iotserver24/sbx-e2b/main/install.sh | bash
```

Also install `websocat` (the SSH transport): `cargo install websocat`, `brew install websocat`, or the [static binary](https://github.com/vi/websocat/releases).

Distro-specific commands for Fedora and Arch are in [docs/use-from-any-machine.md](docs/use-from-any-machine.md#install-the-cli).

### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/iotserver24/sbx-e2b/main/install.ps1 | iex
```

(websocat is auto-installed via winget when available.)

### Manual (any platform)

```bash
git clone https://github.com/iotserver24/sbx-e2b.git
cd sbx-e2b && npm install
node sbxctl.mjs --help
```

### Android (Termux)

Works on phones/tablets — same sandboxes as your PC, same key, same commands.

1. Install **Termux from F-Droid** (the Play Store build is a stale fork that breaks Node):
   <https://f-droid.org/packages/com.termux/>

2. In Termux:

```bash
# base packages
pkg update && pkg upgrade -y
pkg install -y nodejs-lts git openssh curl

# websocat (SSH transport) — native Android arm64 build, v1.14.2
curl -fsSL -o $PREFIX/bin/websocat \
  https://github.com/vi/websocat/releases/download/v1.14.2/websocat.aarch64-linux-android
chmod +x $PREFIX/bin/websocat

# sbx itself
git clone https://github.com/iotserver24/sbx-e2b.git ~/.local/share/sbx-e2b
cd ~/.local/share/sbx-e2b && npm install
mkdir -p ~/.local/bin
ln -sf ~/.local/share/sbx-e2b/sbx ~/.local/bin/sbx
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc && source ~/.bashrc

# save your e2b API key (wizard, hidden input)
sbx login
```

3. Use it exactly like on desktop:

```bash
sbx arch        # SSH into the same sandbox as your PC
sbx fedora off  # kill a flavor
sbx update      # update the CLI
```

**Termux notes**

- Everything (the key in `~/.sbx/credentials`, SSH keys, the watcher pidfile, SSH sockets) lives in Termux's own storage — `os.tmpdir()` and `$HOME` resolve there automatically, nothing to configure.
- Android kills background apps aggressively. For long sessions run `termux-wake-lock` (from `pkg install termux-api`) while working, or just keep the Termux session open.
- The 15-min auto-pause behaves the same: if the phone suspends and no session is active, the sandbox pauses — next `sbx arch` restores it exactly.

### Set up your API key

```bash
# Linux / macOS — add to ~/.bashrc or ~/.zshrc:
export E2B_API_KEY=e2b_...

# Windows (new terminals only):
setx E2B_API_KEY "e2b_..."
```

## Linux desktop app

**sbx Desktop** shows your E2B sandboxes, their state and scheduled timeout, and their assigned CPU and memory. Start, pause, resume, or delete a sandbox, open an interactive SSH terminal inside the app, or open the browser desktop for Ubuntu Desktop. It uses the same account, template names, and linked flavors as the CLI. Delete requires confirmation and cannot be undone.

From this checkout, with Node.js 22.12 or newer:

```bash
npm ci
npm --prefix desktop ci
npm --prefix desktop run build
npm --prefix desktop start
```

Choose **Try demo** on the first screen (or start with `npm --prefix desktop start -- --demo`) to try the lifecycle controls without connecting to E2B. For a live account, set `E2B_API_KEY`, reuse a key saved by `sbx login`, or enter a key in **Settings**. OpenSSH and `websocat` are required for SSH. Settings reports whether the dependencies are installed.

**SSH terminal:** **Open SSH** opens an interactive session inside the app. `F6` closes it, and `Ctrl+Shift+C` / `Ctrl+Shift+V` copy and paste. Closing the terminal ends the SSH session. The terminal uses `node-pty`; when npm finds no prebuilt binary it compiles one during install, which needs Python 3, `make`, and a C++ compiler.

**Appearance:** choose System, Light, or Dark under **Settings → Appearance**, or use the sun/moon button in the top bar. The choice is remembered on this machine.

To add **sbx Desktop** to your Linux application menu, run `npm --prefix desktop run install:launcher` after the build. The launcher is installed for the current user and references this checkout; reinstall it if you move the directory. To remove it, run `npm --prefix desktop run install:launcher -- --uninstall`.

Run `npm --prefix desktop test` for service tests. On a graphical Linux session, run `npm --prefix desktop exec -- install-electron --no` once if you haven’t opened the app yet, then `npm --prefix desktop run test:ui` for interactive tests. The tests use demo data and a local E2B fixture; they do not create cloud sandboxes.

### Install a release

Prebuilt Linux packages are published on the [releases page](https://github.com/iotserver24/sbx-e2b/releases). The app bundles its own CLI and E2B SDK, so Node.js is not required to run it. OpenSSH and `websocat` are still required for SSH.

**Fedora (rpm):**

```bash
sudo dnf install https://github.com/iotserver24/sbx-e2b/releases/download/v1.6.0/sbx-desktop-1.6.0-x86_64.rpm
```

**Fedora or Arch (AppImage):**

```bash
mkdir -p ~/.local/bin
curl -fL -o ~/.local/bin/sbx-desktop \
  https://github.com/iotserver24/sbx-e2b/releases/download/v1.6.0/sbx-desktop-1.6.0-x86_64.AppImage
chmod +x ~/.local/bin/sbx-desktop
~/.local/bin/sbx-desktop
```

On Arch, install `fuse2` if the AppImage cannot start: `sudo pacman -S fuse2`. Without FUSE at all, run it as `~/.local/bin/sbx-desktop --appimage-extract-and-run`. Arch users can also build a package from source with `npm --prefix desktop run pack:linux`. Debian and Ubuntu can use the `.deb` asset with `sudo apt install ./sbx-desktop-1.6.0-amd64.deb`.

See [docs/use-from-any-machine.md](docs/use-from-any-machine.md) for reusing one E2B account across computers, running the CLI on a headless agent host, and calling the sandbox from scripts.

## Usage

```bash
sbx on                          # Ubuntu sandbox (default flavor)
sbx --flavor fedora on          # Fedora sandbox
sbx --flavor arch on            # Arch sandbox
sbx --flavor arch ssh           # SSH in as root
sbx --flavor arch status        # state, resources, minutes to auto-pause
sbx --flavor arch pause         # pause now (memory snapshot)
sbx --flavor arch resume        # wake it up — everything intact
sbx --flavor arch off           # kill it (state is gone)
sbx list                        # all flavors and which are running
sbx help                        # full command reference
```

### The 15-minute inactivity pause

The keep-alive watcher starts automatically with `sbx on`. While an SSH session is active the sandbox stays up; when the last session goes idle, the countdown starts and e2b pauses it 15 minutes later. The next `sbx on` / `sbx ssh` restores it **exactly** as you left it — files, processes, logins, everything. (`sbx watch` runs the same loop manually if you prefer.)

### Same sandbox on every machine

Sandboxes are tagged with stable e2b metadata and discovered by that tag — never by local files. Two consequences:

- Any machine with the same `E2B_API_KEY` finds and resumes the same sandbox.
- The SSH keypair lives in `~/.sbx/keys` per machine; each machine's public key is auto-installed into the sandbox on `on`/`ssh`, so multiple machines can SSH into the same sandbox.

### Flavors

| Flavor | Template name | OS |
|---|---|---|
| `ubuntu` (default) | `sbx-ssh-15c16g` | Ubuntu 25.04 |
| `fedora` | `sbx-ssh-fedora-15c16g` | Fedora 43 |
| `arch` | `sbx-ssh-arch-15c16g` | Arch Linux |

Each flavor is an independent sandbox, so several can run at once.

## Notes

- e2b's API only accepts CPU counts of 1 or an even number, so the "15 cores" request is satisfied with **16 vCPUs**. Memory is exactly 16 GB.
- Continuous runtime is capped by your e2b plan (24 h Pro / 1 h Hobby). Pause/resume resets the window, so you can keep a sandbox for as long as you want.
- Paused sandboxes are kept by e2b indefinitely until you `sbx off`.
- SSH credentials: a per-machine keypair (`~/.sbx/keys`, auto-registered) plus a root password fallback (`password`).

## Building the templates

Templates build in **e2b's cloud** — no Docker needed locally:

```bash
node build-all.mjs              # all three flavors (~1 min each)
node build-all.mjs arch         # just one
```
