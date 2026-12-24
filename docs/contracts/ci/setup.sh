#!/bin/bash
# Run once on a new, clean Ubuntu machine: boat type large, NO environment (so no sign-ins and no keys reach it).
#   setup.sh "<public key of the build machine>"
# Afterwards copy run.sh and stop-all.sh to ~/ci. The browser is installed from the repo itself, see the end.
set -eu; KEY=${1:?public key}
mkdir -p ~/.ssh ~/ci/bin-shell ~/ci/runs ~/ci/trees; chmod 700 ~/.ssh
grep -qF "$KEY" ~/.ssh/authorized_keys 2>/dev/null || echo "$KEY" >> ~/.ssh/authorized_keys; chmod 600 ~/.ssh/authorized_keys
sudo apt-get update -qq; sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq postgresql-16 rsync unzip git
sudo systemctl disable --now postgresql || true          # the checks start their own throwaway databases
[ -x ~/ci/bun139/bin/bun ] || curl -fsSL https://bun.sh/install | BUN_INSTALL=$HOME/ci/bun139 bash -s bun-v1.3.9
[ -d ~/ci/hub.git ] || git init -q --bare ~/ci/hub.git
git config --global --get-all safe.directory | grep -qx '*' || git config --global --add safe.directory '*'
for v in ANTHROPIC_API_KEY OPENAI_API_KEY MISTRAL_API_KEY GITHUB_TOKEN GH_TOKEN; do [ -z "${!v:-}" ] || { echo "$v is SET here: this machine must hold no keys"; exit 1; }; done
ls ~/.claude/.credentials.json ~/.codex/auth.json 2>/dev/null && { echo "a sign-in is on this machine: it must hold none"; exit 1; }
echo "SETUP DONE. After the first commit has arrived and is installed, in ~/ci/trees/<any>:"
echo '  bunx playwright install --with-deps chromium chromium-headless-shell ffmpeg'
echo '  printf "#!/bin/bash\nexec %s \"\$@\"\n" "$(ls -d ~/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell)" > ~/ci/bin-shell/chromium; chmod +x ~/ci/bin-shell/chromium'
