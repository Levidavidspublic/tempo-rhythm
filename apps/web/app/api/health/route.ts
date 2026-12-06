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
    },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}
