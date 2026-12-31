#!/usr/bin/env python3
"""Web copies of the pictures in content/pictures.json.
Run from the khooneh folder:  python3 _build/pictures.py FOLDER_WITH_PNGS   (needs Pillow)
Writes pictures/img/<id>-960.webp and <id>-2560.webp (long side), without metadata."""
import json, os, sys

SIZES = {960: 80, 2560: 84}   # long side in pixels: WebP quality

def items(data):
    return [i for g in data['groups'] for i in g['items']]

def fit(w, h, side):
    """The size with its long side at `side`; never larger than the original."""
    k = min(1, side / max(w, h))
    return round(w * k), round(h * k)

def problems(data, img_dir):
    """What stops the gallery page: double ids, missing texts, missing web copies."""
    out, seen = [], set()
    for i in items(data):
        if i['id'] in seen: out.append(f"double id {i['id']}")
        seen.add(i['id'])
        out += [f"{i['id']}: no {k}" for k in ('title_fa', 'text_fa', 'en') if not i.get(k)]
        out += [f"missing {i['id']}-{s}.webp" for s in SIZES if not os.path.isfile(os.path.join(img_dir, f"{i['id']}-{s}.webp"))]
    return out

def make(data, src, img_dir):
    from PIL import Image
    os.makedirs(img_dir, exist_ok=True)
    for i in items(data):
        with Image.open(os.path.join(src, i['id'] + '.png')) as im:
            if im.size != (i['w'], i['h']): raise ValueError(f"{i['id']}: picture is {im.size}, pictures.json says {(i['w'], i['h'])}")
            rgb = im.convert('RGB')
        for side, q in SIZES.items():
            rgb.resize(fit(*rgb.size, side), Image.LANCZOS).save(os.path.join(img_dir, f"{i['id']}-{side}.webp"), quality=q, method=6)

if __name__ == '__main__':
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    data = json.load(open(os.path.join(root, 'content', 'pictures.json'), encoding='utf-8'))
    out = os.path.join(root, 'pictures', 'img')
    make(data, sys.argv[1], out)
    sys.exit('\n'.join(problems(data, out)) or 0)
