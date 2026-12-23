#!/bin/sh
set -eu

# Resolve the repository from this script's location, so the launch agent does
# not depend on its working directory or on VS Code/Terminal being open.
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
LOG_DIR="$HOME/Library/Logs/TALPX-Monitor-sync"
mkdir -p "$LOG_DIR"

exec >>"$LOG_DIR/sync.log" 2>&1
printf '\n[%s] Starting main-branch sync\n' "$(date '+%Y-%m-%d %H:%M:%S %Z')"

# Do not overwrite local work. A failed switch/pull is recorded and retried on
# the next scheduled run.
git -C "$REPO_ROOT" switch main
git -C "$REPO_ROOT" pull --ff-only origin main
printf '[%s] Sync complete\n' "$(date '+%Y-%m-%d %H:%M:%S %Z')"
