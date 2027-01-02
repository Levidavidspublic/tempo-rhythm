// The sound of the microphone as 16 kHz, in pieces of 40 ms. Nothing is kept here.
const { sampleRate: rate, AudioWorkletProcessor: Processor } = globalThis;
class Microphone extends Processor {
  constructor() {
    super();
    this.at = 0;
    this.lastRaw = 0;
    this.lastSoft = 0;
    this.out = [];
  }
  process(inputs) {
    const sound = inputs[0]?.[0];
    if (!sound) return true;
    const step = rate / 16000;
    const count = sound.length;
    // A short average keeps high tones from folding back into the speech.
    const soft = new Float32Array(count);
    for (let i = 0; i < count; i++)
      soft[i] = step < 2 ? sound[i] : ((i ? sound[i - 1] : this.lastRaw) + sound[i] + (sound[i + 1] ?? sound[i])) / 3;
    let at = this.at;
    while (at < count - 1) {
      const low = Math.floor(at);
      const from = low < 0 ? this.lastSoft : soft[low];
      this.out.push(from + (soft[low + 1] - from) * (at - low));
      at += step;
    }
    this.at = at - count;
    this.lastRaw = sound[count - 1];
    this.lastSoft = soft[count - 1];
    if (this.out.length >= 640) {
      const piece = Float32Array.from(this.out);
      this.out = [];
      this.port.postMessage(piece, [piece.buffer]);
    }
    return true;
  }
}
globalThis.registerProcessor("microphone", Microphone);
