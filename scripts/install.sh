#!/usr/bin/env bash
# ANTICODEX CLI & SDK installer for macOS and Linux
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/ThaddeusHackz/ANTICODEX/main/scripts/install.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/ThaddeusHackz/ANTICODEX/main/scripts/install.sh | bash -s -- --sdk
set -euo pipefail

SDK=0
VERSION="latest"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --sdk) SDK=1; shift ;;
    --version) VERSION="${2:-latest}"; shift 2 ;;
    --version=*) VERSION="${1#--version=}"; shift ;;
    *) shift ;;
  esac
done

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 20+ is required. Install from https://nodejs.org and re-run." >&2
  exit 1
fi
MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$MAJOR" -lt 20 ]; then
  echo "Error: Node.js 20+ is required (found Node $MAJOR)." >&2
  exit 1
fi

REPO="ThaddeusHackz/ANTICODEX"
if [ "$VERSION" = "latest" ]; then
  API="https://api.github.com/repos/$REPO/releases/latest"
else
  API="https://api.github.com/repos/$REPO/releases/tags/v${VERSION#v}"
fi

echo "Checking $REPO release ($VERSION)..."
URL=$(curl -fsSL -H "User-Agent: ANTICODEX-Installer" "$API" | node -e "
  const d = JSON.parse(require('fs').readFileSync(0,'utf8'));
  const re = ${SDK} ? /^anticodex-sdk-.*\.tgz$/ : /^anticodex-[0-9].*\.tgz$/;
  const a = (d.assets || []).find((x) => re.test(x.name));
  if (!a) process.exit(1);
  console.log(a.browser_download_url + '|' + a.name);
")
DL_URL="${URL%%|*}"
FILE="${URL##*|}"
TMP="/tmp/$FILE"
trap 'rm -f "$TMP"' EXIT

echo "Downloading $FILE..."
curl -fsSL "$DL_URL" -o "$TMP"

if [ "$SDK" -eq 1 ]; then
  echo "Installing @anticodex/sdk into $(pwd)..."
  npm install "$TMP"
  echo "Installed @anticodex/sdk. Import with: import { createClient } from '@anticodex/sdk';"
else
  echo "Installing anticodex CLI globally..."
  npm install -g "$TMP"
  echo "Installed ANTICODEX CLI v$(anticodex --version)."
  echo "Next: run 'anticodex serve' to start the local bridge, or 'anticodex grok' to chat."
fi
