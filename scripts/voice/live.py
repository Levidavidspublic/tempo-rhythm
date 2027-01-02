"""Build the optional English worker after Next builds and before packaging .next/static.

NEXT_PUBLIC_TEMPO_PART_LIVEVOICE=1 python scripts/voice/live.py
Build dependencies: torch 2.10.0+cpu, onnx 1.24.0, safetensors 0.8.0,
sentencepiece 0.2.3. Only Marius and the inference graphs go into the worker.
"""

import base64
import hashlib
import io
import json
import math
import os
from pathlib import Path
import tarfile
import tempfile
from urllib.request import urlopen

if os.getenv("NEXT_PUBLIC_TEMPO_PART_LIVEVOICE") != "1":
    raise SystemExit(0)

import sentencepiece
import torch as t
import torch.nn.functional as F
from safetensors.torch import load_file

here = Path(__file__).resolve().parent
web = here.parents[1] / "apps/web"
source = "https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/resolve/0fc18535ef60b43603130f82832a2b6dbbe6b04b/languages/english_2m_refl_2026-10/"
runtime = "https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.24.3.tgz"


def fetch(url, digest):
    with urlopen(url, timeout=90) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Unexpected checksum for {url}")
    return data


# Explicit streaming state lets each invocation emit the next 80 ms of audio.
# The language model appends to a per-line attention cache. The decoder uses
# a sliding window and carries the overlapping convolution samples forward.
t.set_num_threads(1)


def lin(x, p):
    return F.linear(x, w[p + ".weight"], w.get(p + ".bias"))


def ln(x, p, n, eps=1e-5):
    return F.layer_norm(x, (n,), w.get(p + ".weight"), w.get(p + ".bias"), eps)


