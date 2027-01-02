// Turns sound into words on this device. It loads nothing but the two program files beside it and sends nothing.
// The program is TinyASR (Apache-2.0, LICENSE.txt). One language for each loaded pack.
let ear;
let models = 0;
let session = 0;

const memory = () => new Uint8Array(ear.memory.buffer);
function put(bytes) {
  const at = ear.tinyasr_alloc(bytes.length);
  memory().set(bytes, at);
  return at;
}
const putText = (text) => put(new TextEncoder().encode(`${text}\0`));
function read(at) {
  if (!at) return "";
  const all = memory();
  let end = at;
  while (all[end]) end++;
  return new TextDecoder().decode(all.slice(at, end));
}
async function unpack(buffer) {
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function program() {
  const env = { now: () => performance.now() / 1000 };
  // The second file is the same program for every browser without the newer instructions.
  for (const name of ["tinyasr-relaxed.wasm", "tinyasr.wasm"]) {
    try {
      // It is kept beside the packs (lib/ear/packs.ts), so it comes once as well and goes with them. A new program
      // gets a new number here.
      const kept = await caches.open("tempo-ear-1");
      const address = `/ear/${name}?1`;
      const reply = await kept.match(address) ?? await fetch(address);
      if (!reply.ok) continue;
      const bytes = await reply.arrayBuffer();
      if (!WebAssembly.validate(bytes)) continue;
      await kept.put(address, new Response(bytes)).catch(() => {});
      return (await WebAssembly.instantiate(bytes, { env })).instance.exports;
    } catch { /* The next file. */ }
  }
  throw Error("program");
}
const join = (words) => words.map((word) => `${word.join ? "" : " "}${word.text}`).join("");
function tell(json) {
  for (const event of JSON.parse(json || "[]")) {
    if (event.type === "commit") postMessage({ type: "final", words: join(event.words) });
    else if (event.type === "partial") postMessage({ type: "soFar", words: join(event.open) + join(event.tail) });
  }
}
function drop() {
  if (session) ear.tinyasr_session_free(session);
  session = 0;
}
function failure(make) {
  const error = ear.tinyasr_alloc(512);
  const made = make(error);
  const words = made ? "" : read(error);
  ear.tinyasr_dealloc(error, 512);
  if (!made) throw Error(words);
  return made;
}

const jobs = {
  async load({ pack, voice }) {
    const [pack8, voice8, exports] = await Promise.all([unpack(pack), unpack(voice), program()]);
    ear = exports;
    const a = put(pack8);
    const b = put(voice8);
    models = failure((error) => ear.tinyasr_load(a, pack8.length, b, voice8.length, error, 512));
    ear.tinyasr_dealloc(a, pack8.length);
    ear.tinyasr_dealloc(b, voice8.length);
    postMessage({ type: "ready" });
  },
  start({ lang, names, strength, saving }) {
    drop();
    const code = putText(lang);
    session = failure((error) => ear.tinyasr_session_new(models, code, ear.tinyasr_clock(), 0, saving ? 1 : 0, error, 512));
    if (names) ear.tinyasr_session_set_context(session, putText(names), 0, 0, strength);
  },
  sound({ sound }) {
    if (!session) return;
    const at = ear.tinyasr_alloc(sound.length * 4);
    new Float32Array(ear.memory.buffer, at, sound.length).set(sound);
    const events = read(ear.tinyasr_session_push(session, at, sound.length));
    ear.tinyasr_dealloc(at, sound.length * 4);
    tell(events);
  },
  finish() {
    if (session) tell(read(ear.tinyasr_session_finish(session)));
    drop();
    postMessage({ type: "done" });
  },
};
let line = Promise.resolve();
self.onmessage = ({ data }) => {
  line = line.then(() => jobs[data.type]?.(data)).catch(() => postMessage({ type: "broken" }));
};
