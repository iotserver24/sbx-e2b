# sbx installer for Windows (PowerShell) — installs the CLI from this repo.
# Usage:  irm https://raw.githubusercontent.com/iotserver24/sbx-e2b/main/install.ps1 | iex
$ErrorActionPreference = 'Stop'

$Repo = 'iotserver24/sbx-e2b'
$InstallDir = if ($env:SBX_INSTALL_DIR) { $env:SBX_INSTALL_DIR } else { "$env:USERPROFILE\.sbx-e2b" }
$BinDir = if ($env:SBX_BIN_DIR) { $env:SBX_BIN_DIR } else { "$env:USERPROFILE\bin" }

Write-Host "Installing sbx (e2b sandbox CLI)..."

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "ERROR: Node.js 18+ is required - install from https://nodejs.org" -ForegroundColor Red
    exit 1
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host "ERROR: git is required - install from https://git-scm.com" -ForegroundColor Red
    exit 1
}

if (Test-Path "$InstallDir\.git") {
    git -C $InstallDir pull --ff-only -q 2>$null
} else {
    git clone -q "https://github.com/$Repo.git" $InstallDir
}

Push-Location $InstallDir
npm install --omit=dev --silent
Pop-Location

# Websocat (SSH transport). Prefer winget; fall back to a manual notice.
if (-not (Get-Command websocat -ErrorAction SilentlyContinue)) {
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        Write-Host "Installing websocat via winget..."
        winget install --id vi.websocat -e --accept-source-agreements --accept-package-agreements 2>$null
    }
    if (-not (Get-Command websocat -ErrorAction SilentlyContinue)) {
        Write-Host "NOTE: install websocat manually: https://github.com/vi/websocat/releases (put websocat.exe on PATH)"
    }
}

New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
$Wrapper = @"
@echo off
node "$InstallDir\sbxctl.mjs" %*
"@
Set-Content -Path "$BinDir\sbx.cmd" -Value $Wrapper -Encoding Ascii

# Add BinDir to the user PATH if missing.
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if (($userPath -split ';') -notcontains $BinDir) {
    [Environment]::SetEnvironmentVariable('Path', "$userPath;$BinDir", 'User')
    Write-Host "Added $BinDir to your PATH (open a new terminal to pick it up)."
}

Write-Host ""
Write-Host "Installed. Next steps:"
Write-Host "  1. Get an API key: https://console.e2b.dev  (starts with e2b_)"
Write-Host '  2. setx E2B_API_KEY "e2b_..."   (new terminals only)'
Write-Host "  3. sbx on                       # start the sandbox (Ubuntu by default)"
Write-Host "  4. sbx ssh                      # log in as root"
