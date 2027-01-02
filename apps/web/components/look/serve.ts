// Builds a fixture page with the real styles of the app, in the order the pages load them, and serves it on this
// machine only. For tests and pictures. `bun components/look/serve.ts` in apps/web opens the bench.
import { file as open, serve, spawnSync } from "bun";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

const web = join(import.meta.dir, "../..");
const read = (file: string) => readFileSync(file, "utf8");
const types: Record<string, string> = { woff2: "font/woff2", webp: "image/webp", svg: "image/svg+xml", js: "text/javascript", css: "text/css" };
/** The plain files of a style sheet, each with its own addresses made absolute for this little server. */
function sheet(file: string): string {
  return read(file)
    .replace(/@import "(\.[^"]+)";/g, (_, path) => sheet(join(dirname(file), path)))
    .replace(/url\((["']?)(\.[^"')]+)\1\)/g, (_, _quote, path) => `url("/file?${encodeURIComponent(join(dirname(file), path))}")`);
}
let tailwind: Promise<string> | undefined;
function app() {
  tailwind ??= (async () => {
    const load = createRequire(join(web, "package.json"));
    const from = join(web, "app/globals.css");
    return (await load("postcss")([load("@tailwindcss/postcss")({ base: web })]).process(read(from), { from })).css
      .replace(/url\((["']?)(\.[^"')]+)\1\)/g, (_: string, _quote: string, path: string) => `url("/file?${encodeURIComponent(join(dirname(from), path))}")`);
  })();
  return tailwind;
}

/** `parts` are the switches that are on, without their common beginning. */
export async function serveFixture(fixture: string, parts: string[] = [], root = web) {
  const out = mkdtempSync(join(tmpdir(), "look-"));
  const env: Record<string, string> = { NODE_ENV: "production" };
  for (const part of parts) env["NEXT_PUBLIC_TEMPO_PART_" + part] = "1";
  const built = spawnSync([
    process.execPath, "build", fixture, "--target", "browser", "--define", "process.env=" + JSON.stringify(env),
    ...Object.entries(env).flatMap(([name, value]) => ["--define", `process.env.${name}=${JSON.stringify(value)}`]),
    "--production", "--loader", ".svg:file", "--outdir", out,
  ], { env: { ...process.env, NODE_ENV: "production" } });
  if (!built.success) throw Error("The fixture does not build: " + built.stderr);
  const name = basename(fixture).replace(/\.tsx$/, "");
  const css = [await app(), sheet(join(root, "../../packages/ui/src/theme/tempo-flow-tokens.css")), read(join(out, name + ".css")),
    sheet(join(root, "components/flow/glass/glass.css")), sheet(join(root, "components/look/look.css"))].join("\n");
  const script = read(join(out, name + ".js"));
  rmSync(out, { recursive: true, force: true });
  const mark = parts.includes("NEWLOOK") ? " data-newlook" : "";
  const page = `<!doctype html><html lang="en" data-look="glass"${mark}><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/look.css"><body><script type="module" src="/app.js"></script></body></html>`;
  const server = serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
    const url = new URL(request.url);
    const send = (body: BodyInit, type: string) => new Response(body, { headers: { "Content-Type": type } });
    if (url.pathname === "/look.css") return send(css, "text/css; charset=utf-8");
    if (url.pathname === "/app.js") return send(script, "text/javascript; charset=utf-8");
    if (url.pathname === "/file") {
      const file = decodeURIComponent(url.search.slice(1));
      if (/^[^?]*\/apps\/web\/(?:fonts|public|components\/flow\/art)\/[^.]+\.(?:woff2|webp|svg)$/.test(file)) return send(open(file), types[file.split(".").pop() ?? ""]);
    }
    if (/^\/ear\/[\w-]+\.(?:js|wasm|pack)$/.test(url.pathname)) return send(open(join(web, "public", url.pathname)), url.pathname.endsWith(".js") ? types.js : "application/octet-stream");
    if (url.pathname.startsWith("/people/")) return send(open(join(web, "public/people", basename(url.pathname))), "image/webp");
    return url.pathname === "/" || !url.pathname.includes(".") ? send(page, "text/html; charset=utf-8") : new Response(null, { status: 404 });
  } });
  return { url: server.url.href, stop: () => server.stop(true) };
}
if (import.meta.main) console.log("The bench: " + (await serveFixture(join(import.meta.dir, "bench.fixture.tsx"), ["NEWLOOK"])).url);
