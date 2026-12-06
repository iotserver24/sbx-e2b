#!/usr/bin/env bash
# sbx installer for Linux/macOS — installs the CLI from this repo (or a release tarball).
# Usage:  curl -fsSL https://raw.githubusercontent.com/iotserver24/sbx-e2b/main/install.sh | bash
set -euo pipefail

REPO="iotserver24/sbx-e2b"
INSTALL_DIR="${SBX_INSTALL_DIR:-$HOME/.local/share/sbx-e2b}"
BIN_DIR="${SBX_BIN_DIR:-$HOME/.local/bin}"

say() { printf '%s\n' "$*" >&2; }

command -v node >/dev/null 2>&1 || { say "ERROR: Node.js 18+ is required — install from https://nodejs.org"; exit 1; }
command -v git >/dev/null 2>&1 || { say "ERROR: git is required"; exit 1; }

say "Installing sbx (e2b sandbox CLI)..."
if [ -d "$INSTALL_DIR/.git" ]; then
  git -C "$INSTALL_DIR" pull --ff-only -q
else
  git clone -q "https://github.com/${REPO}.git" "$INSTALL_DIR"
fi

cd "$INSTALL_DIR"
npm install --omit=dev --silent

mkdir -p "$BIN_DIR"
# Wrapper that runs the CLI straight from the checkout.
cat > "$BIN_DIR/sbx" << EOF
#!/usr/bin/env bash
exec node "$INSTALL_DIR/sbxctl.mjs" "\$@"
EOF
chmod +x "$BIN_DIR/sbx"

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) say "NOTE: add this to your shell rc:  export PATH=\"$BIN_DIR:\$PATH\"" ;;
esac

say ""
say "Installed. Next steps:"
say "  1. Get an API key: https://console.e2b.dev  (starts with e2b_)"
say "  2. export E2B_API_KEY=e2b_...      # add to your shell rc to keep it"
say "  3. sbx on                          # start the sandbox (Ubuntu by default)"
say "  4. sbx ssh                         # log in as root"
say "     (also needs websocat: cargo/brew install websocat, or see README)"
