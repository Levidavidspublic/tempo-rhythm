const NAMES = [
  "TEMPO_SURFACE",
  "NEXT_PUBLIC_DATA_BACKEND",
  "BETA_ALLOWLIST_EMAILS",
  "TEMPO_BETA_OPEN_PAGES",
] as const;

/** Test helper: runs with the beta open, closed or not configured at all, and puts every setting back. */
export async function inBeta(state: "open" | "closed" | "none", run: () => void | Promise<void>) {
  const before = NAMES.map((name) => [name, process.env[name]] as const);
  try {
    for (const name of NAMES) delete process.env[name];
    if (state !== "none") {
      process.env.TEMPO_SURFACE = "invite-beta";
      process.env.NEXT_PUBLIC_DATA_BACKEND = "insforge";
      process.env.BETA_ALLOWLIST_EMAILS = "tester@example.com";
    }
    if (state === "open") process.env.TEMPO_BETA_OPEN_PAGES = "1";
    await run();
  } finally {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}
