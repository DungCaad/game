"""Render transparent item thumbnails from exported GLB geometry and textures."""
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "hotbar"
OUT.mkdir(parents=True, exist_ok=True)
items = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
cache = {}


def materials(file):
    if file in cache:
        return cache[file]
    data = (ROOT / file).read_bytes()
    length = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + length])
    base = 28 + length
    result = []
    for material in doc.get("materials", []):
        pbr = material.get("pbrMetallicRoughness", {})
        factor = np.array(pbr.get("baseColorFactor", [1, 1, 1, 1]), dtype=float)
        texture = None
        if "baseColorTexture" in pbr:
            tex = doc["textures"][pbr["baseColorTexture"]["index"]]
            image = doc["images"][tex["source"]]
            if "bufferView" in image:
                view = doc["bufferViews"][image["bufferView"]]
                start = base + view.get("byteOffset", 0)
                texture = np.array(Image.open(io.BytesIO(
                    data[start:start + view["byteLength"]])).convert("RGBA"))
        result.append((factor, texture))
    cache[file] = result or [(np.ones(4), None)]
    return cache[file]


def unit(v):
    return v / max(1e-12, np.linalg.norm(v))


def render(name, item):
    mats = materials(item["file"])
    view = unit(np.array([1.3, .85, 2.4]))
    right = unit(np.cross([0, 1, 0], view))
    up = unit(np.cross(view, right))
    light = unit(np.array([-.4, 1, 1]))
    parts = []
    for part in item["parts"]:
        verts = np.array(part["vertices"], dtype=float)
        xyz = verts[:, :3]
        screen = np.column_stack((xyz @ right, -(xyz @ up), xyz @ view))
        parts.append((xyz, screen, verts[:, 3:5], np.array(part["faces"]), part["material"]))
    if not parts:
        raise ValueError("No geometry for " + name)
    all_xy = np.concatenate([p[1][:, :2] for p in parts])
    # Put the long axis on a diagonal for a legible small inventory image.
    center = (all_xy.min(axis=0) + all_xy.max(axis=0)) / 2
    cov = np.cov((all_xy - center).T)
    _, vectors = np.linalg.eigh(cov)
    axis = vectors[:, -1]
    if axis[0] < 0:
        axis = -axis
    angle = -.38 - np.arctan2(axis[1], axis[0])
    rotate = np.array([[np.cos(angle), -np.sin(angle)], [np.sin(angle), np.cos(angle)]])
    xy = (all_xy - center) @ rotate.T
    lo, hi = xy.min(axis=0), xy.max(axis=0)
    origin = (lo + hi) / 2
    width, height = 288, 208
    scale = min((width - 30) / max(hi[0] - lo[0], 1e-8),
                (height - 24) / max(hi[1] - lo[1], 1e-8))
    canvas = np.zeros((height, width, 4), dtype=np.uint8)
    depth = np.full((height, width), -np.inf)
    for xyz, screen, uv, faces, material in parts:
        xy = ((screen[:, :2] - center) @ rotate.T - origin) * scale
        xy += [width / 2, height / 2]
        factor, texture = mats[min(material, len(mats) - 1)]
        custom_color = part.get("color")
        factor_rgb = np.array(custom_color, dtype=float) if custom_color else np.maximum(0, factor[:3]) ** (1 / 2.2)
        for face in faces:
            p = xy[face]
            a, b, c = p
            den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(den) < 1e-8:
                continue
            x0 = max(0, int(np.floor(p[:, 0].min())))
            x1 = min(width - 1, int(np.ceil(p[:, 0].max())))
            y0 = max(0, int(np.floor(p[:, 1].min())))
            y1 = min(height - 1, int(np.ceil(p[:, 1].max())))
            if x0 > x1 or y0 > y1:
                continue
            yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
            u = ((b[1] - c[1]) * (xx - c[0]) + (c[0] - b[0]) * (yy - c[1])) / den
            v = ((c[1] - a[1]) * (xx - c[0]) + (a[0] - c[0]) * (yy - c[1])) / den
            w = 1 - u - v
            z = u * screen[face[0], 2] + v * screen[face[1], 2] + w * screen[face[2], 2]
            mask = (u >= 0) & (v >= 0) & (w >= 0) & (z > depth[y0:y1 + 1, x0:x1 + 1])
            if not mask.any():
                continue
            if custom_color:
                rgb = np.broadcast_to(255 * factor_rgb, (*u.shape, 3))
            elif texture is not None:
                texuv = u[..., None] * uv[face[0]] + v[..., None] * uv[face[1]] + w[..., None] * uv[face[2]]
                tx = (np.floor(texuv[..., 0] * texture.shape[1]).astype(int)) % texture.shape[1]
                ty = (np.floor(texuv[..., 1] * texture.shape[0]).astype(int)) % texture.shape[0]
                sample = texture[ty, tx]
                mask &= sample[..., 3] > 35
                rgb = sample[..., :3].astype(float) * factor_rgb
            else:
                rgb = np.broadcast_to(255 * factor_rgb, (*u.shape, 3))
            normal = unit(np.cross(xyz[face[1]] - xyz[face[0]], xyz[face[2]] - xyz[face[0]]))
            if normal @ view < 0:
                normal = -normal
            shade = .58 + .42 * max(0, normal @ light)
            region = canvas[y0:y1 + 1, x0:x1 + 1]
            region[mask, :3] = np.clip(rgb[mask] * shade, 0, 255).astype(np.uint8)
            region[mask, 3] = 255
            depth[y0:y1 + 1, x0:x1 + 1][mask] = z[mask]
    image = Image.fromarray(canvas).resize((144, 104), Image.Resampling.LANCZOS)
    if not image.getbbox():
        raise ValueError("Empty thumbnail " + name)
    image.save(OUT / (name + ".png"), optimize=True)
    print("Rendered", name)


for key, value in items.items():
    render(key, value)