def rotate(x, pos, d):
    a = pos.reshape(-1, 1, 1) * t.exp(t.arange(d // 2) * (-math.log(10000) * 2 / d))
    r = x[..., ::2]
    i = x[..., 1::2]
    return t.stack((r * a.cos() - i * a.sin(), r * a.sin() + i * a.cos()), -1).flatten(
        -2
    )


def layer(x, p, h, k, d, n, cache, offset, window=False):
    q, key, v = lin(ln(x, p + ".norm1", n), p + ".self_attn.in_proj").split(
        [h * d, k * d, k * d], dim=-1
    )
    pos = t.arange(x.shape[1]) + offset
    q = rotate(q.reshape(1, -1, h, d), pos, d)
    key = rotate(key.reshape(1, -1, k, d), pos, d)
    kv = t.cat([cache, t.stack((key, v.reshape(1, -1, k, d)))], 2)
    idx = t.arange(kv.shape[2])
    if window:
        idx = idx + offset - 50
    dif = pos[:, None] - idx
    mask = dif >= 0
    if window:
        mask = mask & (dif < 50) & (idx >= 0)

    def heads(a):
        return t.repeat_interleave(a, h // k, dim=2).transpose(1, 2)

    attn = (q.transpose(1, 2) @ heads(kv[0]).transpose(-2, -1)) * (d**-0.5)
    a = t.softmax(attn.masked_fill(~mask, -1e9), -1) @ heads(kv[1])
    x = x + lin(
        a.transpose(1, 2).reshape(1, -1, h * d), p + ".self_attn.out_proj"
    ) * w.get(p + ".layer_scale_1.scale", 1.0)
    x = x + lin(
        F.gelu(lin(ln(x, p + ".norm2", n), p + ".linear1"), approximate="tanh"),
        p + ".linear2",
    ) * w.get(p + ".layer_scale_2.scale", 1.0)
    return x, kv[:, :, -50:] if window else kv


class LM(t.nn.Module):
    def forward(self, ids, seq, noise, *states):
        a = lin(
            F.embedding(ids, w["flow_lm.conditioner.embed.weight"]),
            "flow_lm.conditioner.proj",
        )
        x = t.cat(
            (
                a,
                lin(
                    t.where(t.isnan(seq), w["flow_lm.bos_emb"], seq),
                    "flow_lm.input_linear",
                ),
            ),
            1,
        )
        out = []
        for j, cache in enumerate(states):
            x, new = layer(
                x,
                "flow_lm.transformer.layers." + str(j),
                3,
                1,
                64,
                112,
                cache,
                cache.shape[2],
            )
            out.append(new)
        c = lin(ln(x[:, -1], "flow_lm.out_norm", 112), "flow_lm.z_proj")
        eos = lin(c, "flow_lm.out_eos")
        p = "flow_lm.flow_net."
        y = F.silu(lin(c, p + "cond_embed"))
        a = lin(noise, p + "input_proj")
        for j in range(4):
            l = p + "res_blocks." + str(j) + "."
            shift, scale, gate = lin(y, l + "adaLN_modulation.1").chunk(3, -1)
            z = ln(a, l + "in_ln", 64, 1e-6) * (1 + scale) + shift
            a = a + gate * lin(F.silu(lin(z, l + "mlp.0")), l + "mlp.2")
        shift, scale = lin(y, p + "final_layer.adaLN_modulation.1").chunk(2, -1)
        result = lin(
            ln(a, "none", 64, 1e-6) * (1 + scale) + shift, p + "final_layer.linear"
        )
        return (result + noise), eos, *out


class Decode(t.nn.Module):
    def forward(self, latent, off, *s):
        out = [off + 16]

        def up(x, p, stride, g=1):
            b = w.get(p + ".bias")
            a = F.conv_transpose1d(x, w[p + ".weight"], None, stride=stride, groups=g)
            prev = s[len(out) - 1]
            out.append(a[:, :, -stride:])
            y = t.cat([a[:, :, :stride] + prev, a[:, :, stride:-stride]], -1)
            return y if b is None else y + b[:, None]

        def conv(x, p):
            kernel = w[p + ".weight"]
            if kernel.shape[-1] > 1:
                x = t.cat([s[len(out) - 1], x], -1)
                out.append(x[:, :, -2:])
            return F.conv1d(x, kernel, w[p + ".bias"])

        x = F.conv1d(
            (latent * w["flow_lm.emb_std"] + w["flow_lm.emb_mean"]).transpose(1, 2),
            w["mimi.quantizer.output_proj.weight"],
        )
        x = up(x, "mimi.upsample.convtr.convtr", 16, 128).transpose(1, 2)
        for j in range(4):
            x, kv = layer(
                x,
                "mimi.decoder_transformer.transformer.layers." + str(j),
                4,
                4,
                32,
                128,
                s[len(out) - 1],
                off,
                True,
            )
            out.append(kv)
        p = "mimi.decoder.model."
        x = conv(x.transpose(1, 2), p + "0.conv")
        for i, r in [(2, 6), (5, 5), (8, 4)]:
            x = up(F.elu(x), p + str(i) + ".convtr", r)
            b = p + str(i + 1) + ".block."
            x = x + conv(F.elu(conv(F.elu(x), b + "1.conv")), b + "3.conv")
        return conv(F.elu(x), p + "11.conv"), *out


with tempfile.TemporaryDirectory() as tmp:
    m = tmp
    base = 24
    k = 1
    layers = 4
    model = Path(tmp) / "model.safetensors"
    model.write_bytes(
        fetch(
            source + "model.safetensors",
            "9f6ef36a61a2f1a6ccc51d20eb7cd2bdcbeb1f8fe33a8c3fceef630116993303",
        )
    )
    w = load_file(m + "/model.safetensors")

    def export(name, model, inputs, outputs, shapes, dyn):
        states = ["state_" + str(i) for i in range(len(shapes))]
        args = tuple(inputs.values()) + tuple(
            t.zeros(d, dtype=t.long if len(d) == 1 else t.float32) for d in shapes
        )
        if name == "lm":
            dyn.update({s: {2: "history"} for s in states})
        t.onnx.export(
            model,
            args,
            m + "/" + name + ".onnx",
            opset_version=18,
            dynamo=False,
            input_names=list(inputs) + states,
            output_names=outputs + ["out_" + s for s in states],
            dynamic_axes=dyn,
        )
        return [list(d) for d in shapes]

    lm = export(
        "lm",
        LM(),
        dict(ids=t.tensor([[1, 2]]), seq=t.zeros(1, 1, 32), noise=t.randn(1, 32)),
        ["latent", "eos"],
        [(2, 1, 127, k, 64)] * 8,
        {"ids": {1: "tokens"}, "seq": {1: "frames"}},
    )
    shapes = [(1,), (1, 128, 16)] + [(2, 1, 50, 4, 32)] * layers + [(1, 128, 2)]
    for i, r in enumerate([6, 5, 4]):
        channels = base * (4 >> i)
        shapes.extend([(1, channels, r), (1, channels, 2)])
    shapes.append((1, base, 2))
    dec = export("dec", Decode(), dict(latent=t.zeros(1, 1, 32)), ["audio"], shapes, {})
    voice = fetch(
        source + "embeddings/marius.safetensors",
        "ce1ee88afe95e2770fdd357a982376df590ee5392c5e6f3edfd6593fc59caf5b",
    )
    tokenizer = sentencepiece.SentencePieceProcessor(
        model_proto=fetch(
            source + "tokenizer.model",
            "d461765ae179566678c93091c5fa6f2984c31bbe990bf1aa62d92c64d91bc3f6",
        )
    )
    vocab = [
        [tokenizer.id_to_piece(i), tokenizer.get_score(i)]
        for i in range(tokenizer.get_piece_size())
    ]
    archive = fetch(
        runtime, "d521349a11a1f6012ce6b21fcdafce310b3111bbb7552a1d1f7dcb2714b76d78"
    )
    with tarfile.open(fileobj=io.BytesIO(archive)) as tar:

        def dist(name):
            return tar.extractfile("package/dist/" + name).read()

        def encode(data):
            return base64.b64encode(data).decode("ascii")

        bundle = dict(
            lm=lm,
            dec=dec,
            vocab=vocab,
            voice=encode(voice),
            language=encode((Path(tmp) / "lm.onnx").read_bytes()),
            decoder=encode((Path(tmp) / "dec.onnx").read_bytes()),
            wasm=encode(dist("ort-wasm-simd-threaded.jsep.wasm")),
            module=encode(dist("ort-wasm-simd-threaded.jsep.mjs")),
        )
        script = (
            dist("ort.min.js")
            + b"\nconst assets="
            + json.dumps(bundle, separators=(",", ":")).encode()
            + b";\n"
            + (here / "speech-worker.js").read_bytes()
        )
    digest = hashlib.sha256(script).hexdigest()
    print(f"Worker {len(script)} bytes, SHA-256 {digest}")
    if (
        digest
        != json.loads((web / "lib/parts/livevoice/pack.json").read_text())["sha256"]
    ):
        raise ValueError("Worker differs from the reviewed build")
    out = web / ".next/static/livevoice"
    out.mkdir(parents=True, exist_ok=True)
    (out / f"{digest}.js").write_bytes(script)
