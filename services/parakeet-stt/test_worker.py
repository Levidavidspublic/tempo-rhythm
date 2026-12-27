import io
import unittest
from types import SimpleNamespace
from worker import decode, recognizer


class WorkerTest(unittest.TestCase):
    def test_pipe(self):
        class Fake:
            def create_stream(self):
                return SimpleNamespace(accept_waveform=self.accept)

            def accept(self, rate, samples):
                self.rate, self.audio = rate, samples
                self.values = list(samples)

            def decode_stream(self, stream):
                stream.result = SimpleNamespace(text=" Hello ")

        engine = Fake()
        self.assertEqual(decode(engine, io.BytesIO(b"\x00\x80\x00\x40")), "Hello")
        self.assertEqual(engine.rate, 16000)
        self.assertEqual(engine.values, [-1, 0.5])
        self.assertFalse(any(engine.audio))
        for bad in (b"", b"x", bytes(960002)):
            with self.assertRaises(ValueError):
                decode(engine, io.BytesIO(bad))

    def test_local_files(self):
        config = recognizer(lambda **options: options, "/models")
        self.assertEqual(config["encoder"], "/models/encoder.int8.onnx")
        self.assertEqual(config["provider"], "cpu")
        self.assertEqual(config["model_type"], "nemo_transducer")

    def test_warm_worker(self):
        from worker import serve
        from struct import pack

        frames = io.BytesIO((pack("<I", 2) + b"\x00\x40") * 2)
        out = io.BytesIO()
        streams = []
        loads = []

        def load():
            loads.append(1)
            def new_stream():
                stream = SimpleNamespace(accept_waveform=lambda rate, samples: None)
                streams.append(stream)
                return stream

            def decode_stream(stream):
                stream.result = SimpleNamespace(text="Hello")

            return SimpleNamespace(create_stream=new_stream, decode_stream=decode_stream)

        serve(load, frames, out)
        self.assertEqual(len(loads), 1)
        self.assertEqual(len(streams), 2)
        self.assertIsNot(streams[0], streams[1])
        self.assertEqual(out.getvalue(), b'"Hello"\n"Hello"\n')
        with self.assertRaises(ValueError):
            serve(load, io.BytesIO(pack("<I", 4) + b"ab"), out)
