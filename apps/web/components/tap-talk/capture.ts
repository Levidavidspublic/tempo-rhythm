/** Called only inside an approved tap. Transfer one mono PCM16LE turn, never a Blob. */
export async function capture(
  signal: AbortSignal,
  listening: () => void,
  request = () => navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } }),
  context = () => new AudioContext({ sampleRate: 16000 }),
): Promise<Uint8Array> {
  signal.throwIfAborted();
  const stream = await request();
  let graph: AudioContext | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let processor: ScriptProcessorNode | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ended = false;
  const bytes = new Uint8Array(960000);
  const view = new DataView(bytes.buffer);
  let length = 0;
  let heard = false;
  let silence = 0;
  let cancel: () => void = () => {};
  function close() {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    bytes.fill(0);
    for (const track of stream.getTracks()) {
      track.onended = null;
      track.stop();
    }
    if (processor) processor.onaudioprocess = null;
    processor?.disconnect();
    source?.disconnect();
    void graph?.close().catch(() => {});
  }
  try {
    signal.throwIfAborted();
    graph = context();
    if (graph.sampleRate !== 16000) throw Error();
    source = graph.createMediaStreamSource(stream);
    // A silent output keeps input callbacks running without monitoring the mic.
    processor = graph.createScriptProcessor(1024, 1, 1);
    source.connect(processor);
    processor.connect(graph.destination);
    return await new Promise<Uint8Array>((resolve, reject) => {
      cancel = () => { close(); reject(new Error("Type instead.")); };
      signal.addEventListener("abort", cancel, { once: true });
      for (const track of stream.getTracks()) track.onended = cancel;
      timer = setTimeout(cancel, 30000);
      processor!.onaudioprocess = event => {
        if (ended) return;
        const frame = event.inputBuffer.getChannelData(0);
        let energy = 0;
        for (const sample of frame) {
          if (length === bytes.length) break;
          energy += sample * sample;
          view.setInt16(length, Math.max(-32768, Math.min(32767, Math.round(sample * 32768))), true);
          length += 2;
        }
        if (energy > frame.length * 0.0004) {
          heard = true;
          silence = 0;
        } else silence += frame.length;
        if (heard && (silence >= 6400 || length === bytes.length)) {
          resolve(bytes.slice(0, length));
          close();
        } else if (length === bytes.length) cancel();
      };
      void graph!.resume().then(() => { if (!ended) listening(); }).catch(cancel);
    });
  } finally {
    close();
  }
}
