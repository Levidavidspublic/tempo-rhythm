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
