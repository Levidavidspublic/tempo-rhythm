export type Noise = "brown" | "pink" | "rain";

// Warm the filters for one second, then mix that lead-in into the tail.
// The last sample leads directly into the first, even at the loop boundary.
export function noise(context: BaseAudioContext, kind: Noise) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, rate * 12, rate);
  const samples = buffer.getChannelData(0);
  const lead = new Float32Array(rate);
  let seed = 87251;
  let brown = 0;
  let mist = 0;
  let drops = 0;
  const bands = new Float64Array(10);
  const speeds = bands.map((_, i) => 2 ** -i);
  const weights = speeds.map((speed) => Math.sqrt((2 - speed) / speed));
  const decay = Math.exp(-65 / rate);
  for (let i = -rate; i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const white = seed / 2147483648 - 1;
    let value = 0;
    if (kind === "brown") {
      brown = brown * decay + white * Math.sqrt(1 - decay * decay);
      value = brown;
    } else if (kind === "pink") {
      // Equal energy per octave from a bank of low-pass filters.
      for (let j = 0; j < bands.length; j++) {
        bands[j] += speeds[j] * (white - bands[j]);
        value += bands[j] * weights[j];
      }
      value /= 7;
    } else {
      // Sparse short bursts over a high-passed wash.
      mist += (white - mist) * 0.3;
      drops = drops * decay + (white > 1 - 36 / rate ? 0.75 : 0);
      value = (white - mist) * (0.85 + drops);
    }
    value = Math.tanh(value * 0.4);
    if (i < 0) lead[i + rate] = value;
    else if (i < samples.length - rate) samples[i] = value;
    else {
      const offset = i - (samples.length - rate);
      const angle = (offset / rate) * Math.PI * 0.5;
      samples[i] = value * Math.cos(angle) + lead[offset] * Math.sin(angle);
    }
  }
  return buffer;
}
