import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

function closed() {
  return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
}

export async function GET(request: NextRequest) {
  if (
    process.env.NEXT_PUBLIC_TEMPO_PART_SWITCHBOARD !== "1" ||
    process.env.NEXT_PUBLIC_TEMPO_PART_OWNER !== "1" ||
    process.env.TEMPO_SWITCHBOARD_OWNER_ID !== process.env.TEMPO_OWNER_ID
  )
    return closed();
  const { POST } = await import("../api/owner/route");
  const data = await POST.read(request.headers);
  if (!data) return closed();

  const htmlText = (value: string) =>
    value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const row = (name: string, value: string | number) =>
    `<div><dt>${htmlText(name)}</dt><dd>${htmlText(String(value))}</dd></div>`;
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Switchboard</title>
<style>
:root{color-scheme:light dark;font:100%/1.6 system-ui}
main{max-width:56rem;margin:auto;padding:1rem;overflow-wrap:anywhere}
nav,div{display:flex;gap:1rem}nav{flex-wrap:wrap}
div{justify-content:space-between;padding-block:.6rem;border-bottom:1px solid GrayText}
dd{margin:0;font-weight:600}
</style></head><body><main>
<h1>Switchboard</h1>
<nav aria-label="Sections"><a href="#parts">Parts</a><a href="#missing">Missing settings</a></nav>
<h2>Build and activity</h2><dl>${row("Version", data.version)}${row("Commit", data.commit ?? "missing")}
${Object.entries(data.counts)
  .map(([name, count]) => row(name, count))
  .join("")}</dl>
<h2 id="parts" tabindex="-1">Parts</h2><dl>${data.parts.map((part) => row(part.name, part.on ? "on" : "off")).join("")}</dl>
<h2 id="missing" tabindex="-1">Missing settings</h2>
${data.missing.length ? `<dl>${data.missing.map((name) => row(name, "missing")).join("")}</dl>` : "<p>None</p>"}
</main></body></html>`,
    {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "private, no-store",
        "content-security-policy":
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      },
    }
  );
}

export { closed as POST, closed as PUT, closed as PATCH, closed as DELETE, closed as OPTIONS };
