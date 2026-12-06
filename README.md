# e2b sandbox with SSH + 15-min inactivity auto-pause

Turn on an [e2b.dev](https://e2b.dev) cloud sandbox, SSH into it, and it **auto-pauses after 15 minutes of inactivity** — preserving the full filesystem *and* memory (running processes survive a pause/resume). Available in three OS flavors: **Ubuntu, Fedora, and Arch**, all 16 vCPU / 16 GB RAM, runnable side by side.

```bash
sbx --flavor arch on     # turn on an Arch sandbox
sbx --flavor arch ssh    # log in as root
```

## How it works

- **Template** (`template*.mjs`): a base OS image + `openssh-server` + `websocat`. A start command bridges the sandbox's public WebSocket endpoint (port 8081) to the in-sandbox sshd (port 22). Templates are built in **e2b's cloud** — no Docker needed locally.
- **CLI** (`sbxctl.mjs`): creates the sandbox with a 15-minute TTL and e2b's native `onTimeout: pause` lifecycle, so e2b pauses it when the timer expires and `Sandbox.connect()` auto-resumes it later.
- **Watcher** (`sbx watch`): e2b does *not* extend the TTL when you run commands or SSH, so the watcher counts live SSH sessions (via SSH ControlMaster sockets) and pushes the TTL to the 24 h cap while a session is open. When the last session closes, it stops extending and the sandbox pauses ~15 minutes later.

## Install

Requirements: **Node.js 18+**, an **e2b API key** (free at [console.e2b.dev](https://console.e2b.dev) — starts with `e2b_`), and `websocat` on your PATH (`cargo install websocat`, `brew install websocat`, or grab the static binary from [websocat releases](https://github.com/vi/websocat/releases)).

```bash
git clone https://github.com/iotserver24/sbx-e2b.git
cd sbx-e2b
npm install
export E2B_API_KEY=e2b_...

# one-time: build the template(s) you want in e2b's cloud (~1 min each)
node build-all.mjs              # all three flavors
node build-all.mjs arch         # just one

# make the CLI available everywhere
mkdir -p ~/.local/bin
ln -sf "$PWD/sbx" ~/.local/bin/sbx
```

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
```

### The 15-minute inactivity pause

Start the keep-alive watcher once per session (or from your shell rc):

```bash
nohup sbx watch --all > /tmp/sbx-watch.log 2>&1 &
```

While an SSH session is open, the sandbox stays up. Log out and the countdown begins; 15 minutes later e2b pauses it. The next `sbx on` / `sbx ssh` / SDK request restores it **exactly** as you left it — files, processes, logins, everything.

### Flavors

| Flavor | Template name | OS |
|---|---|---|
| `ubuntu` (default) | `sbx-ssh-15c16g` | Ubuntu 25.04 |
| `fedora` | `sbx-ssh-fedora-15c16g` | Fedora 43 |
| `arch` | `sbx-ssh-arch-15c16g` | Arch Linux |

Each flavor keeps its own sandbox and state file (`.sbx-state-<flavor>.json`), so several can run at once.

## Notes

- e2b's API only accepts CPU counts of 1 or an even number, so the "15 cores" request is satisfied with **16 vCPUs**. Memory is exactly 16 GB.
- Continuous runtime is capped by your e2b plan (24 h Pro / 1 h Hobby) — the watcher's TTL extension respects that cap. Pause/resume resets the window, so you can keep a sandbox for as long as you want.
- Paused sandboxes are kept by e2b indefinitely until you `sbx off`.
- The default SSH credentials are root with a generated keypair (`keys/id_ed25519`, injected automatically on `on`/`ssh`); a root password fallback (`password`) also exists in the image.
