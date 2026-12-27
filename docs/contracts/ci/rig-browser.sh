#!/bin/bash
# Once, after rig-setup.sh and after the first commit has arrived in home/ci/hub.git:   ./rig.sh bash ci/rig-browser.sh <commit>
# Fetches the browser that belongs to the repo's own Playwright, into home/ only.
set -e; cd ~/ci; export PATH=$PWD/bun139/bin:$PATH
[ -e trees/quick ] || git -C hub.git worktree add -q --detach ~/ci/trees/quick "$1"
cd trees/quick; bun install --frozen-lockfile 2>&1 | tail -2
bunx playwright install chromium chromium-headless-shell ffmpeg 2>&1 | grep -v '%' | tail -4
HS=$(ls -d ~/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell)
printf '#!/bin/bash\nexec %s "$@"\n' "$HS" > ~/ci/bin-shell/chromium; chmod +x ~/ci/bin-shell/chromium; ~/ci/bin-shell/chromium --version
echo "seen from inside: /home = $(ls /home | tr '\n' ' '); other disks = $(ls /media /mnt 2>/dev/null | wc -l); programs = $(ps -e --no-headers | wc -l); ssh keys = $(ls ~/.ssh 2>/dev/null | wc -l)"
