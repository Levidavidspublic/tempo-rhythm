// The two language packs. They come from our own address, once, after a tap, and stay on this device until somebody
// deletes them. Nothing about the person is in them. scripts/ear-files.ts puts the same files beside the app.
export type EarLang = "en" | "he";
export type PackFile = { file: string; bytes: number; sha256: string; from: string };

const source = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/688bb321efd4609a4ff1378647faba0a6ce4e48e/models/";
/** Finds where speech begins and ends. Both languages need it. */
export const voiceFile: PackFile = {
  file: "voice.pack", bytes: 1936861, from: source + "silero_vad.onnx.gz",
  sha256: "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13",
};
export const packs: Record<EarLang, PackFile & { name: string }> = {
  en: {
    name: "English", file: "en.pack", bytes: 32201841, from: source + "en-es-it-pt.tzf.gz",
    sha256: "7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20",
  },
  he: {
    name: "עברית", file: "he.pack", bytes: 37799563, from: source + "he.tzf.gz",
    sha256: "dcda824d137c690816796803af6dfccaab82beb3a1d9387e446803b12aa2d365",
  },
};
/** The two program files, which come with the first use. */
const program = 1_800_000;
const megabytes = (bytes: number) => Math.round(bytes / 1e6);
export const packSize = (lang: EarLang) => megabytes(packs[lang].bytes + voiceFile.bytes + program);

const store = "tempo-ear-1";
const address = (file: PackFile) => "/ear/" + file.file + "?" + file.sha256.slice(0, 12);

export async function hasPack(lang: EarLang) {
  try {
    const kept = await caches.open(store);
    return !!(await kept.match(address(packs[lang]))) && !!(await kept.match(address(voiceFile)));
  } catch {
    return false;
  }
}
export async function readPack(lang: EarLang) {
  const kept = await caches.open(store);
  const [pack, voice] = await Promise.all([packs[lang], voiceFile].map((file) => kept.match(address(file))));
  if (!pack || !voice) throw Error("no pack");
  return { pack: await pack.arrayBuffer(), voice: await voice.arrayBuffer() };
}
/** Deletes one language. What both need goes with the last one. */
export async function deletePack(lang: EarLang) {
  const kept = await caches.open(store);
  await kept.delete(address(packs[lang]));
  const others = await Promise.all((Object.keys(packs) as EarLang[]).map((other) => kept.match(address(packs[other]))));
  if (!others.some(Boolean)) await caches.delete(store);
}

export class PackMissing extends Error {}
async function fetchFile(file: PackFile, seen: (bytes: number) => void, signal: AbortSignal) {
  const reply = await fetch(address(file), { signal, credentials: "same-origin" });
  // The site was built without it. Trying again would not help.
  if (reply.status === 404) throw new PackMissing();
  if (!reply.ok || !reply.body) throw Error("no file");
  const pieces: Uint8Array<ArrayBuffer>[] = [];
  const reader = reply.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    pieces.push(value as Uint8Array<ArrayBuffer>);
    seen(value.length);
  }
  const whole = await new Blob(pieces).arrayBuffer();
  const sum = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", whole)), (b) => b.toString(16).padStart(2, "0")).join("");
  // A page that says "sign in" or a file cut short is never kept.
  if (sum !== file.sha256) throw Error("wrong file");
  return whole;
}
/** `part` runs from 0 to 1. Nothing is kept unless everything arrived whole. */
export async function getPack(lang: EarLang, part: (done: number) => void, signal: AbortSignal) {
  const kept = await caches.open(store);
  const wanted: PackFile[] = [];
  for (const file of [packs[lang], voiceFile]) if (!(await kept.match(address(file)))) wanted.push(file);
  const all = wanted.reduce((sum, file) => sum + file.bytes, 0);
  let here = 0;
  for (const file of wanted) {
    const whole = await fetchFile(file, (bytes) => {
      here += bytes;
      part(Math.min(1, here / all));
    }, signal);
    signal.throwIfAborted();
    await kept.put(address(file), new Response(whole));
  }
  // Asks the browser not to clear it by itself. A no changes nothing.
  void navigator.storage?.persist?.().catch(() => {});
}
