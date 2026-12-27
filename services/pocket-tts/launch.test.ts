import { test, expect } from "bun:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { connectPrivate } from "../../apps/web/lib/server/ops/read-aloud/connect";
import { validate } from "./launch";

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "voice-"));
  const assets = ["runtime", "weights", "caro_davy", "peter_yearsley"].map((name, i) => {
    const file = name + ".mjs";
    const data = i
      ? name
      : `export default async function load({weights}) {
 await new Promise(resolve=>setTimeout(resolve,10));
 if(!weights) throw Error();
 return async function*({voice,text},signal) {
   if(text==="Cleanup.") {
     try {while(!signal.aborted) yield new Uint8Array(48000)}
     finally {await new Promise(r=>setTimeout(r,60));throw Error("cleanup")}
   }
   yield new Uint8Array(1920).fill(1);
   if(text==="Fault.") {await new Promise(r=>setTimeout(r,25));throw Error("fixture")}
   if(voice==="one") {
     if(!signal.aborted) await new Promise(r=>signal.addEventListener("abort",r));
   } else {
     await new Promise(r=>setTimeout(r,150));
     yield new Uint8Array(1920).fill(2);
   }
 }
}`;
    writeFileSync(join(dir, file), data);
    return {
      name,
      file,
      revision: "a".repeat(40),
      sha256: createHash("sha256").update(data).digest("hex"),
      license: ["MIT", "CC-BY-4.0", "CC0-1.0", "CC0-1.0"][i],
    };
  });
  const manifest = { model: "kyutai/pocket-tts-without-voice-cloning", assets };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
  return { dir, manifest };
}

test("launch refuses incomplete, modified or unlicensed assets", async () => {
  const { dir, manifest } = fixture();
  const assets = manifest.assets;
  for (const changed of [
    { model: "other" },
    { assets: assets.slice(0, 3) },
    ...["name", "license", "revision", "sha256", "file"].map((k) => ({
      assets: [{ ...assets[0], [k]: k === "sha256" ? "b".repeat(64) : "" }, ...assets.slice(1)],
    })),
  ])
    await expect(validate(dir, { ...manifest, ...changed })).rejects.toThrow();
});

test("separate worker survives A stopping while B completes and accepts more work", async () => {
  const { dir } = fixture();
  const path = join(dir, "worker.sock");
  const web = spawn("taskset", ["-c", "0", "cat"]);
  const child = spawn(
    "taskset",
    ["-c", "1", process.execPath, join(import.meta.dir, "launch.ts"), dir, path, String(web.pid)],
    { stdio: ["ignore", "pipe", "inherit"] }
  );
  try {
    await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => {
        throw Error("Worker exited");
      }),
    ]);
    const open = connectPrivate(path);
    const a = new AbortController();
    const left = (await open({ voice: "one", text: "First." }, a.signal))!.getReader();
    expect((await left.read()).value?.length).toBe(1920);
    const right = (await open(
      { voice: "two", text: "Second." },
      AbortSignal.timeout(2000)
    ))!.getReader();
    expect((await right.read()).value?.[0]).toBe(1);
    a.abort();
    expect((await right.read()).value?.[0]).toBe(2);
    expect((await right.read()).done).toBe(true);
    const stop = new AbortController();
    const broken = (await open({ voice: "one", text: "Cleanup." }, stop.signal))!.getReader();
    expect((await broken.read()).value?.length).toBeGreaterThan(0);
    const other = await open({ voice: "two", text: "Continue." }, AbortSignal.timeout(2000));
    stop.abort();
    const retry = await open({ voice: "two", text: "Restart." }, AbortSignal.timeout(2000));
    expect((await new Response(other).arrayBuffer()).byteLength).toBe(3840);
    expect((await new Response(retry).arrayBuffer()).byteLength).toBe(3840);
    const fault = await open({ voice: "two", text: "Fault." }, AbortSignal.timeout(1000));
    await expect(new Response(fault).arrayBuffer()).rejects.toThrow();
    const last = await open({ voice: "two", text: "Again." }, AbortSignal.timeout(2000));
    expect((await new Response(last).arrayBuffer()).byteLength).toBe(3840);
    expect(child.exitCode).toBeNull();
  } finally {
    child.kill();
    web.stdin.end();
  }
});
