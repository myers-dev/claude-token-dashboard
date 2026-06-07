#!/usr/bin/env bash
# Install the Claude Token Dashboard as a macOS LaunchAgent so it auto-starts at
# login, restarts on crash, and comes back after every reboot.
#
#   ./scripts/install-service.sh          # install on default port 4317
#   PORT=5000 ./scripts/install-service.sh
#
set -euo pipefail

LABEL="com.claude.token-dashboard"
PORT="${PORT:-4317}"
# HOST=127.0.0.1 → localhost only (default, private).
# HOST=0.0.0.0   → reachable from other devices on your LAN (e.g. your phone).
HOST="${HOST:-127.0.0.1}"

# Resolve paths relative to this script so it works from anywhere.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
SERVER="$PROJECT_DIR/src/server.js"
TEMPLATE="$SCRIPT_DIR/$LABEL.plist"

# Prefer the stable Homebrew symlink; fall back to whatever node is on PATH.
NODE_BIN="$(command -v node || true)"
if [ -x /opt/homebrew/bin/node ]; then NODE_BIN=/opt/homebrew/bin/node
elif [ -x /usr/local/bin/node ]; then NODE_BIN=/usr/local/bin/node
fi
if [ -z "$NODE_BIN" ]; then echo "ERROR: node not found on PATH." >&2; exit 1; fi

LA_DIR="$HOME/Library/LaunchAgents"
PLIST="$LA_DIR/$LABEL.plist"
LOG="$HOME/Library/Logs/$LABEL.log"
mkdir -p "$LA_DIR" "$HOME/Library/Logs"

echo "node:    $NODE_BIN"
echo "server:  $SERVER"
echo "host:    $HOST"
echo "port:    $PORT"
echo "plist:   $PLIST"
echo "log:     $LOG"

# Render the template.
sed -e "s|__NODE__|$NODE_BIN|g" \
    -e "s|__SERVER__|$SERVER|g" \
    -e "s|__WORKDIR__|$PROJECT_DIR|g" \
    -e "s|__HOST__|$HOST|g" \
    -e "s|__PORT__|$PORT|g" \
    -e "s|__LOG__|$LOG|g" \
    "$TEMPLATE" > "$PLIST"

DOMAIN="gui/$(id -u)"

# Unload any previous instance, then load fresh (modern + legacy fallbacks).
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
if launchctl bootstrap "$DOMAIN" "$PLIST" 2>/dev/null; then
  echo "loaded via launchctl bootstrap"
else
  launchctl load -w "$PLIST"
  echo "loaded via launchctl load"
fi
launchctl enable "$DOMAIN/$LABEL" 2>/dev/null || true
launchctl kickstart -k "$DOMAIN/$LABEL" 2>/dev/null || true

echo
echo "Installed. The dashboard will be at http://localhost:$PORT and will"
echo "auto-start at login (and after reboot)."
if [ "$HOST" = "0.0.0.0" ]; then
  LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
  echo
  echo "LAN access is ENABLED. On your phone (same Wi-Fi), open:"
  echo "    http://${LAN_IP:-<your-mac-ip>}:$PORT"
  echo "NOTE: anyone on your network can view it (no password)."
  echo "      Re-run with HOST=127.0.0.1 to make it localhost-only again."
fi
echo "Check status:  launchctl print $DOMAIN/$LABEL | grep state"
echo "Tail logs:     tail -f \"$LOG\""
echo "Uninstall:     ./scripts/uninstall-service.sh"
