import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { current } from "./first-words-fixture";

const bundles = new Map<string, string>();

// Compile in a child Bun process. bun test's own Bun.build drops resolveDir on this virtual entry.
function bundle(file: string) {
  const entry = join(import.meta.dir, "../../apps/web/lib", file + ".ts");
  const owner = file === "server/ops/chat" ? "u" : file === "server/ops/flow/pages" ? "owner" : null;
  const fixture = owner ? join(entry, "..", "word-account.ts") : "";
  const receipt = owner ? current(owner) : null;
  const script = `
    const entry = ${JSON.stringify(entry)};
    const owner = ${JSON.stringify(owner)};
    const fixture = ${JSON.stringify(fixture)};
    const receipt = ${JSON.stringify(receipt)};
    const built = await Bun.build({
      entrypoints: [owner ? fixture : entry],
      files: owner ? { [fixture]: \`
        import { firstWordsStore } from "${file === "server/ops/chat" ? "../first-words" : "../../first-words"}";
        const receipt = \${JSON.stringify(receipt)};
        firstWordsStore.read = async u => u === receipt.owner ? receipt : {};
        export * from \${JSON.stringify(entry)};
      \` } : undefined,
      target: "node", format: "cjs",
      plugins: [{
        name: "module folder",
        setup(build) {
          build.onLoad({ filter: /.*/ }, async ({ path }) => {
            if (owner && path.endsWith("word-account.ts")) {
              return {
                contents: \`
                  import { firstWordsStore } from "${file === "server/ops/chat" ? "../first-words" : "../../first-words"}";
                  const receipt = \${JSON.stringify(receipt)};
                  firstWordsStore.read = async u => u === receipt.owner ? receipt : {};
                  export * from \${JSON.stringify(entry)};
                \`,
                loader: "ts",
                resolveDir: ${JSON.stringify(join(entry, ".."))},
              };
            }
            if (!path.includes("/apps/web/") || !/\\.[cm]?[jt]sx?$/.test(path)) return;
            return {
              contents: await Bun.file(path).text(),
              loader: path.endsWith("tsx") ? "tsx" : path.endsWith("ts") ? "ts" : "js",
              resolveDir: path.slice(0, path.lastIndexOf("/")),
            };
          });
        },
      }],
    });
    if (!built.success) {
      console.error(built.logs.map(String).join("\\n"));
      process.exit(1);
    }
    process.stdout.write(await built.outputs[0].text());
  `;
  const result = spawnSync(process.execPath, ["-e", script], { encoding: "utf8", maxBuffer: 50_000_000 });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || "bundle failed");
  return result.stdout;
}

// Compile in memory. Measure only the call in a fresh Node process for each sample.
export async function timing(file: string, operation: string, short = false, label = "") {
  let source = bundles.get(file);
  if (!source) {
    source = bundle(file);
    bundles.set(file, source);
  }
  let sample = 0;
  return (unit: string, size: number, prefix = "") => {
    test(`${file} reads ${size} characters${label}, sample ${++sample}`, () => {
      const result = spawnSync("node", ["--no-deprecation", "--input-type=commonjs"], {
        encoding: "utf8", timeout: short ? 4000 : 5000, killSignal: "SIGKILL",
        env: { PATH: process.env.PATH, AI_PROVIDER: "fake", NODE_ENV: "test" },
        input: source + `
          (async (lib) => {
            const unit = ${JSON.stringify(unit)};
            const prefix = ${JSON.stringify(prefix)};
            const size = ${size} - prefix.length;
            let s = "";
            if (unit.includes("{n}")) {
              const parts = [];
              for (let length = 0; length < size;) {
                const part = unit.replaceAll("{n}", String(parts.length + 1));
                parts.push(part);
                length += part.length;
              }
              s = parts.join("").slice(0, size);
            } else {
              s = unit.repeat(Math.ceil(size / unit.length)).slice(0, size);
            }
            s = prefix + s;
            if (s.length !== ${size}) throw Error("Unexpected sample length");
            let best = Infinity;
            for (let i = 0; i < 3 && best >= 200; i++) {
              const start = process.cpuUsage();
              ${operation};
              const cpu = process.cpuUsage(start);
              best = Math.min(best, (cpu.user + cpu.system) / 1000);
              if (best > 600) break;
            }
            console.log(best);
          })(module.exports);
        `,
      });
      expect(result.error).toBeUndefined();
      expect(result.status).toBe(0);
      const ms = Number.parseFloat(result.stdout);
      console.log(`CPU ${ms} ms`);
      expect(ms).toBeLessThan(200);
    }, short ? 8000 : 9000);
  };
}
