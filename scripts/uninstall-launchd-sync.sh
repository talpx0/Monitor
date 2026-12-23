#!/bin/sh
set -eu
LABEL='com.talpx.monitor.sync-main'
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"

if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
  launchctl bootout "$DOMAIN/$LABEL"
fi
rm -f "$PLIST"
printf 'Removed %s\n' "$LABEL"
