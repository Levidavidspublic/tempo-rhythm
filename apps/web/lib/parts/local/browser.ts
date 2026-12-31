import { files, key, shelf, verify } from "./files";

// A fresh worker for each question. Only verified modules and local data cross the boundary.
// The worker has no network loader. An unexpected file request fails closed.
const source = `
self.onunhandledrejection = event => {
  event.preventDefault();
  self.postMessage(null);
};
self.onmessage = async ({ data: { assets, words } }) => {
  try {
    const binary = new Blob([assets["ort-wasm-simd-threaded.jsep.wasm"]], {type: "application/wasm"});
    const wasmUrl = URL.createObjectURL(binary);
    self.fetch = async (input) => {
      if (String(input) === wasmUrl) return new Response(binary);
      const path = String(input).replace(/^\\/models\\/smol\\//, "");
      return Object.hasOwn(assets, path)
        ? new Response(assets[path])
        : new Response(null, {status: 404});
    };
    const moduleUrl = name => URL.createObjectURL(new Blob([assets[name]], {type: "text/javascript"}));
    const { env, pipeline } = await import(moduleUrl("transformers.min.js"));
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.localModelPath = "/models/";
    env.useBrowserCache = false;
    const wasm = env.backends.onnx.wasm;
    wasm.numThreads = 1;
    // Relative paths cannot resolve against a blob module URL.
    wasm.wasmPaths = { mjs: moduleUrl("ort-wasm-simd-threaded.jsep.mjs"), wasm: wasmUrl };
    const generate = await pipeline("text-generation", "smol", {device:"webgpu", dtype:"q4"});
    const result = await generate([{role:"user", content: words}], {
      max_new_tokens: 96, do_sample: false, return_full_text: false
    });
    const text = result[0].generated_text;
    self.postMessage(typeof text === "string" ? text : text.at(-1)?.content);
  } catch {
    self.postMessage(null);
  }
};`;

export async function askBrowser(words: string, signal: AbortSignal) {
  const cache = await caches.open(shelf);
  const assets: Record<string, ArrayBuffer> = {};
  for (const file of files) {
    signal.throwIfAborted();
    const response = await cache.match(key(file.name));
    if (!response) throw new Error("Missing file");
    const bytes = await response.arrayBuffer();
    await verify(file, bytes);
    assets[file.name] = bytes;
  }
  signal.throwIfAborted();
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let worker: Worker | undefined;
  let stop: () => void = () => {};
  try {
    const engine = new Worker(url, { type: "module" });
    worker = engine;
    return await new Promise<string>((resolve, reject) => {
      stop = () => reject(signal.reason);
      signal.addEventListener("abort", stop);
      timeout = setTimeout(() => reject(new Error("No answer")), 90000);
      engine.onerror = () => reject(new Error("Cannot start"));
      engine.onmessage = ({ data }) => {
        if (typeof data === "string" && data.trim()) resolve(data);
        else reject(new Error("No answer"));
      };
      engine.postMessage({ assets, words }, Object.values(assets));
    });
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", stop);
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}
