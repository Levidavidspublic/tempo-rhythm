import * as Bun from "bun";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";

export async function serveStudy(port = 0) {
  const web = "apps/web";
  const bundle = await Bun.build({
    entrypoints: [`${import.meta.dir}/InkStudy.tsx`],
    target: "browser",
    minify: true,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const script = await bundle.outputs[0].text();
  // Tailwind resolves a separate patch of PostCSS 8 with incompatible recursive types.
  const plugin = tailwind({ base: web }) as unknown as postcss.AcceptedPlugin;
  const { css } = await postcss([plugin]).process(
    '@import "./app/globals.css"; @import "@tempo/ui/theme/tempo-flow-tokens.css"; @import "./components/flow/flow.css";',
    { from: `${web}/study.css` }
  );
  const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ink on paper</title><style>${css}</style><body><div id="root"></div>
<script src="/study.js"></script></body></html>`;
  const assets = new Set([
    "/components/flow/art/fibre.svg",
    "/components/flow/art/paper.svg",
    "/components/flow/art/mountains.svg",
    "/fonts/source-sans-3/SourceSans3-latin.woff2",
    "/fonts/frank-ruhl-libre/FrankRuhlLibre-latin.woff2",
  ]);
  return Bun.serve({
    hostname: "127.0.0.1",
    port,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/") return new Response(html, { headers: { "Content-Type": "text/html" } });
      if (path === "/study.js")
        return new Response(script, { headers: { "Content-Type": "text/javascript" } });
      if (assets.has(path)) return new Response(Bun.file(web + path));
      return new Response(null, { status: 404 });
    },
  });
}

if (import.meta.main && process.argv.includes("--serve")) {
  const server = await serveStudy(Number(process.env.TEMPO_WALK_WEB_PORT ?? 3105));
  process.stdout.write(`${server.url} · ?night · ?baseline · ?still\n`);
}
