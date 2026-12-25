#!/bin/bash
# rig.sh <command...>   runs one command for the checks on a Linux desktop that is also used for other things.
# Everything lives in this one folder. Inside, the command sees the system's programs (read only), its own home (home/) and an empty /tmp.
# It does not see the owner's home, disks, keys, sign-ins or running programs. It stays under a limit of processor and memory, at low priority.
# Only the network is shared, because install needs it.
set -u; R=$(cd "$(dirname "$0")" && pwd); H=$R/home; mkdir -p "$H"
L=(); for l in bin sbin lib lib64; do [ -L /$l ] && L+=(--symlink "$(readlink /$l)" /$l) || { [ -d /$l ] && L+=(--ro-bind /$l /$l); }; done
[ -d /opt/google ] && L+=(--ro-bind /opt/google /opt/google)
[ -d /run/systemd/resolve ] && L+=(--ro-bind /run/systemd/resolve /run/systemd/resolve)
exec systemd-run --user --scope -q --collect ${RIG_UNIT:+--unit=$RIG_UNIT} -p MemoryMax="${RIG_MEM:-18G}" -p MemorySwapMax=0 -p CPUQuota="${RIG_CPU:-1000%}" -p CPUWeight=30 \
  bwrap --unshare-pid --unshare-ipc --unshare-uts --hostname tempo-ci --die-with-parent --new-session --clearenv \
  --ro-bind /usr /usr --ro-bind /etc /etc "${L[@]}" --proc /proc --dev /dev --tmpfs /dev/shm --tmpfs /tmp --tmpfs /home --bind "$H" /home/user --chdir /home/user \
  --setenv HOME /home/user --setenv USER user --setenv LANG C.UTF-8 --setenv PATH /home/user/node/bin:/usr/bin:/bin \
  --setenv CI_PG_BIN /home/user/pg/usr/lib/postgresql/16/bin --setenv LD_LIBRARY_PATH /home/user/pg/usr/lib/x86_64-linux-gnu \
  nice -n 5 "$@"
