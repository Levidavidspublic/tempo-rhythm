"""Register expression edits and pack woodblock prints. See portraits/README.md."""
from io import BytesIO
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

web = Path(__file__).resolve().parents[1] / "apps/web"
out = web / "public/portraits"
# Left eye, right eye, mouth and keepsake on a 240 px proof.
points = {
    "Aron": (101, 68, 131, 66, 118, 97, 49, 193),
    "Ayo": (103, 78, 141, 78, 122, 112, 111, 191),
    "Bram": (103, 82, 133, 82, 119, 111, 120, 221),
    "Dalia": (104, 90, 137, 88, 121, 121, 177, 201),
    "Emil": (102, 74, 135, 74, 119, 106, 177, 214),
    "Idris": (94, 91, 126, 87, 116, 121, 191, 151),
    "Juno": (101, 105, 133, 99, 122, 133, 122, 181),
    "Liora": (102, 81, 137, 80, 121, 115, 120, 226),
    "Marit": (102, 85, 139, 85, 122, 120, 144, 194),
    "Nilo": (102, 79, 134, 78, 119, 110, 117, 184),
    "Tamsin": (103, 91, 136, 91, 121, 122, 67, 200),
    "Tavi": (104, 85, 139, 85, 121, 118, 52, 192),
}


def register(base, face):
    # Phase correlation over the face avoids registration against the backdrop.
    def spectrum(im):
        return np.fft.rfft2(im[120:680, 220:804, 1])
    cross = spectrum(base) * spectrum(face).conj()
    corr = np.fft.irfft2(cross / np.maximum(abs(cross), 1e-6))
    shift = np.array(np.unravel_index(corr.argmax(), corr.shape))
    shift = (shift + 280) % corr.shape - 280
    if max(abs(shift)) > 12:
        raise ValueError(f"Check expression framing: {shift}")
    return np.roll(face, shift, axis=(0, 1))


def patch(base, face, box, centres, radius):
    x, y, w, h = box
    original = base[y:y+h, x:x+w]
    edit = face[y:y+h, x:x+w]
    v, u = np.mgrid[y:y+h, x:x+w]
    d = np.minimum.reduce([((u-a)/radius[0])**2 + ((v-b)/radius[1])**2 for a, b in centres])
    # Match the surrounding paper per channel, excluding expression ink.
    delta = edit - original
    delta -= np.median(delta[d >= 1], axis=0)
    # Carry the fine base texture through the edit. Limit the residual so
    # erased ink (e.g. the open eye under a blink) cannot leave an outline.
    grain = original - nd.gaussian_filter(original, (0.85, 0.85, 0))
    colour = nd.gaussian_filter(original + delta, (0.65, 0.65, 0)) + np.clip(grain, -3, 3)
    change = nd.gaussian_filter(abs(delta).max(axis=2), 1.2)
    mask = nd.gaussian_filter(nd.maximum_filter((change > 13).astype(float), 11), 3)
    edge = np.clip((1-d)*2, 0, 1)
    mask *= edge * edge * (3 - 2*edge)
    result = Image.fromarray(np.uint8(np.clip(colour + 0.5, 0, 255)))
    result.putalpha(Image.fromarray(np.uint8(mask * 255)))
    return result


def pack(folder):
    name = folder.name
    def read(key):
        with Image.open(folder / f"{key}.webp") as im:
            if im.size != (1024, 1024):
                raise ValueError(f"Unexpected size for {name}/{key}")
            return np.asarray(im.convert("RGB"))

    def resize(rgb):
        return Image.fromarray(rgb).resize((768, 768), Image.Resampling.LANCZOS)

    source = read("base")
    body = resize(source)
    base = np.asarray(body, dtype=np.float32)

    def aligned(key):
        return np.asarray(resize(register(source, read(key))), dtype=np.float32)

    a, b, c, d, x, y, ox, oy = [round(n*768/240) for n in points[name]]
    eyes = [a-60, min(b,d)-44, c-a+120, abs(b-d)+88]
    lips = [x-84, y-44, 168, 96]
    atlas = Image.new("RGBA", (eyes[2], eyes[3]*3 + lips[3]*4))
    glad, think = aligned("glad"), aligned("think")
    for i, face in enumerate([aligned("blink"), glad, think]):
        atlas.paste(patch(base, face, eyes, [(a,b),(c,d)], (52,36)), (0, i*eyes[3]))
    for i, face in enumerate([aligned("mouth-small"), aligned("mouth-wide"), glad, think]):
        atlas.paste(patch(base, face, lips, [(x,y+5)], (76,42)), (0, 3*eyes[3]+i*lips[3]))

    def encode(picture, quality):
        buf = BytesIO()
        picture.save(buf, "WEBP", quality=quality, method=5)
        return buf.getvalue()

    data = {"faces": encode(atlas, 93), "thumb": encode(body.resize((160,160)), 84)}
    for quality in range(90, 29, -5):
        data["base"] = encode(body, quality)
        total = sum(map(len, data.values()))
        if total <= 180000:
            break
    else:
        raise ValueError(f"{name} exceeds budget")
    for key, payload in data.items():
        (out / f"{name}-{key}.webp").write_bytes(payload)
    meta = web / f"components/coach/voice/characters/{name}.json"
    guide = json.loads(meta.read_text(encoding="utf-8"))
    guide["art"] = dict(eyes=eyes, lips=lips, target=[ox,oy])
    meta.write_text(json.dumps(guide, indent=2, ensure_ascii=False)+"\n", encoding="utf-8")
    print(name, total, quality, flush=True)


if __name__ == "__main__":
    root = Path(sys.argv[1]).expanduser()
    if not root.is_dir():
        sys.exit(f"Invalid portrait source directory: {root}")
    for name in sys.argv[2:] or points:
        pack(root / name)
