# ANTICODEX CLI & SDK installer for Windows PowerShell
# Usage:
#   irm https://raw.githubusercontent.com/ThaddeusHackz/ANTICODEX/main/scripts/install.ps1 | iex
#   & ([scriptblock]::Create((irm https://raw.githubusercontent.com/ThaddeusHackz/ANTICODEX/main/scripts/install.ps1))) -Sdk
param(
  [switch]$Sdk,
  [string]$Version = "latest"
)
$ErrorActionPreference = "Stop"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js 20+ is required. Install it from https://nodejs.org and re-run."
  exit 1
}
$major = [int]((node -p "process.versions.node.split('.')[0]").Trim())
if ($major -lt 20) {
  Write-Error "Node.js 20+ is required (found Node $major). Upgrade from https://nodejs.org."
  exit 1
}

$repo = "ThaddeusHackz/ANTICODEX"
$api = if ($Version -eq "latest") { "https://api.github.com/repos/$repo/releases/latest" } else { "https://api.github.com/repos/$repo/releases/tags/v$($Version.TrimStart('v'))" }
Write-Host "Checking $repo release ($Version)..."
$rel = Invoke-RestMethod -Uri $api -Headers @{ "User-Agent" = "ANTICODEX-Installer" }
$tag = $rel.tag_name.TrimStart('v')
$pattern = if ($Sdk) { "^anticodex-sdk-.*\.tgz$" } else { "^anticodex-[0-9].*\.tgz$" }
$asset = $rel.assets | Where-Object { $_.name -match $pattern } | Select-Object -First 1
if (-not $asset) {
  Write-Error "No matching tarball found in release v$tag."
  exit 1
}

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) $asset.name
Write-Host "Downloading $($asset.name)..."
Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $tmp

if ($Sdk) {
  Write-Host "Installing @anticodex/sdk v$tag into current directory..."
  npm install $tmp
  Write-Host "Installed @anticodex/sdk v$tag. Import with: import { createClient } from '@anticodex/sdk';"
} else {
  Write-Host "Installing anticodex CLI v$tag globally..."
  npm install -g $tmp
  $ver = (anticodex --version)
  Write-Host "Installed ANTICODEX CLI v$ver."
  Write-Host "Next: run 'anticodex serve' to start the local bridge, or 'anticodex grok' to chat."
}
Remove-Item -Force $tmp -ErrorAction SilentlyContinue
