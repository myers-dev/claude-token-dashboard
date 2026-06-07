#!/usr/bin/env bash
# Stop and remove the Claude Token Dashboard LaunchAgent.
set -euo pipefail

LABEL="com.claude.token-dashboard"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"

launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || launchctl unload "$PLIST" 2>/dev/null || true
rm -f "$PLIST"
echo "Removed $LABEL. The server is stopped and will not start on next login."
echo "(Logs left at ~/Library/Logs/$LABEL.log — delete manually if you want.)"
