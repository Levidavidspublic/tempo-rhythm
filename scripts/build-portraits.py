"""Pack aligned portrait edits. See apps/web/public/portraits/README.md."""
from io import BytesIO
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

web = Path(__file__).resolve().parents[1] / "apps/web"
out = web / "public/portraits"
# Feature centres and object targets on a 190-unit proof sheet.
# Left eye, right eye, mouth, object. Keep the two eyes independent under bangs.
points = {
    "Aron": (77, 56, 103, 52, 92, 76, 35, 155),
    "Tavi": (77, 72, 111, 73, 94, 98, 30, 147),
    "Ayo": (78, 70, 112, 70, 95, 94, 90, 156),
    "Bram": (85, 51, 104, 51, 95, 63, 107, 161),
    "Emil": (78, 60, 109, 59, 94, 81, 146, 164),
    "Idris": (75, 70, 106, 68, 91, 96, 153, 119),
    "Tamsin": (78, 83, 112, 82, 95, 105, 54, 162),
    "Nilo": (79, 69, 110, 67, 95, 91, 94, 146),
    "Juno": (78, 89, 107, 83, 94, 108, 99, 145),
    "Marit": (78, 74, 114, 75, 95, 100, 112, 158),
    "Dalia": (79, 75, 111, 72, 96, 96, 94, 174),
    "Liora": (77, 73, 113, 69, 97, 94, 97, 179),
}


def cut(image):
    rgb = np.asarray(image, dtype=float)
    mint = np.median(rgb[:32, :32], axis=(0, 1))
    distance = np.linalg.norm(rgb - mint, axis=2)
    border = np.zeros_like(distance, dtype=bool)
    border[[0, -1], :] = border[:, [0, -1]] = True
    background = nd.binary_propagation(border & (distance < 34), mask=distance < 34)
    alpha = nd.gaussian_filter((~background).astype(float), 1.05)
    image = image.copy()
    image.putalpha(Image.fromarray(np.uint8(alpha * 255)))
    return image


def patch(base, face, box, centres, radius):
    x, y, w, h = box
    area = (x, y, x + w, y + h)
    p = face.crop(area)
    diff = np.abs(np.asarray(p, dtype=float) - np.asarray(base.crop(area)))
    # Ignore compression noise. Grow real edits through the original dark lines,
    # then feather to zero before the bounds of each feature.
    delta = nd.gaussian_filter(diff.max(axis=2), 1.2)
    mask = nd.gaussian_filter(nd.maximum_filter((delta > 24).astype(float), 13), 3)
    v, u = np.mgrid[y:y+h, x:x+w]
    d = np.minimum.reduce([((u-a)/radius[0])**2 + ((v-b)/radius[1])**2 for a, b in centres])
    mask *= np.clip((1-d)*3, 0, 1)
    p.putalpha(Image.fromarray(np.uint8(mask * 255)))
    return p


def pack(folder):
    name = folder.name
    def read(key):
        return Image.open(folder / f"{key}.png").convert("RGB").resize((768, 768), Image.Resampling.LANCZOS)
    base = read("base")
    path = folder / "base-cut.png"
    body = Image.open(path).convert("RGBA").resize(base.size, Image.Resampling.LANCZOS) if path.exists() else cut(base)
    a, b, c, d, x, y, ox, oy = [round(n*768/190) for n in points[name]]
    # Smaller heads need smaller masks so a smile cannot change the eyes.
    ry = min(58, round((y-max(b,d))*0.66))
    rx = min(70, round((c-a)*0.55))
    eyes = [a-72, min(b,d)-60, c-a+144, abs(b-d)+120]
    lips = [x-76, y-52, 152, 116]
    atlas = Image.new("RGBA", (eyes[2], eyes[3]*3 + lips[3]*4))
    glad, think = read("glad"), read("think")
    for i, face in enumerate([read("blink"), glad, think]):
        atlas.paste(patch(base, face, eyes, [(a,b),(c,d)], (rx,ry)), (0, i*eyes[3]))
    for i, face in enumerate([read("mouth-small"), read("mouth-wide"), glad, think]):
        atlas.paste(patch(base, face, lips, [(x,y+6)], (min(74,rx+6),min(56,ry+5))), (0, 3*eyes[3]+i*lips[3]))

    for quality in range(90, 29, -5):
        data = {}
        for key, picture, q in [("base", body, quality), ("faces", atlas, 88), ("thumb", body.resize((160,160)), 80)]:
            buf = BytesIO()
            picture.save(buf, "WEBP", quality=q, method=5)
            data[key] = buf.getvalue()
        total = sum(map(len, data.values()))
        if total <= 180000:
            break
    else:
        raise ValueError(f"{name} exceeds budget")
    for key, payload in data.items():
        (out / f"{name}-{key}.webp").write_bytes(payload)
    meta = web / f"components/coach/voice/characters/{name}.json"
    guide = json.loads(meta.read_text())
    guide["art"] = dict(eyes=eyes, lips=lips, target=[ox,oy])
    meta.write_text(json.dumps(guide, indent=2, ensure_ascii=False)+"\n")
    print(name, total, quality, flush=True)


if __name__ == "__main__":
    root = Path(sys.argv[1]).expanduser()
    for marker in sorted(root.glob("*/COMPLETE")):
        if len(sys.argv) < 3 or marker.parent.name == sys.argv[2]:
            pack(marker.parent)
