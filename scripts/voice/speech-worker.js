// live.py prepends ONNX Runtime Web and the checked model assets. No URLs or user audio as inputs.
const bytes = name => {
  const raw = atob(assets[name]);
  delete assets[name];
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

// Highest-scoring segmentation of the normalized text using the model's SentencePiece unigram table.
const pieces = new Map(assets.vocab.slice(260).map(([piece, score], i) => [piece, { score, id: i + 260 }]));
const longest = Math.max(...[...pieces.keys()].map(s => s.length));
function tokens(line) {
  const text = "▁" + line.normalize("NFKC").trim().replace(/\s+/gu, "▁").replace(/[‘’]/g, "'").replace(/[–—;]/g, ",");
  const best = [{ score: 0, ids: [] }];
  for (let i = 0; i < text.length; i++) {
    for (let j = i + 1; j <= Math.min(i + longest, text.length); j++) {
      const match = pieces.get(text.slice(i, j));
      if (!match && j !== i + 1) continue;
      const score = best[i].score + (match?.score ?? -100);
      if (best[j] && best[j].score >= score) continue;
      const ids = match ? [match.id] : [...new TextEncoder().encode(text[i])].map(b => b + 4);
      best[j] = { score, ids: best[i].ids.concat(ids) };
    }
  }
  return best[text.length].ids;
}

let language, decoder;
const voice = bytes("voice");
const start = 8 + new DataView(voice.buffer).getUint32(0, true);
const header = JSON.parse(new TextDecoder().decode(voice.subarray(8, start)));
const float = (array, shape) => new ort.Tensor("float32", array, shape);
function state(shapes, preset) {
  return Object.fromEntries(shapes.map((shape, i) => {
    const n = shape.reduce((a, b) => a * b, 1);
    const data = preset
      ? new Float32Array(voice.buffer, start + header["transformer.layers." + i + ".self_attn/cache"].data_offsets[0], n)
      : new Float32Array(n);
    return ["state_" + i, shape.length === 1 ? new ort.Tensor("int64", new BigInt64Array(1), shape) : float(data, shape)];
  }));
}
async function run(session, cache, input) {
  const out = await session.run({ ...cache, ...input });
  for (const key of Object.keys(cache)) cache[key] = out["out_" + key];
  return out;
}

// The pointwise head has one sampling step. Each frame has 1,920 samples at 24 kHz.
async function* frames(text) {
  const lm = state(assets.lm, true), dec = state(assets.dec, false);
  let seq = float(new Float32Array(32).fill(NaN), [1, 1, 32]);
  let ids = tokens(text);
  let end = Math.min(320, 25 + Math.ceil(ids.length * 12.5 / 3));
  for (let i = 0; i < end; i++) {
    const noise = Float32Array.from({ length: 32 }, () =>
      Math.sqrt(-0.6 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()));
    const out = await run(language, lm, {
      seq, noise: float(noise, [1, 32]), ids: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
    });
    ids = [];
    if (i >= 6 && out.eos.data[0] > -1) end = Math.min(end, i + 3);
    seq = float(out.latent.data, [1, 1, 32]);
    const { audio } = await run(decoder, dec, { latent: seq });
    if (!audio.data.every(Number.isFinite)) throw Error("No sound");
    yield audio.data;
  }
}

async function startVoice(gpu) {
  const mjs = URL.createObjectURL(new Blob([bytes("module")], { type: "text/javascript" }));
  try {
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = { mjs };
    ort.env.wasm.wasmBinary = bytes("wasm");
    const options = { executionProviders: gpu ? ["webgpu", "wasm"] : ["wasm"] };
    language = await ort.InferenceSession.create(bytes("language"), options);
    decoder = await ort.InferenceSession.create(bytes("decoder"), options);
  } finally { URL.revokeObjectURL(mjs); }
  const before = performance.now();
  let first = 0, duration = 0;
  for await (const pcm of frames("Let us start with one small task today.")) {
    if (!first && pcm.some(s => Math.abs(s) > 0.001)) first = performance.now() - before;
    duration += 80;
    if (duration >= 960) break;
  }
  postMessage({ duration, first, elapsed: performance.now() - before });
}

// A new line or stop supersedes the old generator at the next frame boundary.
let current = 0;
self.onmessage = async ({ data }) => {
  const id = ++current;
  try {
    if (data.start) return await startVoice(data.gpu);
    if (!data.text) return;
    for await (const pcm of frames(data.text)) {
      if (id !== current) return;
      postMessage({ key: data.key, pcm }, [pcm.buffer]);
      await new Promise(resolve => setTimeout(resolve, 0));
      if (id !== current) return;
    }
    if (id === current) postMessage({ key: data.key, done: true });
  } catch {
    if (id === current) postMessage({ key: data.key, error: true });
  }
};
