"""One private pipe, serial turns. No listener, audio files or diagnostic output."""
import json
import sys
from struct import unpack
from array import array
from pathlib import Path


def recognizer(factory, directory):
    root = Path(directory)
    return factory(
        encoder=str(root / "encoder.int8.onnx"),
        decoder=str(root / "decoder.int8.onnx"),
        joiner=str(root / "joiner.int8.onnx"),
        tokens=str(root / "tokens.txt"),
        model_type="nemo_transducer",
        num_threads=2,
        provider="cpu",
        sample_rate=16000,
        feature_dim=80,
        decoding_method="greedy_search",
    )


def decode(engine, pipe, expected=None):
    raw = bytearray(expected or 960001)
    samples = array("f")
    try:
        size = pipe.readinto(raw)
        if (expected and size != expected) or not size or size % 2 or sys.byteorder != "little":
            raise ValueError()
        samples.extend(x / 32768 for x in memoryview(raw)[:size].cast("h"))
        stream = engine.create_stream()
        stream.accept_waveform(16000, samples)
        engine.decode_stream(stream)
        return stream.result.text.strip()
    finally:
        raw[:] = bytes(len(raw))
        samples[:] = array("f", [0]) * len(samples)


def serve(load, pipe, output):
    engine = load()
    while header := pipe.read(4):
        if len(header) != 4:
            raise ValueError()
        size, = unpack("<I", header)
        if not 0 < size <= 960000 or size % 2:
            raise ValueError()
        text = decode(engine, pipe, size)
        output.write(json.dumps(text if len(text) <= 8000 else "").encode() + b"\n")
        output.flush()
        text = None


if __name__ == "__main__":
    try:
        if len(sys.argv) != 3 or sys.argv[1] != "--approved":
            sys.exit(1)
        import sherpa_onnx

        serve(lambda: recognizer(sherpa_onnx.OfflineRecognizer.from_transducer, sys.argv[2]),
              sys.stdin.buffer, sys.stdout.buffer)
    except Exception:
        sys.exit(1)
