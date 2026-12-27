import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

// Compile in memory. Measure only the call in a fresh Node process for each sample.
export async function timing(file: string, operation: string) {
  const built = await Bun.build({
    entrypoints: [join(import.meta.dir, "../../apps/web/lib", file + ".ts")],
    target: "node", format: "cjs",
  });
  const source = await built.outputs[0].text();
  let sample = 0;
  return (unit: string, size: number) => {
    test(`${file} reads ${size} characters, sample ${++sample}`, () => {
      const result = spawnSync("node", ["--no-deprecation", "--input-type=commonjs"], {
        encoding: "utf8", timeout: 5000, killSignal: "SIGKILL",
        env: { AI_PROVIDER: "fake", NODE_ENV: "test" },
        input: source + `
          (async (lib) => {
            const unit = ${JSON.stringify(unit)};
            const size = ${size};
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
    }, 9000);
  };
}
