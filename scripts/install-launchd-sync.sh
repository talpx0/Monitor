#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
SYNC_SCRIPT="$REPO_ROOT/scripts/sync-main.sh"
LABEL='com.talpx.monitor.sync-main'
AGENT_DIR="$HOME/Library/LaunchAgents"
PLIST="$AGENT_DIR/$LABEL.plist"
DOMAIN="gui/$(id -u)"

mkdir -p "$AGENT_DIR"
cat >"$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/sh</string><string>$SYNC_SCRIPT</string></array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>1800</integer>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/TALPX-Monitor-sync/launchd.out.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/TALPX-Monitor-sync/launchd.err.log</string>
</dict>
</plist>
PLIST_EOF

mkdir -p "$HOME/Library/Logs/TALPX-Monitor-sync"
if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
  launchctl bootout "$DOMAIN/$LABEL"
fi
launchctl bootstrap "$DOMAIN" "$PLIST"
launchctl kickstart -k "$DOMAIN/$LABEL"
printf 'Installed and started %s\nRepo: %s\nAgent: %s\n' "$LABEL" "$REPO_ROOT" "$PLIST"
