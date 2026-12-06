"""Keep Playwright storageState reusable by workers without writing a credential to disk."""
import fcntl
import os
import subprocess
import sys


def main():
    descriptor = os.memfd_create("tempo-preview-session", os.MFD_CLOEXEC | os.MFD_ALLOW_SEALING)
    with os.fdopen(descriptor, "wb") as handle:
        os.fchmod(descriptor, 0o600)
        payload = sys.stdin.buffer.read()
        handle.write(payload)
        handle.flush()
        del payload
        handle.seek(0)
        seals = fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL
        fcntl.fcntl(descriptor, fcntl.F_ADD_SEALS, seals)
        env = {**os.environ, "TEMPO_E2E_STORAGE_STATE": f"/proc/{os.getpid()}/fd/{descriptor}"}
        return subprocess.run(sys.argv[1:], env=env, timeout=240, check=False).returncode


if __name__ == "__main__":
    sys.exit(main())
