#!/usr/bin/env bash
# ../heavy bash tests/integration/account-recovery-local.sh
# Reuse the private cluster and EXIT trap through the last browser check.
set -euo pipefail
source tests/integration/connected-accounts-local.sh
TEMPO_ACCOUNTS_TEST_SOCKET="$dir" bun test tests/unit/account-recovery.test.ts
bun test tests/unit/connected-accounts.test.ts
