import { test, expect } from "bun:test";
import { resolve } from "node:path";
import { createPool } from "./parakeet";

test("private framed pipe reuses worker, caps overlap and aborts active decode", async () => {
  const script = `
import sys
sys.path.insert(0,sys.argv[1])
from worker import serve
class Fake:
    count = 0
    def create_stream(self):
        return self
    def accept_waveform(self, rate, samples):
        assert rate == 16000 and samples[0] == 0.5
    def decode_stream(self, stream):
        self.count += 1
        self.result = self
        self.text = str(self.count)
serve(Fake,sys.stdin.buffer,sys.stdout.buffer)`;
  const turns: string[] = [];
  const pool = createPool("python3", ["-B", "-c", script,
    resolve(import.meta.dir, "../../../../../../services/parakeet-stt")], (mode, start, finish) => {
      if (finish >= start && performance.now() >= finish) turns.push(mode);
    });
  const turn = new AbortController();
  const data = new Uint8Array([0, 64]);
  try {
    expect(await pool.decode(data, turn.signal)).toBe("1");
    expect(await pool.decode(data, turn.signal)).toBe("2");
    const a = pool.decode(data, turn.signal);
    const b = pool.decode(data, turn.signal);
    const full = pool.decode(data, turn.signal);
    turn.abort();
    expect((await Promise.allSettled([a,b,full])).map(x => x.status)).toEqual(["rejected","rejected","rejected"]);
    expect(await pool.decode(data, new AbortController().signal)).toBe("1");
    expect(turns).toEqual(["cold", "warm", "cold"]);
  } finally {
    pool.close();
  }
});
