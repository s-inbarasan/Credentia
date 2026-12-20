#!/usr/bin/env sh
# Credentia Local Engine — Planned Linux / macOS Bootstrapper
# Usage: curl -fsSL https://credentia-hq.vercel.app/engine.sh | sh
#
# Security guarantees:
# - Never uses sudo / root privileges.
# - Never silently installs Node.js, Python, Docker, or system packages.
# - Verifies SHA-256 checksum strictly before executing; deletes tampered files.
# - Runs in foreground with an ephemeral 256-bit Bearer token; Ctrl+C stops cleanly.

set -eu

PORT="${CREDENTIA_ENGINE_PORT:-47821}"
MANIFEST_URL="${CREDENTIA_MANIFEST_URL:-https://credentia-hq.vercel.app/engine-manifest.json}"
WORKSPACE="${CREDENTIA_WORKSPACE:-$(pwd)}"
INSTALL_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/credentia/engine"

OS_RAW="$(uname -s | tr '[:upper:]' '[:lower:]')"
ARCH_RAW="$(uname -m | tr '[:upper:]' '[:lower:]')"

case "$OS_RAW" in
  linux) OS_KEY="linux" ;;
  darwin) OS_KEY="darwin" ;;
  *) echo "Unsupported OS: $OS_RAW" >&2; exit 1 ;;
esac

case "$ARCH_RAW" in
  x86_64|amd64) ARCH_KEY="x64" ;;
  arm64|aarch64) ARCH_KEY="arm64" ;;
  *) echo "Unsupported architecture: $ARCH_RAW" >&2; exit 1 ;;
esac

PLATFORM_KEY="${OS_KEY}-${ARCH_KEY}"
echo "=============================================================="
echo "  Credentia Local Engine — Zero-Config Launcher ($PLATFORM_KEY)"
echo "=============================================================="

if [ "$(id -u)" -eq 0 ]; then
  echo "  [Note] Running as root. Standard user mode is recommended." >&2
fi

MANIFEST_JSON="$(curl -fsSL --proto '=https' --tlsv1.2 "$MANIFEST_URL")"

if command -v python3 >/dev/null 2>&1; then
  PARSED="$(printf '%s' "$MANIFEST_JSON" | python3 -c '
import json, sys
m = json.load(sys.stdin)
e = (m.get("platforms") or {}).get(sys.argv[1]) or {}
print("\t".join([
  str(bool(e.get("published"))).lower(),
  str(e.get("url") or ""),
  str(e.get("sha256") or ""),
  str(e.get("filename") or ""),
  str(m.get("status") or ""),
]))
' "$PLATFORM_KEY")"
else
  echo "  [Info] Install python3 or check $MANIFEST_URL to inspect release status." >&2
  exit 1
fi

PUBLISHED="$(printf '%s' "$PARSED" | cut -f1)"
DL_URL="$(printf '%s' "$PARSED" | cut -f2)"
EXPECTED_SHA="$(printf '%s' "$PARSED" | cut -f3 | tr '[:upper:]' '[:lower:]')"
FILENAME="$(printf '%s' "$PARSED" | cut -f4)"
STATUS="$(printf '%s' "$PARSED" | cut -f5)"

if [ "$PUBLISHED" != "true" ] || [ -z "$DL_URL" ] || [ -z "$EXPECTED_SHA" ]; then
  echo ""
  echo "  [Info] No prebuilt $PLATFORM_KEY binary is published yet (status: $STATUS)."
  echo "  Credentia never runs unverified binaries or silently installs runtimes."
  echo "  Publish official binaries via .github/workflows/release-engine.yml."
  echo "  For local development with Node.js 22+: node engine/server.ts --ephemeral-token"
  echo ""
  exit 0
fi

case "$DL_URL" in
  https://credentia-hq.vercel.app/*|https://github.com/*|https://objects.githubusercontent.com/*|https://release-assets.githubusercontent.com/*) ;;
  *) echo "Blocked untrusted download host: $DL_URL" >&2; exit 1 ;;
esac

mkdir -p "$INSTALL_DIR"
BIN_PATH="$INSTALL_DIR/$FILENAME"
TMP_PATH="$BIN_PATH.download"

calc_sha() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print tolower($1)}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print tolower($1)}'
  else
    echo "Neither sha256sum nor shasum found; refusing unverified execution." >&2
    exit 1
  fi
}

NEEDS_DL=1
if [ -f "$BIN_PATH" ]; then
  CUR_SHA="$(calc_sha "$BIN_PATH")"
  if [ "$CUR_SHA" = "$EXPECTED_SHA" ]; then
    echo "  Verified cached binary (SHA-256 match)."
    NEEDS_DL=0
  fi
fi

if [ "$NEEDS_DL" -eq 1 ]; then
  echo "  Downloading $FILENAME..."
  curl -fsSL --proto '=https' --tlsv1.2 "$DL_URL" -o "$TMP_PATH"
  ACTUAL_SHA="$(calc_sha "$TMP_PATH")"
  if [ "$ACTUAL_SHA" != "$EXPECTED_SHA" ]; then
    rm -f "$TMP_PATH"
    echo "  SHA-256 VERIFICATION FAILED! Expected $EXPECTED_SHA, got $ACTUAL_SHA. Deleted." >&2
    exit 1
  fi
  chmod 755 "$TMP_PATH"
  mv "$TMP_PATH" "$BIN_PATH"
  echo "  SHA-256 verified OK."
fi

trap 'echo ""; echo "Stopping Credentia Local Engine..."; exit 0' INT TERM
exec "$BIN_PATH" --port "$PORT" --workspace "$WORKSPACE" --ephemeral-token
