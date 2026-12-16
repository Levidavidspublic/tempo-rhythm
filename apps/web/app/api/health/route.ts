import { getSurface } from "@/lib/surface";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(): Response {
  const revision = process.env.TEMPO_BUILD_REVISION || null;
  const localProviderCommit =
    process.env.NODE_ENV !== "production"
      ? process.env.VERCEL_GIT_COMMIT_SHA?.match(/^[0-9a-f]{7,40}$/)?.[0]
      : undefined;
  return Response.json(
    {
      ok: true,
      service: "tempo-web",
      proof: "P-CLAUDE",
      commit: (revision ?? localProviderCommit)?.slice(0, 7) || "local",
      revision,
      // Which surface this deployment serves (lib/surface.ts). The preview smoke test reads it to
      // pick the contract it checks; it is the same value the proxy uses, and no secret.
      surface: getSurface(),
    },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}
