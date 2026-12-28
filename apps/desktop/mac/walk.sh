#!/bin/zsh
# Walk the unsigned Mac installer on this machine. No account, no password, no certificate.
# Usage: apps/desktop/mac/walk.sh "/path/to/Tempo Flow-0.0.4-arm64.dmg"
set -euo pipefail
dmg=${1:?installer dmg path}
out=${WALK_OUT:-/tmp/tempo-mac-walk}
mkdir -p "$out"
echo "installer $dmg"
ls -lh "$dmg"
shasum -a 256 "$dmg"
echo "quarantine before open:"
xattr -l "$dmg" || true
echo "steps: install, open, sign-in page, About, offline note, restart, reminder, menu bar, shortcut, quit, uninstall"
echo "record each result in $out"
