// The only persistent data is public model and runtime files. No prompts or account identifiers.
export const shelf = "tempo-smol-135m-q4-v1";
const dist = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/";
const repo = "https://huggingface.co/onnx-community/SmolLM2-135M-Instruct-ONNX/resolve/b8a5c0f183b78c55955a5364f610c36668b5e681/";
type Asset = { name: string; bytes: number; hash?: string };
export const files: Asset[] = [
  { name: "transformers.min.js", bytes: 871803, hash: "SJrp+j3q5O7Sj4O5+UoyNCxjz/2r1WrZkPdtKMhYocI=" },
  { name: "ort-wasm-simd-threaded.jsep.mjs", bytes: 44484, hash: "CPuG7EM8eL+wMsXYSmi46OWo2BJo+jniQxQXmldnpbk=" },
  { name: "ort-wasm-simd-threaded.jsep.wasm", bytes: 21596019, hash: "xGZV6KlK/EUzjUyyuEBHX4jlAS1SRQmRblBQecAL+jk=" },
  { name: "config.json", bytes: 976 },
  { name: "generation_config.json", bytes: 132 },
  { name: "tokenizer_config.json", bytes: 3794 },
  { name: "tokenizer.json", bytes: 3522656 },
  { name: "onnx/model_q4.onnx", bytes: 180581125, hash: "6w1nx+O31A9C1oG18u/0zveJaK/j92yVT5h92HAyeio=" },
];
export const total = files.reduce((sum, file) => sum + file.bytes, 0);
export const key = (name: string) => "/tempo-local-files/" + name;

export async function saved(cache: Cache, list = files) {
  let bytes = 0;
  for (const file of list) if (await cache.match(key(file.name))) bytes += file.bytes;
  return bytes;
}

export async function verify(file: Asset, data: ArrayBuffer) {
  if (data.byteLength !== file.bytes) throw new Error("Incomplete file");
  if (file.hash) {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    if (btoa(String.fromCharCode(...digest)) !== file.hash) throw new Error("Unexpected file");
  }
}

// Pause aborts the current transfer. Resume keeps every completed file, including across reloads.
export async function download(cache: Cache, signal: AbortSignal, progress: (n: number) => void,
  request = fetch, list = files) {
  let done = await saved(cache, list);
  for (const file of list) {
    if (await cache.match(key(file.name))) continue;
    signal.throwIfAborted();
    const base = /\.(js|mjs|wasm)$/.test(file.name) ? dist : repo;
    const response = await request(base + file.name, { credentials: "omit", cache: "no-store",
      referrerPolicy: "no-referrer", signal });
    if (!response.ok || !response.body) throw new Error("Unavailable");
    const reader = response.body.getReader();
    const data = new Uint8Array(file.bytes);
    let at = 0;
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      signal.throwIfAborted();
      data.set(part.value, at);
      at += part.value.length;
      progress(done + at);
    }
    if (at !== file.bytes) throw new Error("Incomplete");
    await verify(file, data.buffer);
    signal.throwIfAborted();
    await cache.put(key(file.name), new Response(data));
    done += at;
  }
}
