// Three independent bands of non-musical noise. No recording, stream or microphone.
export const bands = { Rain: 3100, Leaves: 950, Surf: 210 };
export type Band = keyof typeof bands;
export const channels = Object.keys(bands) as Band[];
export type Mix = Record<Band, number>;

export function mixer(levels: Mix) {
  const context = new AudioContext();
  try {
    const gains = new Map<Band, GainNode>();
    function set(name: Band, value: number) {
      gains.get(name)?.gain.setTargetAtTime(value * 0.001, context.currentTime, 0.06);
    }
    for (const name of channels) {
      const buffer = context.createBuffer(1, context.sampleRate * 6, context.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        const swell = name === "Surf" ? 0.7 - 0.3 * Math.cos(2 * Math.PI * i / samples.length) : 1;
        samples[i] = (Math.random() * 2 - 1) * swell;
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = bands[name];
      const gain = context.createGain();
      gain.gain.value = 0;
      gains.set(name, gain);
      set(name, levels[name]);
      source.connect(filter).connect(gain).connect(context.destination);
      source.start();
    }
    return {
      set,
      ready: context.resume(),
      stop() {
        for (const node of gains.values()) node.disconnect();
        void context.close();
      },
    };
  } catch (error) {
    void context.close();
    throw error;
  }
}
